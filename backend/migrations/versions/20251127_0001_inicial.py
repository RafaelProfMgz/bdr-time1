"""inicial: obra e documento

Revision ID: 0001
Revises:
Create Date: 2025-11-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

STATUS = ("na_fila", "processando", "concluido", "erro", "superado")


def upgrade() -> None:
    op.create_table(
        "obra",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("nome", sa.String(200), nullable=False),
        sa.Column("tipologia", sa.String(80), nullable=False),
        sa.Column("cidade", sa.String(120), nullable=True),
        sa.Column("uf", sa.String(2), nullable=True),
        sa.Column("ano", sa.Integer(), nullable=True),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_obra"),
    )
    op.create_index("ix_obra_tipologia", "obra", ["tipologia"])

    op.create_table(
        "documento",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("nome_arquivo", sa.String(255), nullable=False),
        sa.Column("disciplina", sa.String(80), nullable=True),
        sa.Column("revisao", sa.String(20), nullable=True),
        sa.Column("data_documento", sa.Date(), nullable=True),
        sa.Column("s3_key", sa.String(512), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("status", sa.Enum(*STATUS, name="status_documento"), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_documento"),
        sa.ForeignKeyConstraint(["obra_id"], ["obra.id"], name="fk_documento_obra_id_obra"),
        sa.UniqueConstraint("s3_key", name="uq_documento_s3_key"),
        sa.UniqueConstraint("sha256", name="uq_documento_sha256"),
    )
    op.create_index("ix_documento_obra_id", "documento", ["obra_id"])


def downgrade() -> None:
    op.drop_index("ix_documento_obra_id", table_name="documento")
    op.drop_table("documento")
    sa.Enum(name="status_documento").drop(op.get_bind(), checkfirst=True)
    op.drop_index("ix_obra_tipologia", table_name="obra")
    op.drop_table("obra")
