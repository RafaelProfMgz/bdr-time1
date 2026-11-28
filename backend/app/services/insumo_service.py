"""Catálogo de insumos da empresa ativa. O RLS já isola; o filtro por empresa é defesa extra."""

import uuid
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.erros import Conflito, Invalido, NaoEncontrado, SemPermissao
from app.models.estoque import Insumo
from app.schemas.catalogo import InsumoIn, InsumoPatch
from app.services.acesso_service import Contexto
from app.services.auditoria import auditar

PRECO = "preco:ver"
CAMPOS = ("codigo", "descricao", "unidade", "categoria", "custo_referencia", "ativo")


def _foto(i: Insumo) -> dict[str, Any]:
    return {c: getattr(i, c) for c in CAMPOS}


def _empresa(ctx: Contexto) -> uuid.UUID:
    assert ctx.empresa is not None  # garantido pela dependência EmpresaAtiva
    return ctx.empresa.id


def listar(
    db: Session,
    ctx: Contexto,
    q: str | None,
    categoria: str | None,
    incluir_inativos: bool,
    limite: int,
    deslocamento: int,
) -> list[Insumo]:
    stmt = select(Insumo).where(Insumo.empresa_id == _empresa(ctx))
    if not incluir_inativos:
        stmt = stmt.where(Insumo.ativo)
    if categoria:
        stmt = stmt.where(Insumo.categoria == categoria)
    if q:
        termo = f"%{q.strip()}%"
        stmt = stmt.where(or_(Insumo.descricao.ilike(termo), Insumo.codigo.ilike(termo)))
    stmt = stmt.order_by(Insumo.descricao, Insumo.id).limit(limite).offset(deslocamento)
    return list(db.scalars(stmt))


def obter(db: Session, ctx: Contexto, insumo_id: uuid.UUID) -> Insumo:
    i = db.scalar(select(Insumo).where(Insumo.id == insumo_id, Insumo.empresa_id == _empresa(ctx)))
    if i is None:  # de outra empresa também cai aqui (RLS): não revela que existe
        raise NaoEncontrado("Insumo não encontrado")
    return i


def _salvar(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise Conflito("Já existe insumo com esse código") from exc


def criar(db: Session, ctx: Contexto, dados: InsumoIn) -> Insumo:
    if dados.custo_referencia is not None and PRECO not in ctx.permissoes:
        raise SemPermissao(f"Gravar custo exige a permissão {PRECO}")
    i = Insumo(empresa_id=_empresa(ctx), **dados.model_dump())
    db.add(i)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise Conflito("Já existe insumo com esse código") from exc
    auditar(db, ctx, "criar", "insumo", i.id, depois=_foto(i))
    _salvar(db)
    return i


def atualizar(db: Session, ctx: Contexto, insumo_id: uuid.UUID, dados: InsumoPatch) -> Insumo:
    mudancas = dados.model_dump(exclude_unset=True)
    if "custo_referencia" in mudancas and PRECO not in ctx.permissoes:
        raise SemPermissao(f"Alterar custo exige a permissão {PRECO}")
    i = obter(db, ctx, insumo_id)
    antes = _foto(i)
    for campo, valor in mudancas.items():
        if valor is None and campo in ("descricao", "unidade", "categoria", "ativo"):
            raise Invalido(f"{campo} não pode ser nulo")
        setattr(i, campo, valor)
    depois = _foto(i)
    if depois != antes:
        auditar(db, ctx, "alterar", "insumo", i.id, antes=antes, depois=depois)
        _salvar(db)
    return i


def desativar(db: Session, ctx: Contexto, insumo_id: uuid.UUID) -> None:
    """Não apaga: orçamentos, estoque e planilhas podem apontar para o insumo."""
    i = obter(db, ctx, insumo_id)
    if i.ativo:
        i.ativo = False
        auditar(db, ctx, "alterar", "insumo", i.id, antes={"ativo": True}, depois={"ativo": False})
        db.commit()
