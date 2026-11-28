"""Dependências de autenticação e autorização (docs/migrations, fluxo de login).

- sem token, token inválido, expirado, revogado ou de conta desativada → 401;
- Firebase não configurado na API → 503;
- toda rota protegida cria o usuário no primeiro acesso e registra o login da sessão;
- empresa ativa: parâmetro `empresa_id` da rota ou header `X-Empresa-Id`, sempre conferido
  contra `membro`; nunca do corpo da requisição. Sem vínculo → 403 + log 'acesso_negado'.
"""

import ipaddress
import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Empresa, Grupo, Membro, Usuario
from app.services import acesso, firebase

logger = logging.getLogger(__name__)
_bearer = HTTPBearer(
    auto_error=False,
    scheme_name="FirebaseIdToken",
    bearerFormat="JWT",
    description="ID token do Firebase (`getIdToken()` no front). Cole só o token, sem 'Bearer'.",
)


def _ip_valido(host: str | None) -> str | None:
    """`ip` é `inet` no banco: host que não seja IP (socket, nome) derrubaria a requisição."""
    if not host:
        return None
    try:
        return str(ipaddress.ip_address(host))
    except ValueError:
        return None


def origem_da_requisicao(request: Request) -> acesso.Origem:
    return acesso.Origem(
        ip=_ip_valido(request.client.host if request.client else None),
        user_agent=request.headers.get("user-agent"),
    )


def _nao_autenticado(motivo: str) -> HTTPException:
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED, detail=motivo, headers={"WWW-Authenticate": "Bearer"}
    )


def get_usuario_atual(
    request: Request,
    credenciais: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    db: Annotated[Session, Depends(get_db)],
) -> Usuario:
    if credenciais is None or not credenciais.credentials:
        raise _nao_autenticado("token ausente")
    try:
        claims = firebase.verificar_token(credenciais.credentials)
    except firebase.AutenticacaoNaoConfigurada as exc:
        logger.error("autenticação indisponível: %s", exc)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="autenticação não configurada"
        ) from exc
    except firebase.TokenInvalido as exc:
        logger.info("token rejeitado: %s", exc)
        raise _nao_autenticado("token inválido") from exc
    try:
        return acesso.registrar_acesso(db, claims, origem_da_requisicao(request))
    except acesso.ContaSemEmail as exc:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="conta sem e-mail") from exc


UsuarioAtual = Annotated[Usuario, Depends(get_usuario_atual)]


@dataclass(frozen=True)
class Contexto:
    """Usuário, empresa ativa, grupo e permissões da requisição."""

    usuario: Usuario
    empresa: Empresa
    membro: Membro
    grupo: Grupo
    permissoes: frozenset[str]
    origem: acesso.Origem

    def pode(self, permissao: str) -> bool:
        return permissao in self.permissoes


def _uuid_ou_400(valor: str, campo: str) -> uuid.UUID:
    try:
        return uuid.UUID(valor)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=f"{campo} inválido") from exc


def get_contexto(
    request: Request,
    usuario: UsuarioAtual,
    db: Annotated[Session, Depends(get_db)],
    x_empresa_id: Annotated[
        str | None,
        Header(
            description="UUID da empresa ativa. Opcional se o usuário pertence a uma só empresa.",
            examples=["3f2b8c1e-6a4d-4e1f-9b7a-2c5d8e9f0a1b"],
        ),
    ] = None,
) -> Contexto:
    origem = origem_da_requisicao(request)
    da_rota = request.path_params.get("empresa_id")
    pedido = None
    if da_rota is not None:
        pedido = _uuid_ou_400(str(da_rota), "empresa_id")
    if x_empresa_id:
        do_header = _uuid_ou_400(x_empresa_id, "X-Empresa-Id")
        if pedido is not None and do_header != pedido:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, detail="X-Empresa-Id diverge da empresa da rota"
            )
        pedido = do_header

    lista = acesso.vinculos(db, usuario.id)
    if pedido is None:
        if len(lista) == 1:
            v = lista[0]
        elif not lista:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="usuário sem empresa")
        else:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="informe o X-Empresa-Id")
    else:
        v = next((x for x in lista if x.empresa.id == pedido), None)
        if v is None:
            acesso.registrar_negado(db, usuario, pedido, "sem_vinculo", origem)
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="sem acesso a esta empresa")

    return Contexto(
        usuario=usuario,
        empresa=v.empresa,
        membro=v.membro,
        grupo=v.grupo,
        permissoes=v.permissoes,
        origem=origem,
    )


ContextoAtual = Annotated[Contexto, Depends(get_contexto)]


def exigir_permissao(permissao: str) -> Callable[..., Contexto]:
    """Dependência que exige uma permissão na empresa ativa. Checa a permissão, nunca o grupo."""

    def dependencia(ctx: ContextoAtual, db: Annotated[Session, Depends(get_db)]) -> Contexto:
        if not ctx.pode(permissao):
            acesso.registrar_negado(
                db, ctx.usuario, ctx.empresa.id, f"sem_permissao:{permissao}", ctx.origem
            )
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail=f"exige a permissão {permissao}")
        return ctx

    dependencia.permissao = permissao  # type: ignore[attr-defined]  # lido pela doc OpenAPI
    return dependencia
