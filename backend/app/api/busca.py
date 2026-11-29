import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import StringConstraints

from app.api.deps import Db, exigir_permissao
from app.schemas.acervo import OrcamentoResumo
from app.schemas.busca import (
    ResultadoBuscaHistorico,
    ResultadoBuscaItens,
    ResultadoBuscaTextos,
    TipoHistorico,
)
from app.services import busca
from app.services.acesso_service import Contexto
from app.services.meili import MeiliErro

router = APIRouter(prefix="/busca", tags=["Busca"])
Consulta = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


@router.get("/itens")
def buscar_itens(
    db: Db,
    ctx: Annotated[Contexto, Depends(exigir_permissao("projeto:ver"))],
    q: Annotated[Consulta, Query(description="Texto para buscar nos itens revisados")],
    obra_id: Annotated[int | None, Query(gt=0, le=2**31 - 1)] = None,
    insumo_id: uuid.UUID | None = None,
    quantidade: Annotated[
        float | None,
        Query(gt=0, le=10**12, description="Quantidade aproximada: a faixa abre até 5 itens"),
    ] = None,
    fornecedor: Annotated[
        str | None,
        Query(min_length=2, max_length=200, description="Nome aproximado do fornecedor"),
    ] = None,
    limite: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, lt=busca.LIMITE_PAGINACAO)] = 0,
) -> ResultadoBuscaItens:
    assert ctx.empresa is not None  # Validada pela dependência de empresa ativa.
    pode_ver_insumo = "insumo:ver" in ctx.permissoes
    if (insumo_id is not None or fornecedor is not None) and not pode_ver_insumo:
        raise HTTPException(403, "Sem permissão para consultar insumos")
    try:
        return busca.buscar_itens(
            db,
            ctx.empresa.id,
            q,
            obra_id=obra_id,
            insumo_id=insumo_id,
            mostrar_insumo=pode_ver_insumo,
            quantidade=quantidade,
            fornecedor=fornecedor,
            limite=limite,
            offset=offset,
        )
    except MeiliErro:
        raise HTTPException(503, "Busca temporariamente indisponível") from None


@router.get("/textos")
def buscar_textos(
    db: Db,
    ctx: Annotated[Contexto, Depends(exigir_permissao("projeto:ver"))],
    q: Annotated[Consulta, Query(description="Texto para buscar no conteúdo dos documentos")],
    obra_id: Annotated[int | None, Query(gt=0, le=2**31 - 1)] = None,
    limite: Annotated[int, Query(ge=1, le=50)] = 10,
    offset: Annotated[int, Query(ge=0, lt=busca.LIMITE_PAGINACAO)] = 0,
) -> ResultadoBuscaTextos:
    """Trechos dos documentos (PDF, DOCX, CSV, TXT...) com a origem: arquivo e página.

    É texto bruto lido do arquivo, sem revisão humana (`revisado: false`): serve para achar e
    conferir o documento, não como valor de referência.
    """
    assert ctx.empresa is not None  # Validada pela dependência de empresa ativa.
    try:
        return busca.buscar_textos(
            db, ctx.empresa.id, q, obra_id=obra_id, limite=limite, offset=offset
        )
    except MeiliErro:
        raise HTTPException(503, "Busca temporariamente indisponível") from None


@router.get("/orcamentos")
def buscar_orcamentos(
    db: Db,
    ctx: Annotated[Contexto, Depends(exigir_permissao("orcamento:ver"))],
    q: Annotated[Consulta, Query(description="Código, título, pedido, item ou obra")],
    limite: Annotated[int, Query(ge=1, le=50)] = 10,
) -> list[OrcamentoResumo]:
    """Orçamentos salvos que casam com a busca, do mais relevante ao menos.

    Um orçamento recém-salvo entra no índice em poucos segundos (indexador em segundo plano).
    """
    assert ctx.empresa is not None  # Validada pela dependência de empresa ativa.
    try:
        return busca.buscar_orcamentos(
            db,
            ctx.empresa.id,
            q,
            pode_ver_precos="preco:ver" in ctx.permissoes,
            limite=limite,
        )
    except MeiliErro:
        raise HTTPException(503, "Busca temporariamente indisponível") from None


@router.get("/historico")
def buscar_historico(
    ctx: Annotated[Contexto, Depends(exigir_permissao("projeto:ver"))],
    q: Annotated[Consulta, Query(description="Texto para buscar no histórico das planilhas")],
    tipo: TipoHistorico | None = None,
    obra_id: Annotated[int | None, Query(gt=0, le=2**31 - 1)] = None,
    incluir_pendentes: Annotated[
        bool,
        Query(description="Inclui o que ainda não foi revisado (exige projeto:importar)"),
    ] = False,
    limite: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, lt=1000)] = 0,
) -> ResultadoBuscaHistorico:
    """Busca rápida (Meilisearch) em todas as planilhas de gestão importadas: propostas, custos
    por centro de custo, quantitativos, orçamentos, preços, indicadores, armazéns e linhas brutas.
    Por padrão só devolve o que passou pela revisão humana."""
    assert ctx.empresa is not None
    if incluir_pendentes and "projeto:importar" not in ctx.permissoes:
        raise HTTPException(403, "Sem permissão para ver dados ainda não revisados")
    try:
        return busca.buscar_historico(
            ctx.empresa.id,
            q,
            tipo=tipo,
            obra_id=obra_id,
            incluir_pendentes=incluir_pendentes,
            limite=limite,
            offset=offset,
        )
    except MeiliErro:
        raise HTTPException(503, "Busca temporariamente indisponível") from None
