from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import StringConstraints

from app.api.deps import Db, exigir_permissao
from app.schemas.busca import ResultadoBuscaItens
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
    limite: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, lt=busca.LIMITE_PAGINACAO)] = 0,
) -> ResultadoBuscaItens:
    assert ctx.empresa is not None  # Validada pela dependência de empresa ativa.
    try:
        return busca.buscar_itens(
            db, ctx.empresa.id, q, obra_id=obra_id, limite=limite, offset=offset
        )
    except MeiliErro:
        raise HTTPException(503, "Busca temporariamente indisponível") from None
