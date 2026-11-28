"""Isolamento por empresa no Postgres de verdade. Pula se não houver Postgres acessível.

Cria um banco temporário, roda as migrações e conecta como o usuário do app (sujeito ao RLS).
"""

import uuid

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.tenant import fixar_contexto

BANCO = "traco_teste_rls"
APP_USER, APP_SENHA = "traco_app_teste", "senha-de-teste"  # noqa: S105


def _admin_params(s) -> dict:
    return {
        "host": s.db_host,
        "port": s.db_port,
        "user": s.db_user,
        "password": s.db_password,
    }


@pytest.fixture(scope="module")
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


@pytest.fixture(scope="module")
def empresas(banco):
    dono, _ = banco
    a, b = uuid.uuid4(), uuid.uuid4()
    with dono.begin() as c:
        plano = c.execute(text("SELECT id FROM plano WHERE codigo = 'free'")).scalar_one()
        for emp, nome in ((a, "A"), (b, "B")):
            c.execute(
                text("INSERT INTO empresa (id, nome, plano_id) VALUES (:i, :n, :p)"),
                {"i": emp, "n": nome, "p": plano},
            )
    return a, b


def _sessao(app, empresa):
    db = Session(app)
    fixar_contexto(db, empresa_id=empresa)
    return db


def test_usuario_do_app_nao_ignora_rls(banco):
    _, app = banco
    with app.connect() as c:
        linha = c.execute(
            text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
        ).one()
    assert tuple(linha) == (False, False)


def test_sem_contexto_nao_ve_nem_grava(banco, empresas):
    _, app = banco
    a, _b = empresas
    with Session(app) as db:
        assert db.execute(text("SELECT count(*) FROM cliente")).scalar_one() == 0
        with pytest.raises(DBAPIError):
            db.execute(text("INSERT INTO cliente (empresa_id, nome) VALUES (:e, 'x')"), {"e": a})


def test_empresa_so_ve_os_proprios_dados(banco, empresas):
    _, app = banco
    a, b = empresas
    with _sessao(app, a) as db:
        db.execute(text("INSERT INTO cliente (empresa_id, nome) VALUES (:e, 'da A')"), {"e": a})
        db.commit()
        # o contexto sobrevive ao commit (nova transação)
        assert db.execute(text("SELECT count(*) FROM cliente")).scalar_one() == 1
    with _sessao(app, b) as db:
        assert db.execute(text("SELECT count(*) FROM cliente")).scalar_one() == 0
        assert db.execute(text("SELECT count(*) FROM empresa")).scalar_one() == 1


def test_nao_grava_em_outra_empresa(banco, empresas):
    _, app = banco
    a, b = empresas
    with _sessao(app, b) as db, pytest.raises(DBAPIError):
        db.execute(text("INSERT INTO cliente (empresa_id, nome) VALUES (:e, 'invasor')"), {"e": a})


def test_nao_altera_nem_apaga_de_outra_empresa(banco, empresas):
    _, app = banco
    _a, b = empresas
    with _sessao(app, b) as db:
        alterou = db.execute(text("UPDATE cliente SET nome = 'x'")).rowcount
        apagou = db.execute(text("DELETE FROM cliente")).rowcount
    assert (alterou, apagou) == (0, 0)


def test_nao_move_linha_para_outra_empresa(banco, empresas):
    _, app = banco
    a, b = empresas
    with _sessao(app, a) as db, pytest.raises(DBAPIError):
        db.execute(text("UPDATE cliente SET empresa_id = :b"), {"b": b})


def test_grupos_do_sistema_sao_de_todos(banco, empresas):
    _, app = banco
    _a, b = empresas
    with _sessao(app, b) as db:
        assert db.execute(text("SELECT count(*) FROM grupo")).scalar_one() == 3
        assert db.execute(text("SELECT count(*) FROM permissao")).scalar_one() == 22


def test_dados_globais_sao_somente_leitura(banco, empresas):
    _, app = banco
    _a, b = empresas
    with _sessao(app, b) as db, pytest.raises(DBAPIError):
        db.execute(text("UPDATE plano SET nome = 'hack'"))


def test_login_acha_o_usuario_pelo_firebase_uid_e_lista_suas_empresas(banco, empresas):
    dono, app = banco
    a, b = empresas
    u, outro = uuid.uuid4(), uuid.uuid4()
    with dono.begin() as c:
        grupo = c.execute(text("SELECT id FROM grupo WHERE codigo = 'admin'")).scalar_one()
        for i, uid in ((u, "uid-ana"), (outro, "uid-beto")):
            c.execute(
                text("INSERT INTO usuario (id, firebase_uid, email) VALUES (:i, :f, :e)"),
                {"i": i, "f": uid, "e": f"{uid}@x.com"},
            )
        for emp, usuario in ((a, u), (b, u), (b, outro)):
            c.execute(
                text("INSERT INTO membro (empresa_id, usuario_id, grupo_id) VALUES (:e, :u, :g)"),
                {"e": emp, "u": usuario, "g": grupo},
            )
    # 1) antes de saber a empresa: só o uid do Firebase
    with Session(app) as db:
        fixar_contexto(db, firebase_uid="uid-ana")
        assert db.execute(text("SELECT id FROM usuario")).scalar_one() == u
        assert db.execute(text("SELECT count(*) FROM membro")).scalar_one() == 0
    # 2) com o usuário conhecido: vê as próprias empresas e só elas
    with Session(app) as db:
        fixar_contexto(db, usuario_id=u, firebase_uid="uid-ana")
        assert db.execute(text("SELECT count(*) FROM membro")).scalar_one() == 2
        assert db.execute(text("SELECT count(*) FROM empresa")).scalar_one() == 2
    # 3) com a empresa B ativa, vê os colegas dela, mas não os de A
    with Session(app) as db:
        fixar_contexto(db, empresa_id=b, usuario_id=u)
        assert db.execute(text("SELECT count(*) FROM usuario")).scalar_one() == 2
    with Session(app) as db:
        fixar_contexto(db, empresa_id=a, usuario_id=u)
        assert db.execute(text("SELECT count(*) FROM usuario")).scalar_one() == 1


def test_nao_cria_usuario_com_uid_alheio(banco, empresas):
    _, app = banco
    with Session(app) as db:
        fixar_contexto(db, firebase_uid="uid-ana")
        with pytest.raises(DBAPIError):
            db.execute(
                text("INSERT INTO usuario (firebase_uid, email) VALUES ('uid-outro', 'o@x.com')")
            )


def test_logs_so_inserem_e_cada_empresa_le_os_seus(banco, empresas):
    _, app = banco
    a, b = empresas
    with _sessao(app, a) as db:
        db.execute(
            text(
                "INSERT INTO log_auditoria (empresa_id, acao, entidade, entidade_id) "
                "VALUES (:e, 'criar', 'cliente', '1')"
            ),
            {"e": a},
        )
        db.commit()
        assert db.execute(text("SELECT count(*) FROM log_auditoria")).scalar_one() == 1
        with pytest.raises(DBAPIError):
            db.execute(text("UPDATE log_auditoria SET acao = 'excluir'"))
    with _sessao(app, b) as db:
        assert db.execute(text("SELECT count(*) FROM log_auditoria")).scalar_one() == 0
    with _sessao(app, a) as db, pytest.raises(DBAPIError):
        db.execute(text("DELETE FROM log_auditoria"))


def test_app_nao_le_a_tabela_de_versao_das_migracoes(banco):
    _, app = banco
    with Session(app) as db, pytest.raises(DBAPIError):
        db.execute(text("SELECT * FROM alembic_version"))


def test_url_do_app_usa_o_usuario_do_app(banco):
    s = get_settings()
    assert isinstance(s.database_url, URL)
    assert s.database_url.username == APP_USER
    assert s.migration_url.username == s.db_user


def test_fk_recusa_registro_de_outra_empresa(banco, empresas):
    dono, _ = banco
    a, b = empresas
    with dono.begin() as c:
        cliente_b = c.execute(
            text("INSERT INTO cliente (empresa_id, nome) VALUES (:e, 'cliente B') RETURNING id"),
            {"e": b},
        ).scalar_one()
    # mesmo como dono (que ignora o RLS), a FK composta barra a referência cruzada
    with pytest.raises(DBAPIError), dono.begin() as c:
        c.execute(
            text(
                "INSERT INTO obra (empresa_id, cliente_id, nome, tipologia) "
                "VALUES (:a, :c, 'x', 'y')"
            ),
            {"a": a, "c": cliente_b},
        )


def test_fk_composta_mantem_set_null_ao_excluir(banco, empresas):
    dono, _ = banco
    a, _b = empresas
    with dono.begin() as c:
        cliente = c.execute(
            text("INSERT INTO cliente (empresa_id, nome) VALUES (:e, 'temp') RETURNING id"),
            {"e": a},
        ).scalar_one()
        obra = c.execute(
            text(
                "INSERT INTO obra (empresa_id, cliente_id, nome, tipologia) "
                "VALUES (:a, :c, 'obra', 'galpao') RETURNING id"
            ),
            {"a": a, "c": cliente},
        ).scalar_one()
        c.execute(text("DELETE FROM cliente WHERE id = :c"), {"c": cliente})
        restante = c.execute(text("SELECT cliente_id FROM obra WHERE id = :o"), {"o": obra})
        assert restante.scalar_one() is None
