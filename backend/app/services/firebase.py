"""Integração com o Firebase Auth (M1 do MoSCoW), isolada para os testes poderem simular.

Nunca registrar o token em log.
"""

import logging
import os
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import firebase_admin
import google.auth.credentials
from firebase_admin import auth, credentials

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class TokenInvalido(Exception):
    """Token ausente, expirado, revogado, de conta desativada ou de outro projeto."""


class AutenticacaoNaoConfigurada(Exception):
    """FIREBASE_PROJECT_ID ausente: a API não consegue validar nenhum token."""


class ContaServicoAusente(Exception):
    """Operação que exige a conta de serviço (GOOGLE_APPLICATION_CREDENTIALS)."""


@dataclass(frozen=True)
class ContaFirebase:
    uid: str
    email: str
    nome: str | None
    criada: bool  # True se a conta acabou de ser criada (sem senha: o convite é o reset)


class _SemCredencial(credentials.Base):
    """Para só validar tokens: basta o project id e as chaves públicas do Google.

    O firebase-admin 7 exige uma credencial ao criar o cliente de Auth, mesmo para validar.
    """

    def get_credential(self) -> google.auth.credentials.Credentials:
        return google.auth.credentials.AnonymousCredentials()


def _tem_conta_servico() -> bool:
    return bool(os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"))


@lru_cache
def _app() -> firebase_admin.App:
    projeto = get_settings().firebase_project_id
    if not projeto:
        raise AutenticacaoNaoConfigurada("FIREBASE_PROJECT_ID não configurado")
    if _tem_conta_servico():
        cred: credentials.Base = credentials.ApplicationDefault()
    else:
        logger.warning(
            "sem conta de serviço do Firebase: tokens revogados ou de contas desativadas "
            "continuam válidos até expirar (até 1 h) e não é possível adicionar membros"
        )
        cred = _SemCredencial()
    return firebase_admin.initialize_app(cred, options={"projectId": projeto}, name="traco")


def verificar_token(token: str) -> dict[str, Any]:
    """Valida o ID token e devolve as claims.

    Com conta de serviço, usa check_revoked=True, que também barra conta desativada.
    """
    app = _app()
    try:
        return auth.verify_id_token(token, app=app, check_revoked=_tem_conta_servico())
    except (
        ValueError,
        auth.InvalidIdTokenError,
        auth.ExpiredIdTokenError,
        auth.RevokedIdTokenError,
        auth.UserDisabledError,
        auth.CertificateFetchError,
    ) as exc:
        raise TokenInvalido(type(exc).__name__) from exc


def buscar_ou_criar_conta(email: str) -> ContaFirebase:
    """Conta do Firebase pelo e-mail; cria sem senha se não existir (convite)."""
    if not _tem_conta_servico():
        raise ContaServicoAusente("adicionar membro exige GOOGLE_APPLICATION_CREDENTIALS")
    app = _app()
    try:
        u = auth.get_user_by_email(email, app=app)
        criada = False
    except auth.UserNotFoundError:
        u = auth.create_user(email=email, app=app)
        criada = True
    return ContaFirebase(
        uid=u.uid, email=(u.email or email).lower(), nome=u.display_name, criada=criada
    )
