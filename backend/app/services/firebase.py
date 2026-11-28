"""Integração com o Firebase Auth (M1 do MoSCoW), isolada para os testes poderem simular.

Nunca registrar o token em log.
"""

import logging
import os
from functools import lru_cache
from typing import Any

import firebase_admin
import google.auth.credentials
from firebase_admin import auth, credentials

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class TokenInvalido(Exception):
    """Token ausente, expirado, revogado ou de outro projeto."""


class _SemCredencial(credentials.Base):
    """Para só validar tokens: basta o project id e as chaves públicas do Google.

    O firebase-admin 7 exige uma credencial ao criar o cliente de Auth, mesmo para validar.
    """

    def get_credential(self) -> google.auth.credentials.Credentials:
        return google.auth.credentials.AnonymousCredentials()


@lru_cache
def _app() -> firebase_admin.App:
    projeto = get_settings().firebase_project_id
    if not projeto:
        raise RuntimeError("FIREBASE_PROJECT_ID não configurado")
    # Com conta de serviço (GOOGLE_APPLICATION_CREDENTIALS) também dá para definir claims;
    # sem ela, a API só valida tokens.
    if os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
        cred: credentials.Base = credentials.ApplicationDefault()
    else:
        cred = _SemCredencial()
    return firebase_admin.initialize_app(cred, options={"projectId": projeto}, name="traco")


def verificar_token(token: str) -> dict[str, Any]:
    """Valida o ID token do Firebase e devolve as claims."""
    try:
        return auth.verify_id_token(token, app=_app())
    except (
        ValueError,
        auth.InvalidIdTokenError,
        auth.ExpiredIdTokenError,
        auth.RevokedIdTokenError,
        auth.CertificateFetchError,
    ) as exc:
        raise TokenInvalido(type(exc).__name__) from exc


def buscar_uid_por_email(email: str) -> str | None:
    try:
        return auth.get_user_by_email(email, app=_app()).uid
    except auth.UserNotFoundError:
        return None


def definir_claims(uid: str, claims: dict[str, Any]) -> None:
    """Grava as custom claims (empresa_id, perfil). Valem no próximo refresh do token."""
    auth.set_custom_user_claims(uid, claims, app=_app())
