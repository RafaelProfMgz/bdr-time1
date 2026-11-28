import uuid
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.auth import Contexto, exigir_permissao
from app.core.openapi import conflito
from app.db.session import get_db
from app.models import Orcamento
from app.schemas.catalogo import (
    AutorOut,
    ItemAtualizar,
    ItemCriar,
    ItemOut,
    OrcamentoAtualizar,
    OrcamentoCriar,
    OrcamentoOut,
    OrcamentoResumoOut,
)
from app.services import catalogo

router = APIRouter(prefix="/orcamentos", tags=["orcamentos"])

Db = Annotated[Session, Depends(get_db)]
Leitor = Annotated[Contexto, Depends(exigir_permissao("orcamento:ver"))]
Editor = Annotated[Contexto, Depends(exigir_permissao("orcamento:criar"))]


def _http(exc: Exception) -> HTTPException:
    if isinstance(exc, catalogo.NaoEncontrado):
        return HTTPException(status.HTTP_404_NOT_FOUND, detail="não encontrado")
    if isinstance(exc, catalogo.Conflito):
        return HTTPException(status.HTTP_409_CONFLICT, detail=str(exc))
    if isinstance(exc, catalogo.Proibido):
        return HTTPException(status.HTTP_403_FORBIDDEN, detail=str(exc))
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc))


CASAS = Decimal("0.0001")


def _q(v: Decimal | None) -> Decimal | None:
    """Sempre 4 casas, venha o valor do banco ou recém-alterado na sessão."""
    return None if v is None else Decimal(v).quantize(CASAS)


ERROS = (catalogo.NaoEncontrado, catalogo.Conflito, catalogo.Proibido, catalogo.Invalido)


def _resumo(o: Orcamento) -> dict:
    return {
        "id": o.id,
        "titulo": o.titulo,
        "status": o.status,
        "autor": AutorOut.model_validate(o.autor),
        "quantidade_itens": len(o.itens),
        "criado_em": o.criado_em.isoformat(),
        "atualizado_em": o.atualizado_em.isoformat(),
    }


def _completo(o: Orcamento, ctx: Contexto) -> OrcamentoOut:
    """Monta a resposta escondendo custos de quem não tem `preco:ver`."""
    ve_preco = ctx.pode(catalogo.PRECO)
    itens = []
    for i in o.itens:
        custo = i.custo_unitario if ve_preco else None
        itens.append(
            ItemOut(
                id=i.id,
                material_id=i.material_id,
                descricao=i.descricao,
                unidade=i.unidade,
                quantidade=_q(i.quantidade),
                custo_unitario=_q(custo),
                custo_total=_q(custo * i.quantidade) if custo is not None else None,
                observacao=i.observacao,
                ordem=i.ordem,
            )
        )
    total = None
    if ve_preco and itens and all(i.custo_total is not None for i in itens):
        total = _q(sum((i.custo_total for i in itens), start=Decimal(0)))
    return OrcamentoOut(
        **_resumo(o), descricao=o.descricao, itens=itens, total=total, custos_ocultos=not ve_preco
    )


@router.get("", response_model=list[OrcamentoResumoOut])
def listar(
    ctx: Leitor,
    db: Db,
    status_: Annotated[str | None, Query(alias="status", pattern="^(rascunho|finalizado)$")] = None,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
    deslocamento: Annotated[int, Query(ge=0)] = 0,
):
    """Orçamentos da empresa ativa, do mais recente para o mais antigo (dashboard, M5)."""
    return [_resumo(o) for o in catalogo.listar_orcamentos(db, ctx, status_, limite, deslocamento)]


@router.post("", response_model=OrcamentoOut, status_code=status.HTTP_201_CREATED)
def criar(dados: OrcamentoCriar, ctx: Editor, db: Db):
    """Cria o orçamento com os itens informados pelo usuário (pode vir sem itens)."""
    try:
        return _completo(catalogo.criar_orcamento(db, ctx, dados), ctx)
    except ERROS as exc:
        raise _http(exc) from exc


@router.get("/{orcamento_id}", response_model=OrcamentoOut)
def obter(orcamento_id: uuid.UUID, ctx: Leitor, db: Db):
    try:
        return _completo(catalogo.obter_orcamento(db, ctx, orcamento_id), ctx)
    except ERROS as exc:
        raise _http(exc) from exc


@router.patch("/{orcamento_id}", response_model=OrcamentoOut)
def atualizar(orcamento_id: uuid.UUID, dados: OrcamentoAtualizar, ctx: Editor, db: Db):
    """Título, descrição e status (`rascunho` ↔ `finalizado`)."""
    try:
        return _completo(catalogo.atualizar_orcamento(db, ctx, orcamento_id, dados), ctx)
    except ERROS as exc:
        raise _http(exc) from exc


@router.delete("/{orcamento_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir(orcamento_id: uuid.UUID, ctx: Editor, db: Db) -> Response:
    try:
        catalogo.excluir_orcamento(db, ctx, orcamento_id)
    except ERROS as exc:
        raise _http(exc) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{orcamento_id}/itens",
    response_model=OrcamentoOut,
    status_code=201,
    responses=conflito("orçamento finalizado; volte para rascunho antes de alterar os itens"),
)
def adicionar_item(orcamento_id: uuid.UUID, dados: ItemCriar, ctx: Editor, db: Db):
    try:
        return _completo(catalogo.adicionar_item(db, ctx, orcamento_id, dados), ctx)
    except ERROS as exc:
        raise _http(exc) from exc


@router.patch(
    "/{orcamento_id}/itens/{item_id}",
    response_model=OrcamentoOut,
    responses=conflito("orçamento finalizado; volte para rascunho antes de alterar os itens"),
)
def atualizar_item(
    orcamento_id: uuid.UUID, item_id: uuid.UUID, dados: ItemAtualizar, ctx: Editor, db: Db
):
    try:
        return _completo(catalogo.atualizar_item(db, ctx, orcamento_id, item_id, dados), ctx)
    except ERROS as exc:
        raise _http(exc) from exc


@router.delete(
    "/{orcamento_id}/itens/{item_id}",
    response_model=OrcamentoOut,
    responses=conflito("orçamento finalizado; volte para rascunho antes de alterar os itens"),
)
def excluir_item(orcamento_id: uuid.UUID, item_id: uuid.UUID, ctx: Editor, db: Db):
    try:
        return _completo(catalogo.excluir_item(db, ctx, orcamento_id, item_id), ctx)
    except ERROS as exc:
        raise _http(exc) from exc
