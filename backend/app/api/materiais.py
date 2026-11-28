import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.auth import Contexto, exigir_permissao
from app.core.openapi import conflito
from app.db.session import get_db
from app.schemas.catalogo import MaterialAtualizar, MaterialCriar, MaterialOut
from app.services import catalogo

router = APIRouter(prefix="/materiais", tags=["materiais"])

Db = Annotated[Session, Depends(get_db)]
Leitor = Annotated[Contexto, Depends(exigir_permissao("projeto:ver"))]
Editor = Annotated[Contexto, Depends(exigir_permissao("projeto:importar"))]


def _http(exc: Exception) -> HTTPException:
    if isinstance(exc, catalogo.NaoEncontrado):
        return HTTPException(status.HTTP_404_NOT_FOUND, detail="material não encontrado")
    if isinstance(exc, catalogo.Conflito):
        return HTTPException(status.HTTP_409_CONFLICT, detail=str(exc))
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc))


@router.get("", response_model=list[MaterialOut])
def listar(
    ctx: Leitor,
    db: Db,
    q: Annotated[
        str | None, Query(max_length=100, description="Busca na descrição ou código")
    ] = None,
    categoria: str | None = None,
    incluir_inativos: bool = False,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
    deslocamento: Annotated[int, Query(ge=0)] = 0,
):
    """Catálogo de materiais da empresa ativa (header `X-Empresa-Id`)."""
    return catalogo.listar_materiais(db, ctx, q, categoria, incluir_inativos, limite, deslocamento)


@router.post(
    "",
    response_model=MaterialOut,
    status_code=status.HTTP_201_CREATED,
    responses=conflito("já existe material com essa descrição e unidade"),
)
def criar(dados: MaterialCriar, ctx: Editor, db: Db):
    try:
        return catalogo.criar_material(db, ctx, dados)
    except catalogo.Conflito as exc:
        raise _http(exc) from exc


@router.get("/{material_id}", response_model=MaterialOut)
def obter(material_id: uuid.UUID, ctx: Leitor, db: Db):
    try:
        return catalogo.obter_material(db, ctx, material_id)
    except catalogo.NaoEncontrado as exc:
        raise _http(exc) from exc


@router.patch(
    "/{material_id}",
    response_model=MaterialOut,
    responses=conflito("já existe material com essa descrição e unidade"),
)
def atualizar(material_id: uuid.UUID, dados: MaterialAtualizar, ctx: Editor, db: Db):
    try:
        return catalogo.atualizar_material(db, ctx, material_id, dados)
    except (catalogo.NaoEncontrado, catalogo.Conflito, catalogo.Invalido) as exc:
        raise _http(exc) from exc


@router.delete("/{material_id}", status_code=status.HTTP_204_NO_CONTENT)
def desativar(material_id: uuid.UUID, ctx: Editor, db: Db) -> Response:
    """Desativa (não apaga): orçamentos antigos podem apontar para o material."""
    try:
        catalogo.desativar_material(db, ctx, material_id)
    except catalogo.NaoEncontrado as exc:
        raise _http(exc) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
