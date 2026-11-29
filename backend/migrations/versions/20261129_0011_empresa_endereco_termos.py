"""Empresa guarda o endereço da sede e o aceite dos termos de uso no cadastro."""

import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

_TEXTO = [
    ("cep", 8),
    ("logradouro", 200),
    ("numero", 20),
    ("complemento", 100),
    ("bairro", 120),
    ("cidade", 120),
    ("uf", 2),
    ("termos_versao", 20),
]


def upgrade() -> None:
    for coluna, tamanho in _TEXTO:
        op.add_column("empresa", sa.Column(coluna, sa.String(tamanho), nullable=True))
    op.add_column(
        "empresa", sa.Column("termos_aceitos_em", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("empresa", sa.Column("termos_aceitos_por", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_empresa_termos_aceitos_por_usuario"),
        "empresa",
        "usuario",
        ["termos_aceitos_por"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_empresa_termos_aceitos_por_usuario"), "empresa", type_="foreignkey")
    op.drop_column("empresa", "termos_aceitos_por")
    op.drop_column("empresa", "termos_aceitos_em")
    for coluna, _ in reversed(_TEXTO):
        op.drop_column("empresa", coluna)
