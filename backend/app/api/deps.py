"""Dependências de autenticação e autorização usadas por todas as rotas protegidas.

- `UsuarioLogado`: token válido do Firebase. Cria o usuário no primeiro acesso e registra o login.
- `EmpresaAtiva`: além disso, exige vínculo ativo com a empresa (header `X-Empresa-Id`, opcional
  quando o usuário só tem uma) e fixa a empresa no banco para o RLS.
- `exigir_permissao("recurso:acao")`: checa a permissão, nunca o nome do grupo.
"""

import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Header, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.erros import ErroDeNegocio, NaoAutenticado, SemPermissao
from app.db.session import get_db
from app.db.tenant import fixar_contexto
from app.services import acesso_service, firebase
from app.services.acesso_service import Contexto

_bearer = HTTPBearer(
    auto_error=False,
    scheme_name="FirebaseIdToken",
    bearerFormat="JWT",
    description="ID token do Firebase (`getIdToken()` no front). Cole só o token, sem 'Bearer'.",
)

Db = Annotated[Session, Depends(get_db)]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def usuario_logado(
    request: Request,
    db: Db,
    cred: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Contexto:
    if cred is None:
        raise NaoAutenticado()
    claims = firebase.verificar_token(cred.credentials)
    usuario = acesso_service.sincronizar_usuario(db, claims)
    acesso_service.registrar_login(
        db, usuario, claims, _ip(request), request.headers.get("user-agent")
    )
    db.commit()
    return Contexto(
        usuario=usuario,
        firebase_uid=claims["uid"],
        empresas=acesso_service.empresas_do_usuario(db, usuario.id),
    )


UsuarioLogado = Annotated[Contexto, Depends(usuario_logado)]


def empresa_ativa(
    request: Request,
    db: Db,
    ctx: UsuarioLogado,
    x_empresa_id: Annotated[
        uuid.UUID | None,
        Header(description="Empresa ativa. Opcional se o usuário pertence a uma só empresa."),
    ] = None,
) -> Contexto:
    if x_empresa_id is None:
        if not ctx.empresas:
            raise SemPermissao("Você ainda não participa de nenhuma empresa")
        if len(ctx.empresas) > 1:
            raise ErroDeNegocio("Informe a empresa no header X-Empresa-Id")
        escolhida = ctx.empresas[0]
    else:
        escolhida = next((e for e in ctx.empresas if e.id == x_empresa_id), None)
        if escolhida is None:
            acesso_service.registrar_acesso_negado(
                db, ctx, "sem_vinculo", x_empresa_id, _ip(request)
            )
            raise SemPermissao("Você não tem acesso a esta empresa")
    ctx.empresa = escolhida
    fixar_contexto(
        db, empresa_id=escolhida.id, usuario_id=ctx.usuario.id, firebase_uid=ctx.firebase_uid
    )
    return ctx


EmpresaAtiva = Annotated[Contexto, Depends(empresa_ativa)]


def exigir_permissao(codigo: str) -> Callable[..., Contexto]:
    def _checar(request: Request, db: Db, ctx: EmpresaAtiva) -> Contexto:
        if codigo not in ctx.permissoes:
            empresa_id = ctx.empresa.id if ctx.empresa else None
            acesso_service.registrar_acesso_negado(
                db, ctx, f"sem_permissao:{codigo}", empresa_id, _ip(request)
            )
            raise SemPermissao()
        return ctx

    _checar.permissao = codigo  # type: ignore[attr-defined]  # lido pela documentação OpenAPI
    return _checar
