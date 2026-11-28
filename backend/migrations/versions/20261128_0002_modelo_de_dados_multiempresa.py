"""modelo de dados da etapa 1.5, multiempresa (M1 e M2 do MoSCoW)

Empresas, perfis, usuários (identidade no Firebase), campos extraídos, itens de planilha,
indicadores e auditoria. Toda tabela de domínio recebe empresa_id.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-28 11:03:57.922859
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Perfis do MVP (etapa 1.6). Só o Administrador e o Gestor veem campos restritos
# (cliente, custos) por padrão; o ajuste fino fica a cargo do Administrador (etapa 1.7).
PERFIS = [
    {"codigo": "administrador", "nome": "Administrador", "ve_campos_restritos": True},
    {"codigo": "orcamentista", "nome": "Orçamentista", "ve_campos_restritos": False},
    {"codigo": "engenheiro", "nome": "Engenheiro", "ve_campos_restritos": False},
    {"codigo": "gestor", "nome": "Gestor", "ve_campos_restritos": True},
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
        "empresa",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("nome", sa.String(length=200), nullable=False),
        sa.Column("slug", sa.String(length=60), nullable=False),
        sa.Column("ativa", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_empresa")),
        sa.UniqueConstraint("slug", name=op.f("uq_empresa_slug")),
    )
    op.create_table(
        "perfil",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("codigo", sa.String(length=40), nullable=False),
        sa.Column("nome", sa.String(length=80), nullable=False),
        sa.Column(
            "ve_campos_restritos", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_perfil")),
        sa.UniqueConstraint("codigo", name=op.f("uq_perfil_codigo")),
    )
    perfil = sa.table(
        "perfil",
        sa.column("codigo", sa.String),
        sa.column("nome", sa.String),
        sa.column("ve_campos_restritos", sa.Boolean),
    )
    op.bulk_insert(perfil, PERFIS)
    op.create_table(
        "usuario",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("nome", sa.String(length=200), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("firebase_uid", sa.String(length=128), nullable=False),
        sa.Column("perfil_id", sa.Integer(), nullable=False),
        sa.Column("ativo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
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
            ["empresa_id"], ["empresa.id"], name=op.f("fk_usuario_empresa_id_empresa")
        ),
        sa.ForeignKeyConstraint(
            ["perfil_id"], ["perfil.id"], name=op.f("fk_usuario_perfil_id_perfil")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_usuario")),
        sa.UniqueConstraint("email", name=op.f("uq_usuario_email")),
        sa.UniqueConstraint("firebase_uid", name=op.f("uq_usuario_firebase_uid")),
    )
    op.create_index(op.f("ix_usuario_empresa_id"), "usuario", ["empresa_id"], unique=False)
    op.create_index(op.f("ix_usuario_perfil_id"), "usuario", ["perfil_id"], unique=False)
    op.create_table(
        "auditoria",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=True),
        sa.Column("usuario_id", sa.Integer(), nullable=True),
        sa.Column(
            "acao",
            sa.Enum("criar", "alterar", "aprovar", "rejeitar", "excluir", name="acao_auditoria"),
            nullable=False,
        ),
        sa.Column("entidade", sa.String(length=60), nullable=False),
        sa.Column("entidade_id", sa.Integer(), nullable=False),
        sa.Column("dados_antes", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("dados_depois", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("justificativa", sa.Text(), nullable=True),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name=op.f("fk_auditoria_empresa_id_empresa")
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"], ["usuario.id"], name=op.f("fk_auditoria_usuario_id_usuario")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auditoria")),
    )
    op.create_index(op.f("ix_auditoria_criado_em"), "auditoria", ["criado_em"], unique=False)
    op.create_index(op.f("ix_auditoria_empresa_id"), "auditoria", ["empresa_id"], unique=False)
    op.create_index("ix_auditoria_entidade", "auditoria", ["entidade", "entidade_id"], unique=False)
    op.create_index(op.f("ix_auditoria_usuario_id"), "auditoria", ["usuario_id"], unique=False)
    op.create_table(
        "indicador",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("obra_id", sa.Integer(), nullable=False),
        sa.Column("nome", sa.String(length=80), nullable=False),
        sa.Column("valor", sa.Numeric(precision=18, scale=6), nullable=False),
        sa.Column("unidade", sa.String(length=40), nullable=False),
        sa.Column("formula", sa.Text(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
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
            ["empresa_id"], ["empresa.id"], name=op.f("fk_indicador_empresa_id_empresa")
        ),
        sa.ForeignKeyConstraint(["obra_id"], ["obra.id"], name=op.f("fk_indicador_obra_id_obra")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_indicador")),
        sa.UniqueConstraint("obra_id", "nome", name="uq_indicador_obra_nome"),
    )
    op.create_index(op.f("ix_indicador_empresa_id"), "indicador", ["empresa_id"], unique=False)
    op.create_index(op.f("ix_indicador_obra_id"), "indicador", ["obra_id"], unique=False)
    op.create_table(
        "campo_extraido",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("documento_id", sa.Integer(), nullable=False),
        sa.Column("campo", sa.String(length=80), nullable=False),
        sa.Column("valor_original", sa.Text(), nullable=True),
        sa.Column("unidade_original", sa.String(length=40), nullable=True),
        sa.Column("valor_numerico", sa.Numeric(precision=18, scale=6), nullable=True),
        sa.Column("unidade", sa.String(length=40), nullable=True),
        sa.Column("pagina", sa.Integer(), nullable=True),
        sa.Column("aba", sa.String(length=120), nullable=True),
        sa.Column("linha", sa.Integer(), nullable=True),
        sa.Column("celula", sa.String(length=20), nullable=True),
        sa.Column("trecho", sa.Text(), nullable=True),
        sa.Column("confianca", sa.Double(), nullable=True),
        sa.Column("restrito", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "status",
            sa.Enum("pendente", "aprovado", "corrigido", "rejeitado", name="status_revisao"),
            nullable=False,
        ),
        sa.Column("revisado_por_id", sa.Integer(), nullable=True),
        sa.Column("revisado_em", sa.DateTime(timezone=True), nullable=True),
        sa.Column("justificativa", sa.Text(), nullable=True),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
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
            "confianca IS NULL OR (confianca >= 0 AND confianca <= 1)",
            name=op.f("ck_campo_extraido_confianca"),
        ),
        sa.CheckConstraint("linha IS NULL OR linha >= 1", name=op.f("ck_campo_extraido_linha")),
        sa.CheckConstraint("pagina IS NULL OR pagina >= 1", name=op.f("ck_campo_extraido_pagina")),
        sa.CheckConstraint(
            "valor_original IS NOT NULL OR valor_numerico IS NULL",
            name=op.f("ck_campo_extraido_normalizado_sem_original"),
        ),
        sa.ForeignKeyConstraint(
            ["documento_id"],
            ["documento.id"],
            name=op.f("fk_campo_extraido_documento_id_documento"),
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name=op.f("fk_campo_extraido_empresa_id_empresa")
        ),
        sa.ForeignKeyConstraint(
            ["revisado_por_id"],
            ["usuario.id"],
            name=op.f("fk_campo_extraido_revisado_por_id_usuario"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campo_extraido")),
    )
    op.create_index(op.f("ix_campo_extraido_campo"), "campo_extraido", ["campo"], unique=False)
    op.create_index(
        op.f("ix_campo_extraido_documento_id"), "campo_extraido", ["documento_id"], unique=False
    )
    op.create_index(
        op.f("ix_campo_extraido_empresa_id"), "campo_extraido", ["empresa_id"], unique=False
    )
    op.create_index(op.f("ix_campo_extraido_status"), "campo_extraido", ["status"], unique=False)
    op.create_table(
        "item_planilha",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("documento_id", sa.Integer(), nullable=False),
        sa.Column("aba", sa.String(length=120), nullable=False),
        sa.Column("linha", sa.Integer(), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=True),
        sa.Column("unidade_original", sa.String(length=40), nullable=True),
        sa.Column("unidade", sa.String(length=40), nullable=True),
        sa.Column("quantidade", sa.Numeric(precision=18, scale=6), nullable=True),
        sa.Column("coeficiente", sa.Numeric(precision=18, scale=6), nullable=True),
        sa.Column("custo_unitario", sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column(
            # Tipo já criado junto com a tabela campo_extraido.
            "status",
            postgresql.ENUM(name="status_revisao", create_type=False),
            nullable=False,
        ),
        sa.Column("revisado_por_id", sa.Integer(), nullable=True),
        sa.Column("revisado_em", sa.DateTime(timezone=True), nullable=True),
        sa.Column("justificativa", sa.Text(), nullable=True),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "atualizado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("linha >= 1", name=op.f("ck_item_planilha_linha")),
        sa.ForeignKeyConstraint(
            ["documento_id"], ["documento.id"], name=op.f("fk_item_planilha_documento_id_documento")
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"], ["empresa.id"], name=op.f("fk_item_planilha_empresa_id_empresa")
        ),
        sa.ForeignKeyConstraint(
            ["revisado_por_id"],
            ["usuario.id"],
            name=op.f("fk_item_planilha_revisado_por_id_usuario"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_item_planilha")),
        sa.UniqueConstraint("documento_id", "aba", "linha", name="uq_item_planilha_origem"),
    )
    op.create_index(
        op.f("ix_item_planilha_documento_id"), "item_planilha", ["documento_id"], unique=False
    )
    op.create_index(
        op.f("ix_item_planilha_empresa_id"), "item_planilha", ["empresa_id"], unique=False
    )
    op.create_index(op.f("ix_item_planilha_status"), "item_planilha", ["status"], unique=False)
    op.create_table(
        "indicador_origem",
        sa.Column("indicador_id", sa.Integer(), nullable=False),
        sa.Column("campo_extraido_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["campo_extraido_id"],
            ["campo_extraido.id"],
            name=op.f("fk_indicador_origem_campo_extraido_id_campo_extraido"),
        ),
        sa.ForeignKeyConstraint(
            ["indicador_id"],
            ["indicador.id"],
            name=op.f("fk_indicador_origem_indicador_id_indicador"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "indicador_id", "campo_extraido_id", name=op.f("pk_indicador_origem")
        ),
    )
    _exige_tabela_vazia("documento")
    op.add_column("documento", sa.Column("empresa_id", sa.Integer(), nullable=False))
    op.create_index(op.f("ix_documento_empresa_id"), "documento", ["empresa_id"], unique=False)
    op.create_foreign_key(
        op.f("fk_documento_empresa_id_empresa"), "documento", "empresa", ["empresa_id"], ["id"]
    )
    op.add_column("obra", sa.Column("cliente", sa.String(length=200), nullable=True))
    _exige_tabela_vazia("obra")
    op.add_column("obra", sa.Column("empresa_id", sa.Integer(), nullable=False))
    op.create_index(op.f("ix_obra_empresa_id"), "obra", ["empresa_id"], unique=False)
    op.create_foreign_key(
        op.f("fk_obra_empresa_id_empresa"), "obra", "empresa", ["empresa_id"], ["id"]
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_obra_empresa_id_empresa"), "obra", type_="foreignkey")
    op.drop_index(op.f("ix_obra_empresa_id"), table_name="obra")
    op.drop_column("obra", "empresa_id")
    op.drop_column("obra", "cliente")
    op.drop_constraint(op.f("fk_documento_empresa_id_empresa"), "documento", type_="foreignkey")
    op.drop_index(op.f("ix_documento_empresa_id"), table_name="documento")
    op.drop_column("documento", "empresa_id")
    op.drop_table("indicador_origem")
    op.drop_index(op.f("ix_item_planilha_status"), table_name="item_planilha")
    op.drop_index(op.f("ix_item_planilha_empresa_id"), table_name="item_planilha")
    op.drop_index(op.f("ix_item_planilha_documento_id"), table_name="item_planilha")
    op.drop_table("item_planilha")
    op.drop_index(op.f("ix_campo_extraido_status"), table_name="campo_extraido")
    op.drop_index(op.f("ix_campo_extraido_empresa_id"), table_name="campo_extraido")
    op.drop_index(op.f("ix_campo_extraido_documento_id"), table_name="campo_extraido")
    op.drop_index(op.f("ix_campo_extraido_campo"), table_name="campo_extraido")
    op.drop_table("campo_extraido")
    op.drop_index(op.f("ix_indicador_obra_id"), table_name="indicador")
    op.drop_index(op.f("ix_indicador_empresa_id"), table_name="indicador")
    op.drop_table("indicador")
    op.drop_index(op.f("ix_auditoria_usuario_id"), table_name="auditoria")
    op.drop_index("ix_auditoria_entidade", table_name="auditoria")
    op.drop_index(op.f("ix_auditoria_empresa_id"), table_name="auditoria")
    op.drop_index(op.f("ix_auditoria_criado_em"), table_name="auditoria")
    op.drop_table("auditoria")
    op.drop_index(op.f("ix_usuario_perfil_id"), table_name="usuario")
    op.drop_index(op.f("ix_usuario_empresa_id"), table_name="usuario")
    op.drop_table("usuario")
    op.drop_table("perfil")
    op.drop_table("empresa")
    bind = op.get_bind()
    sa.Enum(name="status_revisao").drop(bind, checkfirst=True)
    sa.Enum(name="acao_auditoria").drop(bind, checkfirst=True)
