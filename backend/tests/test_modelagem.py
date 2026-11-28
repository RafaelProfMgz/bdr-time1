from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable

import app.models  # noqa: F401
from app.db.base import Base

# Tabelas globais: não pertencem a uma empresa.
GLOBAIS = {"plano", "usuario", "permissao", "grupo_permissao", "empresa"}
INTERNAS = {"item_busca_pendente"}  # Fila de sincronização acessível pelo dono do banco.


def test_toda_tabela_de_negocio_tem_empresa_id():
    sem_empresa = [
        nome
        for nome, tabela in Base.metadata.tables.items()
        if nome not in GLOBAIS | INTERNAS and "empresa_id" not in tabela.c
    ]
    assert sem_empresa == []


def test_empresa_id_das_tabelas_de_negocio_nao_e_nulo():
    # grupo (padrão do sistema) e logs (sobrevivem à empresa) são as exceções.
    excecoes = {"grupo", "log_acesso", "log_auditoria"}
    anulaveis = [
        nome
        for nome, tabela in Base.metadata.tables.items()
        if nome not in GLOBAIS | INTERNAS | excecoes and tabela.c.empresa_id.nullable
    ]
    assert anulaveis == []


def test_esquema_compila_para_postgres():
    for tabela in Base.metadata.sorted_tables:
        assert str(CreateTable(tabela).compile(dialect=postgresql.dialect()))


def test_logs_nao_tem_chave_estrangeira():
    for nome in ("log_acesso", "log_auditoria"):
        assert not Base.metadata.tables[nome].foreign_keys


def test_toda_tabela_de_empresa_esta_no_rls():
    """Tabela nova com empresa_id precisa de política de RLS (app/db/rls.py)."""
    from app.db import rls

    cobertas = {*rls.PADRAO, *rls.ESPECIAIS, *rls.GLOBAIS_SOMENTE_LEITURA, *GLOBAIS}
    sem_rls = [
        nome
        for nome, tabela in Base.metadata.tables.items()
        if "empresa_id" in tabela.c and nome not in cobertas
    ]
    assert sem_rls == []
    # e nada fica na lista sem existir no modelo
    assert set(rls.PADRAO) <= set(Base.metadata.tables)


def test_mapeamento_dos_modelos_configura():
    """Relacionamentos ambíguos (ex.: FK simples + composta) só quebram em runtime."""
    from sqlalchemy.orm import configure_mappers

    configure_mappers()
