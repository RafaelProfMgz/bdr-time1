import uuid
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import Db, exigir_permissao
from app.core.openapi import conflito
from app.models.orcamento import Orcamento, StatusOrcamento
from app.schemas.catalogo import (
    ItemIn,
    ItemOut,
    ItemPatch,
    OrcamentoIn,
    OrcamentoOut,
    OrcamentoPatch,
    OrcamentoResumo,
)
from app.services import orcamento_service as servico
from app.services.acesso_service import Contexto

router = APIRouter(prefix="/orcamentos", tags=["orcamentos"])

Leitor = Annotated[Contexto, Depends(exigir_permissao("orcamento:ver"))]
Editor = Annotated[Contexto, Depends(exigir_permissao("orcamento:criar"))]
SO_RASCUNHO = conflito("orçamento fora de rascunho; reabra-o antes de alterar")
CASAS = Decimal("0.0001")


def _q(v: Decimal | None) -> Decimal | None:
    return None if v is None else Decimal(v).quantize(CASAS)


def _resumo(o: Orcamento, ve_preco: bool) -> dict:
    return {
        "id": o.id,
        "codigo": o.codigo,
        "titulo": o.titulo,
        "status": o.status,
        "cliente_id": o.cliente_id,
        "obra_id": o.obra_id,
        "total": o.total if ve_preco else None,
        "criado_por": o.criado_por,
        "criado_em": o.criado_em,
        "atualizado_em": o.atualizado_em,
    }


def _completo(db, o: Orcamento, ctx: Contexto) -> OrcamentoOut:
    """Monta a resposta escondendo custos de quem não tem `preco:ver`."""
    db.refresh(o)
    ve = servico.PRECO in ctx.permissoes
    itens = []
    for i in servico.itens(db, o.id):
        custo = _q(i.custo_unitario) if ve else None
        itens.append(
            ItemOut(
                id=i.id,
                ordem=i.ordem,
                tipo=i.tipo,
                insumo_id=i.insumo_id,
                cargo_id=i.cargo_id,
                descricao=i.descricao,
                unidade=i.unidade,
                quantidade=_q(i.quantidade),
                custo_unitario=custo,
                custo_total=_q(custo * i.quantidade) if custo is not None else None,
                estatistica=i.estatistica,
                n_obras=i.n_obras,
                justificativa_ajuste=i.justificativa_ajuste,
            )
        )
    return OrcamentoOut(
        **_resumo(o, ve),
        pedido_texto=o.pedido_texto,
        validade=o.validade,
        bdi_percentual=o.bdi_percentual,
        observacao=o.observacao,
        validado_por=o.validado_por,
        validado_em=o.validado_em,
        custos_ocultos=not ve,
        itens=itens,
    )


@router.get("")
def listar(
    ctx: Leitor,
    db: Db,
    status_: Annotated[StatusOrcamento | None, Query(alias="status")] = None,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
    deslocamento: Annotated[int, Query(ge=0)] = 0,
) -> list[OrcamentoResumo]:
    """Orçamentos da empresa ativa, do mais recente para o mais antigo (dashboard, M5)."""
    ve = servico.PRECO in ctx.permissoes
    st = status_.value if status_ else None
    return [
        OrcamentoResumo(**_resumo(o, ve)) for o in servico.listar(db, ctx, st, limite, deslocamento)
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
def criar(dados: OrcamentoIn, ctx: Editor, db: Db) -> OrcamentoOut:
    """Cria o orçamento em rascunho, com os itens informados pelo usuário (pode vir sem itens).

    O código (ex.: ORC-2026-0001) é gerado pela API.
    """
    return _completo(db, servico.criar(db, ctx, dados), ctx)


@router.get("/{orcamento_id}")
def obter(orcamento_id: uuid.UUID, ctx: Leitor, db: Db) -> OrcamentoOut:
    return _completo(db, servico.obter(db, ctx, orcamento_id), ctx)


@router.patch(
    "/{orcamento_id}",
    responses=conflito("transição de status inválida ou dados alterados fora de rascunho"),
)
def atualizar(orcamento_id: uuid.UUID, dados: OrcamentoPatch, ctx: Editor, db: Db) -> OrcamentoOut:
    """Altera dados (só em rascunho) e/ou o status.

    Fluxo: rascunho → validado (registra quem validou) → enviado → aprovado ou recusado.
    Validado e recusado podem voltar a rascunho.
    """
    return _completo(db, servico.atualizar(db, ctx, orcamento_id, dados), ctx)


@router.delete("/{orcamento_id}", status_code=status.HTTP_204_NO_CONTENT, responses=SO_RASCUNHO)
def excluir(orcamento_id: uuid.UUID, ctx: Editor, db: Db) -> Response:
    """Exclui um orçamento em rascunho (com os itens). Fica registrado na auditoria."""
    servico.excluir(db, ctx, orcamento_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{orcamento_id}/itens", status_code=status.HTTP_201_CREATED, responses=SO_RASCUNHO)
def adicionar_item(orcamento_id: uuid.UUID, dados: ItemIn, ctx: Editor, db: Db) -> OrcamentoOut:
    return _completo(db, servico.adicionar_item(db, ctx, orcamento_id, dados), ctx)


@router.patch("/{orcamento_id}/itens/{item_id}", responses=SO_RASCUNHO)
def atualizar_item(
    orcamento_id: uuid.UUID, item_id: uuid.UUID, dados: ItemPatch, ctx: Editor, db: Db
) -> OrcamentoOut:
    return _completo(db, servico.atualizar_item(db, ctx, orcamento_id, item_id, dados), ctx)


@router.delete("/{orcamento_id}/itens/{item_id}", responses=SO_RASCUNHO)
def excluir_item(orcamento_id: uuid.UUID, item_id: uuid.UUID, ctx: Editor, db: Db) -> OrcamentoOut:
    return _completo(db, servico.excluir_item(db, ctx, orcamento_id, item_id), ctx)
