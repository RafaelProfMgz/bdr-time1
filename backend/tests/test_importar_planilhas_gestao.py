"""Leitura das planilhas de gestão, sem banco. Todos os valores são inventados."""

import datetime as dt
from decimal import Decimal

from app.importar_planilhas_gestao import (
    achar_cabecalho,
    ano,
    chave,
    extrair,
    numero,
    referencia_obra,
    status_da_obra,
    texto,
)


def test_texto_ignora_erros_e_tira_ponto_zero():
    assert texto(644.0) == "644"
    assert texto("  Barracão\n com   varanda ") == "Barracão com varanda"
    assert texto("#REF!") is None
    assert texto("") is None
    assert texto(None) is None
    assert texto("0x7") is None  # #DIV/0! como o pyxlsb devolve (.xlsb)


def test_numero_so_aceita_numero_de_verdade():
    assert numero(12.5) == Decimal("12.5")
    assert numero("3,75") == Decimal("3.75")
    assert numero("Preencher Custos") is None
    assert numero(float("nan")) is None
    assert numero(True) is None
    assert numero(10**20) is None  # não cabe nas colunas: nulo, nunca truncado


def test_ano_de_dois_digitos_e_do_seculo_atual():
    assert ano(22) == 2022
    assert ano(2026) == 2026
    assert ano("x") is None
    assert ano(22.5) is None


def test_referencia_obra_exige_numero_no_inicio():
    assert referencia_obra("900 - SPE EXEMPLO - ARMAZÉM") == ("900", "900 - SPE EXEMPLO - ARMAZÉM")
    assert referencia_obra("901 OBRA SEM TRAÇO") == ("901", "901 OBRA SEM TRAÇO")
    assert referencia_obra(" - SEM NÚMERO AZ 01") is None
    assert referencia_obra(902) is None  # só o número, sem nome


def test_status_da_obra_mapeia_so_o_que_conhece():
    assert status_da_obra("Finalizada") == "concluida"
    assert status_da_obra("Em execução") == "em_andamento"
    assert status_da_obra("Ativa") == "em_andamento"
    assert status_da_obra("Suspensa") is None  # desconhecido: não presume


def test_chave_normaliza_cabecalho():
    assert chave("CUSTO ORÇ/M² CIVIL") == "custo_orc_m2_civil"
    assert chave("% Desvio Orçado") == "desvio_orcado"


def test_achar_cabecalho_numera_repetidos():
    linhas = [(1, ("Título",)), (2, ("Obra", "30", "60", "30", "60"))]
    pos, mapa = achar_cabecalho(linhas, ("Obra",))
    assert pos == 1
    assert mapa == {"obra": 0, "30": 1, "60": 2, "30 (2)": 3, "60 (2)": 4}


def _controle():
    cab = ("Ano", "Nº Proposta", "Cliente", "Descrição Obra", "Estado", "Solicitação",
           "Status Orçamento", "Nº Sienge", "Concreto", "Coluna Livre")  # fmt: skip
    return {
        "Controle Orçamentos": [
            (1, cab),
            (
                2,
                (
                    24,
                    "001",
                    "Cliente Exemplo",
                    "Galpão",
                    "MT",
                    dt.datetime(2024, 3, 1),
                    "Aceito",
                    900.0,
                    120.5,
                    "anotação",
                ),
            ),  # fmt: skip
            (3, (None, None, "linha sem ano", None, None, None, None, None, None, None)),
            (
                4,
                (25, "002", "Outro", "Silo", "Mato Grosso", None, "Cancelado", None, "#REF!", None),
            ),  # fmt: skip
        ]
    }


def test_controle_de_propostas():
    ext = extrair(_controle())
    regs = ext.registros["controle_proposta"]
    assert [r["linha"] for r in regs] == [2, 4]  # linha sem ano/número fica de fora
    p = regs[0]
    assert p["ano"] == 2024 and p["numero"] == "001" and p["uf"] == "MT"
    assert p["solicitacao"] == dt.date(2024, 3, 1)
    assert p["concreto_m3"] == Decimal("120.5")
    assert p["obra_codigo"] == "900" and p["_obra"] == ("900", None)
    assert p["extras"] == {"Coluna Livre": "anotação"}
    q = regs[1]
    assert q["uf"] is None  # "Mato Grosso" não é sigla: não converte
    assert q["concreto_m3"] is None  # #REF! vira nulo
    assert q["_obra"] is None
    assert ext.abas_lidas == ["Controle Orçamentos"]


def test_indicadores_com_grupos_e_obra_com_status():
    abas = {
        "Histórico Geral": [
            (1, ("OBRA", "STATUS", "CLASSE CUSTO", "ÁREA CONSTRUÍDA", "CUSTO ORÇADO CIVIL")),
            (2, ("900 - OBRA EXEMPLO", "Finalizada", "Armazenagem", 1000.0, 0)),
        ],
        "Armazéns Graneleiros": [
            (1, ("ARMAZENS", None, "ESTACAS", None)),
            (2, ("Ano", "Obra", "Tipo de Estaca", "Fck Estaca")),
            (3, (2021, " - SEM NÚMERO AZ 01", "Hélice", 20)),
        ],
    }
    ext = extrair(abas)
    assert ext.obras_com_status == {"900": ("900 - OBRA EXEMPLO", "concluida", "Armazenagem")}
    inds = ext.registros["obra_indicador"]
    geral = {r["indicador"]: r for r in inds if r["fonte"] == "historico_geral"}
    assert geral["ÁREA CONSTRUÍDA"]["valor"] == Decimal("1000.0")
    assert geral["CUSTO ORÇADO CIVIL"]["valor"] == 0  # zero da planilha fica zero
    assert geral["STATUS"]["valor_texto"] == "Finalizada"
    assert "OBRA" not in geral  # a coluna da obra não vira indicador
    arm = {r["indicador"]: r for r in inds if r["fonte"] == "armazens_graneleiros"}
    assert arm["Fck Estaca"]["grupo"] == "ESTACAS" and arm["Fck Estaca"]["coluna"] == 4
    assert arm["Ano"]["grupo"] == "ARMAZENS"
    assert arm["Fck Estaca"]["_obra"] is None  # sem número: fica só o texto original
    assert arm["Fck Estaca"]["obra_referencia"] == "- SEM NÚMERO AZ 01"


def test_relatorio_cop_acha_a_obra_acima_do_cabecalho():
    abas = {
        "Relatório R01": [
            (1, ("CONTROLE QUANTITATIVOS",)),
            (4, ("Obra", "900 OBRA EXEMPLO", "Erro de Orçamento", -10.0)),
            (
                8,
                (
                    "Unidade Construtiva",
                    "Etapa",
                    "Item",
                    "Descrição Serviço",
                    "Código GC",
                    "Un.",
                    "Qtd Orçado",
                    "R$ Orç.",
                    "Qtd Projeto",
                ),
            ),  # fmt: skip
            (9, ("GALPÃO", "Fundações", "1.1", "Concreto fck 30", 501.0, "m³", 10.0, 5000.0, None)),
            (10, ("GALPÃO", None, None, None, None, None, None, None, None)),
        ]
    }
    ext = extrair(abas)
    assert ext.obra_do_documento == "900"
    (q,) = ext.registros["quantitativo_servico"]
    assert q["codigo_gc"] == "501" and q["unidade"] == "m³"
    assert q["quantidade_orcada"] == Decimal("10.0") and q["valor_orcado"] == Decimal("5000.0")
    assert q["quantidade_projeto"] is None


def test_aba_desconhecida_fica_so_na_forma_bruta():
    linhas = [(1, ("Mês", "Atividade", None)), (3, (dt.date(2026, 1, 5), "x"))]
    ext = extrair({"Cronograma": linhas})
    assert ext.abas_ignoradas == ["Cronograma"]
    assert set(ext.registros) == {"planilha_linha"}
    brutas = ext.registros["planilha_linha"]
    assert [(b["linha"], b["valores"]) for b in brutas] == [
        (1, ["Mês", "Atividade"]),  # células vazias do fim saem
        (3, ["2026-01-05", "x"]),
    ]


def test_orcamento_com_memorial_e_custo_sienge():
    abas = {
        "Orçamento": [
            (
                1,
                (
                    "Memorial de Cálculo",
                    None,
                    10,
                    0,
                    "Item",
                    "GC",
                    "Descrição",
                    "Qtde",
                    "un",
                    "Custo unit insumo",
                    "Material",
                    "MDO",
                    "Venda total",
                ),
            ),  # fmt: skip
            (
                2,
                (
                    None,
                    None,
                    None,
                    1,
                    "1.0",
                    "1.0",
                    "GALPÃO FICTO",
                    100.0,
                    "m²",
                    50.0,
                    10.0,
                    5.0,
                    9000.0,
                ),
            ),  # fmt: skip
            (
                5,
                (
                    "Comprimento do galpão",
                    "m",
                    40,
                    4,
                    "1.1.1.1",
                    501,
                    "Concreto fck 30",
                    12.5,
                    "m³",
                    600.0,
                    7500.0,
                    0,
                    None,
                ),
            ),  # fmt: skip
        ],
        "Custo Sienge": [
            (
                1,
                (
                    "Nível",
                    "Coluna1",
                    "Descrição",
                    "Cód. auxiliar referência",
                    "Unidade",
                    "Quant. orçada",
                    "Preço unitário",
                    "Preço total",
                ),
            ),  # fmt: skip
            (10, (4, "01.001.001.001", "Motoniveladora", 385, "mês", 0.5, 1000.0, 500.0)),
        ],
    }
    ext = extrair(abas)
    titulo, servico, sienge = ext.registros["orcamento_planilha_item"]
    assert titulo["nivel"] == "1" and titulo["memorial_parametro"] is None
    assert servico["codigo_gc"] == "501" and servico["quantidade"] == Decimal("12.5")
    assert servico["memorial_parametro"] == "Comprimento do galpão"
    assert servico["memorial_unidade"] == "m" and servico["memorial_valor"] == 40
    assert sienge["fonte"] == "custo_sienge" and sienge["item"] == "01.001.001.001"
    assert sienge["codigo_gc"] == "385" and sienge["custo_total"] == Decimal("500.0")
    assert len(ext.registros["planilha_linha"]) == 5  # e todas as linhas brutas


def test_insumos_ignoram_cabecalho_repetido():
    cab = ("Centro de Custo", "Materiais", "R$/un", "un", "Qtd.", "Custo Orçado", "FD",
           "Referência")  # fmt: skip
    ext = extrair(
        {
            "Materiais": [
                (1, cab),
                (2, (601, "Aço CA-50", 6.5, "kg", 100.0, 650.0, "x", "PROPOSTA")),
                (90, cab),  # a planilha repete o cabeçalho no meio
                (106, (None, "CUSTO TOTAL ORÇADO MATERIAIS", None, None, None, 650.0)),
                (108, ("Centro de Custo", "Materiais Mobilização", "R$/un", "un", "Qtd.")),
                (109, (207, "Licença prévia", None, "vb", 1.0, None)),
            ]
        }
    )
    item, licenca = ext.registros["custo_insumo_referencia"]  # total e subcabeçalho ficam fora
    assert item["descricao"] == "Aço CA-50" and item["referencia"] == "PROPOSTA"
    assert licenca["preco_unitario"] is None  # item real sem preço na planilha: fica sem preço
