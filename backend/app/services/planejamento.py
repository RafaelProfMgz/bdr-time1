"""Obras semelhantes ao pedido: busca livre no Meilisearch + ranking aproximado (scikit-learn)."""

import uuid

from sqlalchemy.orm import Session

from app.schemas.planejamento import (
    CampoComparado,
    ChavesDoPedido,
    ObraSemelhante,
    ObrasSemelhantes,
)
from app.services import acervo, busca, semelhanca


def obras_semelhantes(
    db: Session, empresa_id: uuid.UUID, chaves: ChavesDoPedido
) -> ObrasSemelhantes:
    """Levanta `MeiliErro` se a busca estiver fora do ar."""
    medidas = {c: float(getattr(chaves, c)) for c in busca.CAMPOS_FAIXA if getattr(chaves, c)}
    ids, fator = busca.ids_de_obras_candidatas(empresa_id, chaves.tipologia, medidas)
    candidatas = acervo.listar_referencias(db, empresa_id, None, ids) if ids else []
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
