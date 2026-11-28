"""grupo, permissao, grupo_permissao e membro (docs/migrations/0003_grupo_permissao_membro.sql)

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID_PK = {"server_default": sa.text("gen_random_uuid()"), "nullable": False}


def _criado_em() -> sa.Column:
    return sa.Column(
        "criado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def _atualizado_em() -> sa.Column:
    return sa.Column(
        "atualizado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def upgrade() -> None:
    # empresa_id NULL = grupo padrão do sistema (admin, comercial, engenheiro).
    op.create_table(
        "grupo",
        sa.Column("id", sa.Uuid(), **UUID_PK),
        sa.Column("empresa_id", sa.Uuid(), nullable=True),
        sa.Column("codigo", sa.String(40), nullable=False),
        sa.Column("nome", sa.String(80), nullable=False),
        sa.Column("descricao", sa.String(255), nullable=True),
        _criado_em(),
        _atualizado_em(),
        sa.PrimaryKeyConstraint("id", name="pk_grupo"),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name="fk_grupo_empresa_id_empresa", ondelete="CASCADE"
        ),
        # NULLS NOT DISTINCT (Postgres 15+): impede dois grupos de sistema com o mesmo código.
        sa.UniqueConstraint(
            "empresa_id", "codigo", name="uq_grupo_empresa_id", postgresql_nulls_not_distinct=True
        ),
    )
    op.create_table(
        "permissao",
        sa.Column("id", sa.Uuid(), **UUID_PK),
        sa.Column("codigo", sa.String(80), nullable=False),
        sa.Column("descricao", sa.String(255), nullable=True),
        _criado_em(),
        sa.PrimaryKeyConstraint("id", name="pk_permissao"),
        sa.UniqueConstraint("codigo", name="uq_permissao_codigo"),
        sa.CheckConstraint("codigo ~ '^[a-z_]+:[a-z_]+$'", name="ck_permissao_formato"),
    )
    op.create_table(
        "grupo_permissao",
        sa.Column("grupo_id", sa.Uuid(), nullable=False),
        sa.Column("permissao_id", sa.Uuid(), nullable=False),
        sa.PrimaryKeyConstraint("grupo_id", "permissao_id", name="pk_grupo_permissao"),
        sa.ForeignKeyConstraint(
            ["grupo_id"], ["grupo.id"], name="fk_grupo_permissao_grupo_id_grupo", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["permissao_id"],
            ["permissao.id"],
            name="fk_grupo_permissao_permissao_id_permissao",
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_grupo_permissao_permissao_id", "grupo_permissao", ["permissao_id"])
    op.create_table(
        "membro",
        sa.Column("id", sa.Uuid(), **UUID_PK),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("usuario_id", sa.Uuid(), nullable=False),
        sa.Column("grupo_id", sa.Uuid(), nullable=False),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        _criado_em(),
        _atualizado_em(),
        sa.PrimaryKeyConstraint("id", name="pk_membro"),
        sa.UniqueConstraint("empresa_id", "usuario_id", name="uq_membro_empresa_id"),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name="fk_membro_empresa_id_empresa", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"], ["usuario.id"], name="fk_membro_usuario_id_usuario", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["grupo_id"], ["grupo.id"], name="fk_membro_grupo_id_grupo"),
    )
    op.create_index("ix_membro_usuario_id", "membro", ["usuario_id"])
    op.create_index("ix_membro_grupo_id", "membro", ["grupo_id"])


def downgrade() -> None:
    op.drop_index("ix_membro_grupo_id", table_name="membro")
    op.drop_index("ix_membro_usuario_id", table_name="membro")
    op.drop_table("membro")
    op.drop_index("ix_grupo_permissao_permissao_id", table_name="grupo_permissao")
    op.drop_table("grupo_permissao")
    op.drop_table("permissao")
    op.drop_table("grupo")
