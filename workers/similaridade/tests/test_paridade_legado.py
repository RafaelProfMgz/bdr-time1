"""O algoritmo novo e o legado recebem os mesmos candidatos e têm de devolver a mesma saída."""

import pytest

from similaridade.algoritmo import LIMITE_RESULTADOS, Chaves, ranquear
from tests.conftest import (
    candidato,
    chaves_legado,
    para_legado,
    pedido_json,
    sorteio,
)
from tests.legado import semelhanca_legado as legado

CHAVES_COMPLETAS = Chaves(
    tipologia="Barracão industrial",
    area=4800.0,
    capacidade=12000.0,
    comprimento=80.0,
    largura=40.0,
    altura=12.0,
    fundacao="Hélice Contínua",
    uf="SP",
)


def como_tupla_nova(resultado):
    return [
        (
            int(s.id),
            s.similaridade,
            [(c.campo, c.diferenca_pct) for c in s.comparados],
            s.ausentes,
        )
        for s in resultado
    ]


def como_tupla_legada(resultado):
    return [
        (
            s.obra.id,
            s.similaridade,
            [(c.campo, c.diferenca_pct) for c in s.comparados],
            s.ausentes,
        )
        for s in resultado
    ]


def comparar(chaves: Chaves, candidatos):
    novo = ranquear(chaves, candidatos)
    antigo = legado.ranquear(chaves_legado(chaves), para_legado(candidatos))
    assert como_tupla_nova(novo) == como_tupla_legada(antigo)
    assert len(novo) <= LIMITE_RESULTADOS
    return novo


def test_campos_ausentes_viram_ausentes_e_reduzem_a_nota():
    candidatos = [
        candidato("1", area=4800.0, capacidade=12000.0, comprimento=80.0, fundacao="Sapata"),
        candidato("2", area=4800.0),
        candidato("3"),
        candidato("4", capacidade=12000.0, uf="SP", altura=12.0),
    ]
    resultado = comparar(CHAVES_COMPLETAS, candidatos)
    por_id = {s.id: s for s in resultado}
    assert "Área construída" in por_id["3"].ausentes
    assert por_id["3"].comparados == []
    assert por_id["3"].similaridade < por_id["1"].similaridade


def test_valor_zero_no_candidato_e_na_chave():
    candidatos = [
        candidato("1", area=0.0, capacidade=0.0, altura=0.0),
        candidato("2", area=100.0, capacidade=50.0, altura=3.0),
        candidato("3", area=0.0, capacidade=10.0),
    ]
    comparar(CHAVES_COMPLETAS, candidatos)
    chaves_zero = Chaves(tipologia="Silo vertical", area=0.0, capacidade=0.0, altura=0.0)
    resultado = comparar(chaves_zero, candidatos)
    for s in resultado:
        assert all(c.diferenca_pct == 0.0 for c in s.comparados)


def test_campo_constante_e_candidato_unico():
    iguais = [candidato(str(i), area=4800.0, capacidade=12000.0, altura=12.0) for i in range(5)]
    comparar(CHAVES_COMPLETAS, iguais)
    comparar(CHAVES_COMPLETAS, [candidato("1", area=5000.0, capacidade=11000.0)])
    zerados = [candidato(str(i), area=0.0, capacidade=0.0) for i in range(3)]
    comparar(CHAVES_COMPLETAS, zerados)


def test_empate_mantem_a_ordem_de_entrada():
    candidatos = [candidato(str(i), area=4800.0, capacidade=12000.0) for i in (7, 3, 9, 1, 5)]
    resultado = comparar(CHAVES_COMPLETAS, candidatos)
    assert [s.id for s in resultado] == ["7", "3", "9", "1", "5"]
    assert len({s.similaridade for s in resultado}) == 1


def test_nenhum_candidato():
    assert ranquear(CHAVES_COMPLETAS, []) == []
    assert legado.ranquear(chaves_legado(CHAVES_COMPLETAS), []) == []


def test_so_tipologia_na_chave():
    candidatos = sorteio(11, 20)
    comparar(Chaves(tipologia="Barracão de máquinas"), candidatos)


@pytest.mark.parametrize(
    ("pedida", "candidata"),
    [
        ("Barracão industrial", "Barracão de máquinas"),
        ("Barracão industrial", "Silo"),
        ("Armazém", "ARMAZEM"),
        ("de", "do"),
        ("", "Armazém"),
    ],
)
def test_tipologia_por_palavras(pedida, candidata):
    candidatos = [candidato("1", tipologia=candidata, area=4800.0)]
    comparar(Chaves(tipologia=pedida, area=4800.0), candidatos)


def test_fundacao_por_contencao_e_uf_exata():
    candidatos = [
        candidato("1", fundacao="Estaca hélice contínua", uf="SP"),
        candidato("2", fundacao="Sapata", uf="sp"),
        candidato("3", fundacao="Radier", uf="MG"),
        candidato("4", fundacao="Estaca", uf="SP"),
        candidato("5", fundacao="Tipo de fundação", uf="SP"),
    ]
    comparar(CHAVES_COMPLETAS, candidatos)
    comparar(Chaves(tipologia="Silo", fundacao="Estaca"), candidatos)


@pytest.mark.parametrize("semente", range(40))
def test_acervos_sorteados(semente):
    candidatos = sorteio(semente, n=5 + semente * 3, esparsidade=0.1 + 0.02 * semente)
    comparar(CHAVES_COMPLETAS, candidatos)


@pytest.mark.parametrize("semente", range(10))
def test_chaves_parciais_sorteadas(semente):
    candidatos = sorteio(100 + semente, n=60)
    chaves = Chaves(
        tipologia=candidatos[0].tipologia,
        area=4800.0 if semente % 2 else None,
        capacidade=None if semente % 3 else 9000.0,
        altura=12.0 if semente % 4 == 0 else None,
        fundacao="Sapata" if semente % 5 == 0 else None,
        uf="MG" if semente % 2 == 0 else None,
    )
    comparar(chaves, candidatos)


def test_conjunto_grande_limita_a_oito():
    candidatos = sorteio(2026, n=1000)
    resultado = comparar(CHAVES_COMPLETAS, candidatos)
    assert len(resultado) == LIMITE_RESULTADOS


def test_paridade_pela_rota_http(client):
    candidatos = sorteio(7, n=300)
    resposta = client.post("/v1/ranquear", json=pedido_json(CHAVES_COMPLETAS, candidatos))
    assert resposta.status_code == 200
    antigo = legado.ranquear(chaves_legado(CHAVES_COMPLETAS), para_legado(candidatos))
    corpo = resposta.json()
    obtido = [
        (
            int(r["id"]),
            r["similaridade"],
            [(c["campo"], c["diferenca_pct"]) for c in r["comparados"]],
            r["ausentes"],
        )
        for r in corpo["resultados"]
    ]
    assert obtido == como_tupla_legada(antigo)
