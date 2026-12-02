"""Leitura de `.xls` e `.xlsb` com a mesma saída do `.xlsx`, em `/v1/texto` e `/v1/documento`."""

from datetime import datetime
from types import SimpleNamespace

import pytest
import xlrd

from processamento import leitura, planilhas
from tests.conftest import xls, xlsb, xlsx

ABAS = {
    "Pedido": [["Área", 4800], [None, None], ["Capacidade", "60 mil t", 1.5]],
    "Vazia": [[None, None]],
    "Itens": [["Concreto", 1.5, "m³"], [None], [None], ["Aço", 3, "kg"]],
}
FORMATOS = [("xls", xls), ("xlsb", xlsb)]


def enviar_documento(client, nome, conteudo):
    return client.post("/v1/documento", files={"arquivo": (nome, conteudo)})


def enviar_texto(client, nome, conteudo):
    return client.post("/v1/texto", files={"arquivo": (nome, conteudo)})


@pytest.mark.parametrize(("extensao", "gerar"), FORMATOS)
def test_documento_igual_ao_xlsx(client, extensao, gerar):
    esperado = enviar_documento(client, "p.xlsx", xlsx(ABAS)).json()
    corpo = enviar_documento(client, f"p.{extensao}", gerar(ABAS)).json()

    assert corpo["metodo"] == extensao
    assert corpo["partes"] == esperado["partes"]
    assert [(p["aba"], p["linha"], p["texto"]) for p in corpo["partes"]] == [
        ("Pedido", 1, "Área | 4800"),
        ("Pedido", 3, "Capacidade | 60 mil t | 1.5"),
        ("Itens", 1, "Concreto | 1.5 | m³"),
        ("Itens", 4, "Aço | 3 | kg"),
    ]
    assert corpo["paginas"] is None
    assert corpo["tabelas"] == []
    assert corpo["truncado"] is False


@pytest.mark.parametrize(("extensao", "gerar"), FORMATOS)
def test_texto_igual_ao_xlsx(client, extensao, gerar):
    esperado = enviar_texto(client, "p.xlsx", xlsx(ABAS)).json()
    resposta = enviar_texto(client, f"P.{extensao.upper()}", gerar(ABAS))
    assert resposta.status_code == 200
    assert resposta.json() == esperado
    assert esperado["texto"].startswith("## Aba Pedido\nÁrea | 4800")


@pytest.mark.parametrize(("extensao", "gerar"), FORMATOS)
def test_limita_500_linhas_com_conteudo(client, extensao, gerar):
    abas = {"A": [[f"a{i}", i] for i in range(600)], "B": [["b", 1]]}
    corpo = enviar_documento(client, f"longo.{extensao}", gerar(abas)).json()
    assert [p["aba"] for p in corpo["partes"]].count("A") == 500
    assert corpo["partes"][-1]["aba"] == "B"
    assert corpo["truncado"] is True

    texto = enviar_texto(client, f"longo.{extensao}", gerar({"A": abas["A"]})).json()["texto"]
    assert len(texto.splitlines()) == 501


def test_xls_datas_e_booleanos(client):
    abas = {"Datas": [["Entrega", datetime(2024, 3, 5, 8, 30), True, False]]}
    corpo = enviar_documento(client, "d.xls", xls(abas)).json()
    assert corpo["partes"][0]["texto"] == "Entrega | 2024-03-05 08:30:00 | True | False"


def test_xlsb_booleanos_e_erros(client):
    abas = {"Valores": [["ok", True, False, b"\x07", b"\x2a", 0.25]]}
    corpo = enviar_documento(client, "v.xlsb", xlsb(abas)).json()
    assert corpo["partes"][0]["texto"] == "ok | True | False | #DIV/0! | #N/A | 0.25"


def test_xls_erro_de_formula_vira_o_texto_do_excel():
    celula = SimpleNamespace(ctype=xlrd.XL_CELL_ERROR, value=0x07)
    assert planilhas._celula_xls(SimpleNamespace(datemode=0), celula) == "#DIV/0!"


@pytest.mark.parametrize(
    ("nome", "conteudo", "mensagem"),
    [
        ("ruim.xls", b"nao e xls", "Não consegui abrir a planilha XLS."),
        ("ruim.xlsb", b"nao e xlsb", "Não consegui abrir a planilha XLSB."),
        ("xlsx.xls", xlsx(ABAS), "Não consegui abrir a planilha XLS."),
        ("xlsx.xlsb", xlsx(ABAS), "Não consegui abrir a planilha XLSB."),
        ("vazio.xls", b"", "Não consegui abrir a planilha XLS."),
        ("vazio.xlsb", b"", "Não consegui abrir a planilha XLSB."),
    ],
    ids=lambda v: str(v)[:16],
)
@pytest.mark.parametrize("rota", ["/v1/texto", "/v1/documento"])
def test_arquivo_ilegivel_devolve_422(client, rota, nome, conteudo, mensagem):
    resposta = client.post(rota, files={"arquivo": (nome, conteudo)})
    assert resposta.status_code == 422
    assert resposta.json() == {"detail": mensagem}


@pytest.mark.parametrize("extensao", ["xls", "xlsb"])
def test_planilha_sem_conteudo_recusada_no_texto(client, extensao):
    gerar = xls if extensao == "xls" else xlsb
    resposta = enviar_texto(client, f"vazia.{extensao}", gerar({"A": [[None]]}))
    assert resposta.status_code == 422
    assert resposta.json() == {"detail": "O arquivo está vazio."}


def test_formatos_aceitos_incluem_xls_e_xlsb():
    assert {".xls", ".xlsb"} <= set(leitura.FORMATOS_ACEITOS)


@pytest.mark.parametrize(("extensao", "gerar"), [("xlsx", xlsx), *FORMATOS])
def test_texto_para_apos_1000_linhas_vazias_seguidas(client, extensao, gerar):
    linhas = [["antes", 1], *[[None]] * 999, ["perto", 2], *[[None]] * 1000, ["depois", 3]]
    abas = {"A": linhas, "B": [["b", 1]]}
    resposta = enviar_texto(client, f"vazias.{extensao}", gerar(abas))
    assert resposta.status_code == 200
    assert resposta.json()["texto"] == "## Aba A\nantes | 1\nperto | 2\n\n## Aba B\nb | 1"


@pytest.mark.parametrize(("extensao", "gerar"), [("xlsx", xlsx), ("xlsb", xlsb)])
def test_recusa_zip_grande_demais_depois_de_descompactado(client, monkeypatch, extensao, gerar):
    conteudo = gerar({"A": [["x" * 2000, 1]]})
    monkeypatch.setattr(leitura, "TAMANHO_DESCOMPRIMIDO_MAXIMO", 1000)
    for enviar in (enviar_texto, enviar_documento):
        resposta = enviar(client, f"grande.{extensao}", conteudo)
        assert resposta.status_code == 422
        assert "descompactada" in resposta.json()["detail"]
