"""Validação do ID token do Firebase. Nenhuma senha, sessão ou token é guardado no Traço."""

import json
import logging
import os
import uuid
from functools import lru_cache
from typing import Any

import firebase_admin
from firebase_admin import auth, credentials, exceptions
from google.auth.credentials import AnonymousCredentials

from app.core.config import get_settings
from app.core.erros import Conflito, ErroDeNegocio, NaoAutenticado, ServicoIndisponivel

logger = logging.getLogger(__name__)


class _SemCredencial(credentials.Base):
    """Validar o ID token só exige as chaves públicas do Google, não uma service account."""

    def get_credential(self) -> AnonymousCredentials:
        return AnonymousCredentials()


TOLERANCIA_RELOGIO_S = 10
PREFIXO_UID_PROVISIONADO = "traco-membro-"


@lru_cache
def _app() -> firebase_admin.App:
    cfg = get_settings()
    if not cfg.firebase_project_id:
        raise RuntimeError("FIREBASE_PROJECT_ID não configurado")
    cred: credentials.Base = _SemCredencial()
    if cfg.firebase_auth_emulator_host:
        # O SDK lê o endereço no ambiente do processo, inclusive quando veio do .env.
        os.environ["FIREBASE_AUTH_EMULATOR_HOST"] = cfg.firebase_auth_emulator_host
    elif cfg.firebase_credentials_json:
        cred = credentials.Certificate(json.loads(cfg.firebase_credentials_json))
    # Sem service account, a validação usa só as chaves públicas do Google (sem checar revogação).
    # Com FIREBASE_AUTH_EMULATOR_HOST definido, o SDK aceita os tokens do emulador local.
    return firebase_admin.initialize_app(
        cred, options={"projectId": cfg.firebase_project_id}, name="traco"
    )


def verificar_token(token: str) -> dict[str, Any]:
    """Devolve as claims do ID token ou lança NaoAutenticado (401)."""
    cfg = get_settings()
    checar = (
        cfg.firebase_check_revoked
        and not cfg.firebase_auth_emulator_host
        and bool(cfg.firebase_credentials_json)
    )
    try:
        # Tolerância de relógio: o front chama a API logo após receber o token e, se o relógio do
        # servidor estiver um pouco atrás do Google, o token ainda "não vale" ("used too early").
        return auth.verify_id_token(
            token, app=_app(), check_revoked=checar, clock_skew_seconds=TOLERANCIA_RELOGIO_S
        )
    except auth.ExpiredIdTokenError as exc:
        raise NaoAutenticado("Sessão expirada") from exc
    except (auth.RevokedIdTokenError, auth.UserDisabledError) as exc:
        raise NaoAutenticado("Sessão encerrada ou conta desativada") from exc
    except (auth.InvalidIdTokenError, ValueError) as exc:
        raise NaoAutenticado("Token inválido") from exc
    except auth.CertificateFetchError as exc:
        # Não é culpa do usuário: sem as chaves do Google não dá para validar nenhum token.
        logger.error("Não foi possível obter as chaves públicas do Firebase")
        raise NaoAutenticado("Não foi possível validar a sessão. Tente novamente.") from exc


def obter_ou_criar_conta(email: str, nome: str | None) -> auth.UserRecord:
    """Vincula uma conta confirmada ou provisiona uma conta sem senha."""
    try:
        app = _app()
        try:
            conta = auth.get_user_by_email(email, app=app)
        except auth.UserNotFoundError:
            try:
                return auth.create_user(
                    uid=f"{PREFIXO_UID_PROVISIONADO}{uuid.uuid4().hex}",
                    email=email,
                    display_name=nome,
                    app=app,
                )
            except auth.EmailAlreadyExistsError:
                conta = auth.get_user_by_email(email, app=app)
    except (exceptions.FirebaseError, RuntimeError) as exc:
        logger.warning("Não foi possível provisionar a conta no Firebase: %s", type(exc).__name__)
        raise ServicoIndisponivel(
            "Não foi possível acessar o serviço de contas. Tente novamente."
        ) from exc
    except ValueError as exc:
        raise ErroDeNegocio("O serviço de contas rejeitou os dados do usuário.") from exc

    if conta.disabled:
        raise Conflito("Esta conta está desativada no serviço de autenticação.")
    # Uma conta criada pelo próprio TRAÇO começa sem senha. O prefixo permite repetir a
    # operação se o vínculo falhar após a criação da conta, sem vincular cadastros não confirmados.
    if not conta.email_verified and not conta.uid.startswith(PREFIXO_UID_PROVISIONADO):
        raise Conflito(
            "A pessoa precisa confirmar o e-mail da conta existente antes de ser adicionada."
        )
    return conta
