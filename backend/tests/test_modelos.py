"""Testes do modelo de dados (etapa 1.5), sem banco: metadata e cadeia de migrações."""

from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory

import app.models as modelos
from app.db.base import Base

BACKEND = Path(__file__).resolve().parent.parent


def _scripts() -> ScriptDirectory:
    return ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini")))


def test_tabelas_da_etapa_1_5_registradas():
    esperadas = {
        "obra",
        "documento",
        "campo_extraido",
        "item_planilha",
        "indicador",
        "indicador_origem",
        "usuario",
        "empresa",
        "plano",
        "grupo",
        "permissao",
        "grupo_permissao",
        "membro",
        "log_acesso",
        "log_auditoria",
    }
    assert esperadas <= set(Base.metadata.tables)


def test_migracoes_tem_uma_unica_cabeca():
    assert len(_scripts().get_heads()) == 1


def test_seed_de_acesso_bate_com_a_spec():
    """docs/migrations: admin tem tudo; engenheiro não vê preço; o grupo admin existe."""
    seed = _scripts().get_revision("0006").module
    permissoes = {c for c, _ in seed.PERMISSOES}
    assert set(seed.MATRIZ["admin"]) == permissoes
    assert "preco:ver" not in seed.MATRIZ["engenheiro"]
    assert "membro:gerenciar" not in seed.MATRIZ["comercial"]
    assert set(seed.MATRIZ) == {c for c, _, _ in seed.GRUPOS}
    assert modelos.GRUPO_ADMIN in seed.MATRIZ
    assert modelos.PLANO_PADRAO in {c for c, *_ in seed.PLANOS}
    for codigo in permissoes:
        assert codigo.count(":") == 1 and codigo == codigo.lower()


def test_campo_extraido_aceita_lacuna_sem_valor_presumido():
    """'Não identificado' é valor nulo; nenhuma coluna de valor tem default."""
    tabela = Base.metadata.tables["campo_extraido"]
    for coluna in ("valor_original", "valor_numerico", "unidade", "confianca"):
        assert tabela.c[coluna].nullable
        assert tabela.c[coluna].default is None
        assert tabela.c[coluna].server_default is None


def test_valor_extraido_sempre_aponta_para_um_documento():
    for nome in ("campo_extraido", "item_planilha"):
        coluna = Base.metadata.tables[nome].c.documento_id
        assert not coluna.nullable
        assert {fk.column.table.name for fk in coluna.foreign_keys} == {"documento"}


def test_constraints_de_evidencia_existem():
    nomes = {c.name for c in Base.metadata.tables["campo_extraido"].constraints}
    assert {
        "ck_campo_extraido_confianca",
        "ck_campo_extraido_pagina",
        "ck_campo_extraido_normalizado_sem_original",
    } <= nomes
    nomes_item = {c.name for c in Base.metadata.tables["item_planilha"].constraints}
    assert "uq_item_planilha_origem" in nomes_item


def test_somente_aprovado_e_corrigido_sao_consultaveis():
    assert set(modelos.STATUS_CONSULTAVEIS) == {
        modelos.StatusRevisao.APROVADO,
        modelos.StatusRevisao.CORRIGIDO,
    }


def test_logs_sao_imutaveis_e_sem_fk():
    """Só INSERT e sem FK: o log sobrevive à exclusão do usuário ou da empresa."""
    for nome in ("log_acesso", "log_auditoria"):
        tabela = Base.metadata.tables[nome]
        assert "atualizado_em" not in tabela.c
        assert not tabela.foreign_keys, nome


# Tabelas sem empresa obrigatória: globais, de vínculo ou de log (sem FK de propósito).
TABELAS_GLOBAIS = {
    "plano",
    "empresa",
    "usuario",
    "grupo",
    "permissao",
    "grupo_permissao",
    "log_acesso",
    "log_auditoria",
    "indicador_origem",
    "alembic_version",
}


def test_toda_tabela_de_dominio_tem_empresa_id():
    """M2 do MoSCoW: isolamento multiempresa em toda tabela de domínio."""
    for nome, tabela in Base.metadata.tables.items():
        if nome in TABELAS_GLOBAIS:
            continue
        assert "empresa_id" in tabela.c, nome
        fks = {fk.column.table.name for fk in tabela.c.empresa_id.foreign_keys}
        assert fks == {"empresa"}, nome
        assert not tabela.c.empresa_id.nullable, nome


def test_usuario_usa_firebase_e_nao_guarda_senha():
    colunas = set(Base.metadata.tables["usuario"].c.keys())
    assert "firebase_uid" in colunas
    assert not {c for c in colunas if "senha" in c}
