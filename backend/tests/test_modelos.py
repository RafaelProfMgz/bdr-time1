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
        "perfil",
        "auditoria",
        "empresa",
    }
    assert esperadas <= set(Base.metadata.tables)


def test_migracoes_tem_uma_unica_cabeca():
    assert len(_scripts().get_heads()) == 1


def test_perfis_semeados_batem_com_o_enum():
    revisao = _scripts().get_revision("0002")
    codigos = {p["codigo"] for p in revisao.module.PERFIS}
    assert codigos == {c.value for c in modelos.CodigoPerfil}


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


def test_auditoria_e_imutavel():
    assert "atualizado_em" not in Base.metadata.tables["auditoria"].c


TABELAS_GLOBAIS = {"empresa", "perfil", "indicador_origem", "alembic_version"}


def test_toda_tabela_de_dominio_tem_empresa_id():
    """M2 do MoSCoW: isolamento multiempresa em toda tabela de domínio."""
    for nome, tabela in Base.metadata.tables.items():
        if nome in TABELAS_GLOBAIS:
            continue
        assert "empresa_id" in tabela.c, nome
        fks = {fk.column.table.name for fk in tabela.c.empresa_id.foreign_keys}
        assert fks == {"empresa"}, nome
        if nome != "auditoria":
            assert not tabela.c.empresa_id.nullable, nome


def test_usuario_usa_firebase_e_nao_guarda_senha():
    colunas = set(Base.metadata.tables["usuario"].c.keys())
    assert "firebase_uid" in colunas
    assert not {c for c in colunas if "senha" in c}
