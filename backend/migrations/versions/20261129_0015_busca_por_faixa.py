"""Reindexa obras e itens: os índices passaram a ter medidas e quantidade (busca por faixa)."""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Só dado: o indexador reenvia as obras com `indexado_em` nulo no próximo ciclo.
    op.execute("UPDATE obra SET indexado_em = NULL")
    # Itens revisados voltam para a fila do indexador, agora com a quantidade.
    op.execute(
        "INSERT INTO item_busca_pendente (item_id) "
        "SELECT id FROM item_planilha WHERE status IN ('aprovado', 'corrigido')"
    )


def downgrade() -> None:
    pass  # reindexar de novo não desfaz nada
