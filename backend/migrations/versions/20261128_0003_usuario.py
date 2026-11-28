"""usuario: vínculo com o Firebase (docs/migrations/0002_usuario.sql)

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "usuario",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("firebase_uid", sa.String(128), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("nome", sa.String(200), nullable=True),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_usuario"),
        sa.UniqueConstraint("firebase_uid", name="uq_usuario_firebase_uid"),
        sa.CheckConstraint("email = lower(email)", name="ck_usuario_email_minusculo"),
    )
    # Sem UNIQUE no e-mail: quem garante unicidade é o Firebase.
    op.create_index("ix_usuario_email", "usuario", ["email"])


def downgrade() -> None:
    op.drop_index("ix_usuario_email", table_name="usuario")
    op.drop_table("usuario")
