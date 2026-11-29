from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import Db, exigir_permissao
from app.schemas.planejamento import (
    ChavesDoPedido,
    ObrasSemelhantes,
    PerguntaAoAssistente,
    RespostaDoAssistente,
)
from app.services import assistente, ia, planejamento
from app.services.acesso_service import Contexto
from app.services.meili import MeiliErro

router = APIRouter(prefix="/planejamento", tags=["Planejamento"])
PodeVerObras = Annotated[Contexto, Depends(exigir_permissao("obra:ver"))]


@router.post("/semelhantes")
def obras_semelhantes(db: Db, ctx: PodeVerObras, chaves: ChavesDoPedido) -> ObrasSemelhantes:
    """Obras ordenadas por semelhança aproximada ao pedido.

    O Meilisearch faz uma busca livre (tipologia por texto + faixa em volta das medidas, aberta
    até juntar ao menos 5 obras) e devolve só os ids; os campos revisados vêm
    do Postgres (com RLS) e o scikit-learn ranqueia. Compara só os campos presentes no pedido e
    na obra; campo ausente vai em `ausentes` e não entra na distância.
    """
    assert ctx.empresa is not None
    try:
        return planejamento.obras_semelhantes(db, ctx.empresa.id, chaves)
    except MeiliErro:
        raise HTTPException(503, "Busca temporariamente indisponível") from None


@router.post("/assistente")
def perguntar_ao_assistente(
    db: Db, ctx: PodeVerObras, corpo: PerguntaAoAssistente
) -> RespostaDoAssistente:
    """Pedido em texto livre → IA extrai as chaves → busca + ranking → resumo histórico.

    Devolve o pedido original, as chaves, a lista de obras semelhantes (a mesma de
    `/planejamento/semelhantes`) e um resumo dos registros, sem estimativas ou recomendações
    de engenharia.
    """
    assert ctx.empresa is not None
    try:
        return assistente.responder(db, ctx.empresa.id, corpo.pergunta)
    except ia.IaErro:
        raise HTTPException(503, "Assistente temporariamente indisponível") from None
    except MeiliErro:
        raise HTTPException(503, "Busca temporariamente indisponível") from None
