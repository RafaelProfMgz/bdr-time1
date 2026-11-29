"""Isolamento por empresa no Postgres (Row Level Security).

Como funciona
- A API conecta com `DB_APP_USER`, um usuário comum (sem superuser, sem ser dono das tabelas).
  O dono e superusers ignoram o RLS, por isso o app nunca conecta como dono.
- A cada transação o app informa quem é (`app.empresa_id`, `app.usuario_id`, `app.firebase_uid`,
  ver `app/db/tenant.py`). As políticas comparam `empresa_id` da linha com esse valor.
- Sem contexto, `app_empresa_id()` é NULL e nenhuma linha passa: falha fechada.
- Leitura e escrita são checadas (USING e WITH CHECK): uma empresa não lê nem grava na outra.

Tabela nova com `empresa_id`: registre-a em `PADRAO` (ou em `ESPECIAIS`, se precisar de política
própria) e crie a migração com `sql_habilitar_padrao`. Um teste falha se esquecer.
"""

# Política padrão: só enxerga e grava linhas da empresa ativa.
PADRAO: tuple[str, ...] = (
    "cargo",
    "cliente",
    "fornecedor",
    "funcionario",
    "obra",
    "obra_funcionario",
    "documento",
    "item_planilha",
    "campo_extraido",
    "planilha_linha",
    "proposta_obra",
    "documento_texto",
    "insumo",
    "insumo_fornecedor",
    "deposito",
    "estoque_saldo",
    "estoque_movimento",
    "orcamento",
    "orcamento_item",
    "orcamento_referencia",
    "orcamento_item_origem",
    "centro_custo",
    "centro_custo_descricao",
    "controle_proposta",
    "custo_centro_obra",
    "quantitativo_servico",
    "custo_insumo_referencia",
    "obra_indicador",
    "armazem_graneleiro",
    "documento_vinculo",
    "orcamento_planilha_item",
)

# Têm política própria (ver migração 0004): acesso, onboarding e logs.
ESPECIAIS: tuple[str, ...] = (
    "empresa",
    "usuario",
    "membro",
    "grupo",
    "log_acesso",
    "log_auditoria",
)

# Globais, sem empresa: leitura para todos; escrita só pelo dono (migrações e seed).
GLOBAIS_SOMENTE_LEITURA: tuple[str, ...] = ("plano", "permissao", "grupo_permissao")

# O app só insere e lê: nunca altera nem apaga.
SOMENTE_INSERCAO: tuple[str, ...] = ("log_acesso", "log_auditoria", "estoque_movimento")

FUNCOES = {
    "app_empresa_id": "app.empresa_id",
    "app_usuario_id": "app.usuario_id",
}


def sql_funcoes() -> list[str]:
    """Funções que leem o contexto da transação. Vazio ou ausente vira NULL."""
    sqls = [
        f"CREATE OR REPLACE FUNCTION {nome}() RETURNS uuid LANGUAGE sql STABLE AS "
        f"$$ SELECT NULLIF(current_setting('{chave}', true), '')::uuid $$"
        for nome, chave in FUNCOES.items()
    ]
    sqls.append(
        "CREATE OR REPLACE FUNCTION app_firebase_uid() RETURNS text LANGUAGE sql STABLE AS "
        "$$ SELECT NULLIF(current_setting('app.firebase_uid', true), '') $$"
    )
    return sqls


def sql_habilitar_padrao(tabela: str) -> list[str]:
    return [
        f"ALTER TABLE {tabela} ENABLE ROW LEVEL SECURITY",
        f"CREATE POLICY isolamento_empresa ON {tabela} "
        "USING (empresa_id = app_empresa_id()) WITH CHECK (empresa_id = app_empresa_id())",
    ]


def sql_desabilitar(tabela: str) -> list[str]:
    return [
        f"DROP POLICY IF EXISTS isolamento_empresa ON {tabela}",
        f"ALTER TABLE {tabela} DISABLE ROW LEVEL SECURITY",
    ]


def sql_conceder(tabela: str, usuario: str) -> list[str]:
    """Permissões do usuário do app numa tabela. `usuario` deve vir já citado (format %I)."""
    sqls = [f"GRANT SELECT, INSERT, UPDATE, DELETE ON {tabela} TO {usuario}"]
    if tabela in SOMENTE_INSERCAO:
        sqls = [f"GRANT SELECT, INSERT ON {tabela} TO {usuario}"]
    if tabela in GLOBAIS_SOMENTE_LEITURA:
        sqls = [f"GRANT SELECT ON {tabela} TO {usuario}"]
    return sqls
