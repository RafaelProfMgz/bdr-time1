"""Leitura das propostas comerciais pelo seed da BDR. Textos sintéticos, sem dados reais."""

from datetime import date
from decimal import Decimal
from pathlib import Path

from app.popular_bdr import (
    codigo_da_pasta,
    conflitos,
    extrair_proposta,
    nome_proprio,
    numero_br,
)

TEXTO = [
    (1, "ARMAZENAGEM EM SILO"),
    (2, "Local da Obra: Fazenda Exemplo – Cidade de TESTE do Sul - XX"),
    (2, "Objeto: Execução de uma unidade de recebimento, armazenagem e expedição de grãos"),
    (2, "Resumo: Fornecimento de 01 silo com capacidade de 10.000 sacas e uma balança"),
    (3, "Matriz de responsabilidades"),
    (5, "Execução de 01 base para silo fundo plano, diâmetro Ø=12,50m. Abrangendo:"),
    (5, "Estacas hélice continua com profundidade de 8m"),
    (6, "Estrutura para cobertura e fechamento da Casa de Máquinas 120,5m² em planta."),
    (6, "2.2 Base para secador 40ton/h"),
    (6, "Execução de 01 bases para pré-limpeza de 60ton/h"),
    (9, "Validade da Proposta 05/03/2025."),
]


def _proposta(nome="PTC 25_001_R3 - Fazenda Exemplo - Fase B.pdf", linhas=TEXTO):
    return extrair_proposta(Path("/obra") / nome, linhas)


def _campos(p):
    return {c.campo: (c.valor, c.unidade, c.pagina) for c in p.campos}


def test_cabecalho_da_proposta():
    p = _proposta()
    assert (p.numero, p.revisao, p.fase) == ("25_001", "R03", "Fase B")
    assert (p.cidade, p.uf) == ("Cidade de Teste do Sul", "XX")
    assert p.objeto.startswith("Execução de uma unidade")
    assert p.resumo.startswith("Fornecimento de 01 silo")
    assert p.validade == date(2025, 3, 5)


def test_campos_tecnicos_com_unidade_pagina_e_trecho():
    p = _proposta()
    campos = _campos(p)
    assert campos["capacidade_sacas"] == ("10000", "sc", 2)
    assert campos["capacidade"] == ("600", "t", 2)  # saca de 60 kg
    assert campos["diametro_silo"] == ("12.5", "m", 5)
    assert campos["area_casa_maquinas"] == ("120.5", "m²", 6)
    assert campos["vazao_secador"] == ("40", "t/h", 6)
    assert campos["vazao_pre_limpeza"] == ("60", "t/h", 6)
    assert campos["fundacao"][0] == "Estaca hélice contínua"
    assert campos["tipologia"][0] == "Unidade de beneficiamento de grãos"
    assert all(c.trecho for c in p.campos)


def test_campo_ausente_nao_vira_valor():
    p = _proposta(linhas=[(1, "Local da Obra: sem cidade"), (1, "Objeto: reforma de escritório")])
    assert p.cidade is None and p.uf is None and p.validade is None
    assert p.campos == []


def test_conflito_entre_revisoes():
    outra = [(2, "Local da Obra: Fazenda Exemplo – Outra Cidade - XX"), *TEXTO[2:]]
    a = _proposta()
    b = _proposta("PTC 25_001_R4 - Fazenda Exemplo - Fase B.pdf", outra)
    achados = conflitos([a, b])
    assert len(achados) == 1 and achados[0].startswith("cidade:")


def test_auxiliares():
    assert numero_br("53.275") == Decimal("53275")
    assert numero_br("18,42") == Decimal("18.42")
    assert numero_br("abc") is None
    assert nome_proprio("vila NOVA do sul") == "Vila Nova do Sul"
    assert codigo_da_pasta("723 - Unidade X") == "723"
    assert codigo_da_pasta("Sem número") is None
