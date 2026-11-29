"""Leitores do extrair_textos com arquivos sintéticos (nada de documento real)."""

import zipfile
from decimal import Decimal

from app.extrair_textos import _blocos, celula_br, ler, ler_dwg

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def _p(texto: str) -> str:
    return f"<w:p><w:r><w:t>{texto}</w:t></w:r></w:p>"


def _linha(*celulas: str) -> str:
    return "<w:tr>" + "".join(f"<w:tc>{_p(c)}</w:tc>" for c in celulas) + "</w:tr>"


DOCX_XML = (
    f'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="{W}"><w:body>'
    + _p("Execução de 01 silo com capacidade de 1.000 sacas")
    + "<w:tbl>"
    + _linha("ITEM", "DESCRIÇÃO", "UNID.", "QTD.", "VALOR UNIT.")
    + _linha("1.1", "Concreto fck 30", "m³", "12,50", "R$ 1.000,00")
    + "</w:tbl></w:body></w:document>"
)


def test_celula_br():
    assert celula_br("1.234,56") == Decimal("1234.56")
    assert celula_br("R$ 10,00") == Decimal("10.00")
    assert celula_br("12") == Decimal("12")
    assert celula_br("m³") == "m³"
    assert celula_br("  ") is None
    assert celula_br(3.5) == 3.5


def test_blocos_respeitam_tamanho():
    partes = _blocos("\n".join(["linha de texto " * 20] * 100))
    assert len(partes) > 1
    assert all(pagina is None and len(t) <= 4400 for pagina, t in partes)


def test_docx_texto_e_tabela_de_itens(tmp_path):
    arquivo = tmp_path / "memorial.docx"
    with zipfile.ZipFile(arquivo, "w") as z:
        z.writestr("word/document.xml", DOCX_XML)
    leitura = ler(arquivo)
    assert "capacidade de 1.000 sacas" in leitura.partes[0][1]
    assert leitura.tabelas[0][0] == "tabela 1"
    linhas = dict(leitura.tabelas[0][1])
    assert linhas[2][3] == Decimal("12.50")


def test_csv_vira_tabela(tmp_path):
    arquivo = tmp_path / "lista.csv"
    arquivo.write_text("Descrição;Unidade;Quantidade\nTubo de aço;m;10,5\n", encoding="utf-8")
    leitura = ler(arquivo)
    assert leitura.tabelas_brutas
    assert dict(leitura.tabelas[0][1])[2] == ("Tubo de aço", "m", Decimal("10.5"))


def test_dxf_le_textos(tmp_path):
    arquivo = tmp_path / "planta.dxf"
    arquivo.write_text(
        "0\nSECTION\n2\nENTITIES\n0\nTEXT\n1\nCASA DE MAQUINAS\n"
        "0\nMTEXT\n1\n{\\fArial;Silo}\\PNorte\n"
        "0\nLINE\n1\nignorar\n0\nENDSEC\n0\nEOF\n",
        encoding="utf-8",
    )
    texto = ler(arquivo).partes[0][1]
    assert "CASA DE MAQUINAS" in texto and "Silo" in texto and "ignorar" not in texto


def test_dwg_so_metadados(tmp_path):
    arquivo = tmp_path / "planta.dwg"
    arquivo.write_bytes(b"AC1032" + b"\x00" * 64 + b'<ProductInformation name ="CadX" x="1"/>')
    leitura = ler_dwg(arquivo)
    assert leitura.partes == []
    assert leitura.metadados["formato"] == "AutoCAD 2018"
    assert leitura.metadados["aplicativo"] == "CadX"
