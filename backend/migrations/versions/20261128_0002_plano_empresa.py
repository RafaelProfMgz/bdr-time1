"""plano e empresa (docs/migrations/0001_plano_empresa.sql)

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID_PK = {"server_default": sa.text("gen_random_uuid()"), "nullable": False}


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    ]


def upgrade() -> None:
    op.create_table(
        "plano",
        sa.Column("id", sa.Uuid(), **UUID_PK),
        sa.Column("codigo", sa.String(40), nullable=False),
        sa.Column("nome", sa.String(80), nullable=False),
        sa.Column("max_usuarios", sa.Integer(), nullable=True),
        sa.Column("max_buscas_mes", sa.Integer(), nullable=True),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name="pk_plano"),
        sa.UniqueConstraint("codigo", name="uq_plano_codigo"),
        sa.CheckConstraint(
            "(max_usuarios IS NULL OR max_usuarios > 0) "
            "AND (max_buscas_mes IS NULL OR max_buscas_mes > 0)",
            name="ck_plano_limites_positivos",
        ),
    )
    op.create_table(
        "empresa",
        sa.Column("id", sa.Uuid(), **UUID_PK),
        sa.Column("nome", sa.String(200), nullable=False),
        sa.Column("cnpj", sa.String(14), nullable=True),
        sa.Column("plano_id", sa.Uuid(), nullable=False),
        sa.Column("ativa", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name="pk_empresa"),
        sa.UniqueConstraint("cnpj", name="uq_empresa_cnpj"),
        sa.ForeignKeyConstraint(["plano_id"], ["plano.id"], name="fk_empresa_plano_id_plano"),
        sa.CheckConstraint("cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'", name="ck_empresa_cnpj_digitos"),
    )
    op.create_index("ix_empresa_plano_id", "empresa", ["plano_id"])


def downgrade() -> None:
    op.drop_index("ix_empresa_plano_id", table_name="empresa")
    op.drop_table("empresa")
    op.drop_table("plano")
