"""domínio da etapa 1.5, multiempresa: campos extraídos, itens de planilha e indicadores

Toda tabela de domínio recebe empresa_id (UUID). obra e documento ganham empresa_id;
obra ganha cliente (campo restrito, etapa 1.7).

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    ]


def _empresa_id(tabela: str) -> list:
    return [
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name=f"fk_{tabela}_empresa_id_empresa"
        ),
    ]


def _revisao(tabela: str, enum: sa.Enum) -> list:
    return [
        sa.Column("status", enum, nullable=False),
        sa.Column("revisado_por_id", sa.Uuid(), nullable=True),
        sa.Column("revisado_em", sa.DateTime(timezone=True), nullable=True),
        sa.Column("justificativa", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["revisado_por_id"], ["usuario.id"], name=f"fk_{tabela}_revisado_por_id_usuario"
        ),
    ]


def _exige_tabela_vazia(tabela: str) -> None:
    """obra e documento ganham empresa_id NOT NULL; linhas antigas não teriam empresa."""
    if op.get_context().as_sql:
        return
    consulta = sa.select(sa.exists().select_from(sa.table(tabela)))
    if op.get_bind().execute(consulta).scalar():
        raise RuntimeError(
            f"A tabela {tabela} já tem linhas: atribua uma empresa a elas antes desta migração."
        )


def upgrade() -> None:
    op.create_table(
        "indicador",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("nome", sa.String(80), nullable=False),
        sa.Column("valor", sa.Numeric(18, 6), nullable=False),
        sa.Column("unidade", sa.String(40), nullable=False),
        sa.Column("formula", sa.Text(), nullable=False),
        *_empresa_id("indicador"),
        *_timestamps(),
        sa.ForeignKeyConstraint(["obra_id"], ["obra.id"], name="fk_indicador_obra_id_obra"),
        sa.PrimaryKeyConstraint("id", name="pk_indicador"),
        sa.UniqueConstraint("obra_id", "nome", name="uq_indicador_obra_nome"),
    )
    op.create_index("ix_indicador_empresa_id", "indicador", ["empresa_id"])
    op.create_index("ix_indicador_obra_id", "indicador", ["obra_id"])

    status = sa.Enum("pendente", "aprovado", "corrigido", "rejeitado", name="status_revisao")
    op.create_table(
        "campo_extraido",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("documento_id", sa.Integer(), nullable=False),
        sa.Column("campo", sa.String(80), nullable=False),
        sa.Column("valor_original", sa.Text(), nullable=True),
        sa.Column("unidade_original", sa.String(40), nullable=True),
        sa.Column("valor_numerico", sa.Numeric(18, 6), nullable=True),
        sa.Column("unidade", sa.String(40), nullable=True),
        sa.Column("pagina", sa.Integer(), nullable=True),
        sa.Column("aba", sa.String(120), nullable=True),
        sa.Column("linha", sa.Integer(), nullable=True),
        sa.Column("celula", sa.String(20), nullable=True),
        sa.Column("trecho", sa.Text(), nullable=True),
        sa.Column("confianca", sa.Double(), nullable=True),
        sa.Column("restrito", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        *_revisao("campo_extraido", status),
        *_empresa_id("campo_extraido"),
        *_timestamps(),
        sa.CheckConstraint(
            "confianca IS NULL OR (confianca >= 0 AND confianca <= 1)",
            name="ck_campo_extraido_confianca",
        ),
        sa.CheckConstraint("linha IS NULL OR linha >= 1", name="ck_campo_extraido_linha"),
        sa.CheckConstraint("pagina IS NULL OR pagina >= 1", name="ck_campo_extraido_pagina"),
        sa.CheckConstraint(
            "valor_original IS NOT NULL OR valor_numerico IS NULL",
            name="ck_campo_extraido_normalizado_sem_original",
        ),
        sa.ForeignKeyConstraint(
            ["documento_id"], ["documento.id"], name="fk_campo_extraido_documento_id_documento"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_campo_extraido"),
    )
    op.create_index("ix_campo_extraido_campo", "campo_extraido", ["campo"])
    op.create_index("ix_campo_extraido_documento_id", "campo_extraido", ["documento_id"])
    op.create_index("ix_campo_extraido_empresa_id", "campo_extraido", ["empresa_id"])
    op.create_index("ix_campo_extraido_status", "campo_extraido", ["status"])

    op.create_table(
        "item_planilha",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("documento_id", sa.Integer(), nullable=False),
        sa.Column("aba", sa.String(120), nullable=False),
        sa.Column("linha", sa.Integer(), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=True),
        sa.Column("unidade_original", sa.String(40), nullable=True),
        sa.Column("unidade", sa.String(40), nullable=True),
        sa.Column("quantidade", sa.Numeric(18, 6), nullable=True),
        sa.Column("coeficiente", sa.Numeric(18, 6), nullable=True),
        sa.Column("custo_unitario", sa.Numeric(18, 4), nullable=True),
        # Tipo já criado junto com a tabela campo_extraido.
        *_revisao("item_planilha", postgresql.ENUM(name="status_revisao", create_type=False)),
        *_empresa_id("item_planilha"),
        *_timestamps(),
        sa.CheckConstraint("linha >= 1", name="ck_item_planilha_linha"),
        sa.ForeignKeyConstraint(
            ["documento_id"], ["documento.id"], name="fk_item_planilha_documento_id_documento"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_item_planilha"),
        sa.UniqueConstraint("documento_id", "aba", "linha", name="uq_item_planilha_origem"),
    )
    op.create_index("ix_item_planilha_documento_id", "item_planilha", ["documento_id"])
    op.create_index("ix_item_planilha_empresa_id", "item_planilha", ["empresa_id"])
    op.create_index("ix_item_planilha_status", "item_planilha", ["status"])

    op.create_table(
        "indicador_origem",
        sa.Column("indicador_id", sa.Integer(), nullable=False),
        sa.Column("campo_extraido_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["campo_extraido_id"],
            ["campo_extraido.id"],
            name="fk_indicador_origem_campo_extraido_id_campo_extraido",
        ),
        sa.ForeignKeyConstraint(
            ["indicador_id"],
            ["indicador.id"],
            name="fk_indicador_origem_indicador_id_indicador",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("indicador_id", "campo_extraido_id", name="pk_indicador_origem"),
    )

    _exige_tabela_vazia("documento")
    op.add_column("documento", sa.Column("empresa_id", sa.Uuid(), nullable=False))
    op.create_index("ix_documento_empresa_id", "documento", ["empresa_id"])
    op.create_foreign_key(
        "fk_documento_empresa_id_empresa", "documento", "empresa", ["empresa_id"], ["id"]
    )
    op.add_column("obra", sa.Column("cliente", sa.String(200), nullable=True))
    _exige_tabela_vazia("obra")
    op.add_column("obra", sa.Column("empresa_id", sa.Uuid(), nullable=False))
    op.create_index("ix_obra_empresa_id", "obra", ["empresa_id"])
    op.create_foreign_key("fk_obra_empresa_id_empresa", "obra", "empresa", ["empresa_id"], ["id"])


def downgrade() -> None:
    op.drop_constraint("fk_obra_empresa_id_empresa", "obra", type_="foreignkey")
    op.drop_index("ix_obra_empresa_id", table_name="obra")
    op.drop_column("obra", "empresa_id")
    op.drop_column("obra", "cliente")
    op.drop_constraint("fk_documento_empresa_id_empresa", "documento", type_="foreignkey")
    op.drop_index("ix_documento_empresa_id", table_name="documento")
    op.drop_column("documento", "empresa_id")
    op.drop_table("indicador_origem")
    op.drop_index("ix_item_planilha_status", table_name="item_planilha")
    op.drop_index("ix_item_planilha_empresa_id", table_name="item_planilha")
    op.drop_index("ix_item_planilha_documento_id", table_name="item_planilha")
    op.drop_table("item_planilha")
    op.drop_index("ix_campo_extraido_status", table_name="campo_extraido")
    op.drop_index("ix_campo_extraido_empresa_id", table_name="campo_extraido")
    op.drop_index("ix_campo_extraido_documento_id", table_name="campo_extraido")
    op.drop_index("ix_campo_extraido_campo", table_name="campo_extraido")
    op.drop_table("campo_extraido")
    op.drop_index("ix_indicador_obra_id", table_name="indicador")
    op.drop_index("ix_indicador_empresa_id", table_name="indicador")
    op.drop_table("indicador")
    sa.Enum(name="status_revisao").drop(op.get_bind(), checkfirst=True)
