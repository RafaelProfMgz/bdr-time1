"""isolamento por empresa no banco (Row Level Security) e usuário do app

Cada empresa só lê e grava as próprias linhas. Ver app/db/rls.py e app/db/tenant.py.
O usuário do app (DB_APP_USER) é criado aqui, sem superuser nem dono das tabelas, para o RLS valer.
As migrações continuam rodando como dono (DB_USER), que ignora o RLS.

Revision ID: 0004
Revises: 0003
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.core.config import get_settings
from app.db import rls

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Cópia fixa: esta migração não muda se rls.PADRAO crescer depois.
PADRAO = (
    "cargo", "cliente", "fornecedor", "funcionario", "obra", "obra_funcionario", "documento",
    "item_planilha", "campo_extraido", "insumo", "insumo_fornecedor", "deposito", "estoque_saldo",
    "estoque_movimento", "orcamento", "orcamento_item", "orcamento_referencia",
    "orcamento_item_origem",
)  # fmt: skip
ESPECIAIS = ("empresa", "usuario", "membro", "grupo", "log_acesso", "log_auditoria")

POLITICAS_ESPECIAIS = [
    # --- empresa: vê a ativa e as de que é membro; cria a que acabou de definir como ativa ---
    "ALTER TABLE empresa ENABLE ROW LEVEL SECURITY",
    "CREATE POLICY ler ON empresa FOR SELECT USING (id = app_empresa_id() OR EXISTS ("
    "SELECT 1 FROM membro m WHERE m.empresa_id = empresa.id "
    "AND m.usuario_id = app_usuario_id() AND m.ativo))",
    "CREATE POLICY criar ON empresa FOR INSERT WITH CHECK (id = app_empresa_id())",
    "CREATE POLICY editar ON empresa FOR UPDATE USING (id = app_empresa_id()) "
    "WITH CHECK (id = app_empresa_id())",
    # --- membro: vê os da empresa ativa e os próprios (para listar as empresas do usuário) ---
    "ALTER TABLE membro ENABLE ROW LEVEL SECURITY",
    "CREATE POLICY ler ON membro FOR SELECT "
    "USING (empresa_id = app_empresa_id() OR usuario_id = app_usuario_id())",
    "CREATE POLICY criar ON membro FOR INSERT WITH CHECK (empresa_id = app_empresa_id())",
    "CREATE POLICY editar ON membro FOR UPDATE USING (empresa_id = app_empresa_id()) "
    "WITH CHECK (empresa_id = app_empresa_id())",
    "CREATE POLICY excluir ON membro FOR DELETE USING (empresa_id = app_empresa_id())",
    # --- usuario: a própria conta (pelo uid do Firebase) e quem é membro da empresa ativa ---
    "ALTER TABLE usuario ENABLE ROW LEVEL SECURITY",
    "CREATE POLICY ler ON usuario FOR SELECT USING (id = app_usuario_id() "
    "OR firebase_uid = app_firebase_uid() OR EXISTS (SELECT 1 FROM membro m "
    "WHERE m.usuario_id = usuario.id AND m.empresa_id = app_empresa_id()))",
    "CREATE POLICY criar ON usuario FOR INSERT WITH CHECK (firebase_uid = app_firebase_uid())",
    "CREATE POLICY editar ON usuario FOR UPDATE "
    "USING (id = app_usuario_id() OR firebase_uid = app_firebase_uid()) "
    "WITH CHECK (id = app_usuario_id() OR firebase_uid = app_firebase_uid())",
    # --- grupo: os do sistema (empresa_id nulo) são de todos; os personalizados, só da empresa ---
    "ALTER TABLE grupo ENABLE ROW LEVEL SECURITY",
    "CREATE POLICY ler ON grupo FOR SELECT "
    "USING (empresa_id IS NULL OR empresa_id = app_empresa_id())",
    "CREATE POLICY criar ON grupo FOR INSERT WITH CHECK (empresa_id = app_empresa_id())",
    "CREATE POLICY editar ON grupo FOR UPDATE USING (empresa_id = app_empresa_id()) "
    "WITH CHECK (empresa_id = app_empresa_id())",
    "CREATE POLICY excluir ON grupo FOR DELETE USING (empresa_id = app_empresa_id())",
    # --- logs: qualquer um insere (o login acontece antes de haver empresa ativa);
    #     lê os da empresa ativa e os próprios ---
    "ALTER TABLE log_acesso ENABLE ROW LEVEL SECURITY",
    "CREATE POLICY ler ON log_acesso FOR SELECT USING (empresa_id = app_empresa_id() "
    "OR usuario_id = app_usuario_id() OR firebase_uid = app_firebase_uid())",
    "CREATE POLICY criar ON log_acesso FOR INSERT WITH CHECK (true)",
    "ALTER TABLE log_auditoria ENABLE ROW LEVEL SECURITY",
    "CREATE POLICY ler ON log_auditoria FOR SELECT "
    "USING (empresa_id = app_empresa_id() OR usuario_id = app_usuario_id())",
    "CREATE POLICY criar ON log_auditoria FOR INSERT WITH CHECK (true)",
]

# Tabelas em que o app não altera dados (só o dono, via migração) ou não apaga.
SEM_DELETE = ("empresa", "usuario")


def _executar(sqls: list[str]) -> None:
    for sql in sqls:
        op.execute(sa.text(sql))


def _criar_usuario_do_app(usuario: str, senha: str) -> None:
    """Cria (ou atualiza a senha de) o usuário do app. Quoting feito pelo próprio Postgres."""
    conn = op.get_bind()
    existe = conn.execute(sa.text("SELECT 1 FROM pg_roles WHERE rolname = :u"), {"u": usuario})
    modelo = (
        "ALTER ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L"
        if existe.scalar()
        else "CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD %L"
    )
    comando = conn.execute(
        sa.text("SELECT format(:m, CAST(:u AS text), CAST(:s AS text))"),
        {"m": modelo, "u": usuario, "s": senha},
    ).scalar_one()
    conn.exec_driver_sql(comando)


def upgrade() -> None:
    _executar(rls.sql_funcoes())
    for tabela in PADRAO:
        _executar(rls.sql_habilitar_padrao(tabela))
    _executar(POLITICAS_ESPECIAIS)

    cfg = get_settings()
    if not cfg.db_app_user:
        return  # sem usuário do app configurado, o RLS fica pronto mas só vale para quem não é dono
    _criar_usuario_do_app(cfg.db_app_user, cfg.db_app_password)

    conn = op.get_bind()
    app = conn.execute(sa.text("SELECT quote_ident(:u)"), {"u": cfg.db_app_user}).scalar_one()
    _executar([f"GRANT USAGE ON SCHEMA public TO {app}"])
    tabelas = (
        conn.execute(
            sa.text(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                "AND tablename <> 'alembic_version'"
            )
        )
        .scalars()
        .all()
    )
    for tabela in tabelas:
        _executar(rls.sql_conceder(tabela, app))
    for tabela in SEM_DELETE:
        _executar([f"REVOKE DELETE ON {tabela} FROM {app}"])
    _executar([f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {app}"])


def downgrade() -> None:
    conn = op.get_bind()
    cfg = get_settings()
    if cfg.db_app_user:
        app = conn.execute(sa.text("SELECT quote_ident(:u)"), {"u": cfg.db_app_user}).scalar_one()
        if conn.execute(
            sa.text("SELECT 1 FROM pg_roles WHERE rolname = :u"), {"u": cfg.db_app_user}
        ).scalar():
            _executar(
                [
                    f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {app}",
                    f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {app}",
                    f"REVOKE USAGE ON SCHEMA public FROM {app}",
                ]
            )
    for tabela in (*PADRAO, *ESPECIAIS):
        _executar(
            [
                f"DROP POLICY IF EXISTS {p} ON {tabela}"
                for p in ("isolamento_empresa", "ler", "criar", "editar", "excluir")
            ]
        )
        _executar([f"ALTER TABLE {tabela} DISABLE ROW LEVEL SECURITY"])
    for funcao in ("app_empresa_id", "app_usuario_id", "app_firebase_uid"):
        _executar([f"DROP FUNCTION IF EXISTS {funcao}()"])
