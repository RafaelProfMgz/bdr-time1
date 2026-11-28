"""Ranking por similaridade (M9): casos com resposta conhecida, sem valores inventados."""

import math

import pytest

from app.scripts.dados_demo_similaridade import OBRAS, PEDIDO
from app.services import similaridade
from app.services.similaridade import ranquear


def _obra(i, tipologia="armazem", **params):
    return {"id": i, "nome": f"Obra {i}", "tipologia": tipologia, "parametros": params}


def test_obra_esperada_fica_no_topo():
    """Critério de sucesso do MoSCoW: a obra esperada aparece no top 5."""
    r = ranquear(PEDIDO, OBRAS)
    nomes = [x.nome for x in r.resultados]
    assert nomes[0] == "Armazém Alfa"
    assert set(nomes[:3]) == {"Armazém Alfa", "Armazém Beta", "Armazém Gama"}


def test_filtra_tipologia_antes_do_ranking():
    r = ranquear(PEDIDO, OBRAS)
    assert all("Silo" not in x.nome and "Barracão" not in x.nome for x in r.resultados)
    assert r.descartadas_por_filtro == 2


def test_filtro_extra_por_uf():
    r = ranquear(PEDIDO, OBRAS, filtros=("tipologia", "uf"))
    assert {x.nome for x in r.resultados} >= {"Armazém Alfa", "Armazém Gama"}
    assert all(o["uf"] == "MT" for o in OBRAS if o["nome"] in {x.nome for x in r.resultados})


def test_campo_ausente_nao_vira_zero_nem_media():
    """Obra com capacidade ausente: a comparação usa só os campos presentes."""
    pedido = {"tipologia": "armazem", "parametros": {"area_m2": 1000, "capacidade_t": 2000}}
    obras = [_obra(1, area_m2=1000, capacidade_t=None), _obra(2, area_m2=1000, capacidade_t=0)]
    r = ranquear(pedido, obras)
    sem_cap = next(x for x in r.resultados if x.obra_id == 1)
    assert sem_cap.ausentes == ["capacidade_t"]
    comp = {c.campo: c for c in sem_cap.comparacoes}
    assert comp["capacidade_t"].valor_obra is None  # continua "não identificado"
    assert comp["capacidade_t"].diferenca_percentual is None
    # a obra com capacidade 0 (valor real, muito diferente) fica atrás da que não informou
    assert r.resultados[0].obra_id == 1


def test_obra_sem_nenhum_campo_comparavel_vai_para_o_fim():
    r = ranquear(PEDIDO, OBRAS)
    ultima = r.resultados[-1]
    assert ultima.nome == "Armazém Eta (sem medidas)"
    assert ultima.similaridade is None and ultima.distancia is None


def test_pedido_igual_a_obra_tem_similaridade_maxima():
    pedido = {"tipologia": "armazem", "parametros": {"area_m2": 1500, "capacidade_t": 3000}}
    r = ranquear(pedido, [_obra(1, area_m2=1500, capacidade_t=3000), _obra(2, area_m2=900)])
    assert r.resultados[0].similaridade == 1.0
    assert r.resultados[0].coincidentes == ["area_m2", "capacidade_t"]


def test_peso_muda_a_ordem():
    pedido = {"tipologia": "armazem", "parametros": {"area_m2": 1000, "altura_m": 10}}
    obras = [_obra(1, area_m2=1000, altura_m=16), _obra(2, area_m2=1400, altura_m=10)]
    pesa_area = ranquear(pedido, obras, pesos={"area_m2": 10, "altura_m": 1})
    pesa_altura = ranquear(pedido, obras, pesos={"area_m2": 1, "altura_m": 10})
    assert pesa_area.resultados[0].obra_id == 1
    assert pesa_altura.resultados[0].obra_id == 2


def test_alerta_de_engenharia_acima_de_30_por_cento():
    r = ranquear(PEDIDO, OBRAS)
    delta = next(x for x in r.resultados if x.nome == "Armazém Delta")
    alfa = next(x for x in r.resultados if x.nome == "Armazém Alfa")
    assert delta.requer_validacao_engenharia is True
    assert alfa.requer_validacao_engenharia is False
    area = next(c for c in delta.comparacoes if c.campo == "area_m2")
    assert area.diferenca_percentual == 1.0 and area.situacao == "alerta"


def test_situacao_por_faixa_de_diferenca():
    c = similaridade._comparar
    assert c("x", 100, 105).situacao == "coincidente"
    assert c("x", 100, 120).situacao == "diferente"
    assert c("x", 100, 140).situacao == "alerta"
    assert c("x", 100, None).situacao == "ausente"


def test_pedido_sem_parametros_nao_inventa_ranking():
    r = ranquear({"tipologia": "armazem_graneleiro", "parametros": {}}, OBRAS)
    assert r.campos_usados == []
    assert all(x.similaridade is None for x in r.resultados)
    assert "area_m2" in r.lacunas_do_pedido


def test_lacunas_do_pedido_listam_o_que_faltou():
    r = ranquear(PEDIDO, OBRAS)
    assert "estacas_qtd" in r.lacunas_do_pedido
    assert "area_m2" not in r.lacunas_do_pedido


def test_sem_candidatas_da_tipologia():
    r = ranquear({"tipologia": "usina", "parametros": {"area_m2": 1}}, OBRAS)
    assert r.resultados == [] and r.descartadas_por_filtro == len(OBRAS)


def test_valores_invalidos_sao_tratados_como_ausentes():
    pedido = {"tipologia": "armazem", "parametros": {"area_m2": 1000, "altura_m": "abc"}}
    obras = [_obra(1, area_m2="1000"), _obra(2, area_m2=float("nan"))]
    r = ranquear(pedido, obras)
    assert r.campos_usados == ["area_m2"]
    assert r.resultados[0].obra_id == 1 and r.resultados[1].similaridade is None


def test_ordem_e_deterministica_e_respeita_limite():
    a = [x.nome for x in ranquear(PEDIDO, OBRAS).resultados]
    b = [x.nome for x in ranquear(PEDIDO, list(reversed(OBRAS))).resultados]
    assert a == b
    assert len(ranquear(PEDIDO, OBRAS, limite=3).resultados) == 3


def test_similaridade_entre_0_e_1_e_decrescente():
    sims = [x.similaridade for x in ranquear(PEDIDO, OBRAS).resultados if x.similaridade]
    assert all(0 < s <= 1 for s in sims)
    assert sims == sorted(sims, reverse=True)


def test_nao_usa_imputer():
    """Regra do projeto: busca sem imputer (seção 1.5 do plano)."""
    import inspect

    fonte = inspect.getsource(similaridade)
    assert "SimpleImputer" not in fonte and "KNNImputer" not in fonte
    assert "IterativeImputer" not in fonte


@pytest.mark.parametrize("n", [10, 1000, 20000])
def test_desempenho_abaixo_de_1_segundo(n):
    """MoSCoW: busca abaixo de 1 s; aqui o ranking puro com n candidatas."""
    import random
    import time

    random.seed(1)
    obras = [
        _obra(
            i,
            area_m2=random.uniform(500, 9000),
            capacidade_t=random.choice([None, 4000.0]),
            comprimento_m=random.uniform(20, 120),
        )
        for i in range(n)
    ]
    pedido = {
        "tipologia": "armazem",
        "parametros": {"area_m2": 2400, "capacidade_t": 5000, "comprimento_m": 60},
    }
    t0 = time.perf_counter()
    r = ranquear(pedido, obras)
    assert time.perf_counter() - t0 < 1.0
    assert len(r.resultados) == 10 and not math.isnan(r.resultados[0].distancia)


def test_obra_com_poucos_campos_nao_supera_obra_completa():
    """Regressão: nan_euclidean sozinho punha a obra com metade das medidas no topo."""
    r = ranquear(PEDIDO, OBRAS)
    gama = next(x for x in r.resultados if x.nome == "Armazém Gama")
    alfa = next(x for x in r.resultados if x.nome == "Armazém Alfa")
    assert gama.cobertura == 0.5 and alfa.cobertura == 1.0
    assert alfa.similaridade > gama.similaridade
    assert gama.distancia < alfa.distancia  # a distância pura favoreceria o Gama
