"""Obra e orçamento guardam a última indexação no Meilisearch (`indexado_em`)."""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for tabela in ("obra", "orcamento"):
        op.add_column(tabela, sa.Column("indexado_em", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    for tabela in ("obra", "orcamento"):
        op.drop_column(tabela, "indexado_em")
