"""Fixtures compartilhadas.

`banco`: cria um Postgres temporário com todas as migrações e devolve dois engines, o do dono
(ignora o RLS) e o do app (sujeito ao RLS). Pula os testes se não houver Postgres em DB_HOST.
"""

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine

from app.core.config import get_settings

BANCO = "traco_teste_rls"
APP_USER, APP_SENHA = "traco_app_teste", "senha-de-teste"  # noqa: S105


def _admin_params(s) -> dict:
    return {
        "host": s.db_host,
        "port": s.db_port,
        "user": s.db_user,
        "password": s.db_password,
    }


@pytest.fixture(scope="session")
def banco():
    base = get_settings()
    try:
        admin = psycopg.connect(
            dbname="postgres", autocommit=True, connect_timeout=2, **_admin_params(base)
        )
    except psycopg.OperationalError:
        pytest.skip("Postgres indisponível")
    with admin:
        admin.execute(f'DROP DATABASE IF EXISTS "{BANCO}"')
        admin.execute(f'CREATE DATABASE "{BANCO}"')
    mp = pytest.MonkeyPatch()
    mp.setenv("DB_NAME", BANCO)
    mp.setenv("DB_APP_USER", APP_USER)
    mp.setenv("DB_APP_PASSWORD", APP_SENHA)
    get_settings.cache_clear()
    try:
        cfg = Config("alembic.ini")
        command.upgrade(cfg, "head")
        s = get_settings()
        dono = create_engine(s.migration_url)
        app = create_engine(s.database_url)
        yield dono, app
        dono.dispose()
        app.dispose()
    finally:
        mp.undo()
        get_settings.cache_clear()
        with psycopg.connect(dbname="postgres", autocommit=True, **_admin_params(base)) as c:
            c.execute(f'DROP DATABASE IF EXISTS "{BANCO}" WITH (FORCE)')
            c.execute(f'DROP ROLE IF EXISTS "{APP_USER}"')
