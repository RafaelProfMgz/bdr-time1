"""modelagem multiempresa: acesso, cadastros, estoque, planilhas, orçamentos e logs

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-28 13:11:17.319866
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # obra e documento passam a exigir empresa_id. Sem uma empresa para atribuir, linhas
    # existentes não podem ser migradas: faça o backfill (ou limpe o ambiente) antes.
    bind = op.get_bind()
    for tabela in ("obra", "documento"):
        if bind.execute(sa.text(f"SELECT EXISTS (SELECT 1 FROM {tabela})")).scalar():  # noqa: S608
            raise RuntimeError(
                f"A tabela {tabela} tem linhas e ganhará empresa_id NOT NULL. "
                "Crie a empresa e preencha empresa_id antes de migrar."
            )

    op.create_table(
        "log_acesso",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("usuario_id", sa.Uuid(), nullable=True),
        sa.Column("empresa_id", sa.Uuid(), nullable=True),
        sa.Column("firebase_uid", sa.String(length=128), nullable=False),
        sa.Column("evento", sa.String(length=30), nullable=False),
        sa.Column("metodo", sa.String(length=30), nullable=True),
        sa.Column("auth_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("motivo", sa.String(length=255), nullable=True),
        sa.Column("ip", postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.String(length=512), nullable=True),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "evento <> 'login' OR auth_time IS NOT NULL",
            name=op.f("ck_log_acesso_login_tem_auth_time"),
        ),
        sa.CheckConstraint(
            "evento IN ('login', 'troca_empresa', 'acesso_negado')",
            name=op.f("ck_log_acesso_evento_valido"),
        ),
        sa.CheckConstraint(
            "metodo IS NULL OR metodo IN ('password', 'google.com', 'microsoft.com')",
            name=op.f("ck_log_acesso_metodo_valido"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_log_acesso")),
    )
    op.create_index(
        "ix_log_acesso_empresa_id",
        "log_acesso",
        ["empresa_id", sa.literal_column("criado_em DESC")],
        unique=False,
    )
    op.create_index(
        "ix_log_acesso_usuario_id",
        "log_acesso",
        ["usuario_id", sa.literal_column("criado_em DESC")],
        unique=False,
    )
    op.create_index(
        "uq_log_acesso_sessao",
        "log_acesso",
        ["firebase_uid", "auth_time"],
        unique=True,
        postgresql_where=sa.text("evento = 'login'"),
    )
    op.create_table(
        "log_auditoria",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=True),
        sa.Column("usuario_id", sa.Uuid(), nullable=True),
        sa.Column("acao", sa.String(length=30), nullable=False),
        sa.Column("entidade", sa.String(length=60), nullable=False),
        sa.Column("entidade_id", sa.String(length=64), nullable=False),
        sa.Column("dados_antes", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("dados_depois", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("ip", postgresql.INET(), nullable=True),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "acao IN ('criar', 'alterar', 'excluir')", name=op.f("ck_log_auditoria_acao_valida")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_log_auditoria")),
    )
    op.create_index(
        "ix_log_auditoria_empresa_id",
        "log_auditoria",
        ["empresa_id", sa.literal_column("criado_em DESC")],
        unique=False,
    )
    op.create_index(
        "ix_log_auditoria_entidade", "log_auditoria", ["entidade", "entidade_id"], unique=False
    )
    op.create_table(
        "permissao",
        sa.Column("codigo", sa.String(length=80), nullable=False),
        sa.Column("descricao", sa.String(length=255), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_permissao")),
        sa.UniqueConstraint("codigo", name=op.f("uq_permissao_codigo")),
    )
    op.create_table(
        "plano",
        sa.Column("codigo", sa.String(length=40), nullable=False),
        sa.Column("nome", sa.String(length=80), nullable=False),
        sa.Column("max_usuarios", sa.Integer(), nullable=True),
        sa.Column("max_buscas_mes", sa.Integer(), nullable=True),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_plano")),
        sa.UniqueConstraint("codigo", name=op.f("uq_plano_codigo")),
    )
    op.create_table(
        "usuario",
        sa.Column("firebase_uid", sa.String(length=128), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("nome", sa.String(length=200), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_usuario")),
        sa.UniqueConstraint("firebase_uid", name=op.f("uq_usuario_firebase_uid")),
    )
    op.create_index(op.f("ix_usuario_email"), "usuario", ["email"], unique=False)
    op.create_table(
        "empresa",
        sa.Column("nome", sa.String(length=200), nullable=False),
        sa.Column("cnpj", sa.String(length=14), nullable=True),
        sa.Column("plano_id", sa.Uuid(), nullable=False),
        sa.Column("ativa", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["plano_id"], ["plano.id"], name=op.f("fk_empresa_plano_id_plano")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_empresa")),
        sa.UniqueConstraint("cnpj", name=op.f("uq_empresa_cnpj")),
    )
    op.create_index(op.f("ix_empresa_plano_id"), "empresa", ["plano_id"], unique=False)
    op.create_table(
        "cargo",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("descricao", sa.String(length=255), nullable=True),
        sa.Column("custo_hora", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            "custo_hora IS NULL OR custo_hora >= 0", name=op.f("ck_cargo_custo_hora_positivo")
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_cargo_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_cargo")),
    )
    op.create_index("uq_cargo_empresa_nome", "cargo", ["empresa_id", "nome"], unique=True)
    op.create_table(
        "cliente",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("nome", sa.String(length=200), nullable=False),
        sa.Column("tipo_pessoa", sa.String(length=10), server_default="juridica", nullable=False),
        sa.Column("documento", sa.String(length=14), nullable=True),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("telefone", sa.String(length=30), nullable=True),
        sa.Column("cidade", sa.String(length=120), nullable=True),
        sa.Column("uf", sa.String(length=2), nullable=True),
        sa.Column("observacao", sa.Text(), nullable=True),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            "documento IS NULL OR documento ~ '^[0-9]{11}([0-9]{3})?$'",
            name=op.f("ck_cliente_documento_digitos"),
        ),
        sa.CheckConstraint(
            "tipo_pessoa IN ('fisica', 'juridica')", name=op.f("ck_cliente_tipo_pessoa_valido")
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_cliente_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_cliente")),
    )
    op.create_index(op.f("ix_cliente_empresa_id"), "cliente", ["empresa_id"], unique=False)
    op.create_index(
        "uq_cliente_empresa_documento",
        "cliente",
        ["empresa_id", "documento"],
        unique=True,
        postgresql_where=sa.text("documento IS NOT NULL"),
    )
    op.create_table(
        "fornecedor",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("razao_social", sa.String(length=200), nullable=False),
        sa.Column("nome_fantasia", sa.String(length=200), nullable=True),
        sa.Column("cnpj", sa.String(length=14), nullable=True),
        sa.Column("contato", sa.String(length=120), nullable=True),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("telefone", sa.String(length=30), nullable=True),
        sa.Column("cidade", sa.String(length=120), nullable=True),
        sa.Column("uf", sa.String(length=2), nullable=True),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            "cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'", name=op.f("ck_fornecedor_cnpj_digitos")
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_fornecedor_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_fornecedor")),
    )
    op.create_index(op.f("ix_fornecedor_empresa_id"), "fornecedor", ["empresa_id"], unique=False)
    op.create_index(
        "uq_fornecedor_empresa_cnpj",
        "fornecedor",
        ["empresa_id", "cnpj"],
        unique=True,
        postgresql_where=sa.text("cnpj IS NOT NULL"),
    )
    op.create_table(
        "grupo",
        sa.Column("empresa_id", sa.Uuid(), nullable=True),
        sa.Column("codigo", sa.String(length=40), nullable=False),
        sa.Column("nome", sa.String(length=80), nullable=False),
        sa.Column("descricao", sa.String(length=255), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_grupo_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_grupo")),
        sa.UniqueConstraint(
            "empresa_id",
            "codigo",
            name=op.f("uq_grupo_empresa_id"),
            postgresql_nulls_not_distinct=True,
        ),
    )
    op.create_table(
        "insumo",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("codigo", sa.String(length=40), nullable=True),
        sa.Column("descricao", sa.String(length=255), nullable=False),
        sa.Column("unidade", sa.String(length=20), nullable=False),
        sa.Column("categoria", sa.String(length=15), server_default="material", nullable=False),
        sa.Column("custo_referencia", sa.Numeric(precision=16, scale=4), nullable=True),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            "categoria IN ('material', 'equipamento', 'servico')",
            name=op.f("ck_insumo_categoria_valida"),
        ),
        sa.CheckConstraint(
            "custo_referencia IS NULL OR custo_referencia >= 0",
            name=op.f("ck_insumo_custo_positivo"),
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_insumo_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_insumo")),
    )
    op.create_index(
        "ix_insumo_empresa_descricao", "insumo", ["empresa_id", "descricao"], unique=False
    )
    op.create_index(
        "uq_insumo_empresa_codigo",
        "insumo",
        ["empresa_id", "codigo"],
        unique=True,
        postgresql_where=sa.text("codigo IS NOT NULL"),
    )
    op.create_table(
        "funcionario",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("cargo_id", sa.Uuid(), nullable=False),
        sa.Column("usuario_id", sa.Uuid(), nullable=True),
        sa.Column("nome", sa.String(length=200), nullable=False),
        sa.Column("cpf", sa.String(length=11), nullable=True),
        sa.Column("matricula", sa.String(length=30), nullable=True),
        sa.Column("tipo_vinculo", sa.String(length=15), server_default="clt", nullable=False),
        sa.Column("data_admissao", sa.Date(), nullable=True),
        sa.Column("data_desligamento", sa.Date(), nullable=True),
        sa.Column("custo_hora", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            "cpf IS NULL OR cpf ~ '^[0-9]{11}$'", name=op.f("ck_funcionario_cpf_digitos")
        ),
        sa.CheckConstraint(
            "tipo_vinculo IN ('clt', 'pj', 'terceirizado')",
            name=op.f("ck_funcionario_tipo_vinculo_valido"),
        ),
        sa.CheckConstraint(
            "custo_hora IS NULL OR custo_hora >= 0", name=op.f("ck_funcionario_custo_hora_positivo")
        ),
        sa.CheckConstraint(
            "data_desligamento IS NULL OR data_desligamento >= data_admissao",
            name=op.f("ck_funcionario_datas_coerentes"),
        ),
        sa.ForeignKeyConstraint(
            ["cargo_id"], ["cargo.id"], name=op.f("fk_funcionario_cargo_id_cargo")
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_funcionario_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["usuario.id"],
            name=op.f("fk_funcionario_usuario_id_usuario"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_funcionario")),
    )
    op.create_index(op.f("ix_funcionario_cargo_id"), "funcionario", ["cargo_id"], unique=False)
    op.create_index(op.f("ix_funcionario_empresa_id"), "funcionario", ["empresa_id"], unique=False)
    op.create_index(
        "uq_funcionario_empresa_cpf",
        "funcionario",
        ["empresa_id", "cpf"],
        unique=True,
        postgresql_where=sa.text("cpf IS NOT NULL"),
    )
    op.create_index(
        "uq_funcionario_empresa_matricula",
        "funcionario",
        ["empresa_id", "matricula"],
        unique=True,
        postgresql_where=sa.text("matricula IS NOT NULL"),
    )
    op.create_table(
        "grupo_permissao",
        sa.Column("grupo_id", sa.Uuid(), nullable=False),
        sa.Column("permissao_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["grupo_id"],
            ["grupo.id"],
            name=op.f("fk_grupo_permissao_grupo_id_grupo"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["permissao_id"],
            ["permissao.id"],
            name=op.f("fk_grupo_permissao_permissao_id_permissao"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("grupo_id", "permissao_id", name=op.f("pk_grupo_permissao")),
    )
    op.create_index(
        op.f("ix_grupo_permissao_permissao_id"), "grupo_permissao", ["permissao_id"], unique=False
    )
    op.create_table(
        "insumo_fornecedor",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("insumo_id", sa.Uuid(), nullable=False),
        sa.Column("fornecedor_id", sa.Uuid(), nullable=False),
        sa.Column("codigo_no_fornecedor", sa.String(length=60), nullable=True),
        sa.Column("preco", sa.Numeric(precision=16, scale=4), nullable=False),
        sa.Column(
            "vigente_desde", sa.Date(), server_default=sa.text("CURRENT_DATE"), nullable=False
        ),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("preco >= 0", name=op.f("ck_insumo_fornecedor_preco_positivo")),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_insumo_fornecedor_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["fornecedor_id"],
            ["fornecedor.id"],
            name=op.f("fk_insumo_fornecedor_fornecedor_id_fornecedor"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["insumo_id"],
            ["insumo.id"],
            name=op.f("fk_insumo_fornecedor_insumo_id_insumo"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_insumo_fornecedor")),
    )
    op.create_index(
        "ix_insumo_fornecedor_empresa_id", "insumo_fornecedor", ["empresa_id"], unique=False
    )
    op.create_index(
        "ix_insumo_fornecedor_fornecedor_id", "insumo_fornecedor", ["fornecedor_id"], unique=False
    )
    op.create_index(
        "uq_insumo_fornecedor_vigencia",
        "insumo_fornecedor",
        ["insumo_id", "fornecedor_id", "vigente_desde"],
        unique=True,
    )
    op.create_table(
        "membro",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("usuario_id", sa.Uuid(), nullable=False),
        sa.Column("grupo_id", sa.Uuid(), nullable=False),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_membro_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(["grupo_id"], ["grupo.id"], name=op.f("fk_membro_grupo_id_grupo")),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["usuario.id"],
            name=op.f("fk_membro_usuario_id_usuario"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_membro")),
        sa.UniqueConstraint("empresa_id", "usuario_id", name=op.f("uq_membro_empresa_id")),
    )
    op.create_index(op.f("ix_membro_grupo_id"), "membro", ["grupo_id"], unique=False)
    op.create_index(op.f("ix_membro_usuario_id"), "membro", ["usuario_id"], unique=False)
    op.create_table(
        "deposito",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=True),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_deposito_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"], ["obra.id"], name=op.f("fk_deposito_obra_id_obra"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_deposito")),
    )
    op.create_index(op.f("ix_deposito_obra_id"), "deposito", ["obra_id"], unique=False)
    op.create_index("uq_deposito_empresa_nome", "deposito", ["empresa_id", "nome"], unique=True)
    op.create_table(
        "obra_funcionario",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("funcionario_id", sa.Uuid(), nullable=False),
        sa.Column("inicio", sa.Date(), nullable=False),
        sa.Column("fim", sa.Date(), nullable=True),
        sa.Column("horas_previstas", sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            "fim IS NULL OR fim >= inicio", name=op.f("ck_obra_funcionario_datas_coerentes")
        ),
        sa.CheckConstraint(
            "horas_previstas IS NULL OR horas_previstas >= 0",
            name=op.f("ck_obra_funcionario_horas_positivas"),
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_obra_funcionario_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["funcionario_id"],
            ["funcionario.id"],
            name=op.f("fk_obra_funcionario_funcionario_id_funcionario"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"],
            ["obra.id"],
            name=op.f("fk_obra_funcionario_obra_id_obra"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_obra_funcionario")),
    )
    op.create_index(
        op.f("ix_obra_funcionario_empresa_id"), "obra_funcionario", ["empresa_id"], unique=False
    )
    op.create_index(
        "ix_obra_funcionario_funcionario_id", "obra_funcionario", ["funcionario_id"], unique=False
    )
    op.create_index(
        "uq_obra_funcionario_periodo",
        "obra_funcionario",
        ["obra_id", "funcionario_id", "inicio"],
        unique=True,
    )
    op.create_table(
        "orcamento",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("codigo", sa.String(length=30), nullable=False),
        sa.Column("titulo", sa.String(length=200), nullable=False),
        sa.Column("cliente_id", sa.Uuid(), nullable=True),
        sa.Column("obra_id", sa.Integer(), nullable=True),
        sa.Column("pedido_texto", sa.Text(), nullable=True),
        sa.Column("pedido_md", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=15), server_default="rascunho", nullable=False),
        sa.Column("validade", sa.Date(), nullable=True),
        sa.Column("bdi_percentual", sa.Numeric(precision=6, scale=2), nullable=True),
        sa.Column("total", sa.Numeric(precision=16, scale=2), nullable=True),
        sa.Column("observacao", sa.Text(), nullable=True),
        sa.Column("criado_por", sa.Uuid(), nullable=True),
        sa.Column("validado_por", sa.Uuid(), nullable=True),
        sa.Column("validado_em", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            "status IN ('rascunho', 'validado', 'enviado', 'aprovado', 'recusado')",
            name=op.f("ck_orcamento_status_valido"),
        ),
        sa.CheckConstraint(
            "status NOT IN ('validado', 'enviado', 'aprovado', 'recusado') "
            "OR validado_por IS NOT NULL",
            name=op.f("ck_orcamento_validado_por_pessoa"),
        ),
        sa.CheckConstraint(
            "bdi_percentual IS NULL OR bdi_percentual >= 0", name=op.f("ck_orcamento_bdi_positivo")
        ),
        sa.CheckConstraint("total IS NULL OR total >= 0", name=op.f("ck_orcamento_total_positivo")),
        sa.ForeignKeyConstraint(
            ["cliente_id"],
            ["cliente.id"],
            name=op.f("fk_orcamento_cliente_id_cliente"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["criado_por"],
            ["usuario.id"],
            name=op.f("fk_orcamento_criado_por_usuario"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_orcamento_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"], ["obra.id"], name=op.f("fk_orcamento_obra_id_obra"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["validado_por"],
            ["usuario.id"],
            name=op.f("fk_orcamento_validado_por_usuario"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_orcamento")),
    )
    op.create_index("ix_orcamento_cliente_id", "orcamento", ["cliente_id"], unique=False)
    op.create_index(
        "ix_orcamento_empresa_criado_em", "orcamento", ["empresa_id", "criado_em"], unique=False
    )
    op.create_index(
        "ix_orcamento_empresa_status", "orcamento", ["empresa_id", "status"], unique=False
    )
    op.create_index(
        "uq_orcamento_empresa_codigo", "orcamento", ["empresa_id", "codigo"], unique=True
    )
    op.create_table(
        "campo_extraido",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("documento_id", sa.Integer(), nullable=False),
        sa.Column("campo", sa.String(length=80), nullable=False),
        sa.Column("valor", sa.Text(), nullable=True),
        sa.Column("unidade", sa.String(length=20), nullable=True),
        sa.Column("pagina", sa.Integer(), nullable=True),
        sa.Column("trecho", sa.Text(), nullable=True),
        sa.Column("confianca", sa.Numeric(precision=4, scale=3), nullable=True),
        sa.Column("status", sa.String(length=15), server_default="pendente", nullable=False),
        sa.Column("revisado_por", sa.Uuid(), nullable=True),
        sa.Column("revisado_em", sa.DateTime(timezone=True), nullable=True),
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
            "status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')",
            name=op.f("ck_campo_extraido_status_valido"),
        ),
        sa.CheckConstraint(
            "confianca IS NULL OR confianca BETWEEN 0 AND 1",
            name=op.f("ck_campo_extraido_confianca_0_a_1"),
        ),
        sa.ForeignKeyConstraint(
            ["documento_id"],
            ["documento.id"],
            name=op.f("fk_campo_extraido_documento_id_documento"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_campo_extraido_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"],
            ["obra.id"],
            name=op.f("fk_campo_extraido_obra_id_obra"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["revisado_por"],
            ["usuario.id"],
            name=op.f("fk_campo_extraido_revisado_por_usuario"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campo_extraido")),
    )
    op.create_index(
        "ix_campo_extraido_documento_id", "campo_extraido", ["documento_id"], unique=False
    )
    op.create_index(
        "ix_campo_extraido_empresa_obra", "campo_extraido", ["empresa_id", "obra_id"], unique=False
    )
    op.create_table(
        "estoque_movimento",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("deposito_id", sa.Uuid(), nullable=False),
        sa.Column("insumo_id", sa.Uuid(), nullable=False),
        sa.Column("tipo", sa.String(length=10), nullable=False),
        sa.Column("quantidade", sa.Numeric(precision=16, scale=4), nullable=False),
        sa.Column("custo_unitario", sa.Numeric(precision=16, scale=4), nullable=True),
        sa.Column("fornecedor_id", sa.Uuid(), nullable=True),
        sa.Column("obra_id", sa.Integer(), nullable=True),
        sa.Column("usuario_id", sa.Uuid(), nullable=True),
        sa.Column("observacao", sa.Text(), nullable=True),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "(tipo = 'entrada' AND quantidade > 0) "
            "OR (tipo = 'saida' AND quantidade < 0) "
            "OR (tipo = 'ajuste' AND quantidade <> 0)",
            name=op.f("ck_estoque_movimento_sinal_coerente"),
        ),
        sa.CheckConstraint(
            "tipo IN ('entrada', 'saida', 'ajuste')", name=op.f("ck_estoque_movimento_tipo_valido")
        ),
        sa.ForeignKeyConstraint(
            ["deposito_id"], ["deposito.id"], name=op.f("fk_estoque_movimento_deposito_id_deposito")
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_estoque_movimento_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["fornecedor_id"],
            ["fornecedor.id"],
            name=op.f("fk_estoque_movimento_fornecedor_id_fornecedor"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["insumo_id"], ["insumo.id"], name=op.f("fk_estoque_movimento_insumo_id_insumo")
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"],
            ["obra.id"],
            name=op.f("fk_estoque_movimento_obra_id_obra"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["usuario.id"],
            name=op.f("fk_estoque_movimento_usuario_id_usuario"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_estoque_movimento")),
    )
    op.create_index(
        "ix_estoque_movimento_deposito_id", "estoque_movimento", ["deposito_id"], unique=False
    )
    op.create_index(
        "ix_estoque_movimento_insumo",
        "estoque_movimento",
        ["empresa_id", "insumo_id", sa.literal_column("criado_em DESC")],
        unique=False,
    )
    op.create_index("ix_estoque_movimento_obra_id", "estoque_movimento", ["obra_id"], unique=False)
    op.create_table(
        "estoque_saldo",
        sa.Column("deposito_id", sa.Uuid(), nullable=False),
        sa.Column("insumo_id", sa.Uuid(), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column(
            "quantidade",
            sa.Numeric(precision=16, scale=4),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column("estoque_minimo", sa.Numeric(precision=16, scale=4), nullable=True),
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
            "estoque_minimo IS NULL OR estoque_minimo >= 0",
            name=op.f("ck_estoque_saldo_minimo_positivo"),
        ),
        sa.CheckConstraint("quantidade >= 0", name=op.f("ck_estoque_saldo_saldo_nao_negativo")),
        sa.ForeignKeyConstraint(
            ["deposito_id"],
            ["deposito.id"],
            name=op.f("fk_estoque_saldo_deposito_id_deposito"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_estoque_saldo_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["insumo_id"],
            ["insumo.id"],
            name=op.f("fk_estoque_saldo_insumo_id_insumo"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("deposito_id", "insumo_id", name=op.f("pk_estoque_saldo")),
    )
    op.create_index("ix_estoque_saldo_empresa_id", "estoque_saldo", ["empresa_id"], unique=False)
    op.create_index("ix_estoque_saldo_insumo_id", "estoque_saldo", ["insumo_id"], unique=False)
    op.create_table(
        "item_planilha",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("documento_id", sa.Integer(), nullable=False),
        sa.Column("aba", sa.String(length=120), nullable=False),
        sa.Column("linha", sa.Integer(), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=False),
        sa.Column("descricao_normalizada", sa.Text(), nullable=True),
        sa.Column("unidade", sa.String(length=20), nullable=True),
        sa.Column("quantidade", sa.Numeric(precision=16, scale=4), nullable=True),
        sa.Column("coeficiente", sa.Numeric(precision=16, scale=6), nullable=True),
        sa.Column("custo_unitario", sa.Numeric(precision=16, scale=4), nullable=True),
        sa.Column("custo_total", sa.Numeric(precision=16, scale=2), nullable=True),
        sa.Column("insumo_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.String(length=15), server_default="pendente", nullable=False),
        sa.Column("revisado_por", sa.Uuid(), nullable=True),
        sa.Column("revisado_em", sa.DateTime(timezone=True), nullable=True),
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
            "status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')",
            name=op.f("ck_item_planilha_status_valido"),
        ),
        sa.CheckConstraint("linha > 0", name=op.f("ck_item_planilha_linha_positiva")),
        sa.ForeignKeyConstraint(
            ["documento_id"],
            ["documento.id"],
            name=op.f("fk_item_planilha_documento_id_documento"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_item_planilha_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["insumo_id"],
            ["insumo.id"],
            name=op.f("fk_item_planilha_insumo_id_insumo"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"], ["obra.id"], name=op.f("fk_item_planilha_obra_id_obra"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["revisado_por"],
            ["usuario.id"],
            name=op.f("fk_item_planilha_revisado_por_usuario"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_item_planilha")),
    )
    op.create_index(
        "ix_item_planilha_empresa_obra", "item_planilha", ["empresa_id", "obra_id"], unique=False
    )
    op.create_index(
        "ix_item_planilha_empresa_status", "item_planilha", ["empresa_id", "status"], unique=False
    )
    op.create_index("ix_item_planilha_insumo_id", "item_planilha", ["insumo_id"], unique=False)
    op.create_index(
        "uq_item_planilha_origem", "item_planilha", ["documento_id", "aba", "linha"], unique=True
    )
    op.create_table(
        "orcamento_item",
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("orcamento_id", sa.Uuid(), nullable=False),
        sa.Column("ordem", sa.Integer(), nullable=False),
        sa.Column("tipo", sa.String(length=15), server_default="insumo", nullable=False),
        sa.Column("insumo_id", sa.Uuid(), nullable=True),
        sa.Column("cargo_id", sa.Uuid(), nullable=True),
        sa.Column("descricao", sa.String(length=255), nullable=False),
        sa.Column("unidade", sa.String(length=20), nullable=False),
        sa.Column("quantidade", sa.Numeric(precision=16, scale=4), nullable=False),
        sa.Column("custo_unitario", sa.Numeric(precision=16, scale=4), nullable=True),
        sa.Column("estatistica", sa.String(length=10), server_default="mediana", nullable=False),
        sa.Column("n_obras", sa.Integer(), nullable=True),
        sa.Column("justificativa_ajuste", sa.Text(), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
            "estatistica IN ('media', 'mediana', 'moda', 'manual')",
            name=op.f("ck_orcamento_item_estatistica_valida"),
        ),
        sa.CheckConstraint(
            "tipo IN ('insumo', 'mao_de_obra', 'outro')", name=op.f("ck_orcamento_item_tipo_valido")
        ),
        sa.CheckConstraint(
            "custo_unitario IS NULL OR custo_unitario >= 0",
            name=op.f("ck_orcamento_item_custo_positivo"),
        ),
        sa.CheckConstraint("quantidade >= 0", name=op.f("ck_orcamento_item_quantidade_positiva")),
        sa.ForeignKeyConstraint(
            ["cargo_id"],
            ["cargo.id"],
            name=op.f("fk_orcamento_item_cargo_id_cargo"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_orcamento_item_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["insumo_id"],
            ["insumo.id"],
            name=op.f("fk_orcamento_item_insumo_id_insumo"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["orcamento_id"],
            ["orcamento.id"],
            name=op.f("fk_orcamento_item_orcamento_id_orcamento"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_orcamento_item")),
    )
    op.create_index("ix_orcamento_item_empresa_id", "orcamento_item", ["empresa_id"], unique=False)
    op.create_index("ix_orcamento_item_insumo_id", "orcamento_item", ["insumo_id"], unique=False)
    op.create_index(
        "ix_orcamento_item_orcamento_id", "orcamento_item", ["orcamento_id", "ordem"], unique=False
    )
    op.create_table(
        "orcamento_referencia",
        sa.Column("orcamento_id", sa.Uuid(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.Column("similaridade", sa.Numeric(precision=5, scale=4), nullable=True),
        sa.CheckConstraint(
            "similaridade IS NULL OR similaridade BETWEEN 0 AND 1",
            name=op.f("ck_orcamento_referencia_similaridade_0_a_1"),
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_orcamento_referencia_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["obra_id"],
            ["obra.id"],
            name=op.f("fk_orcamento_referencia_obra_id_obra"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["orcamento_id"],
            ["orcamento.id"],
            name=op.f("fk_orcamento_referencia_orcamento_id_orcamento"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("orcamento_id", "obra_id", name=op.f("pk_orcamento_referencia")),
    )
    op.create_index(
        "ix_orcamento_referencia_empresa_id", "orcamento_referencia", ["empresa_id"], unique=False
    )
    op.create_index(
        "ix_orcamento_referencia_obra_id", "orcamento_referencia", ["obra_id"], unique=False
    )
    op.create_table(
        "orcamento_item_origem",
        sa.Column("orcamento_item_id", sa.Uuid(), nullable=False),
        sa.Column("item_planilha_id", sa.BigInteger(), nullable=False),
        sa.Column("empresa_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["empresa.id"],
            name=op.f("fk_orcamento_item_origem_empresa_id_empresa"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["item_planilha_id"],
            ["item_planilha.id"],
            name=op.f("fk_orcamento_item_origem_item_planilha_id_item_planilha"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["orcamento_item_id"],
            ["orcamento_item.id"],
            name=op.f("fk_orcamento_item_origem_orcamento_item_id_orcamento_item"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "orcamento_item_id", "item_planilha_id", name=op.f("pk_orcamento_item_origem")
        ),
    )
    op.create_index(
        "ix_orcamento_item_origem_empresa_id", "orcamento_item_origem", ["empresa_id"], unique=False
    )
    op.create_index(
        "ix_orcamento_item_origem_item_planilha_id",
        "orcamento_item_origem",
        ["item_planilha_id"],
        unique=False,
    )
    op.add_column("documento", sa.Column("empresa_id", sa.Uuid(), nullable=False))
    op.create_index(op.f("ix_documento_empresa_id"), "documento", ["empresa_id"], unique=False)
    op.create_foreign_key(
        op.f("fk_documento_empresa_id_empresa"),
        "documento",
        "empresa",
        ["empresa_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.add_column("obra", sa.Column("empresa_id", sa.Uuid(), nullable=False))
    op.add_column("obra", sa.Column("cliente_id", sa.Uuid(), nullable=True))
    op.add_column("obra", sa.Column("area_m2", sa.Numeric(precision=14, scale=2), nullable=True))
    op.add_column(
        "obra",
        sa.Column("status", sa.String(length=20), server_default="concluida", nullable=False),
    )
    op.add_column("obra", sa.Column("inicio", sa.Date(), nullable=True))
    op.add_column("obra", sa.Column("fim", sa.Date(), nullable=True))
    op.create_index(op.f("ix_obra_cliente_id"), "obra", ["cliente_id"], unique=False)
    op.create_index(
        "ix_obra_empresa_id_tipologia", "obra", ["empresa_id", "tipologia"], unique=False
    )
    op.create_foreign_key(
        op.f("fk_obra_cliente_id_cliente"),
        "obra",
        "cliente",
        ["cliente_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        op.f("fk_obra_empresa_id_empresa"),
        "obra",
        "empresa",
        ["empresa_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_check_constraint(
        "ck_obra_status_valido", "obra", "status IN ('planejada', 'em_andamento', 'concluida')"
    )
    op.create_check_constraint("ck_obra_area_positiva", "obra", "area_m2 IS NULL OR area_m2 > 0")
    op.create_check_constraint(
        "ck_obra_datas_coerentes", "obra", "fim IS NULL OR inicio IS NULL OR fim >= inicio"
    )


def downgrade() -> None:
    op.drop_constraint("ck_obra_datas_coerentes", "obra", type_="check")
    op.drop_constraint("ck_obra_area_positiva", "obra", type_="check")
    op.drop_constraint("ck_obra_status_valido", "obra", type_="check")
    op.drop_constraint(op.f("fk_obra_empresa_id_empresa"), "obra", type_="foreignkey")
    op.drop_constraint(op.f("fk_obra_cliente_id_cliente"), "obra", type_="foreignkey")
    op.drop_index("ix_obra_empresa_id_tipologia", table_name="obra")
    op.drop_index(op.f("ix_obra_cliente_id"), table_name="obra")
    op.drop_column("obra", "fim")
    op.drop_column("obra", "inicio")
    op.drop_column("obra", "status")
    op.drop_column("obra", "area_m2")
    op.drop_column("obra", "cliente_id")
    op.drop_column("obra", "empresa_id")
    op.drop_constraint(op.f("fk_documento_empresa_id_empresa"), "documento", type_="foreignkey")
    op.drop_index(op.f("ix_documento_empresa_id"), table_name="documento")
    op.drop_column("documento", "empresa_id")
    op.drop_index("ix_orcamento_item_origem_item_planilha_id", table_name="orcamento_item_origem")
    op.drop_index("ix_orcamento_item_origem_empresa_id", table_name="orcamento_item_origem")
    op.drop_table("orcamento_item_origem")
    op.drop_index("ix_orcamento_referencia_obra_id", table_name="orcamento_referencia")
    op.drop_index("ix_orcamento_referencia_empresa_id", table_name="orcamento_referencia")
    op.drop_table("orcamento_referencia")
    op.drop_index("ix_orcamento_item_orcamento_id", table_name="orcamento_item")
    op.drop_index("ix_orcamento_item_insumo_id", table_name="orcamento_item")
    op.drop_index("ix_orcamento_item_empresa_id", table_name="orcamento_item")
    op.drop_table("orcamento_item")
    op.drop_index("uq_item_planilha_origem", table_name="item_planilha")
    op.drop_index("ix_item_planilha_insumo_id", table_name="item_planilha")
    op.drop_index("ix_item_planilha_empresa_status", table_name="item_planilha")
    op.drop_index("ix_item_planilha_empresa_obra", table_name="item_planilha")
    op.drop_table("item_planilha")
    op.drop_index("ix_estoque_saldo_insumo_id", table_name="estoque_saldo")
    op.drop_index("ix_estoque_saldo_empresa_id", table_name="estoque_saldo")
    op.drop_table("estoque_saldo")
    op.drop_index("ix_estoque_movimento_obra_id", table_name="estoque_movimento")
    op.drop_index("ix_estoque_movimento_insumo", table_name="estoque_movimento")
    op.drop_index("ix_estoque_movimento_deposito_id", table_name="estoque_movimento")
    op.drop_table("estoque_movimento")
    op.drop_index("ix_campo_extraido_empresa_obra", table_name="campo_extraido")
    op.drop_index("ix_campo_extraido_documento_id", table_name="campo_extraido")
    op.drop_table("campo_extraido")
    op.drop_index("uq_orcamento_empresa_codigo", table_name="orcamento")
    op.drop_index("ix_orcamento_empresa_status", table_name="orcamento")
    op.drop_index("ix_orcamento_empresa_criado_em", table_name="orcamento")
    op.drop_index("ix_orcamento_cliente_id", table_name="orcamento")
    op.drop_table("orcamento")
    op.drop_index("uq_obra_funcionario_periodo", table_name="obra_funcionario")
    op.drop_index("ix_obra_funcionario_funcionario_id", table_name="obra_funcionario")
    op.drop_index(op.f("ix_obra_funcionario_empresa_id"), table_name="obra_funcionario")
    op.drop_table("obra_funcionario")
    op.drop_index("uq_deposito_empresa_nome", table_name="deposito")
    op.drop_index(op.f("ix_deposito_obra_id"), table_name="deposito")
    op.drop_table("deposito")
    op.drop_index(op.f("ix_membro_usuario_id"), table_name="membro")
    op.drop_index(op.f("ix_membro_grupo_id"), table_name="membro")
    op.drop_table("membro")
    op.drop_index("uq_insumo_fornecedor_vigencia", table_name="insumo_fornecedor")
    op.drop_index("ix_insumo_fornecedor_fornecedor_id", table_name="insumo_fornecedor")
    op.drop_index("ix_insumo_fornecedor_empresa_id", table_name="insumo_fornecedor")
    op.drop_table("insumo_fornecedor")
    op.drop_index(op.f("ix_grupo_permissao_permissao_id"), table_name="grupo_permissao")
    op.drop_table("grupo_permissao")
    op.drop_index(
        "uq_funcionario_empresa_matricula",
        table_name="funcionario",
        postgresql_where=sa.text("matricula IS NOT NULL"),
    )
    op.drop_index(
        "uq_funcionario_empresa_cpf",
        table_name="funcionario",
        postgresql_where=sa.text("cpf IS NOT NULL"),
    )
    op.drop_index(op.f("ix_funcionario_empresa_id"), table_name="funcionario")
    op.drop_index(op.f("ix_funcionario_cargo_id"), table_name="funcionario")
    op.drop_table("funcionario")
    op.drop_index(
        "uq_insumo_empresa_codigo",
        table_name="insumo",
        postgresql_where=sa.text("codigo IS NOT NULL"),
    )
    op.drop_index("ix_insumo_empresa_descricao", table_name="insumo")
    op.drop_table("insumo")
    op.drop_table("grupo")
    op.drop_index(
        "uq_fornecedor_empresa_cnpj",
        table_name="fornecedor",
        postgresql_where=sa.text("cnpj IS NOT NULL"),
    )
    op.drop_index(op.f("ix_fornecedor_empresa_id"), table_name="fornecedor")
    op.drop_table("fornecedor")
    op.drop_index(
        "uq_cliente_empresa_documento",
        table_name="cliente",
        postgresql_where=sa.text("documento IS NOT NULL"),
    )
    op.drop_index(op.f("ix_cliente_empresa_id"), table_name="cliente")
    op.drop_table("cliente")
    op.drop_index("uq_cargo_empresa_nome", table_name="cargo")
    op.drop_table("cargo")
    op.drop_index(op.f("ix_empresa_plano_id"), table_name="empresa")
    op.drop_table("empresa")
    op.drop_index(op.f("ix_usuario_email"), table_name="usuario")
    op.drop_table("usuario")
    op.drop_table("plano")
    op.drop_table("permissao")
    op.drop_index("ix_log_auditoria_entidade", table_name="log_auditoria")
    op.drop_index("ix_log_auditoria_empresa_id", table_name="log_auditoria")
    op.drop_table("log_auditoria")
    op.drop_index(
        "uq_log_acesso_sessao",
        table_name="log_acesso",
        postgresql_where=sa.text("evento = 'login'"),
    )
    op.drop_index("ix_log_acesso_usuario_id", table_name="log_acesso")
    op.drop_index("ix_log_acesso_empresa_id", table_name="log_acesso")
    op.drop_table("log_acesso")
