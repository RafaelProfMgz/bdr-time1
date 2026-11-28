"""log_acesso e log_auditoria (docs/migrations/0004_logs.sql)

Só recebem INSERT. Sem FK para usuario/empresa de propósito: o log sobrevive à exclusão.
Além da spec, log_auditoria aceita 'aprovar' e 'rejeitar' e tem `justificativa`,
usados pela revisão humana (Fase 3).

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _criado_em() -> sa.Column:
    return sa.Column(
        "criado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def upgrade() -> None:
    op.create_table(
        "log_acesso",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("usuario_id", sa.Uuid(), nullable=True),
        sa.Column("empresa_id", sa.Uuid(), nullable=True),
        sa.Column("firebase_uid", sa.String(128), nullable=False),
        sa.Column("evento", sa.String(30), nullable=False),
        sa.Column("metodo", sa.String(30), nullable=True),
        sa.Column("auth_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("motivo", sa.String(255), nullable=True),
        sa.Column("ip", postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.String(512), nullable=True),
        _criado_em(),
        sa.PrimaryKeyConstraint("id", name="pk_log_acesso"),
        sa.CheckConstraint(
            "evento IN ('login', 'troca_empresa', 'acesso_negado')", name="ck_log_acesso_evento"
        ),
        sa.CheckConstraint(
            "metodo IS NULL OR metodo IN ('password', 'google.com', 'microsoft.com')",
            name="ck_log_acesso_metodo",
        ),
        sa.CheckConstraint(
            "evento <> 'login' OR auth_time IS NOT NULL", name="ck_log_acesso_login_tem_auth_time"
        ),
    )
    # Uma linha de 'login' por sessão do Firebase (INSERT ... ON CONFLICT DO NOTHING).
    op.create_index(
        "uq_log_acesso_sessao",
        "log_acesso",
        ["firebase_uid", "auth_time"],
        unique=True,
        postgresql_where=sa.text("evento = 'login'"),
    )
    op.create_index(
        "ix_log_acesso_usuario_id", "log_acesso", ["usuario_id", sa.text("criado_em DESC")]
    )
    op.create_index(
        "ix_log_acesso_empresa_id", "log_acesso", ["empresa_id", sa.text("criado_em DESC")]
    )

    op.create_table(
        "log_auditoria",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=True),
        sa.Column("usuario_id", sa.Uuid(), nullable=True),
        sa.Column("acao", sa.String(30), nullable=False),
        sa.Column("entidade", sa.String(60), nullable=False),
        sa.Column("entidade_id", sa.String(64), nullable=False),
        sa.Column("dados_antes", postgresql.JSONB(), nullable=True),
        sa.Column("dados_depois", postgresql.JSONB(), nullable=True),
        sa.Column("justificativa", sa.Text(), nullable=True),
        sa.Column("ip", postgresql.INET(), nullable=True),
        _criado_em(),
        sa.PrimaryKeyConstraint("id", name="pk_log_auditoria"),
        sa.CheckConstraint(
            "acao IN ('criar', 'alterar', 'excluir', 'aprovar', 'rejeitar')",
            name="ck_log_auditoria_acao",
        ),
    )
    op.create_index(
        "ix_log_auditoria_empresa_id", "log_auditoria", ["empresa_id", sa.text("criado_em DESC")]
    )
    op.create_index("ix_log_auditoria_entidade", "log_auditoria", ["entidade", "entidade_id"])


def downgrade() -> None:
    op.drop_index("ix_log_auditoria_entidade", table_name="log_auditoria")
    op.drop_index("ix_log_auditoria_empresa_id", table_name="log_auditoria")
    op.drop_table("log_auditoria")
    op.drop_index("ix_log_acesso_empresa_id", table_name="log_acesso")
    op.drop_index("ix_log_acesso_usuario_id", table_name="log_acesso")
    op.drop_index("uq_log_acesso_sessao", table_name="log_acesso")
    op.drop_table("log_acesso")
