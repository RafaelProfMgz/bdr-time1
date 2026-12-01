"""Abas de planilhas `.xls` (xlrd) e `.xlsb` (pyxlsb) com os mesmos valores do `.xlsx`.

Cada leitor entrega `(título da aba, linhas)`, com as linhas como tuplas de valores e as vazias
incluídas, para `leitura._linha` e `documento._linhas_da_aba` tratarem as três planilhas igual.
Números inteiros guardados como ponto flutuante saem como inteiros (`4800.0` vira `4800`), como no
openpyxl. O `.xlsb` não traz o tipo da célula nem o formato de número: datas aparecem como o número
serial, e um erro de fórmula (guardado como código) sai como `#DIV/0!` etc.
"""

import io
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from processamento.leitura import ArquivoInvalido

_ERROS_XLSB = {
    "0x0": "#NULL!",
    "0x7": "#DIV/0!",
    "0xf": "#VALUE!",
    "0x17": "#REF!",
    "0x1d": "#NAME?",
    "0x24": "#NUM!",
    "0x2a": "#N/A",
}


def _numero(valor: float) -> int | float:
    return int(valor) if valor.is_integer() else valor


def _celula_xls(livro, celula) -> Any:
    import xlrd

    tipo = celula.ctype
    if tipo in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK):
        return None
    if tipo == xlrd.XL_CELL_NUMBER:
        return _numero(celula.value)
    if tipo == xlrd.XL_CELL_DATE:
        try:
            return xlrd.xldate.xldate_as_datetime(celula.value, livro.datemode)
        except (xlrd.xldate.XLDateError, ValueError, OverflowError):
            return _numero(celula.value)
    if tipo == xlrd.XL_CELL_BOOLEAN:
        return bool(celula.value)
    if tipo == xlrd.XL_CELL_ERROR:
        return xlrd.error_text_from_code.get(celula.value, "#ERROR")
    return celula.value


def _celula_xlsb(valor: Any) -> Any:
    if isinstance(valor, str):
        return _ERROS_XLSB.get(valor, valor)
    if isinstance(valor, float):
        return _numero(valor)
    return valor


@contextmanager
def abas_xls(conteudo: bytes):
    import xlrd

    mensagem = "Não consegui abrir a planilha XLS."
    try:
        livro = xlrd.open_workbook(file_contents=conteudo, on_demand=True)
    except Exception as exc:
        raise ArquivoInvalido(mensagem) from exc

    def linhas(indice: int) -> Iterator[tuple]:
        try:
            aba = livro.sheet_by_index(indice)
            for numero in range(aba.nrows):
                yield tuple(_celula_xls(livro, c) for c in aba.row(numero))
        except Exception as exc:
            raise ArquivoInvalido(mensagem) from exc

    try:
        yield [(livro.sheet_names()[i], linhas(i)) for i in range(livro.nsheets)]
    finally:
        livro.release_resources()


@contextmanager
def abas_xlsb(conteudo: bytes):
    from pyxlsb import open_workbook

    mensagem = "Não consegui abrir a planilha XLSB."
    try:
        livro = open_workbook(io.BytesIO(conteudo))
    except Exception as exc:
        raise ArquivoInvalido(mensagem) from exc

    def linhas(indice: int) -> Iterator[tuple]:
        try:
            with livro.get_sheet(indice) as aba:
                for linha in aba.rows():
                    yield tuple(_celula_xlsb(c.v) for c in linha)
        except Exception as exc:
            raise ArquivoInvalido(mensagem) from exc

    try:
        yield [(nome, linhas(i)) for i, nome in enumerate(livro.sheets, start=1)]
    finally:
        livro.close()


def abas(extensao: str, conteudo: bytes):
    """Gerenciador de contexto com as abas da planilha `.xls` ou `.xlsb`."""
    return abas_xls(conteudo) if extensao == ".xls" else abas_xlsb(conteudo)
