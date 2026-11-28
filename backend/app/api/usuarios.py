from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import Administrador, UsuarioAtual
from app.db.session import get_db
from app.models import Perfil
from app.schemas.auth import PerfilOut, UsuarioAtualizar, UsuarioCriar, UsuarioOut
from app.services import usuarios as servico

router = APIRouter(tags=["usuarios"])
Db = Annotated[Session, Depends(get_db)]


def _http(exc: servico.ErroDeNegocio) -> HTTPException:
    return HTTPException(exc.status_code, detail=exc.detail)


@router.get("/perfis", response_model=list[PerfilOut])
def listar_perfis(_: UsuarioAtual, db: Db) -> list[Perfil]:
    return list(db.scalars(select(Perfil).order_by(Perfil.id)))


@router.get("/usuarios", response_model=list[UsuarioOut])
def listar_usuarios(admin: Administrador, db: Db):
    return servico.listar(db, admin.empresa_id)


@router.post("/usuarios", response_model=UsuarioOut, status_code=status.HTTP_201_CREATED)
def criar_usuario(dados: UsuarioCriar, admin: Administrador, db: Db):
    try:
        return servico.criar(db, admin, dados)
    except servico.ErroDeNegocio as exc:
        raise _http(exc) from exc


@router.patch("/usuarios/{usuario_id}", response_model=UsuarioOut)
def atualizar_usuario(usuario_id: int, dados: UsuarioAtualizar, admin: Administrador, db: Db):
    try:
        return servico.atualizar(db, admin, usuario_id, dados)
    except servico.ErroDeNegocio as exc:
        raise _http(exc) from exc
