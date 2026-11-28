"""seed: planos, grupos de sistema, permissões e matriz (docs/migrations/0005_seed.sql)

Idempotente: pode rodar de novo sem duplicar. Os testes reaproveitam as constantes abaixo.

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# (codigo, nome, max_usuarios, max_buscas_mes); None = ilimitado
PLANOS = [
    ("free", "Free", 3, 100),
    ("pro", "Pro", 20, 2000),
    ("enterprise", "Enterprise", None, None),
]

GRUPOS = [
    ("admin", "Administrador", "Gerencia a empresa, os usuários, a base de dados e os logs"),
    ("comercial", "Comercial", "Busca referências, monta e exporta orçamentos, vê preços"),
    ("engenheiro", "Engenheiro", "Consulta e importa referências técnicas, sem acesso a preços"),
]

PERMISSOES = [
    ("empresa:editar", "Editar dados da empresa"),
    ("membro:gerenciar", "Adicionar, remover e trocar grupo de usuários"),
    ("log:ver", "Ver logs de acesso e auditoria da empresa"),
    ("projeto:ver", "Ver projetos e itens de planilha"),
    ("projeto:importar", "Importar planilhas e documentos"),
    ("projeto:exportar", "Exportar PDF de projetos"),
    ("orcamento:ver", "Ver orçamentos da empresa"),
    ("orcamento:criar", "Criar e editar orçamentos"),
    ("orcamento:exportar", "Exportar orçamentos"),
    ("preco:ver", "Ver custos e preços"),
]

MATRIZ = {
    "admin": [codigo for codigo, _ in PERMISSOES],
    "comercial": [
        "projeto:ver",
        "projeto:exportar",
        "orcamento:ver",
        "orcamento:criar",
        "orcamento:exportar",
        "preco:ver",
    ],
    "engenheiro": ["projeto:ver", "projeto:importar", "projeto:exportar", "orcamento:ver"],
}


def upgrade() -> None:
    bind = op.get_bind()
    for codigo, nome, max_usuarios, max_buscas in PLANOS:
        bind.execute(
            sa.text(
                "INSERT INTO plano (codigo, nome, max_usuarios, max_buscas_mes) "
                "VALUES (:c, :n, :u, :b) ON CONFLICT (codigo) DO NOTHING"
            ),
            {"c": codigo, "n": nome, "u": max_usuarios, "b": max_buscas},
        )
    for codigo, nome, descricao in GRUPOS:
        bind.execute(
            sa.text(
                "INSERT INTO grupo (empresa_id, codigo, nome, descricao) "
                "VALUES (NULL, :c, :n, :d) ON CONFLICT (empresa_id, codigo) DO NOTHING"
            ),
            {"c": codigo, "n": nome, "d": descricao},
        )
    for codigo, descricao in PERMISSOES:
        bind.execute(
            sa.text(
                "INSERT INTO permissao (codigo, descricao) VALUES (:c, :d) "
                "ON CONFLICT (codigo) DO NOTHING"
            ),
            {"c": codigo, "d": descricao},
        )
    for grupo, permissoes in MATRIZ.items():
        for permissao in permissoes:
            bind.execute(
                sa.text(
                    "INSERT INTO grupo_permissao (grupo_id, permissao_id) "
                    "SELECT g.id, p.id FROM grupo g, permissao p "
                    "WHERE g.codigo = :g AND g.empresa_id IS NULL AND p.codigo = :p "
                    "ON CONFLICT DO NOTHING"
                ),
                {"g": grupo, "p": permissao},
            )


def downgrade() -> None:
    # Remove só o que o seed criou; grupos de empresas (pós-MVP) ficam.
    bind = op.get_bind()
    bind.execute(
        sa.text(
            "DELETE FROM grupo_permissao WHERE grupo_id IN "
            "(SELECT id FROM grupo WHERE empresa_id IS NULL AND codigo = ANY(:g))"
        ),
        {"g": list(MATRIZ)},
    )
    bind.execute(
        sa.text("DELETE FROM permissao WHERE codigo = ANY(:p)"), {"p": [c for c, _ in PERMISSOES]}
    )
    bind.execute(
        sa.text("DELETE FROM grupo WHERE empresa_id IS NULL AND codigo = ANY(:g)"),
        {"g": [c for c, _, _ in GRUPOS]},
    )
    bind.execute(
        sa.text("DELETE FROM plano WHERE codigo = ANY(:c)"), {"c": [c for c, *_ in PLANOS]}
    )
