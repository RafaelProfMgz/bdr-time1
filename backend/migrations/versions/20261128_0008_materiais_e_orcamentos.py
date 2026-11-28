"""materiais (catálogo de insumos) e orçamentos alimentados pelo usuário

Toda tabela tem empresa_id. O custo do item é restrito à permissão preco:ver (na API).

Revision ID: 0008
Revises: 0007
Create Date: 2026-11-28 12:57:14.070452
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "material",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("descricao", sa.String(length=300), nullable=False),
        sa.Column("descricao_normalizada", sa.String(length=300), nullable=False),
        sa.Column("unidade", sa.String(length=20), nullable=False),
        sa.Column("categoria", sa.String(length=80), nullable=True),
        sa.Column("codigo", sa.String(length=60), nullable=True),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name=op.f("fk_material_empresa_id_empresa")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_material")),
        sa.UniqueConstraint(
            "empresa_id", "descricao_normalizada", "unidade", name="uq_material_chave"
        ),
    )
    op.create_index(op.f("ix_material_empresa_id"), "material", ["empresa_id"], unique=False)
    op.create_table(
        "orcamento",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("titulo", sa.String(length=200), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), server_default="rascunho", nullable=False),
        sa.Column("autor_id", sa.Uuid(), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('rascunho', 'finalizado')", name=op.f("ck_orcamento_status")
        ),
        sa.ForeignKeyConstraint(
            ["autor_id"], ["usuario.id"], name=op.f("fk_orcamento_autor_id_usuario")
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name=op.f("fk_orcamento_empresa_id_empresa")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_orcamento")),
    )
    op.create_index(op.f("ix_orcamento_autor_id"), "orcamento", ["autor_id"], unique=False)
    op.create_index(op.f("ix_orcamento_empresa_id"), "orcamento", ["empresa_id"], unique=False)
    op.create_table(
        "orcamento_item",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("orcamento_id", sa.Uuid(), nullable=False),
        sa.Column("material_id", sa.Uuid(), nullable=True),
        sa.Column("descricao", sa.String(length=300), nullable=False),
        sa.Column("unidade", sa.String(length=20), nullable=False),
        sa.Column("quantidade", sa.Numeric(precision=18, scale=4), nullable=False),
        sa.Column("custo_unitario", sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column("observacao", sa.Text(), nullable=True),
        sa.Column("ordem", sa.Integer(), server_default="0", nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "custo_unitario IS NULL OR custo_unitario >= 0",
            name=op.f("ck_orcamento_item_custo_unitario"),
        ),
        sa.CheckConstraint("quantidade >= 0", name=op.f("ck_orcamento_item_quantidade")),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name=op.f("fk_orcamento_item_empresa_id_empresa")
        ),
        sa.ForeignKeyConstraint(
            ["material_id"], ["material.id"], name=op.f("fk_orcamento_item_material_id_material")
        ),
        sa.ForeignKeyConstraint(
            ["orcamento_id"],
            ["orcamento.id"],
            name=op.f("fk_orcamento_item_orcamento_id_orcamento"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_orcamento_item")),
    )
    op.create_index(
        op.f("ix_orcamento_item_empresa_id"), "orcamento_item", ["empresa_id"], unique=False
    )
    op.create_index(
        op.f("ix_orcamento_item_material_id"), "orcamento_item", ["material_id"], unique=False
    )
    op.create_index(
        op.f("ix_orcamento_item_orcamento_id"), "orcamento_item", ["orcamento_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_orcamento_item_orcamento_id"), table_name="orcamento_item")
    op.drop_index(op.f("ix_orcamento_item_material_id"), table_name="orcamento_item")
    op.drop_index(op.f("ix_orcamento_item_empresa_id"), table_name="orcamento_item")
    op.drop_table("orcamento_item")
    op.drop_index(op.f("ix_orcamento_empresa_id"), table_name="orcamento")
    op.drop_index(op.f("ix_orcamento_autor_id"), table_name="orcamento")
    op.drop_table("orcamento")
    op.drop_index(op.f("ix_material_empresa_id"), table_name="material")
    op.drop_table("material")
