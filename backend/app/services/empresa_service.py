import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.erros import Conflito, ErroDeNegocio, NaoEncontrado
from app.db.tenant import fixar_contexto
from app.models.acesso import Empresa, Grupo, Membro, Plano, Usuario
from app.models.log import AcaoAuditoria, LogAuditoria
from app.schemas.acesso import EmpresaDetalhe, MembroIn
from app.services import acesso_service, firebase

PLANO_INICIAL = "free"
# Versão vigente dos termos de uso (frontend/app/termos). Mudou o texto, mude a versão.
TERMOS_VERSAO = "2026-11-28"
GRUPO_DO_CRIADOR = "admin"


def listar_planos(db: Session) -> list[Plano]:
    return list(
        db.scalars(
            select(Plano)
            .where(Plano.ativo)
            .order_by(Plano.max_usuarios.asc().nulls_last(), Plano.nome)
        )
    )


def criar_empresa(
    db: Session,
    usuario: Usuario,
    firebase_uid: str,
    nome: str,
    cnpj: str | None,
    endereco: dict | None = None,
    termos_versao: str | None = None,
    plano: str = PLANO_INICIAL,
) -> Empresa:
    """Onboarding: cria a empresa no plano escolhido e torna o criador administrador dela."""
    plano_id = db.scalar(select(Plano.id).where(Plano.codigo == plano, Plano.ativo))
    if plano_id is None:
        raise ErroDeNegocio("Escolha um plano disponível para a empresa.")
    grupo_id = db.scalar(
        select(Grupo.id).where(Grupo.codigo == GRUPO_DO_CRIADOR, Grupo.empresa_id.is_(None))
    )
    if grupo_id is None:
        raise ErroDeNegocio("Dados iniciais ausentes: rode as migrações")
    if cnpj and db.scalar(select(Empresa.id).where(Empresa.cnpj == cnpj)):
        # A outra empresa não é visível (RLS), mas o UNIQUE do CNPJ é global.
        raise ErroDeNegocio("CNPJ já cadastrado")
    if termos_versao is not None and termos_versao != TERMOS_VERSAO:
        raise ErroDeNegocio("Os termos de uso mudaram. Recarregue a página e aceite a versão atual")

    empresa_id = uuid.uuid4()
    # As políticas só deixam criar a empresa que acabou de ser definida como ativa.
    fixar_contexto(db, empresa_id=empresa_id, usuario_id=usuario.id, firebase_uid=firebase_uid)
    empresa = Empresa(
        id=empresa_id,
        nome=nome.strip(),
        cnpj=cnpj,
        plano_id=plano_id,
        **{
            k: (v.strip() or None) if isinstance(v, str) else v for k, v in (endereco or {}).items()
        },
    )
    if termos_versao:
        empresa.termos_versao = termos_versao
        empresa.termos_aceitos_em = datetime.now(UTC)
        empresa.termos_aceitos_por = usuario.id
    db.add(empresa)
    db.flush()
    membro = Membro(empresa_id=empresa_id, usuario_id=usuario.id, grupo_id=grupo_id)
    db.add(membro)
    db.flush()
    for entidade, entidade_id, dados in (
        ("empresa", empresa_id, {"nome": empresa.nome, "plano": plano}),
        ("membro", membro.id, {"usuario_id": str(usuario.id), "grupo": GRUPO_DO_CRIADOR}),
    ):
        db.add(
            LogAuditoria(
                empresa_id=empresa_id,
                usuario_id=usuario.id,
                acao=AcaoAuditoria.CRIAR.value,
                entidade=entidade,
                entidade_id=str(entidade_id),
                dados_depois=dados,
            )
        )
    db.commit()
    return empresa


def listar_membros(db: Session, empresa_id: uuid.UUID) -> list[tuple[Membro, Usuario, Grupo]]:
    linhas = db.execute(
        select(Membro, Usuario, Grupo)
        .join(Usuario, Usuario.id == Membro.usuario_id)
        .join(Grupo, Grupo.id == Membro.grupo_id)
        .where(Membro.empresa_id == empresa_id)
        .order_by(Usuario.email)
    )
    return [(m, u, g) for m, u, g in linhas]


def adicionar_membro(
    db: Session,
    empresa_id: uuid.UUID,
    admin: Usuario,
    firebase_uid: str,
    dados: MembroIn,
) -> tuple[Membro, Usuario, Grupo]:
    # Serializa as inclusões da mesma empresa até o commit. A contagem é feita após o lock.
    empresa = db.scalar(
        select(Empresa).where(Empresa.id == empresa_id, Empresa.ativa).with_for_update()
    )
    if empresa is None:
        raise NaoEncontrado("Empresa não encontrada")
    grupo = db.scalar(select(Grupo).where(Grupo.codigo == dados.grupo, Grupo.empresa_id.is_(None)))
    if grupo is None:
        raise ErroDeNegocio("Perfil de acesso não encontrado")

    ativos = db.execute(
        select(func.count())
        .select_from(Membro)
        .where(Membro.empresa_id == empresa.id, Membro.ativo)
    ).scalar_one()
    limite = empresa.plano.max_usuarios
    if limite is not None and ativos >= limite:
        raise Conflito(
            f"O plano {empresa.plano.nome} atingiu o limite de {limite} usuários ativos."
        )

    conta = firebase.obter_ou_criar_conta(dados.email, dados.nome)
    # Usa o UID confirmado pelo Firebase para o upsert que o RLS permite ao dono da conta.
    usuario = acesso_service.sincronizar_usuario(
        db, {"uid": conta.uid, "email": conta.email, "name": conta.display_name}
    )
    fixar_contexto(db, empresa_id=empresa.id, usuario_id=admin.id, firebase_uid=firebase_uid)
    membro = db.scalar(
        select(Membro).where(Membro.empresa_id == empresa.id, Membro.usuario_id == usuario.id)
    )
    if membro is not None and membro.ativo:
        raise Conflito("Este usuário já faz parte da empresa.")

    anterior = {"grupo_id": str(membro.grupo_id), "ativo": False} if membro else None
    if membro is None:
        membro = Membro(empresa_id=empresa.id, usuario_id=usuario.id, grupo_id=grupo.id)
        db.add(membro)
    else:
        membro.grupo_id = grupo.id
        membro.ativo = True
    db.flush()
    db.add(
        LogAuditoria(
            empresa_id=empresa.id,
            usuario_id=admin.id,
            acao=AcaoAuditoria.ALTERAR.value if anterior else AcaoAuditoria.CRIAR.value,
            entidade="membro",
            entidade_id=str(membro.id),
            dados_antes=anterior,
            dados_depois={"usuario_id": str(usuario.id), "grupo": grupo.codigo, "ativo": True},
        )
    )
    db.commit()
    return membro, usuario, grupo


def detalhar_empresa(
    db: Session, empresa_id: uuid.UUID, grupo: str, pode_gerenciar_membros: bool
) -> EmpresaDetalhe:
    empresa = db.get(Empresa, empresa_id)
    if empresa is None:
        raise NaoEncontrado("Empresa não encontrada")
    return EmpresaDetalhe(
        id=empresa.id,
        nome=empresa.nome,
        cnpj=empresa.cnpj,
        cep=empresa.cep,
        logradouro=empresa.logradouro,
        numero=empresa.numero,
        complemento=empresa.complemento,
        bairro=empresa.bairro,
        cidade=empresa.cidade,
        uf=empresa.uf,
        plano=empresa.plano.nome,
        grupo=grupo,
        max_usuarios=empresa.plano.max_usuarios,
        pode_gerenciar_membros=pode_gerenciar_membros,
    )
