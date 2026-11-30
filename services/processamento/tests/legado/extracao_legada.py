"""Cópia congelada dos leitores de `backend/app/extrair_textos.py` e `backend/app/importar_obra.py`.

Serve de oráculo para `POST /v1/documento`. Só as definições que o serviço porta; o resto do legado
depende de SQLAlchemy e do pacote `app`. `test_fonte_legada.py` exige que cada definição seja igual
à do original enquanto ele existir.
"""

import csv
import io
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

PAGINAS_MAX = 500

PAGINAS_TABELAS_MAX = 30

BLOCO = 4000

TEXTO_MAX = 2_000_000

ABA_MAX = 120

LINHAS_TABELA_MAX = 20000

Tabela = tuple[str, list[tuple[int, tuple]]]


@dataclass
class Leitura:
    metodo: str
    partes: list[tuple[int | None, str]] = field(default_factory=list)
    tabelas: list[Tabela] = field(default_factory=list)
    paginas: int | None = None
    metadados: dict[str, Any] = field(default_factory=dict)
    tabelas_brutas: bool = False


def _limpar(texto: str) -> str:
    texto = texto.replace("\x00", "").replace("\r", "\n")
    texto = re.sub(r"[ \t\f\v]+", " ", texto)
    return re.sub(r"\n\s*\n+", "\n\n", texto).strip()


def _blocos(texto: str) -> list[tuple[int | None, str]]:
    """Corta o texto em partes de ~BLOCO caracteres, sem quebrar parágrafo quando dá."""
    texto = _limpar(texto)[:TEXTO_MAX]
    partes, atual = [], ""
    for paragrafo in texto.split("\n"):
        if atual and len(atual) + len(paragrafo) > BLOCO:
            partes.append((None, atual.strip()))
            atual = ""
        atual += paragrafo + "\n"
    if atual.strip():
        partes.append((None, atual.strip()))
    return partes


_NUMERO_BR = re.compile(r"^\s*(?:R\$\s*)?(-?\d{1,3}(?:\.\d{3})*(?:,\d+)?|-?\d+(?:,\d+)?)\s*$")


def celula_br(valor: Any) -> Any:
    """Texto de célula em formato brasileiro (`1.234,56`, `R$ 10,00`) vira Decimal; resto fica."""
    if not isinstance(valor, str):
        return valor
    texto = valor.strip()
    if not texto:
        return None
    m = _NUMERO_BR.match(texto)
    if not m:
        return texto
    try:
        return Decimal(m.group(1).replace(".", "").replace(",", "."))
    except InvalidOperation:
        return texto


def _linhas_de_tabela(linhas: list[list[Any]]) -> list[tuple[int, tuple]]:
    return [
        (n, tuple(celula_br(c) for c in linha))
        for n, linha in enumerate(linhas[:LINHAS_TABELA_MAX], start=1)
        if any(c not in (None, "") for c in linha)
    ]


def ler_pdf(caminho: Path) -> Leitura:
    import pypdfium2 as pdfium

    leitura = Leitura("pdf")
    doc = pdfium.PdfDocument(str(caminho))
    try:
        leitura.paginas = len(doc)
        meta = {k: v for k, v in doc.get_metadata_dict().items() if v}
        leitura.metadados = {k.lower(): str(v)[:300] for k, v in meta.items()}
        total = 0
        for i in range(min(len(doc), PAGINAS_MAX)):
            texto = _limpar(doc[i].get_textpage().get_text_range())
            if texto and total < TEXTO_MAX:
                leitura.partes.append((i + 1, texto))
                total += len(texto)
    finally:
        doc.close()

    # Tabelas só nas páginas com cara de planilha de itens: em pranchas (desenho vetorial)
    # a detecção de tabelas é lenta e não acha nada útil.
    com_itens = [n for n, texto in leitura.partes if _CABECALHO_ITENS.search(texto)]
    if com_itens and leitura.paginas <= PAGINAS_TABELAS_MAX:
        import pdfplumber

        with pdfplumber.open(caminho) as pdf:
            for n in com_itens:
                pagina = pdf.pages[n - 1]
                for t, tabela in enumerate(pagina.extract_tables() or [], start=1):
                    linhas = _linhas_de_tabela([list(linha) for linha in tabela])
                    if linhas:
                        leitura.tabelas.append((f"pág {n} · tabela {t}", linhas))
    return leitura


_CABECALHO_ITENS = re.compile(
    r"descri[cç][aã]o.{0,200}?\b(unid|un\.|und|qtd|qtde|quant)", re.IGNORECASE | re.DOTALL
)


def _decodificar(dados: bytes) -> str:
    for codificacao in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return dados.decode(codificacao)
        except UnicodeDecodeError:
            continue
    return dados.decode("utf-8", "ignore")


def ler_texto_simples(caminho: Path) -> Leitura:
    ext = caminho.suffix.lower().lstrip(".")
    leitura = Leitura(ext)
    texto = _decodificar(caminho.read_bytes()[:TEXTO_MAX])
    leitura.partes = _blocos(texto)
    if ext == "csv" or (ext == "txt" and "\t" in texto):
        try:
            dialeto = csv.Sniffer().sniff(texto[:5000], delimiters=",;\t|")
            delimitador = dialeto.delimiter
        except csv.Error:
            delimitador = "\t" if ext == "txt" else ";"
        linhas = list(csv.reader(io.StringIO(texto), delimiter=delimitador))
        if tabela := _linhas_de_tabela(linhas):
            leitura.tabelas.append((caminho.stem[:ABA_MAX], tabela))
            leitura.tabelas_brutas = True
    return leitura


LINHAS_VAZIAS_MAX = 1000


def _linhas_openpyxl(aba) -> Iterator[tuple[int, tuple]]:
    vazias = 0
    for n, valores in enumerate(aba.iter_rows(values_only=True, max_col=40), start=1):
        if any(v is not None and v != "" for v in valores):
            vazias = 0
            yield n, valores
        else:
            vazias += 1
            if vazias >= LINHAS_VAZIAS_MAX:
                return
