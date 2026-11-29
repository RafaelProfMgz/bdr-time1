"""Obra ganha o número interno (`codigo`) e a tabela `proposta_obra` guarda as propostas (PTC)."""

import sqlalchemy as sa
from alembic import op

from app.core.config import get_settings
from app.db import rls

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

TABELA = "proposta_obra"
STATUS = "status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')"


def upgrade() -> None:
    op.add_column("obra", sa.Column("codigo", sa.String(30), nullable=True))
    op.create_table(
        TABELA,
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("documento_id", sa.Integer(), nullable=False),
        sa.Column("numero", sa.String(30)),
        sa.Column("revisao", sa.String(20)),
        sa.Column("fase", sa.String(40)),
        sa.Column("titulo", sa.String(255)),
        sa.Column("local", sa.String(255)),
        sa.Column("objeto", sa.Text()),
        sa.Column("resumo", sa.Text()),
        sa.Column("validade", sa.Date()),
        sa.Column("status", sa.String(15), server_default="pendente", nullable=False),
        sa.Column("revisado_por", sa.Uuid()),
        sa.Column("revisado_em", sa.DateTime(timezone=True)),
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
            ["empresa_id"], ["empresa.id"], name="fk_proposta_obra_empresa_id_empresa",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"], ["obra.id"], name="fk_proposta_obra_obra_id_obra", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["documento_id"], ["documento.id"], name="fk_proposta_obra_documento_id_documento",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["revisado_por"], ["usuario.id"], name="fk_proposta_obra_revisado_por_usuario",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id", "obra_id"], ["obra.empresa_id", "obra.id"],
            name="fk_proposta_obra_obra_id_mesma_empresa",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id", "documento_id"], ["documento.empresa_id", "documento.id"],
            name="fk_proposta_obra_documento_id_mesma_empresa",
        ),
        sa.CheckConstraint(STATUS, name="ck_proposta_obra_status_valido"),
    )  # fmt: skip
    op.create_index("uq_proposta_obra_documento", TABELA, ["documento_id"], unique=True)
    op.create_index("ix_proposta_obra_empresa_obra", TABELA, ["empresa_id", "obra_id"])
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
    op.drop_column("obra", "codigo")
