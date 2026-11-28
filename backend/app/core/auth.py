"""Dependências de autenticação: Firebase Auth + usuário cadastrado no Traço (M1 e M2).

Regras:
- sem token ou token inválido → 401;
- token sem a custom claim `empresa_id` → 403;
- usuário não cadastrado, inativo ou de outra empresa → 403.
A empresa sempre vem do token; o front nunca a envia.
"""

import logging
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.db.session import get_db
from app.models import CodigoPerfil, Usuario
from app.services import firebase

logger = logging.getLogger(__name__)
_bearer = HTTPBearer(auto_error=False)


def _nao_autenticado(motivo: str) -> HTTPException:
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED, detail=motivo, headers={"WWW-Authenticate": "Bearer"}
    )


def get_usuario_atual(
    credenciais: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    db: Annotated[Session, Depends(get_db)],
) -> Usuario:
    if credenciais is None or not credenciais.credentials:
        raise _nao_autenticado("token ausente")
    try:
        claims = firebase.verificar_token(credenciais.credentials)
    except firebase.TokenInvalido as exc:
        logger.info("token rejeitado: %s", exc)
        raise _nao_autenticado("token inválido") from exc

    empresa_id = claims.get("empresa_id")
    if not isinstance(empresa_id, int):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="usuário sem empresa vinculada")

    usuario = db.scalar(
        select(Usuario)
        .options(joinedload(Usuario.perfil), joinedload(Usuario.empresa))
        .where(Usuario.firebase_uid == claims["uid"])
    )
    if usuario is None or not usuario.ativo:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="usuário não cadastrado ou inativo")
    if usuario.empresa_id != empresa_id or not usuario.empresa.ativa:
        logger.warning("empresa do token diverge do cadastro (usuario_id=%s)", usuario.id)
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="empresa inválida para o usuário")
    return usuario


UsuarioAtual = Annotated[Usuario, Depends(get_usuario_atual)]


def exigir_administrador(usuario: UsuarioAtual) -> Usuario:
    if usuario.perfil.codigo != CodigoPerfil.ADMINISTRADOR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="exige perfil administrador")
    return usuario


Administrador = Annotated[Usuario, Depends(exigir_administrador)]
