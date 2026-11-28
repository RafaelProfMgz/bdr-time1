"""Orçamentos alimentados pelo usuário (M13/M14), com validação humana e itens.

Regras:
- `codigo` legível por empresa e ano: ORC-2026-0001.
- Status: rascunho → validado (grava quem validou e quando) → enviado → aprovado ou recusado.
  Validado volta a rascunho (reabrir); recusado também. Aprovado é final.
- Só rascunho aceita mudança de dados e de itens; só rascunho pode ser excluído.
- Custo só é lido ou gravado com `preco:ver`.
- Total = soma (quantidade × custo) × (1 + BDI%). Fica nulo se algum item não tem custo:
  ausência nunca vira zero.
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.erros import Conflito, Invalido, NaoEncontrado, SemPermissao
from app.models.estoque import Insumo
from app.models.obra import Obra
from app.models.orcamento import Estatistica, Orcamento, OrcamentoItem, StatusOrcamento
from app.models.pessoas import Cargo, Cliente
from app.schemas.catalogo import ItemIn, ItemPatch, OrcamentoIn, OrcamentoPatch
from app.services.acesso_service import Contexto
from app.services.auditoria import auditar

PRECO = "preco:ver"
S = StatusOrcamento
TRANSICOES: dict[str, set[str]] = {
    S.RASCUNHO: {S.VALIDADO},
    S.VALIDADO: {S.RASCUNHO, S.ENVIADO},
    S.ENVIADO: {S.APROVADO, S.RECUSADO},
    S.RECUSADO: {S.RASCUNHO},
    S.APROVADO: set(),
}
CAMPOS_ORC = (
    "titulo",
    "cliente_id",
    "obra_id",
    "pedido_texto",
    "validade",
    "bdi_percentual",
    "observacao",
    "status",
    "total",
)
CAMPOS_ITEM = (
    "ordem",
    "tipo",
    "insumo_id",
    "cargo_id",
    "descricao",
    "unidade",
    "quantidade",
    "custo_unitario",
    "estatistica",
    "n_obras",
    "justificativa_ajuste",
)


def _empresa(ctx: Contexto) -> uuid.UUID:
    assert ctx.empresa is not None  # garantido pela dependência EmpresaAtiva
    return ctx.empresa.id


def _foto(obj: Any, campos: tuple[str, ...]) -> dict[str, Any]:
    return {c: getattr(obj, c) for c in campos}


# ------------------------------------------------------------------ leitura


def listar(
    db: Session, ctx: Contexto, status: str | None, limite: int, deslocamento: int
) -> list[Orcamento]:
    stmt = select(Orcamento).where(Orcamento.empresa_id == _empresa(ctx))
    if status:
        stmt = stmt.where(Orcamento.status == status)
    stmt = stmt.order_by(Orcamento.criado_em.desc(), Orcamento.id)
    return list(db.scalars(stmt.limit(limite).offset(deslocamento)))


def obter(db: Session, ctx: Contexto, orcamento_id: uuid.UUID) -> Orcamento:
    o = db.scalar(
        select(Orcamento).where(Orcamento.id == orcamento_id, Orcamento.empresa_id == _empresa(ctx))
    )
    if o is None:  # de outra empresa também cai aqui (RLS)
        raise NaoEncontrado("Orçamento não encontrado")
    return o


def itens(db: Session, orcamento_id: uuid.UUID) -> list[OrcamentoItem]:
    return list(
        db.scalars(
            select(OrcamentoItem)
            .where(OrcamentoItem.orcamento_id == orcamento_id)
            .order_by(OrcamentoItem.ordem, OrcamentoItem.criado_em)
        )
    )


# ------------------------------------------------------------------ regras


def _exigir_rascunho(o: Orcamento) -> None:
    if o.status != S.RASCUNHO:
        raise Conflito("Orçamento não está em rascunho: reabra-o antes de alterar")


def _checar_custo(ctx: Contexto, informado: bool) -> None:
    if informado and PRECO not in ctx.permissoes:
        raise SemPermissao(f"Gravar custo exige a permissão {PRECO}")


def _checar_referencias(db: Session, ctx: Contexto, cliente_id, obra_id) -> None:
    emp = _empresa(ctx)
    if cliente_id and not db.scalar(
        select(Cliente.id).where(Cliente.id == cliente_id, Cliente.empresa_id == emp)
    ):
        raise Invalido("Cliente inexistente")
    if obra_id and not db.scalar(select(Obra.id).where(Obra.id == obra_id, Obra.empresa_id == emp)):
        raise Invalido("Obra inexistente")


def _recalcular_total(db: Session, o: Orcamento) -> None:
    lista = itens(db, o.id)
    if not lista or any(i.custo_unitario is None for i in lista):
        o.total = None
        return
    soma = sum((i.quantidade * i.custo_unitario for i in lista), start=Decimal(0))
    fator = 1 + (o.bdi_percentual or Decimal(0)) / 100
    o.total = (soma * fator).quantize(Decimal("0.01"))


def _proximo_codigo(db: Session, empresa_id: uuid.UUID) -> str:
    prefixo = f"ORC-{datetime.now(UTC).year}-"
    ultimo = db.scalar(
        select(func.max(Orcamento.codigo)).where(
            Orcamento.empresa_id == empresa_id, Orcamento.codigo.like(f"{prefixo}%")
        )
    )
    n = int(ultimo.removeprefix(prefixo)) + 1 if ultimo else 1
    return f"{prefixo}{n:04d}"


def _novo_item(db: Session, ctx: Contexto, o: Orcamento, dados: ItemIn, ordem: int):
    _checar_custo(ctx, dados.custo_unitario is not None)
    emp = _empresa(ctx)
    descricao, unidade = dados.descricao, dados.unidade
    if dados.insumo_id is not None:
        ins = db.scalar(
            select(Insumo).where(
                Insumo.id == dados.insumo_id, Insumo.empresa_id == emp, Insumo.ativo
            )
        )
        if ins is None:
            raise Invalido("Insumo inexistente ou inativo")
        descricao, unidade = descricao or ins.descricao, unidade or ins.unidade
    if dados.cargo_id is not None and not db.scalar(
        select(Cargo.id).where(Cargo.id == dados.cargo_id, Cargo.empresa_id == emp)
    ):
        raise Invalido("Cargo inexistente")
    if not descricao or not unidade:
        raise Invalido("Informe descrição e unidade (ou um insumo_id)")
    item = OrcamentoItem(
        empresa_id=emp,
        orcamento_id=o.id,
        ordem=ordem,
        tipo=dados.tipo.value,
        insumo_id=dados.insumo_id,
        cargo_id=dados.cargo_id,
        descricao=descricao,
        unidade=unidade,
        quantidade=dados.quantidade,
        custo_unitario=dados.custo_unitario,
        estatistica=dados.estatistica.value,
        n_obras=dados.n_obras,
        justificativa_ajuste=dados.justificativa_ajuste,
    )
    db.add(item)
    return item


# ------------------------------------------------------------------ escrita


def criar(db: Session, ctx: Contexto, dados: OrcamentoIn) -> Orcamento:
    emp = _empresa(ctx)
    _checar_referencias(db, ctx, dados.cliente_id, dados.obra_id)
    campos = dados.model_dump(exclude={"itens"})
    for tentativa in range(3):  # dois pedidos simultâneos podem disputar o mesmo código
        o = Orcamento(
            empresa_id=emp, codigo=_proximo_codigo(db, emp), criado_por=ctx.usuario.id, **campos
        )
        db.add(o)
        try:
            db.flush()
            break
        except IntegrityError:
            db.rollback()
            if tentativa == 2:
                raise
    for n, item in enumerate(dados.itens):
        _novo_item(db, ctx, o, item, n)
    db.flush()
    _recalcular_total(db, o)
    auditar(
        db,
        ctx,
        "criar",
        "orcamento",
        o.id,
        depois={**_foto(o, CAMPOS_ORC), "codigo": o.codigo, "itens": len(dados.itens)},
    )
    db.commit()
    return o


def atualizar(db: Session, ctx: Contexto, orcamento_id: uuid.UUID, dados: OrcamentoPatch):
    o = obter(db, ctx, orcamento_id)
    mudancas = dados.model_dump(exclude_unset=True)
    novo_status = mudancas.pop("status", None)
    antes = _foto(o, CAMPOS_ORC)

    if mudancas:
        _exigir_rascunho(o)
        if mudancas.get("titulo", "") is None:
            raise Invalido("titulo não pode ser nulo")
        _checar_referencias(db, ctx, mudancas.get("cliente_id"), mudancas.get("obra_id"))
        for campo, valor in mudancas.items():
            setattr(o, campo, valor)
        _recalcular_total(db, o)

    if novo_status is not None and novo_status != o.status:
        if novo_status not in TRANSICOES[o.status]:
            raise Conflito(f"Não é possível passar de {o.status} para {novo_status}")
        if novo_status == S.VALIDADO:  # validação humana registrada (M13)
            o.validado_por, o.validado_em = ctx.usuario.id, datetime.now(UTC)
        elif novo_status == S.RASCUNHO:
            o.validado_por, o.validado_em = None, None
        o.status = novo_status

    depois = _foto(o, CAMPOS_ORC)
    if depois != antes:
        auditar(db, ctx, "alterar", "orcamento", o.id, antes=antes, depois=depois)
        db.commit()
    return o


def excluir(db: Session, ctx: Contexto, orcamento_id: uuid.UUID) -> None:
    o = obter(db, ctx, orcamento_id)
    _exigir_rascunho(o)
    auditar(
        db,
        ctx,
        "excluir",
        "orcamento",
        o.id,
        antes={
            **_foto(o, CAMPOS_ORC),
            "codigo": o.codigo,
            "itens": [_foto(i, CAMPOS_ITEM) | {"id": str(i.id)} for i in itens(db, o.id)],
        },
    )
    db.delete(o)  # itens caem junto (ON DELETE CASCADE)
    db.commit()


def adicionar_item(db: Session, ctx: Contexto, orcamento_id: uuid.UUID, dados: ItemIn):
    o = obter(db, ctx, orcamento_id)
    _exigir_rascunho(o)
    ordem = max((i.ordem for i in itens(db, o.id)), default=-1) + 1
    item = _novo_item(db, ctx, o, dados, ordem)
    db.flush()
    _recalcular_total(db, o)
    auditar(db, ctx, "criar", "orcamento_item", item.id, depois=_foto(item, CAMPOS_ITEM))
    db.commit()
    return o


def _obter_item(db: Session, o: Orcamento, item_id: uuid.UUID) -> OrcamentoItem:
    item = db.scalar(
        select(OrcamentoItem).where(OrcamentoItem.id == item_id, OrcamentoItem.orcamento_id == o.id)
    )
    if item is None:
        raise NaoEncontrado("Item não encontrado")
    return item


def atualizar_item(
    db: Session, ctx: Contexto, orcamento_id: uuid.UUID, item_id: uuid.UUID, dados: ItemPatch
):
    o = obter(db, ctx, orcamento_id)
    _exigir_rascunho(o)
    item = _obter_item(db, o, item_id)
    mudancas = dados.model_dump(exclude_unset=True)
    _checar_custo(ctx, "custo_unitario" in mudancas)
    antes = _foto(item, CAMPOS_ITEM)
    for campo, valor in mudancas.items():
        if valor is None and campo in (
            "descricao",
            "unidade",
            "quantidade",
            "ordem",
            "estatistica",
        ):
            raise Invalido(f"{campo} não pode ser nulo")
        if campo == "estatistica":
            valor = Estatistica(valor).value
        setattr(item, campo, valor)
    depois = _foto(item, CAMPOS_ITEM)
    if depois != antes:
        db.flush()
        _recalcular_total(db, o)
        auditar(db, ctx, "alterar", "orcamento_item", item.id, antes=antes, depois=depois)
        db.commit()
    return o


def excluir_item(db: Session, ctx: Contexto, orcamento_id: uuid.UUID, item_id: uuid.UUID):
    o = obter(db, ctx, orcamento_id)
    _exigir_rascunho(o)
    item = _obter_item(db, o, item_id)
    auditar(db, ctx, "excluir", "orcamento_item", item.id, antes=_foto(item, CAMPOS_ITEM))
    db.delete(item)
    db.flush()
    _recalcular_total(db, o)
    db.commit()
    return o
