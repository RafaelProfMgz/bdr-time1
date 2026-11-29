import datetime as dt
from decimal import Decimal
from pathlib import Path

from app.importar_obra import (
    codigo_do_item,
    detectar_cabecalho,
    disciplina_do_caminho,
    extrair_itens,
    linha_bruta,
    listar_arquivos,
    numero,
    revisao_do_nome,
)


def test_numero_aceita_so_numero_que_cabe_na_coluna():
    assert numero(12.5, "quantidade") == Decimal("12.5")
    assert numero("3,5", "quantidade") is None  # texto não é presumido
    assert numero("#REF!", "custo_total") is None
    assert numero("Sem Valor", "custo_unitario") is None
    assert numero(True, "quantidade") is None
    assert numero(float("nan"), "quantidade") is None
    assert numero(10**13, "custo_unitario") is None  # estouraria o Numeric(16, 4)
    assert numero(0, "quantidade") == 0  # zero escrito na planilha é valor, não ausência


def test_codigo_do_item():
    assert codigo_do_item("1.1.1.1") == "1.1.1.1"
    assert codigo_do_item(3.0) == "3"
    assert codigo_do_item(None) is None
    assert codigo_do_item("x" * 41) is None


def test_revisao_do_nome():
    assert revisao_do_nome("PTC 25_001_R07 - Fazenda Exemplo.docx") == "R07"
    assert revisao_do_nome("20242083-REV.005 - Preliminar.pdf") == "R005"
    assert revisao_do_nome("COP - 723 R00 R02.xlsm") == "R02"
    assert revisao_do_nome("Levantamento cargas EXEMPLO.xlsx") is None
    assert revisao_do_nome("RESERVA.pdf") is None


def test_disciplina_do_caminho():
    assert disciplina_do_caminho(Path("a.pdf")) is None
    assert disciplina_do_caminho(Path("2. Anteprojeto/a.pdf")) == "2. Anteprojeto"
    caminho = Path("3. Orçamentos/3.3 Estrutural Concreto/a.pdf")
    assert disciplina_do_caminho(caminho) == "3.3 Estrutural Concreto"


def test_cabecalho_exige_descricao_e_duas_colunas_a_direita():
    cab = detectar_cabecalho(("Item", "Descrição", "un", "Qtde", "Custo unit insumo"))
    assert cab == {
        "descricao": 1,
        "unidade": 2,
        "quantidade": 3,
        "custo_unitario": 4,
        "codigo": 0,
    }
    assert detectar_cabecalho(("Descrição", "un")) is None
    assert detectar_cabecalho(("TIPO", "QTD", "DESCRIÇÃO")) is None
    # painel lateral à esquerda da descrição não vira unidade/quantidade
    cab = detectar_cabecalho(("Unid", "Qtd.", "Item", "Descrição", "un", "Qtde"))
    assert cab["unidade"] == 4
    assert cab["quantidade"] == 5


def test_extrair_itens_guarda_origem_e_deixa_ausente_como_none():
    linhas = [
        (1, ("Titulo da aba",)),
        (2, ("Item", "Descrição", "un", "Qtde", "Custo unit insumo", "Total")),
        (3, ("1.1", "Concreto 30 Mpa", "m³", 35.5, "#REF!", None)),
        (4, ("1.2", "Brita", None, None, None, None)),  # sem nenhum dado: não é item
        (5, ("1.3", "Mão de obra", "diária", 2, 615.68, 1231.36)),
        (6, ("", 1234, "un", 1, None, None)),  # descrição numérica: ignorada
        (7, ("Item", "Descrição", "un", "Qtde", "Custo unit insumo", "Total")),  # seção nova
        (8, ("2.1", "Cimento", "sc", 10, 49.02, None)),
    ]
    itens = list(extrair_itens(linhas))
    assert [i["linha"] for i in itens] == [3, 5, 8]
    assert itens[0]["codigo"] == "1.1"
    assert itens[0]["quantidade"] == Decimal("35.5")
    assert itens[0]["custo_unitario"] is None  # '#REF!' não vira zero
    assert itens[0]["custo_total"] is None
    assert itens[0]["descricao_normalizada"] == "concreto 30 mpa"
    assert itens[1]["custo_total"] == Decimal("1231.36")


def test_linhas_antes_do_cabecalho_sao_ignoradas():
    assert list(extrair_itens([(1, ("Cimento", "sc", 10))])) == []


def test_linha_bruta_tira_vazios_do_fim_e_erros_do_excel():
    assert linha_bruta((None, "A", dt.date(2024, 1, 3), "#REF!", None)) == [
        None,
        "A",
        "2024-01-03",
    ]
    assert linha_bruta((None, "  ", "#N/A")) is None


def test_listar_arquivos_ignora_trava_do_autocad_e_temporarios(tmp_path):
    (tmp_path / "sub").mkdir()
    for nome in ("a.pdf", "sub/b.xlsx", "c.dwl", "c.dwl2", "~$d.xlsx"):
        (tmp_path / nome).write_bytes(b"x")
    achados = [p.relative_to(tmp_path).as_posix() for p in listar_arquivos(tmp_path)]
    assert achados == ["a.pdf", "sub/b.xlsx"]
