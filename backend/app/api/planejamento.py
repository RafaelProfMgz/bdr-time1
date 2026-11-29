from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import Db, exigir_permissao
from app.schemas.planejamento import (
    CampoComparado,
    ChavesDoPedido,
    ObraSemelhante,
    ObrasSemelhantes,
)
from app.services import acervo, busca, semelhanca
from app.services.acesso_service import Contexto
from app.services.meili import MeiliErro

router = APIRouter(prefix="/planejamento", tags=["Planejamento"])
PodeVerObras = Annotated[Contexto, Depends(exigir_permissao("obra:ver"))]


@router.post("/semelhantes")
def obras_semelhantes(db: Db, ctx: PodeVerObras, chaves: ChavesDoPedido) -> ObrasSemelhantes:
    """Obras da mesma tipologia ordenadas por semelhança ao pedido.

    O Meilisearch pré-filtra (empresa + tipologia + faixa em volta das medidas, aberta até
    juntar ao menos 5 obras) e devolve só os ids; os campos revisados vêm
    do Postgres (com RLS) e o scikit-learn ranqueia. Compara só os campos presentes no pedido e
    na obra; campo ausente vai em `ausentes` e não entra na distância.
    """
    assert ctx.empresa is not None
    try:
        ids, fator = busca.ids_de_obras_candidatas(
            ctx.empresa.id,
            chaves.tipologia,
            {c: float(getattr(chaves, c)) for c in busca.CAMPOS_FAIXA if getattr(chaves, c)},
        )
    except MeiliErro:
        raise HTTPException(503, "Busca temporariamente indisponível") from None
    candidatas = acervo.listar_referencias(db, ctx.empresa.id, chaves.tipologia, ids) if ids else []
    ranking = semelhanca.ranquear(
        semelhanca.Chaves(
            **{
                campo: (
                    float(valor)
                    if campo in semelhanca.CAMPOS_NUMERICOS and valor is not None
                    else valor
                )
                for campo, valor in chaves.model_dump().items()
            }
        ),
        candidatas,
    )
    return ObrasSemelhantes(
        semelhantes=[
            ObraSemelhante(
                obra=s.obra,
                similaridade=s.similaridade,
                comparados=[
                    CampoComparado(campo=c.campo, diferenca_pct=c.diferenca_pct)
                    for c in s.comparados
                ],
                ausentes=s.ausentes,
            )
            for s in ranking
        ],
        fator_faixa=fator,
    )
