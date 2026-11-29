from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import Db, exigir_permissao
from app.schemas.planejamento import (
    CampoComparado,
    ChavesDoPedido,
    ObraSemelhante,
    ObrasSemelhantes,
)
from app.services import acervo, semelhanca
from app.services.acesso_service import Contexto

router = APIRouter(prefix="/planejamento", tags=["Planejamento"])
PodeVerObras = Annotated[Contexto, Depends(exigir_permissao("obra:ver"))]


@router.post("/semelhantes")
def obras_semelhantes(db: Db, ctx: PodeVerObras, chaves: ChavesDoPedido) -> ObrasSemelhantes:
    """Obras da mesma tipologia ordenadas por semelhança ao pedido (scikit-learn).

    Compara só os campos revisados presentes no pedido e na obra; campo ausente vai em
    `ausentes` e não entra na distância.
    """
    assert ctx.empresa is not None
    candidatas = acervo.listar_referencias(db, ctx.empresa.id, chaves.tipologia)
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
        ]
    )
