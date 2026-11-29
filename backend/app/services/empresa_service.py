import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.erros import ErroDeNegocio, NaoEncontrado
from app.db.tenant import fixar_contexto
from app.models.acesso import Empresa, Grupo, Membro, Plano, Usuario
from app.models.log import AcaoAuditoria, LogAuditoria

PLANO_INICIAL = "free"
# Versão vigente dos termos de uso (frontend/app/termos). Mudou o texto, mude a versão.
TERMOS_VERSAO = "2026-11-28"
GRUPO_DO_CRIADOR = "admin"


def criar_empresa(
    db: Session,
    usuario: Usuario,
    firebase_uid: str,
    nome: str,
    cnpj: str | None,
    endereco: dict | None = None,
    termos_versao: str | None = None,
) -> Empresa:
    """Onboarding: cria a empresa no plano inicial e torna o criador administrador dela."""
    plano_id = db.scalar(select(Plano.id).where(Plano.codigo == PLANO_INICIAL, Plano.ativo))
    grupo_id = db.scalar(
        select(Grupo.id).where(Grupo.codigo == GRUPO_DO_CRIADOR, Grupo.empresa_id.is_(None))
    )
    if plano_id is None or grupo_id is None:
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
        ("empresa", empresa_id, {"nome": empresa.nome, "plano": PLANO_INICIAL}),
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


def detalhar_empresa(db: Session, empresa_id: uuid.UUID, grupo: str):
    from app.schemas.acesso import EmpresaDetalhe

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
    )
