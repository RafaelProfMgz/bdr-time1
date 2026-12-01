from similaridade.algoritmo import Chaves, ranquear
from tests.conftest import candidato

ACERVO = [
    candidato(
        "silo-gemeo",
        "Silo vertical",
        capacidade=6000.0,
        altura=28.0,
        fundacao="Estaca hélice contínua",
        uf="PR",
    ),
    candidato(
        "silo-maior", "Silo vertical", capacidade=12000.0, altura=36.0, fundacao="Sapata", uf="PR"
    ),
    candidato(
        "armazem", "Armazém graneleiro", area=4800.0, capacidade=20000.0, fundacao="Radier", uf="GO"
    ),
    candidato(
        "barracao",
        "Barracão industrial",
        area=1200.0,
        comprimento=60.0,
        largura=20.0,
        altura=9.0,
        uf="SP",
    ),
    candidato(
        "galpao",
        "Galpão logístico",
        area=9000.0,
        comprimento=150.0,
        largura=60.0,
        altura=12.0,
        uf="MG",
    ),
    candidato("patio", "Pátio de contêineres", area=15000.0, uf="RS"),
]


def ids(chaves: Chaves) -> list[str]:
    return [s.id for s in ranquear(chaves, ACERVO)]


def test_obra_quase_igual_ao_pedido_fica_em_primeiro():
    pedido = Chaves(
        tipologia="Silo vertical",
        capacidade=6100.0,
        altura=28.0,
        fundacao="Hélice Contínua",
        uf="PR",
    )
    resultado = ranquear(pedido, ACERVO)
    assert resultado[0].id == "silo-gemeo"
    assert resultado[0].similaridade > resultado[1].similaridade


def test_mesma_tipologia_vem_antes_das_outras():
    assert set(ids(Chaves(tipologia="Silo vertical", capacidade=9000.0))[:2]) == {
        "silo-gemeo",
        "silo-maior",
    }


def test_barracao_com_medidas_proximas_lidera_e_o_galpao_vem_depois():
    pedido = Chaves(
        tipologia="Barracão industrial",
        area=1300.0,
        comprimento=62.0,
        largura=21.0,
        altura=9.0,
        uf="SP",
    )
    ordem = ids(pedido)
    assert ordem[0] == "barracao"
    assert ordem.index("galpao") > 0


def test_campo_ausente_no_candidato_aparece_como_ausente_e_nao_como_zero():
    pedido = Chaves(tipologia="Pátio de contêineres", area=14000.0, altura=5.0)
    patio = next(s for s in ranquear(pedido, ACERVO) if s.id == "patio")
    assert patio.ausentes == ["Altura"]
    assert [c.campo for c in patio.comparados] == ["Área construída"]
