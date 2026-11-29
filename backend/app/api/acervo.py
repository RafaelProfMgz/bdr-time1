from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query, Response

from app.api.deps import Db, exigir_permissao
from app.schemas.acervo import (
    ItemEdicao,
    ItemManual,
    ObraDetalhe,
    ObraReferencia,
    ObraReferenciaDetalhe,
    ObraResumo,
    OrcamentoCriado,
    OrcamentoDetalhe,
    OrcamentoEdicao,
    OrcamentoNovo,
    OrcamentosRecentes,
    PropostaComercial,
)
from app.services import acervo
from app.services.acesso_service import Contexto

router = APIRouter(tags=["Acervo"])
PodeVerObras = Annotated[Contexto, Depends(exigir_permissao("obra:ver"))]
PodeVerOrcamentos = Annotated[Contexto, Depends(exigir_permissao("orcamento:ver"))]
PodeEditarOrcamentos = Annotated[Contexto, Depends(exigir_permissao("orcamento:criar"))]


@router.get("/propostas")
def listar_propostas(db: Db, ctx: PodeVerOrcamentos) -> list[PropostaComercial]:
    """Orçamentos da empresa ativa no formato do painel comercial (dashboard)."""
    assert ctx.empresa is not None
    return acervo.listar_propostas(db, ctx.empresa.id)


@router.get("/referencias")
def listar_referencias(db: Db, ctx: PodeVerObras) -> list[ObraReferencia]:
    """Obras do acervo com os campos de projeto revisados (nulo = não identificado)."""
    assert ctx.empresa is not None
    return acervo.listar_referencias(db, ctx.empresa.id)


@router.get("/referencias/{obra_id}")
def detalhar_referencia(
    db: Db,
    ctx: PodeVerObras,
    obra_id: Annotated[int, Path(gt=0, le=2**31 - 1)],
) -> ObraReferenciaDetalhe:
    """Obra de referência com os itens revisados, usada no Planejar e na ficha da obra."""
    assert ctx.empresa is not None
    return acervo.detalhar_referencia(
        db,
        ctx.empresa.id,
        obra_id,
        pode_ver_projetos="projeto:ver" in ctx.permissoes,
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
def listar_orcamentos(
    db: Db,
    ctx: PodeVerOrcamentos,
    limite: Annotated[int, Query(ge=1, le=500, description="Quantos, dos mais recentes")] = 10,
) -> OrcamentosRecentes:
    assert ctx.empresa is not None
    pode_ver_precos = "preco:ver" in ctx.permissoes
    return OrcamentosRecentes(
        orcamentos=acervo.listar_orcamentos(db, ctx.empresa.id, pode_ver_precos, limite),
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


@router.post("/orcamentos", status_code=201)
def criar_orcamento(
    db: Db,
    ctx: Annotated[Contexto, Depends(exigir_permissao("orcamento:criar"))],
    dados: OrcamentoNovo,
) -> OrcamentoCriado:
    """Salva o rascunho montado no Planejar, com itens, origens e obras de referência."""
    assert ctx.empresa is not None
    return acervo.criar_orcamento(
        db,
        ctx.empresa.id,
        ctx.usuario.id,
        dados,
        pode_ver_precos="preco:ver" in ctx.permissoes,
    )


def _ficha(db: Db, ctx: Contexto, orcamento_id: UUID) -> OrcamentoDetalhe:
    assert ctx.empresa is not None
    return acervo.detalhar_orcamento(
        db,
        ctx.empresa.id,
        orcamento_id,
        pode_ver_precos="preco:ver" in ctx.permissoes,
        pode_ver_projetos="projeto:ver" in ctx.permissoes,
    )


@router.patch("/orcamentos/{orcamento_id}")
def editar_orcamento(
    db: Db, ctx: PodeEditarOrcamentos, orcamento_id: UUID, dados: OrcamentoEdicao
) -> OrcamentoDetalhe:
    """Altera título, pedido, observação e situação (rascunho, validado, enviado, aprovado,
    recusado). Sair do rascunho registra quem validou; voltar a ele limpa a validação."""
    assert ctx.empresa is not None
    acervo.editar_orcamento(db, ctx.empresa.id, ctx.usuario.id, orcamento_id, dados)
    return _ficha(db, ctx, orcamento_id)


@router.post("/orcamentos/{orcamento_id}/itens", status_code=201)
def adicionar_item(
    db: Db, ctx: PodeEditarOrcamentos, orcamento_id: UUID, dados: ItemManual
) -> OrcamentoDetalhe:
    """Adiciona um item manual (sem obra de origem) e recalcula o total."""
    assert ctx.empresa is not None
    acervo.adicionar_item(
        db, ctx.empresa.id, orcamento_id, dados, pode_ver_precos="preco:ver" in ctx.permissoes
    )
    return _ficha(db, ctx, orcamento_id)


@router.patch("/orcamentos/{orcamento_id}/itens/{item_id}")
def editar_item(
    db: Db, ctx: PodeEditarOrcamentos, orcamento_id: UUID, item_id: UUID, dados: ItemEdicao
) -> OrcamentoDetalhe:
    """Altera um item; mudar quantidade ou custo marca o item como ajustado e recalcula o total.
    Alterar custo exige `preco:ver`."""
    assert ctx.empresa is not None
    acervo.editar_item(
        db,
        ctx.empresa.id,
        orcamento_id,
        item_id,
        dados,
        pode_ver_precos="preco:ver" in ctx.permissoes,
    )
    return _ficha(db, ctx, orcamento_id)


@router.delete("/orcamentos/{orcamento_id}/itens/{item_id}", status_code=204)
def remover_item(db: Db, ctx: PodeEditarOrcamentos, orcamento_id: UUID, item_id: UUID) -> Response:
    """Remove um item e recalcula o total."""
    assert ctx.empresa is not None
    acervo.remover_item(
        db, ctx.empresa.id, orcamento_id, item_id, pode_ver_precos="preco:ver" in ctx.permissoes
    )
    return Response(status_code=204)
