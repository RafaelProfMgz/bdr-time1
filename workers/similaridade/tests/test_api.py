import json

import pytest

from similaridade.algoritmo import VERSAO_ALGORITMO, Chaves
from tests.conftest import candidato, pedido_json, sorteio

CHAVES = Chaves(tipologia="Armazém graneleiro", area=4800.0, uf="SP")


def post(client, corpo):
    return client.post("/v1/ranquear", json=corpo)


def test_health(client):
    resposta = client.get("/health")
    assert resposta.status_code == 200
    assert resposta.json() == {"status": "ok", "versao_algoritmo": VERSAO_ALGORITMO}


def test_sem_rotas_de_documentacao(client):
    for caminho in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(caminho).status_code == 404


def test_formato_da_resposta_e_nulos_na_entrada(client):
    candidatos = [
        candidato("obra-a", area=4900.0, uf="SP"),
        candidato("obra-b", area=None, uf=None),
    ]
    corpo = pedido_json(CHAVES, candidatos)
    assert corpo["candidatos"][1]["area"] is None
    resposta = post(client, corpo)
    assert resposta.status_code == 200
    dados = resposta.json()
    assert set(dados) == {"versao_algoritmo", "resultados"}
    assert dados["versao_algoritmo"] == VERSAO_ALGORITMO
    primeiro, segundo = dados["resultados"]
    assert set(primeiro) == {"id", "similaridade", "comparados", "ausentes"}
    assert primeiro["id"] == "obra-a"
    assert primeiro["comparados"] == [
        {"campo": "Área construída", "diferenca_pct": pytest.approx(2.0833333)}
    ]
    assert primeiro["ausentes"] == []
    assert segundo["id"] == "obra-b"
    assert segundo["comparados"] == []
    assert segundo["ausentes"] == ["Área construída", "UF"]
    assert segundo["similaridade"] < primeiro["similaridade"]


def test_campos_omitidos_equivalem_a_nulos(client):
    resposta = post(
        client,
        {
            "chaves": {"tipologia": "Silo", "area": 100},
            "candidatos": [{"id": "x", "tipologia": "Silo"}],
        },
    )
    assert resposta.status_code == 200
    assert resposta.json()["resultados"][0]["ausentes"] == ["Área construída"]


def test_sem_candidatos_devolve_lista_vazia(client):
    resposta = post(client, {"chaves": {"tipologia": "Silo"}, "candidatos": []})
    assert resposta.status_code == 200
    assert resposta.json() == {"versao_algoritmo": VERSAO_ALGORITMO, "resultados": []}


def test_ate_oito_resultados(client):
    resposta = post(client, pedido_json(CHAVES, sorteio(1, 50)))
    assert len(resposta.json()["resultados"]) == 8


def test_ids_opacos_voltam_inalterados(client):
    ids = ["0b6f1c1e-9a1f-4b3c-8d55-5a1d7c8d9e10", "A00", "obra/é 1"]
    resposta = post(client, pedido_json(CHAVES, [candidato(i, area=4800.0) for i in ids]))
    assert sorted(r["id"] for r in resposta.json()["resultados"]) == sorted(ids)


@pytest.mark.parametrize(
    "corpo",
    [
        {},
        {"chaves": {"tipologia": "Silo"}},
        {"chaves": {}, "candidatos": []},
        {"chaves": {"tipologia": "Silo", "extra": 1}, "candidatos": []},
        {"chaves": {"tipologia": "Silo"}, "candidatos": [{"tipologia": "Silo"}]},
        {"chaves": {"tipologia": "Silo"}, "candidatos": [{"id": "", "tipologia": "Silo"}]},
        {"chaves": {"tipologia": "Silo", "area": "abc"}, "candidatos": []},
        {"chaves": {"tipologia": "Silo"}, "candidatos": [{"id": "1", "tipologia": "S", "x": 1}]},
    ],
)
def test_entrada_invalida_e_422(client, corpo):
    resposta = post(client, corpo)
    assert resposta.status_code == 422
    detalhe = resposta.json()["detail"]
    assert isinstance(detalhe, list)
    assert {"type", "loc", "msg"} <= set(detalhe[0])


@pytest.mark.parametrize("valor", ["NaN", "Infinity", "-Infinity"])
def test_nao_aceita_nan_nem_infinito(client, valor):
    corpo = f'{{"chaves": {{"tipologia": "Silo", "area": {valor}}}, "candidatos": []}}'
    resposta = client.post(
        "/v1/ranquear", content=corpo, headers={"content-type": "application/json"}
    )
    assert resposta.status_code == 422


def test_ids_duplicados_sao_422(client):
    resposta = post(
        client, pedido_json(CHAVES, [candidato("1", area=1.0), candidato("1", area=2.0)])
    )
    assert resposta.status_code == 422


def test_limite_de_candidatos(client, monkeypatch):
    monkeypatch.setenv("SIMILARIDADE_MAX_CANDIDATOS", "5")
    from similaridade.config import configuracao

    configuracao.cache_clear()
    assert post(client, pedido_json(CHAVES, sorteio(1, 5))).status_code == 200
    resposta = post(client, pedido_json(CHAVES, sorteio(1, 6)))
    assert resposta.status_code == 422
    detalhe = resposta.json()["detail"][0]
    assert detalhe["type"] == "too_long"
    assert detalhe["ctx"] == {"max_length": 5}


def test_limite_de_corpo_pelo_content_length(client, monkeypatch):
    monkeypatch.setenv("SIMILARIDADE_MAX_CORPO_BYTES", "2000")
    from similaridade.config import configuracao

    configuracao.cache_clear()
    pequeno = post(client, pedido_json(CHAVES, sorteio(1, 2)))
    assert pequeno.status_code == 200
    grande = post(client, pedido_json(CHAVES, sorteio(1, 100)))
    assert grande.status_code == 413
    assert "detail" in grande.json()


def test_limite_de_corpo_sem_content_length(client, monkeypatch):
    monkeypatch.setenv("SIMILARIDADE_MAX_CORPO_BYTES", "2000")
    from similaridade.config import configuracao

    configuracao.cache_clear()
    corpo = json.dumps(pedido_json(CHAVES, sorteio(1, 100))).encode()

    def partes():
        for i in range(0, len(corpo), 500):
            yield corpo[i : i + 500]

    resposta = client.post(
        "/v1/ranquear", content=partes(), headers={"content-type": "application/json"}
    )
    assert resposta.status_code == 413


def test_concorrencia_esgotada_devolve_503(client, monkeypatch):
    import threading

    from similaridade import main

    ocupadas = threading.BoundedSemaphore(1)
    ocupadas.acquire()
    monkeypatch.setattr(main, "_vagas", ocupadas)
    monkeypatch.setenv("SIMILARIDADE_ESPERA_VAGA_SEGUNDOS", "0.05")
    from similaridade.config import configuracao

    configuracao.cache_clear()
    resposta = post(client, pedido_json(CHAVES, [candidato("1", area=1.0)]))
    assert resposta.status_code == 503
    assert resposta.headers["retry-after"] == "1"
    assert isinstance(resposta.json()["detail"], str)


def _resposta_sem_nulos(valor) -> bool:
    if isinstance(valor, dict):
        return all(_resposta_sem_nulos(v) for v in valor.values())
    if isinstance(valor, list):
        return all(_resposta_sem_nulos(v) for v in valor)
    return valor is not None


@pytest.mark.parametrize("pedida", [1e-310, 5e-324, -1e-310, 1e-300])
def test_diferenca_nao_finita_e_422_e_nao_null(client, pedida):
    corpo = pedido_json(
        Chaves(tipologia="Silo", area=pedida),
        [candidato("obra-1", "Silo", area=1.0)],
    )
    resposta = post(client, corpo)
    if resposta.status_code == 200:
        assert _resposta_sem_nulos(resposta.json()["resultados"][0]["comparados"])
        return
    assert resposta.status_code == 422
    detalhe = resposta.json()["detail"]
    assert isinstance(detalhe, list)
    assert detalhe[0]["type"] == "value_error"
    assert "obra-1" in detalhe[0]["msg"]
    assert "input" not in detalhe[0]


def test_subnormal_pedido_com_candidato_unitario_e_422(client):
    corpo = pedido_json(
        Chaves(tipologia="Silo", area=1e-310), [candidato("obra-1", "Silo", area=1.0)]
    )
    resposta = post(client, corpo)
    assert resposta.status_code == 422
    assert "Área construída" in resposta.json()["detail"][0]["msg"]


def test_diferenca_que_estoura_no_extremo_e_422(client):
    corpo = pedido_json(
        Chaves(tipologia="Silo", largura=1e-300), [candidato("a", "Silo", largura=1e15)]
    )
    resposta = post(client, corpo)
    assert resposta.status_code == 422
    assert "Largura" in resposta.json()["detail"][0]["msg"]


def test_um_candidato_nao_finito_recusa_o_pedido_inteiro(client):
    corpo = pedido_json(
        Chaves(tipologia="Silo", area=1e-310),
        [candidato("ok", "Silo", area=1e-310), candidato("ruim", "Silo", area=1.0)],
    )
    resposta = post(client, corpo)
    assert resposta.status_code == 422
    assert "ruim" in resposta.json()["detail"][0]["msg"]


@pytest.mark.parametrize(
    "pedida, candidata",
    [
        (1e-200, 1e15),
        (1e-15, 1.0),
        (1.0, 1e-310),
        (1.0, 5e-324),
        (-1e15, 1e15),
        (1e15, -1e15),
        (0.0, 1e-310),
        (1e-310, 1e-310),
        (5e-324, 5e-324),
        (1e-300, 1e-300),
    ],
)
def test_extremos_nunca_geram_null_nem_erro_interno(client, pedida, candidata):
    corpo = pedido_json(
        Chaves(tipologia="Silo", area=pedida, altura=pedida),
        [candidato("a", "Silo", area=candidata, altura=candidata)],
    )
    resposta = post(client, corpo)
    assert resposta.status_code in (200, 422)
    if resposta.status_code == 200:
        assert _resposta_sem_nulos(resposta.json()["resultados"])
