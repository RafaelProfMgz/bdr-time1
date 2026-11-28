"""Materiais e orçamentos, sempre dentro da empresa ativa. Toda alteração é auditada.

Quem chama já conferiu a permissão principal (projeto:*, orcamento:*). Aqui ficam as regras
de negócio, incluindo a de custo: só grava ou lê custo quem tem `preco:ver`.
"""

import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.auth import Contexto
from app.models import Material, Orcamento, OrcamentoItem, StatusOrcamento, normalizar_descricao
from app.schemas.catalogo import (
    ItemAtualizar,
    ItemCriar,
    MaterialAtualizar,
    MaterialCriar,
    OrcamentoAtualizar,
    OrcamentoCriar,
)
from app.services.acesso import auditar

PRECO = "preco:ver"


class NaoEncontrado(Exception):
    pass


class Conflito(Exception):
    pass


class Proibido(Exception):
    pass


class Invalido(Exception):
    pass


def _auditar(db: Session, ctx: Contexto, acao: str, entidade: str, eid: uuid.UUID, **kw) -> None:
    auditar(
        db,
        acao=acao,
        entidade=entidade,
        entidade_id=eid,
        usuario_id=ctx.usuario.id,
        empresa_id=ctx.empresa.id,
        origem=ctx.origem,
        **kw,
    )


def _json(v: Any) -> Any:
    return str(v) if isinstance(v, (Decimal, uuid.UUID)) else v


# ------------------------------------------------------------------ materiais


def _foto_material(m: Material) -> dict[str, Any]:
    return {k: getattr(m, k) for k in ("descricao", "unidade", "categoria", "codigo", "ativo")}


def listar_materiais(
    db: Session,
    ctx: Contexto,
    q: str | None,
    categoria: str | None,
    incluir_inativos: bool,
    limite: int,
    deslocamento: int,
) -> list[Material]:
    stmt = select(Material).where(Material.empresa_id == ctx.empresa.id)
    if not incluir_inativos:
        stmt = stmt.where(Material.ativo)
    if categoria:
        stmt = stmt.where(Material.categoria == categoria)
    if q:
        termo = f"%{normalizar_descricao(q)}%"
        stmt = stmt.where(
            or_(Material.descricao_normalizada.like(termo), func.lower(Material.codigo).like(termo))
        )
    stmt = stmt.order_by(Material.descricao_normalizada, Material.unidade)
    return list(db.scalars(stmt.limit(limite).offset(deslocamento)))


def obter_material(db: Session, ctx: Contexto, material_id: uuid.UUID) -> Material:
    m = db.scalar(
        select(Material).where(Material.id == material_id, Material.empresa_id == ctx.empresa.id)
    )
    if m is None:  # de outra empresa também cai aqui: não revela que existe
        raise NaoEncontrado()
    return m


def _salvar(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise Conflito("já existe material com essa descrição e unidade") from exc


def criar_material(db: Session, ctx: Contexto, dados: MaterialCriar) -> Material:
    m = Material(
        empresa_id=ctx.empresa.id,
        descricao=dados.descricao,
        descricao_normalizada=normalizar_descricao(dados.descricao),
        unidade=dados.unidade,
        categoria=dados.categoria,
        codigo=dados.codigo,
    )
    db.add(m)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise Conflito("já existe material com essa descrição e unidade") from exc
    _auditar(db, ctx, "criar", "material", m.id, depois=_foto_material(m))
    _salvar(db)
    return m


def atualizar_material(
    db: Session, ctx: Contexto, material_id: uuid.UUID, dados: MaterialAtualizar
) -> Material:
    m = obter_material(db, ctx, material_id)
    antes = _foto_material(m)
    for campo, valor in dados.model_dump(exclude_unset=True).items():
        if valor is None and campo in ("descricao", "unidade", "ativo"):
            raise Invalido(f"{campo} não pode ser nulo")
        setattr(m, campo, valor)
    m.descricao_normalizada = normalizar_descricao(m.descricao)
    depois = _foto_material(m)
    if depois != antes:
        _auditar(db, ctx, "alterar", "material", m.id, antes=antes, depois=depois)
        _salvar(db)
    return m


def desativar_material(db: Session, ctx: Contexto, material_id: uuid.UUID) -> None:
    """Não apaga: itens de orçamento antigos podem apontar para o material."""
    m = obter_material(db, ctx, material_id)
    if m.ativo:
        m.ativo = False
        _auditar(
            db, ctx, "alterar", "material", m.id, antes={"ativo": True}, depois={"ativo": False}
        )
        db.commit()


# ------------------------------------------------------------------ orçamentos


def _foto_orcamento(o: Orcamento) -> dict[str, Any]:
    return {"titulo": o.titulo, "descricao": o.descricao, "status": o.status}


def _foto_item(i: OrcamentoItem) -> dict[str, Any]:
    campos = (
        "material_id",
        "descricao",
        "unidade",
        "quantidade",
        "custo_unitario",
        "observacao",
        "ordem",
    )
    return {k: _json(getattr(i, k)) for k in campos}


def listar_orcamentos(
    db: Session, ctx: Contexto, status: str | None, limite: int, deslocamento: int
) -> list[Orcamento]:
    stmt = (
        select(Orcamento)
        .where(Orcamento.empresa_id == ctx.empresa.id)
        .options(selectinload(Orcamento.autor), selectinload(Orcamento.itens))
        .order_by(Orcamento.atualizado_em.desc())
    )
    if status:
        stmt = stmt.where(Orcamento.status == status)
    return list(db.scalars(stmt.limit(limite).offset(deslocamento)))


def obter_orcamento(db: Session, ctx: Contexto, orcamento_id: uuid.UUID) -> Orcamento:
    o = db.scalar(
        select(Orcamento)
        .where(Orcamento.id == orcamento_id, Orcamento.empresa_id == ctx.empresa.id)
        .options(selectinload(Orcamento.autor), selectinload(Orcamento.itens))
    )
    if o is None:
        raise NaoEncontrado()
    return o


def _exigir_rascunho(o: Orcamento) -> None:
    if o.status != StatusOrcamento.RASCUNHO:
        raise Conflito("orçamento finalizado: volte para rascunho antes de alterar os itens")


def _checar_custo(ctx: Contexto, custo: Decimal | None) -> None:
    if custo is not None and not ctx.pode(PRECO):
        raise Proibido(f"gravar custo exige a permissão {PRECO}")


def _novo_item(db: Session, ctx: Contexto, o: Orcamento, dados: ItemCriar, ordem: int):
    _checar_custo(ctx, dados.custo_unitario)
    descricao, unidade = dados.descricao, dados.unidade
    if dados.material_id is not None:
        mat = db.scalar(
            select(Material).where(
                Material.id == dados.material_id,
                Material.empresa_id == ctx.empresa.id,
                Material.ativo,
            )
        )
        if mat is None:
            raise Invalido("material inexistente ou inativo")
        descricao = descricao or mat.descricao
        unidade = unidade or mat.unidade
    if not descricao or not unidade:
        raise Invalido("informe descricao e unidade (ou um material_id)")
    item = OrcamentoItem(
        empresa_id=ctx.empresa.id,
        material_id=dados.material_id,
        descricao=descricao,
        unidade=unidade,
        quantidade=dados.quantidade,
        custo_unitario=dados.custo_unitario,
        observacao=dados.observacao,
        ordem=dados.ordem if dados.ordem is not None else ordem,
    )
    o.itens.append(item)
    return item


def criar_orcamento(db: Session, ctx: Contexto, dados: OrcamentoCriar) -> Orcamento:
    o = Orcamento(
        empresa_id=ctx.empresa.id,
        titulo=dados.titulo,
        descricao=dados.descricao,
        autor_id=ctx.usuario.id,
    )
    db.add(o)
    for n, item in enumerate(dados.itens):
        _novo_item(db, ctx, o, item, n)
    db.flush()
    _auditar(
        db, ctx, "criar", "orcamento", o.id, depois={**_foto_orcamento(o), "itens": len(o.itens)}
    )
    db.commit()
    return obter_orcamento(db, ctx, o.id)


def atualizar_orcamento(
    db: Session, ctx: Contexto, orcamento_id: uuid.UUID, dados: OrcamentoAtualizar
) -> Orcamento:
    o = obter_orcamento(db, ctx, orcamento_id)
    antes = _foto_orcamento(o)
    for campo, valor in dados.model_dump(exclude_unset=True).items():
        if valor is None and campo in ("titulo", "status"):
            raise Invalido(f"{campo} não pode ser nulo")
        setattr(o, campo, valor)
    depois = _foto_orcamento(o)
    if depois != antes:
        _auditar(db, ctx, "alterar", "orcamento", o.id, antes=antes, depois=depois)
        db.commit()
    return obter_orcamento(db, ctx, o.id)


def excluir_orcamento(db: Session, ctx: Contexto, orcamento_id: uuid.UUID) -> None:
    o = obter_orcamento(db, ctx, orcamento_id)
    _auditar(
        db,
        ctx,
        "excluir",
        "orcamento",
        o.id,
        antes={**_foto_orcamento(o), "itens": [_foto_item(i) for i in o.itens]},
    )
    db.delete(o)
    db.commit()


def adicionar_item(db: Session, ctx: Contexto, orcamento_id: uuid.UUID, dados: ItemCriar):
    o = obter_orcamento(db, ctx, orcamento_id)
    _exigir_rascunho(o)
    item = _novo_item(db, ctx, o, dados, max((i.ordem for i in o.itens), default=-1) + 1)
    db.flush()
    _auditar(db, ctx, "criar", "orcamento_item", item.id, depois=_foto_item(item))
    db.commit()
    return obter_orcamento(db, ctx, o.id)


def _obter_item(o: Orcamento, item_id: uuid.UUID) -> OrcamentoItem:
    item = next((i for i in o.itens if i.id == item_id), None)
    if item is None:
        raise NaoEncontrado()
    return item


def atualizar_item(
    db: Session, ctx: Contexto, orcamento_id: uuid.UUID, item_id: uuid.UUID, dados: ItemAtualizar
):
    o = obter_orcamento(db, ctx, orcamento_id)
    _exigir_rascunho(o)
    item = _obter_item(o, item_id)
    mudancas = dados.model_dump(exclude_unset=True)
    if "custo_unitario" in mudancas and not ctx.pode(PRECO):
        raise Proibido(f"alterar custo exige a permissão {PRECO}")
    antes = _foto_item(item)
    for campo, valor in mudancas.items():
        if valor is None and campo in ("descricao", "unidade", "quantidade", "ordem"):
            raise Invalido(f"{campo} não pode ser nulo")
        setattr(item, campo, valor)
    depois = _foto_item(item)
    if depois != antes:
        _auditar(db, ctx, "alterar", "orcamento_item", item.id, antes=antes, depois=depois)
        db.commit()
    return obter_orcamento(db, ctx, o.id)


def excluir_item(db: Session, ctx: Contexto, orcamento_id: uuid.UUID, item_id: uuid.UUID):
    o = obter_orcamento(db, ctx, orcamento_id)
    _exigir_rascunho(o)
    item = _obter_item(o, item_id)
    _auditar(db, ctx, "excluir", "orcamento_item", item.id, antes=_foto_item(item))
    o.itens.remove(item)
    db.commit()
    return obter_orcamento(db, ctx, o.id)
