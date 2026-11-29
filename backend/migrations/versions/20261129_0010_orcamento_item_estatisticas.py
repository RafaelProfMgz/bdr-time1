"""Item de orçamento guarda a estatística do custo e se o orçamentista ajustou o valor."""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orcamento_item", sa.Column("estatistica_custo", sa.String(10), nullable=True))
    op.add_column(
        "orcamento_item",
        sa.Column("ajustado", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_orcamento_item_estatistica_custo_valida"),
        "orcamento_item",
        "estatistica_custo IS NULL OR estatistica_custo IN ('media', 'mediana', 'moda', 'manual')",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_orcamento_item_estatistica_custo_valida"), "orcamento_item", type_="check"
    )
    op.drop_column("orcamento_item", "ajustado")
    op.drop_column("orcamento_item", "estatistica_custo")
