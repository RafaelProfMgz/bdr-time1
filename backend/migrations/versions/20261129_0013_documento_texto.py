"""Texto lido dos documentos (`documento_texto`) e metadados/páginas em `documento`."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

from app.core.config import get_settings
from app.db import rls

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

TABELA = "documento_texto"


def upgrade() -> None:
    op.add_column("documento", sa.Column("paginas", sa.Integer(), nullable=True))
    op.add_column("documento", sa.Column("metadados", JSONB(), nullable=True))
    op.create_table(
        TABELA,
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("documento_id", sa.Integer(), nullable=False),
        sa.Column("parte", sa.Integer(), nullable=False),
        sa.Column("pagina", sa.Integer()),
        sa.Column("metodo", sa.String(20), nullable=False),
        sa.Column("texto", sa.Text(), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name="fk_documento_texto_empresa_id_empresa",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"], ["obra.id"], name="fk_documento_texto_obra_id_obra", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["documento_id"], ["documento.id"], name="fk_documento_texto_documento_id_documento",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id", "obra_id"], ["obra.empresa_id", "obra.id"],
            name="fk_documento_texto_obra_id_mesma_empresa",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id", "documento_id"], ["documento.empresa_id", "documento.id"],
            name="fk_documento_texto_documento_id_mesma_empresa",
        ),
        sa.CheckConstraint("parte > 0", name="ck_documento_texto_parte_positiva"),
    )  # fmt: skip
    op.create_index("uq_documento_texto_parte", TABELA, ["documento_id", "parte"], unique=True)
    op.create_index("ix_documento_texto_empresa_obra", TABELA, ["empresa_id", "obra_id"])
    op.execute(
        f"CREATE INDEX ix_documento_texto_busca ON {TABELA} "
        "USING gin (to_tsvector('portuguese'::regconfig, texto))"
    )
    for sql in rls.sql_habilitar_padrao(TABELA):
        op.execute(sql)

    app_user = get_settings().db_app_user
    if app_user:
        conn = op.get_bind()
        existe = conn.execute(
            sa.text("SELECT 1 FROM pg_roles WHERE rolname = :u"), {"u": app_user}
        ).scalar()
        if existe:
            app = conn.execute(sa.text("SELECT quote_ident(:u)"), {"u": app_user}).scalar_one()
            for sql in rls.sql_conceder(TABELA, app):
                op.execute(sql)
            op.execute(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {app}")


def downgrade() -> None:
    op.drop_table(TABELA)
    op.drop_column("documento", "metadados")
    op.drop_column("documento", "paginas")
