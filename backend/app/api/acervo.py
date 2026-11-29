from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query

from app.api.deps import Db, exigir_permissao
from app.schemas.acervo import (
    ObraDetalhe,
    ObraResumo,
    OrcamentoDetalhe,
    OrcamentosRecentes,
    PainelAcervo,
)
from app.services import acervo
from app.services.acesso_service import Contexto

router = APIRouter(tags=["Acervo"])
PodeVerObras = Annotated[Contexto, Depends(exigir_permissao("obra:ver"))]
PodeVerOrcamentos = Annotated[Contexto, Depends(exigir_permissao("orcamento:ver"))]


@router.get("/painel")
def painel(
    db: Db,
    ctx: PodeVerObras,
    ano: Annotated[int | None, Query(ge=1900, le=2100)] = None,
) -> PainelAcervo:
    """Indicadores de obras, itens revisados e orçamentos da empresa ativa."""
    assert ctx.empresa is not None
    return acervo.painel(
        db,
        ctx.empresa.id,
        ano,
        pode_ver_orcamentos="orcamento:ver" in ctx.permissoes,
        pode_ver_precos="preco:ver" in ctx.permissoes,
    )


@router.get("/obras")
def listar_obras(db: Db, ctx: PodeVerObras) -> list[ObraResumo]:
    assert ctx.empresa is not None
    return acervo.listar_obras(db, ctx.empresa.id)


@router.get("/obras/{obra_id}")
def detalhar_obra(
    db: Db,
    ctx: PodeVerObras,
    obra_id: Annotated[int, Path(gt=0, le=2**31 - 1)],
    offset: Annotated[int, Query(ge=0, le=2**31 - 1)] = 0,
) -> ObraDetalhe:
    assert ctx.empresa is not None
    return acervo.detalhar_obra(
        db,
        ctx.empresa.id,
        obra_id,
        offset=offset,
        pode_ver_projetos="projeto:ver" in ctx.permissoes,
        pode_ver_precos="preco:ver" in ctx.permissoes,
    )


@router.get("/orcamentos")
def listar_orcamentos(db: Db, ctx: PodeVerOrcamentos) -> OrcamentosRecentes:
    assert ctx.empresa is not None
    pode_ver_precos = "preco:ver" in ctx.permissoes
    return OrcamentosRecentes(
        orcamentos=acervo.listar_orcamentos(db, ctx.empresa.id, pode_ver_precos),
        pode_ver_precos=pode_ver_precos,
    )


@router.get("/orcamentos/{orcamento_id}")
def detalhar_orcamento(db: Db, ctx: PodeVerOrcamentos, orcamento_id: UUID) -> OrcamentoDetalhe:
    assert ctx.empresa is not None
    return acervo.detalhar_orcamento(
        db,
        ctx.empresa.id,
        orcamento_id,
        pode_ver_precos="preco:ver" in ctx.permissoes,
        pode_ver_projetos="projeto:ver" in ctx.permissoes,
    )
