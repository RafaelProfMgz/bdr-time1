"""Origem dos arquivos importados e código do item na planilha."""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("documento", sa.Column("caminho_relativo", sa.Text()))
    op.add_column("documento", sa.Column("extensao", sa.String(10)))
    op.add_column("documento", sa.Column("tamanho_bytes", sa.BigInteger()))
    op.create_check_constraint(
        "tamanho_positivo", "documento", "tamanho_bytes IS NULL OR tamanho_bytes >= 0"
    )
    op.add_column("item_planilha", sa.Column("codigo", sa.String(40)))


def downgrade() -> None:
    op.drop_column("item_planilha", "codigo")
    op.drop_constraint("ck_documento_tamanho_positivo", "documento", type_="check")
    op.drop_column("documento", "tamanho_bytes")
    op.drop_column("documento", "extensao")
    op.drop_column("documento", "caminho_relativo")
