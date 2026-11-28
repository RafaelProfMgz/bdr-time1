"""Onboarding de empresa e gestão de membros (docs/migrations, endpoints mínimos)."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import (
    GRUPO_ADMIN,
    PLANO_PADRAO,
    AcaoAuditoria,
    Empresa,
    Grupo,
    Membro,
    Plano,
    Usuario,
)
from app.services import acesso, firebase


class Conflito(Exception):
    """Regra de negócio impede a operação (409)."""


class NaoEncontrado(Exception):
    """Recurso não existe nesta empresa (404)."""


class GrupoInexistente(Exception):
    """Código de grupo desconhecido para esta empresa (422)."""


def _grupo_sistema(db: Session, codigo: str) -> Grupo | None:
    return db.scalar(select(Grupo).where(Grupo.codigo == codigo, Grupo.empresa_id.is_(None)))


def criar_empresa(
    db: Session, usuario: Usuario, nome: str, cnpj: str | None, origem: acesso.Origem
) -> acesso.Vinculo:
    """Cria a empresa no plano padrão e torna o usuário admin dela."""
    plano = db.scalar(select(Plano).where(Plano.codigo == PLANO_PADRAO))
    admin = _grupo_sistema(db, GRUPO_ADMIN)
    if plano is None or admin is None:
        raise RuntimeError("seed de acesso ausente: rode as migrações (0006)")
    if cnpj and db.scalar(select(Empresa.id).where(Empresa.cnpj == cnpj)):
        raise Conflito("CNPJ já cadastrado")

    empresa = Empresa(nome=nome, cnpj=cnpj, plano_id=plano.id)
    db.add(empresa)
    db.flush()
    membro = Membro(empresa_id=empresa.id, usuario_id=usuario.id, grupo_id=admin.id)
    db.add(membro)
    db.flush()
    comum = {"usuario_id": usuario.id, "empresa_id": empresa.id, "origem": origem}
    acesso.auditar(
        db,
        acao=AcaoAuditoria.CRIAR,
        entidade="empresa",
        entidade_id=empresa.id,
        depois={"nome": nome, "cnpj": cnpj, "plano": plano.codigo},
        **comum,
    )
    acesso.auditar(
        db,
        acao=AcaoAuditoria.CRIAR,
        entidade="membro",
        entidade_id=membro.id,
        depois={"usuario_id": str(usuario.id), "grupo": admin.codigo},
        **comum,
    )
    try:
        db.commit()
    except IntegrityError as exc:  # corrida no CNPJ
        db.rollback()
        raise Conflito("CNPJ já cadastrado") from exc
    return next(v for v in acesso.vinculos(db, usuario.id) if v.empresa.id == empresa.id)


def listar_membros(db: Session, empresa_id: uuid.UUID) -> list[Membro]:
    return list(
        db.scalars(
            select(Membro)
            .join(Membro.usuario)
            .where(Membro.empresa_id == empresa_id)
            .options(selectinload(Membro.usuario), selectinload(Membro.grupo))
            .order_by(Membro.ativo.desc(), Usuario.email)
        )
    )


def _membros_ativos(db: Session, empresa_id: uuid.UUID) -> int:
    return db.scalar(
        select(func.count())
        .select_from(Membro)
        .where(Membro.empresa_id == empresa_id, Membro.ativo)
    )


def _usuario_da_conta(db: Session, conta: firebase.ContaFirebase) -> Usuario:
    usuario = db.scalar(select(Usuario).where(Usuario.firebase_uid == conta.uid))
    if usuario is None:
        usuario = Usuario(firebase_uid=conta.uid, email=conta.email, nome=conta.nome)
        db.add(usuario)
        db.flush()
    return usuario


def adicionar_membro(
    db: Session,
    ctx_usuario: Usuario,
    empresa: Empresa,
    email: str,
    grupo_codigo: str,
    origem: acesso.Origem,
) -> tuple[Membro, bool]:
    """Adiciona (ou reativa) uma pessoa por e-mail. Devolve o membro e se a conta foi criada."""
    grupo = db.scalar(
        select(Grupo).where(
            Grupo.codigo == grupo_codigo,
            or_(Grupo.empresa_id.is_(None), Grupo.empresa_id == empresa.id),
        )
    )
    if grupo is None:
        raise GrupoInexistente(grupo_codigo)

    email = email.strip().lower()
    existente = db.scalar(
        select(Membro)
        .join(Membro.usuario)
        .where(Membro.empresa_id == empresa.id, Usuario.email == email)
    )
    if existente is not None and existente.ativo:
        raise Conflito("essa pessoa já é membro da empresa")

    limite = empresa.plano.max_usuarios
    if limite is not None and _membros_ativos(db, empresa.id) >= limite:
        raise Conflito(f"o plano permite até {limite} usuários ativos")

    conta = firebase.buscar_ou_criar_conta(email)
    usuario = _usuario_da_conta(db, conta)
    comum = {"usuario_id": ctx_usuario.id, "empresa_id": empresa.id, "origem": origem}

    membro = existente or db.scalar(
        select(Membro).where(Membro.empresa_id == empresa.id, Membro.usuario_id == usuario.id)
    )
    if membro is not None:
        if membro.ativo:
            raise Conflito("essa pessoa já é membro da empresa")
        antes = {"ativo": False, "grupo_id": str(membro.grupo_id)}
        membro.ativo = True
        membro.grupo_id = grupo.id
        membro.atualizado_em = datetime.now(UTC)
        acesso.auditar(
            db,
            acao=AcaoAuditoria.ALTERAR,
            entidade="membro",
            entidade_id=membro.id,
            antes=antes,
            depois={"ativo": True, "grupo": grupo.codigo},
            **comum,
        )
    else:
        membro = Membro(empresa_id=empresa.id, usuario_id=usuario.id, grupo_id=grupo.id)
        db.add(membro)
        db.flush()
        acesso.auditar(
            db,
            acao=AcaoAuditoria.CRIAR,
            entidade="membro",
            entidade_id=membro.id,
            depois={"usuario_id": str(usuario.id), "email": email, "grupo": grupo.codigo},
            **comum,
        )
    db.commit()
    db.refresh(membro)
    return membro, conta.criada


def remover_membro(
    db: Session,
    ctx_usuario: Usuario,
    empresa_id: uuid.UUID,
    membro_id: uuid.UUID,
    origem: acesso.Origem,
) -> None:
    """Desativa o membro. A conta no Firebase continua existindo."""
    membro = db.scalar(
        select(Membro)
        .where(Membro.id == membro_id, Membro.empresa_id == empresa_id)
        .options(selectinload(Membro.grupo))
    )
    if membro is None:
        raise NaoEncontrado("membro")
    if not membro.ativo:
        return
    if membro.usuario_id == ctx_usuario.id:
        raise Conflito("você não pode remover a si mesmo")
    if membro.grupo.codigo == GRUPO_ADMIN:
        admins = db.scalar(
            select(func.count())
            .select_from(Membro)
            .join(Membro.grupo)
            .where(Membro.empresa_id == empresa_id, Membro.ativo, Grupo.codigo == GRUPO_ADMIN)
        )
        if admins <= 1:
            raise Conflito("a empresa precisa de pelo menos um admin ativo")
    membro.ativo = False
    membro.atualizado_em = datetime.now(UTC)
    acesso.auditar(
        db,
        acao=AcaoAuditoria.ALTERAR,
        entidade="membro",
        entidade_id=membro.id,
        antes={"ativo": True},
        depois={"ativo": False},
        usuario_id=ctx_usuario.id,
        empresa_id=empresa_id,
        origem=origem,
    )
    db.commit()
