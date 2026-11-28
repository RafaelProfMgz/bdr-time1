"""dados iniciais: planos, grupos de sistema, permissões e a matriz grupo x permissão

Idempotente: pode rodar de novo sem duplicar. Matriz base em docs/migrations/0005_seed.sql,
estendida com as permissões dos cadastros (obra, cliente, fornecedor, insumo, estoque, funcionário).
Preço e custo continuam atrelados a `preco:ver`: o engenheiro não o recebe.

Revision ID: 0003
Revises: 0002
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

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
    ("obra:ver", "Ver obras"),
    ("obra:gerenciar", "Criar e editar obras e alocar funcionários"),
    ("cliente:ver", "Ver clientes"),
    ("cliente:gerenciar", "Criar e editar clientes"),
    ("fornecedor:ver", "Ver fornecedores"),
    ("fornecedor:gerenciar", "Criar e editar fornecedores"),
    ("insumo:ver", "Ver o catálogo de insumos"),
    ("insumo:gerenciar", "Criar e editar insumos e preços por fornecedor"),
    ("estoque:ver", "Ver saldos e movimentos de estoque"),
    ("estoque:movimentar", "Lançar entradas, saídas e ajustes de estoque"),
    ("funcionario:ver", "Ver funcionários e cargos"),
    ("funcionario:gerenciar", "Criar e editar funcionários e cargos"),
]

_TODAS = [codigo for codigo, _ in PERMISSOES]
MATRIZ = {
    "admin": _TODAS,
    "comercial": [
        "projeto:ver", "projeto:exportar",
        "orcamento:ver", "orcamento:criar", "orcamento:exportar",
        "preco:ver",
        "obra:ver", "cliente:ver", "cliente:gerenciar",
        "fornecedor:ver", "insumo:ver", "estoque:ver",
    ],
    "engenheiro": [
        "projeto:ver", "projeto:importar", "projeto:exportar",
        "orcamento:ver",
        "obra:ver", "obra:gerenciar",
        "fornecedor:ver", "insumo:ver", "insumo:gerenciar",
        "estoque:ver", "estoque:movimentar",
        "funcionario:ver",
    ],
}  # fmt: skip


def upgrade() -> None:
    conn = op.get_bind()
    for codigo, nome, max_usuarios, max_buscas in PLANOS:
        conn.execute(
            sa.text(
                "INSERT INTO plano (codigo, nome, max_usuarios, max_buscas_mes) "
                "VALUES (:c, :n, :u, :b) ON CONFLICT (codigo) DO NOTHING"
            ),
            {"c": codigo, "n": nome, "u": max_usuarios, "b": max_buscas},
        )
    for codigo, nome, descricao in GRUPOS:
        # NULLS NOT DISTINCT em (empresa_id, codigo) torna o ON CONFLICT seguro com empresa nula.
        conn.execute(
            sa.text(
                "INSERT INTO grupo (empresa_id, codigo, nome, descricao) "
                "VALUES (NULL, :c, :n, :d) ON CONFLICT (empresa_id, codigo) DO NOTHING"
            ),
            {"c": codigo, "n": nome, "d": descricao},
        )
    for codigo, descricao in PERMISSOES:
        conn.execute(
            sa.text(
                "INSERT INTO permissao (codigo, descricao) VALUES (:c, :d) "
                "ON CONFLICT (codigo) DO NOTHING"
            ),
            {"c": codigo, "d": descricao},
        )
    for grupo, permissoes in MATRIZ.items():
        for permissao in permissoes:
            conn.execute(
                sa.text(
                    "INSERT INTO grupo_permissao (grupo_id, permissao_id) "
                    "SELECT g.id, p.id FROM grupo g, permissao p "
                    "WHERE g.codigo = :g AND g.empresa_id IS NULL AND p.codigo = :p "
                    "ON CONFLICT DO NOTHING"
                ),
                {"g": grupo, "p": permissao},
            )


def downgrade() -> None:
    conn = op.get_bind()
    # Remove só o que não está em uso: empresas em um plano ou membros em um grupo seguram o dado.
    conn.execute(
        sa.text(
            "DELETE FROM grupo_permissao WHERE grupo_id IN "
            "(SELECT id FROM grupo WHERE empresa_id IS NULL AND codigo = ANY(:g))"
        ),
        {"g": list(MATRIZ)},
    )
    conn.execute(
        sa.text(
            "DELETE FROM grupo WHERE empresa_id IS NULL AND codigo = ANY(:g) "
            "AND NOT EXISTS (SELECT 1 FROM membro m WHERE m.grupo_id = grupo.id)"
        ),
        {"g": list(MATRIZ)},
    )
    conn.execute(sa.text("DELETE FROM permissao WHERE codigo = ANY(:p)"), {"p": _TODAS})
    conn.execute(
        sa.text(
            "DELETE FROM plano WHERE codigo = ANY(:c) "
            "AND NOT EXISTS (SELECT 1 FROM empresa e WHERE e.plano_id = plano.id)"
        ),
        {"c": [p[0] for p in PLANOS]},
    )
