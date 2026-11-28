"""fks compostas por empresa

Revision ID: 0005
Revises: 0004
Cada FK de uma tabela de empresa passa a checar (empresa_id, id): o banco recusa,
por exemplo, uma obra da empresa A ligada a um cliente da empresa B.

Create Date: 2026-11-28 13:26:00.462302
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # primeiro os UNIQUE (empresa_id, id), alvos das FKs compostas
    op.create_unique_constraint("uq_cargo_empresa_id_id", "cargo", ["empresa_id", "id"])
    op.create_unique_constraint("uq_cliente_empresa_id_id", "cliente", ["empresa_id", "id"])
    op.create_unique_constraint("uq_deposito_empresa_id_id", "deposito", ["empresa_id", "id"])
    op.create_unique_constraint("uq_documento_empresa_id_id", "documento", ["empresa_id", "id"])
    op.create_unique_constraint("uq_fornecedor_empresa_id_id", "fornecedor", ["empresa_id", "id"])
    op.create_unique_constraint("uq_funcionario_empresa_id_id", "funcionario", ["empresa_id", "id"])
    op.create_unique_constraint("uq_insumo_empresa_id_id", "insumo", ["empresa_id", "id"])
    op.create_unique_constraint(
        "uq_item_planilha_empresa_id_id", "item_planilha", ["empresa_id", "id"]
    )
    op.create_unique_constraint("uq_obra_empresa_id_id", "obra", ["empresa_id", "id"])
    op.create_unique_constraint("uq_orcamento_empresa_id_id", "orcamento", ["empresa_id", "id"])
    op.create_unique_constraint(
        "uq_orcamento_item_empresa_id_id", "orcamento_item", ["empresa_id", "id"]
    )
    op.create_foreign_key(
        "fk_campo_extraido_documento_id_mesma_empresa",
        "campo_extraido",
        "documento",
        ["empresa_id", "documento_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_campo_extraido_obra_id_mesma_empresa",
        "campo_extraido",
        "obra",
        ["empresa_id", "obra_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_deposito_obra_id_mesma_empresa",
        "deposito",
        "obra",
        ["empresa_id", "obra_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_documento_obra_id_mesma_empresa",
        "documento",
        "obra",
        ["empresa_id", "obra_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_estoque_movimento_fornecedor_id_mesma_empresa",
        "estoque_movimento",
        "fornecedor",
        ["empresa_id", "fornecedor_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_estoque_movimento_obra_id_mesma_empresa",
        "estoque_movimento",
        "obra",
        ["empresa_id", "obra_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_estoque_movimento_insumo_id_mesma_empresa",
        "estoque_movimento",
        "insumo",
        ["empresa_id", "insumo_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_estoque_movimento_deposito_id_mesma_empresa",
        "estoque_movimento",
        "deposito",
        ["empresa_id", "deposito_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_estoque_saldo_deposito_id_mesma_empresa",
        "estoque_saldo",
        "deposito",
        ["empresa_id", "deposito_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_estoque_saldo_insumo_id_mesma_empresa",
        "estoque_saldo",
        "insumo",
        ["empresa_id", "insumo_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_funcionario_cargo_id_mesma_empresa",
        "funcionario",
        "cargo",
        ["empresa_id", "cargo_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_insumo_fornecedor_fornecedor_id_mesma_empresa",
        "insumo_fornecedor",
        "fornecedor",
        ["empresa_id", "fornecedor_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_insumo_fornecedor_insumo_id_mesma_empresa",
        "insumo_fornecedor",
        "insumo",
        ["empresa_id", "insumo_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_item_planilha_insumo_id_mesma_empresa",
        "item_planilha",
        "insumo",
        ["empresa_id", "insumo_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_item_planilha_obra_id_mesma_empresa",
        "item_planilha",
        "obra",
        ["empresa_id", "obra_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_item_planilha_documento_id_mesma_empresa",
        "item_planilha",
        "documento",
        ["empresa_id", "documento_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_obra_cliente_id_mesma_empresa",
        "obra",
        "cliente",
        ["empresa_id", "cliente_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_obra_funcionario_funcionario_id_mesma_empresa",
        "obra_funcionario",
        "funcionario",
        ["empresa_id", "funcionario_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_obra_funcionario_obra_id_mesma_empresa",
        "obra_funcionario",
        "obra",
        ["empresa_id", "obra_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_obra_id_mesma_empresa",
        "orcamento",
        "obra",
        ["empresa_id", "obra_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_cliente_id_mesma_empresa",
        "orcamento",
        "cliente",
        ["empresa_id", "cliente_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_item_orcamento_id_mesma_empresa",
        "orcamento_item",
        "orcamento",
        ["empresa_id", "orcamento_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_item_cargo_id_mesma_empresa",
        "orcamento_item",
        "cargo",
        ["empresa_id", "cargo_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_item_insumo_id_mesma_empresa",
        "orcamento_item",
        "insumo",
        ["empresa_id", "insumo_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_item_origem_orcamento_item_id_mesma_empresa",
        "orcamento_item_origem",
        "orcamento_item",
        ["empresa_id", "orcamento_item_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_item_origem_item_planilha_id_mesma_empresa",
        "orcamento_item_origem",
        "item_planilha",
        ["empresa_id", "item_planilha_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_referencia_orcamento_id_mesma_empresa",
        "orcamento_referencia",
        "orcamento",
        ["empresa_id", "orcamento_id"],
        ["empresa_id", "id"],
    )
    op.create_foreign_key(
        "fk_orcamento_referencia_obra_id_mesma_empresa",
        "orcamento_referencia",
        "obra",
        ["empresa_id", "obra_id"],
        ["empresa_id", "id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_orcamento_referencia_obra_id_mesma_empresa", "orcamento_referencia", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_orcamento_referencia_orcamento_id_mesma_empresa",
        "orcamento_referencia",
        type_="foreignkey",
    )
    op.drop_constraint(
        "fk_orcamento_item_origem_item_planilha_id_mesma_empresa",
        "orcamento_item_origem",
        type_="foreignkey",
    )
    op.drop_constraint(
        "fk_orcamento_item_origem_orcamento_item_id_mesma_empresa",
        "orcamento_item_origem",
        type_="foreignkey",
    )
    op.drop_constraint(
        "fk_orcamento_item_insumo_id_mesma_empresa", "orcamento_item", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_orcamento_item_cargo_id_mesma_empresa", "orcamento_item", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_orcamento_item_orcamento_id_mesma_empresa", "orcamento_item", type_="foreignkey"
    )
    op.drop_constraint("fk_orcamento_cliente_id_mesma_empresa", "orcamento", type_="foreignkey")
    op.drop_constraint("fk_orcamento_obra_id_mesma_empresa", "orcamento", type_="foreignkey")
    op.drop_constraint(
        "fk_obra_funcionario_obra_id_mesma_empresa", "obra_funcionario", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_obra_funcionario_funcionario_id_mesma_empresa", "obra_funcionario", type_="foreignkey"
    )
    op.drop_constraint("fk_obra_cliente_id_mesma_empresa", "obra", type_="foreignkey")
    op.drop_constraint(
        "fk_item_planilha_documento_id_mesma_empresa", "item_planilha", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_item_planilha_obra_id_mesma_empresa", "item_planilha", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_item_planilha_insumo_id_mesma_empresa", "item_planilha", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_insumo_fornecedor_insumo_id_mesma_empresa", "insumo_fornecedor", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_insumo_fornecedor_fornecedor_id_mesma_empresa", "insumo_fornecedor", type_="foreignkey"
    )
    op.drop_constraint("fk_funcionario_cargo_id_mesma_empresa", "funcionario", type_="foreignkey")
    op.drop_constraint(
        "fk_estoque_saldo_insumo_id_mesma_empresa", "estoque_saldo", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_estoque_saldo_deposito_id_mesma_empresa", "estoque_saldo", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_estoque_movimento_deposito_id_mesma_empresa", "estoque_movimento", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_estoque_movimento_insumo_id_mesma_empresa", "estoque_movimento", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_estoque_movimento_obra_id_mesma_empresa", "estoque_movimento", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_estoque_movimento_fornecedor_id_mesma_empresa", "estoque_movimento", type_="foreignkey"
    )
    op.drop_constraint("fk_documento_obra_id_mesma_empresa", "documento", type_="foreignkey")
    op.drop_constraint("fk_deposito_obra_id_mesma_empresa", "deposito", type_="foreignkey")
    op.drop_constraint(
        "fk_campo_extraido_obra_id_mesma_empresa", "campo_extraido", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_campo_extraido_documento_id_mesma_empresa", "campo_extraido", type_="foreignkey"
    )
    op.drop_constraint("uq_orcamento_item_empresa_id_id", "orcamento_item", type_="unique")
    op.drop_constraint("uq_orcamento_empresa_id_id", "orcamento", type_="unique")
    op.drop_constraint("uq_obra_empresa_id_id", "obra", type_="unique")
    op.drop_constraint("uq_item_planilha_empresa_id_id", "item_planilha", type_="unique")
    op.drop_constraint("uq_insumo_empresa_id_id", "insumo", type_="unique")
    op.drop_constraint("uq_funcionario_empresa_id_id", "funcionario", type_="unique")
    op.drop_constraint("uq_fornecedor_empresa_id_id", "fornecedor", type_="unique")
    op.drop_constraint("uq_documento_empresa_id_id", "documento", type_="unique")
    op.drop_constraint("uq_deposito_empresa_id_id", "deposito", type_="unique")
    op.drop_constraint("uq_cliente_empresa_id_id", "cliente", type_="unique")
    op.drop_constraint("uq_cargo_empresa_id_id", "cargo", type_="unique")
