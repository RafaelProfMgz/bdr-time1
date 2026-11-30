import io
import zlib

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from processamento.config import configuracao
from processamento.main import app


@pytest.fixture(autouse=True)
def configuracao_limpa(monkeypatch):
    for nome in (
        "WHISPER_MODEL",
        "WHISPER_DIR",
        "MAX_CORPO_BYTES",
        "MAX_TRANSCRICOES",
        "ESPERA_VAGA_SEGUNDOS",
    ):
        monkeypatch.delenv(f"PROCESSAMENTO_{nome}", raising=False)
    configuracao.cache_clear()
    yield
    configuracao.cache_clear()


@pytest.fixture
def client():
    return TestClient(app)


def xlsx(abas: dict[str, list[list]]) -> bytes:
    livro = Workbook()
    livro.remove(livro.active)
    for titulo, linhas in abas.items():
        aba = livro.create_sheet(titulo)
        for linha in linhas:
            aba.append(linha)
    saida = io.BytesIO()
    livro.save(saida)
    return saida.getvalue()


def _escapar(texto: str) -> bytes:
    bruto = texto.encode("cp1252")
    return bruto.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")


def _linhas_de_texto(linhas: list[str]) -> bytes:
    comandos = b"BT /F1 12 Tf 14 TL 50 740 Td "
    for linha in linhas:
        comandos += b"(" + _escapar(linha) + b") Tj T* "
    return comandos + b"ET"


def _tabela_desenhada(linhas: list[list[str]], topo: int = 600) -> bytes:
    """Grade com traços (o pdfplumber só acha tabela com linhas) e uma célula de texto por campo."""
    largura, altura, x0 = 120, 24, 50
    colunas = len(linhas[0])
    comandos = b"0.5 w "
    for r in range(len(linhas) + 1):
        y = topo - r * altura
        comandos += b"%d %d m %d %d l S " % (x0, y, x0 + colunas * largura, y)
    for c in range(colunas + 1):
        x = x0 + c * largura
        comandos += b"%d %d m %d %d l S " % (x, topo, x, topo - len(linhas) * altura)
    for r, linha in enumerate(linhas):
        for c, celula in enumerate(linha):
            if celula:
                comandos += (
                    b"BT /F1 10 Tf %d %d Td ("
                    % (
                        x0 + c * largura + 4,
                        topo - r * altura - 16,
                    )
                    + _escapar(celula)
                    + b") Tj ET "
                )
    return comandos


def pdf(
    paginas: list[list[str]],
    tabelas: dict[int, list[list[str]]] | None = None,
    info: dict[str, str] | None = None,
) -> bytes:
    """PDF fictício mínimo: uma linha de texto Helvetica por item de cada página.

    `tabelas` desenha uma grade na página de índice dado (0-based); `info` grava o dicionário
    de metadados do arquivo.
    """
    tabelas = tabelas or {}
    conteudos = [
        _linhas_de_texto(linhas) + b" " + (_tabela_desenhada(tabelas[i]) if i in tabelas else b"")
        for i, linhas in enumerate(paginas)
    ]
    objetos: dict[int, bytes] = {}
    ids_paginas = [4 + 2 * i for i in range(len(paginas))]
    objetos[1] = b"<< /Type /Catalog /Pages 2 0 R >>"
    kids = " ".join(f"{i} 0 R" for i in ids_paginas).encode()
    objetos[2] = b"<< /Type /Pages /Kids [" + kids + b"] /Count %d >>" % len(paginas)
    objetos[3] = (
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
    )
    for numero, comandos in zip(ids_paginas, conteudos, strict=True):
        fluxo = zlib.compress(comandos)
        objetos[numero] = (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 3 0 R >> >> /Contents %d 0 R >>" % (numero + 1)
        )
        objetos[numero + 1] = (
            b"<< /Length %d /Filter /FlateDecode >>\nstream\n" % len(fluxo) + fluxo + b"\nendstream"
        )
    raiz_info = b""
    if info:
        numero_info = max(objetos) + 1
        campos = b" ".join(b"/%s (%s)" % (k.encode(), _escapar(v)) for k, v in info.items())
        objetos[numero_info] = b"<< " + campos + b" >>"
        raiz_info = b" /Info %d 0 R" % numero_info
    saida = bytearray(b"%PDF-1.4\n")
    posicoes: dict[int, int] = {}
    for numero in sorted(objetos):
        posicoes[numero] = len(saida)
        saida += b"%d 0 obj\n" % numero + objetos[numero] + b"\nendobj\n"
    inicio_xref = len(saida)
    total = max(objetos) + 1
    saida += b"xref\n0 %d\n0000000000 65535 f \n" % total
    for numero in range(1, total):
        saida += b"%010d 00000 n \n" % posicoes[numero]
    saida += b"trailer\n<< /Size %d /Root 1 0 R%s >>\nstartxref\n%d\n%%%%EOF\n" % (
        total,
        raiz_info,
        inicio_xref,
    )
    return bytes(saida)
