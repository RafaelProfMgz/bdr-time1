"""Lê o conteúdo dos documentos já catalogados de uma obra e grava no banco, com a origem.

Uso (depois do `importar_obra`, com a mesma pasta):

    uv run python -m app.extrair_textos "/caminho/da/obra" --empresa "BDR"
    uv run python -m app.extrair_textos "/caminho/da/obra" --empresa "BDR" --refazer

Por formato
- PDF: texto por página (`documento_texto.pagina`), número de páginas e metadados do arquivo.
  Tabelas com cabeçalho de itens (descrição + unidade/quantidade/custo) viram `item_planilha`.
  PDF digitalizado (só imagem) fica sem texto: precisaria de OCR.
- DOCX: parágrafos e tabelas na ordem do documento; tabelas de itens viram `item_planilha`.
- DOC (Word antigo): texto via `catdoc`, quando instalado.
- TXT, MD, CSV: texto; CSV e TXT separado por tabulação passam pela detecção de itens.
- XLS (Excel antigo): abas pela mesma detecção de itens do importador.
- DXF: textos (TEXT/MTEXT) do desenho.
- DWG: o conteúdo é comprimido e exige um conversor (LibreDWG/ODA); guardamos só os
  metadados (versão do formato e aplicativo que salvou). A prancha em PDF costuma estar ao lado.
- HTML: texto sem as tags.
- Em todo texto lido, campos técnicos (capacidade, diâmetro do silo, área da casa de máquinas,
  vazões, fundação) viram `campo_extraido` com o trecho. Tudo nasce `pendente`.

Rodar de novo pula o que já foi lido (`--refazer` lê tudo outra vez sem duplicar).
Nada sai da máquina: o conteúdo não é enviado a serviço externo nem escrito no log.
"""

import argparse
import csv
import io
import logging
import re
import shutil
import subprocess
import sys
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.db.tenant import fixar_contexto
from app.importar_obra import EXT_PLANILHA, LOTE, extrair_itens, linha_bruta, obter_empresa
from app.models import (
    CampoExtraido,
    Documento,
    DocumentoTexto,
    ItemPlanilha,
    Obra,
    PlanilhaLinha,
    PropostaObra,
)
from app.models.planilha import StatusRevisao
from app.popular_bdr import Campo, campos_tecnicos

logger = logging.getLogger("extrair_textos")

PAGINAS_MAX = 500  # por PDF
PAGINAS_TABELAS_MAX = 30  # tabelas só em PDFs curtos (propostas, memoriais); plantas são longas
BLOCO = 4000  # caracteres por parte nos formatos sem página
TEXTO_MAX = 2_000_000  # por documento
ABA_MAX = 120
LINHAS_TABELA_MAX = 20000

LIDOS = {".pdf", ".docx", ".doc", ".txt", ".md", ".csv", ".xls", ".dxf", ".dwg", ".html", ".htm"}
COM_CAMPOS = {"pdf", "docx", "doc", "txt", "md", "html"}

VERSOES_DWG = {
    "AC1015": "AutoCAD 2000",
    "AC1018": "AutoCAD 2004",
    "AC1021": "AutoCAD 2007",
    "AC1024": "AutoCAD 2010",
    "AC1027": "AutoCAD 2013",
    "AC1032": "AutoCAD 2018",
}

Tabela = tuple[str, list[tuple[int, tuple]]]


@dataclass
class Leitura:
    metodo: str
    partes: list[tuple[int | None, str]] = field(default_factory=list)
    tabelas: list[Tabela] = field(default_factory=list)
    paginas: int | None = None
    metadados: dict[str, Any] = field(default_factory=dict)
    tabelas_brutas: bool = False  # planilha de verdade (CSV, XLS): guarda linhas sem itens


# --- leitores ---------------------------------------------------------------------------------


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

_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def ler_docx(caminho: Path) -> Leitura:
    from defusedxml import ElementTree as ET  # noqa: N817  XML de arquivo não confiável

    leitura = Leitura("docx")
    with zipfile.ZipFile(caminho) as z:
        corpo = ET.fromstring(z.read("word/document.xml")).find(f"{_W}body")
        if "docProps/core.xml" in z.namelist():
            core = ET.fromstring(z.read("docProps/core.xml"))
            for el in core:
                nome = el.tag.rsplit("}", 1)[-1]
                if el.text and nome in {
                    "title",
                    "creator",
                    "lastModifiedBy",
                    "created",
                    "modified",
                }:
                    leitura.metadados[nome] = el.text[:300]

    def texto_de(el) -> str:
        return "".join(t.text or "" for t in el.iter(f"{_W}t"))

    linhas_texto: list[str] = []
    n_tabela = 0
    for el in corpo if corpo is not None else []:
        if el.tag == f"{_W}p":
            if t := texto_de(el).strip():
                linhas_texto.append(t)
        elif el.tag == f"{_W}tbl":
            n_tabela += 1
            linhas = [
                [texto_de(c).strip() for c in tr.findall(f"{_W}tc")] for tr in el.iter(f"{_W}tr")
            ]
            linhas_texto.extend(" | ".join(c for c in linha if c) for linha in linhas)
            if tabela := _linhas_de_tabela(linhas):
                leitura.tabelas.append((f"tabela {n_tabela}", tabela))
    leitura.partes = _blocos("\n".join(linhas_texto))
    return leitura


def ler_doc(caminho: Path) -> Leitura:
    leitura = Leitura("doc")
    if not shutil.which("catdoc"):
        leitura.metadados["aviso"] = "catdoc não instalado"
        return leitura
    r = subprocess.run(  # noqa: S603
        ["catdoc", "-w", "-d", "utf-8", str(caminho)],  # noqa: S607
        capture_output=True,
        timeout=120,
        check=False,
    )
    leitura.partes = _blocos(r.stdout.decode("utf-8", "ignore"))
    return leitura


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


def ler_xls(caminho: Path) -> Leitura:
    import xlrd

    leitura = Leitura("xls", tabelas_brutas=True)
    livro = xlrd.open_workbook(str(caminho), on_demand=True)
    try:
        for aba in livro.sheets():
            linhas = [
                (n + 1, tuple(aba.row_values(n)[:40]))
                for n in range(min(aba.nrows, LINHAS_TABELA_MAX))
                if any(v not in (None, "") for v in aba.row_values(n))
            ]
            if linhas:
                leitura.tabelas.append((aba.name[:ABA_MAX], linhas))
    finally:
        livro.release_resources()
    return leitura


_MTEXT_CODIGOS = re.compile(r"\\[A-Za-z][^;\\]*;|\\[PpNn~]|[{}]")


def ler_dxf(caminho: Path) -> Leitura:
    """Textos das entidades TEXT, MTEXT, ATTRIB e ATTDEF (códigos de grupo 1 e 3)."""
    leitura = Leitura("dxf")
    linhas = _decodificar(caminho.read_bytes()).splitlines()
    textos, entidade = [], None
    for i in range(0, len(linhas) - 1, 2):
        codigo, valor = linhas[i].strip(), linhas[i + 1]
        if codigo == "0":
            entidade = valor.strip()
        elif entidade in {"TEXT", "MTEXT", "ATTRIB", "ATTDEF"} and codigo in {"1", "3"}:
            if t := _MTEXT_CODIGOS.sub(" ", valor).strip():
                textos.append(t)
    leitura.partes = _blocos("\n".join(textos))
    return leitura


def ler_dwg(caminho: Path) -> Leitura:
    """Só metadados: o conteúdo do DWG é comprimido e exige conversor externo."""
    leitura = Leitura("dwg")
    with caminho.open("rb") as f:
        inicio = f.read(6).decode("ascii", "ignore")
        amostra = f.read(4 * 1024 * 1024)
    leitura.metadados["versao_dwg"] = inicio
    if formato := VERSOES_DWG.get(inicio):
        leitura.metadados["formato"] = formato
    if m := re.search(rb'<ProductInformation name ="([^"]{1,80})"', amostra):
        leitura.metadados["aplicativo"] = m.group(1).decode("ascii", "ignore")
    leitura.metadados["texto"] = "não lido: DWG exige conversor (LibreDWG/ODA)"
    return leitura


class _SemTags(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.partes: list[str] = []
        self._ignorar = 0

    def handle_starttag(self, tag, attrs):  # noqa: ARG002
        if tag in {"script", "style"}:
            self._ignorar += 1
        elif tag in {"p", "br", "tr", "div", "li", "h1", "h2", "h3", "td"}:
            self.partes.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script", "style"} and self._ignorar:
            self._ignorar -= 1

    def handle_data(self, data):
        if not self._ignorar:
            self.partes.append(data)


def ler_html(caminho: Path) -> Leitura:
    p = _SemTags()
    p.feed(_decodificar(caminho.read_bytes()[:TEXTO_MAX]))
    leitura = Leitura("html")
    leitura.partes = _blocos("".join(p.partes))
    return leitura


def ler(caminho: Path) -> Leitura:
    ext = caminho.suffix.lower()
    leitores = {
        ".pdf": ler_pdf,
        ".docx": ler_docx,
        ".doc": ler_doc,
        ".txt": ler_texto_simples,
        ".md": ler_texto_simples,
        ".csv": ler_texto_simples,
        ".xls": ler_xls,
        ".dxf": ler_dxf,
        ".dwg": ler_dwg,
        ".html": ler_html,
        ".htm": ler_html,
    }
    return leitores[ext](caminho)


# --- gravação ---------------------------------------------------------------------------------


@dataclass
class Resumo:
    documentos: int = 0
    lidos: int = 0
    pulados: int = 0
    sem_texto: int = 0
    partes: int = 0
    itens: int = 0
    campos: int = 0
    erros: list[str] = field(default_factory=list)
    por_metodo: dict[str, int] = field(default_factory=dict)


def _itens_das_tabelas(tabelas: list[Tabela]) -> Iterator[tuple[str, dict]]:
    for aba, linhas in tabelas:
        for item in extrair_itens(linhas):
            yield aba, item


def gravar_leitura(db: Session, doc: Documento, leitura: Leitura, *, com_campos: bool) -> Resumo:
    r = Resumo()
    base = {"empresa_id": doc.empresa_id, "obra_id": doc.obra_id, "documento_id": doc.id}
    db.execute(delete(DocumentoTexto).where(DocumentoTexto.documento_id == doc.id))
    linhas_texto = [
        {**base, "parte": n, "pagina": pagina, "metodo": leitura.metodo, "texto": texto}
        for n, (pagina, texto) in enumerate(leitura.partes, start=1)
    ]
    for i in range(0, len(linhas_texto), LOTE):
        db.execute(pg_insert(DocumentoTexto).values(linhas_texto[i : i + LOTE]))
    r.partes = len(linhas_texto)

    itens = list(_itens_das_tabelas(leitura.tabelas))
    linhas_itens = [
        {**base, "aba": aba[:ABA_MAX], "status": StatusRevisao.PENDENTE.value, **item}
        for aba, item in itens
    ]
    for i in range(0, len(linhas_itens), LOTE):
        db.execute(
            pg_insert(ItemPlanilha)
            .values(linhas_itens[i : i + LOTE])
            .on_conflict_do_nothing(index_elements=["documento_id", "aba", "linha"])
        )
    r.itens = len(linhas_itens)
    if leitura.tabelas_brutas:
        com_itens = {aba for aba, _ in itens}
        brutas = [
            {**base, "aba": aba[:ABA_MAX], "linha": n, "valores": bruta}
            for aba, linhas in leitura.tabelas
            if aba not in com_itens
            for n, valores in linhas
            if (bruta := linha_bruta(valores))
        ]
        for i in range(0, len(brutas), LOTE):
            db.execute(
                pg_insert(PlanilhaLinha)
                .values(brutas[i : i + LOTE])
                .on_conflict_do_nothing(index_elements=["documento_id", "aba", "linha"])
            )

    if com_campos and leitura.metodo in COM_CAMPOS and leitura.partes:
        r.campos = gravar_campos(db, doc, campos_tecnicos(leitura.partes))

    doc.paginas = leitura.paginas
    doc.metadados = {
        **leitura.metadados,
        "leitura": {
            "metodo": leitura.metodo,
            "partes": r.partes,
            "itens": r.itens,
            "em": datetime.now(UTC).isoformat(timespec="seconds"),
        },
    }
    return r


def gravar_campos(db: Session, doc: Documento, campos: list[Campo]) -> int:
    """Troca os campos pendentes do documento; os já revisados ficam como estão."""
    revisados = set(
        db.scalars(
            select(CampoExtraido.campo).where(
                CampoExtraido.documento_id == doc.id,
                CampoExtraido.status != StatusRevisao.PENDENTE.value,
            )
        )
    )
    db.execute(
        delete(CampoExtraido).where(
            CampoExtraido.documento_id == doc.id,
            CampoExtraido.status == StatusRevisao.PENDENTE.value,
        )
    )
    novos = [c for c in campos if c.campo not in revisados]
    for c in novos:
        db.add(
            CampoExtraido(
                empresa_id=doc.empresa_id,
                obra_id=doc.obra_id,
                documento_id=doc.id,
                campo=c.campo,
                valor=c.valor,
                unidade=c.unidade,
                pagina=c.pagina,
                trecho=c.trecho[:2000],
            )
        )
    return len(novos)


def extrair(
    db: Session, obra: Obra, pasta: Path, *, refazer: bool = False, ignorar: set[str] | None = None
) -> Resumo:
    """Lê os documentos da obra. `ignorar`: caminhos relativos cujos campos vêm de outro leitor."""
    ignorar = ignorar or set()
    # Propostas (PTC) têm os campos gravados pelo leitor de propostas: não sobrescrever.
    com_proposta = set(
        db.scalars(select(PropostaObra.documento_id).where(PropostaObra.obra_id == obra.id))
    )
    resumo = Resumo()
    docs = db.scalars(
        select(Documento).where(Documento.obra_id == obra.id).order_by(Documento.id)
    ).all()
    for n, doc in enumerate(docs, start=1):
        ext = f".{doc.extensao}" if doc.extensao else ""
        if ext not in LIDOS or ext in EXT_PLANILHA or not doc.caminho_relativo:
            continue
        resumo.documentos += 1
        if not refazer and (doc.metadados or {}).get("leitura"):
            resumo.pulados += 1
            continue
        caminho = pasta / doc.caminho_relativo
        if not caminho.is_file():
            resumo.erros.append(f"{doc.caminho_relativo}: arquivo não está na pasta")
            continue
        try:
            leitura = ler(caminho)
            r = gravar_leitura(
                db,
                doc,
                leitura,
                com_campos=doc.caminho_relativo not in ignorar and doc.id not in com_proposta,
            )
            db.commit()
        except Exception as exc:  # noqa: BLE001  um arquivo ruim não para o lote
            db.rollback()
            resumo.erros.append(f"{doc.caminho_relativo}: {type(exc).__name__}")
            continue
        resumo.lidos += 1
        resumo.partes += r.partes
        resumo.itens += r.itens
        resumo.campos += r.campos
        resumo.sem_texto += not r.partes and leitura.metodo not in {"dwg", "xls"}
        resumo.por_metodo[leitura.metodo] = resumo.por_metodo.get(leitura.metodo, 0) + 1
        if n % 50 == 0:
            logger.info("[%d/%d] documentos lidos", n, len(docs))
    return resumo


def imprimir(r: Resumo) -> None:
    metodos = ", ".join(f"{k}: {v}" for k, v in sorted(r.por_metodo.items()))
    print(
        f"leitura: {r.lidos} lidos ({metodos}) | já lidos: {r.pulados} | "
        f"sem texto (OCR): {r.sem_texto}\n"
        f"partes de texto: {r.partes} | itens de tabelas: {r.itens} | "
        f"campos técnicos: {r.campos} | erros: {len(r.erros)}"
    )
    for erro in r.erros[:20]:
        print(f"  erro: {erro}")


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("pasta", type=Path, help="pasta raiz da obra (a mesma do importar_obra)")
    p.add_argument("--empresa", default="BDR", help="nome da empresa; padrão: BDR")
    p.add_argument("--nome-obra", help="padrão: nome da pasta")
    p.add_argument("--refazer", action="store_true", help="lê de novo o que já foi lido")
    args = p.parse_args(argv)

    pasta = args.pasta.resolve()
    if not pasta.is_dir():
        sys.exit(f"Pasta não encontrada: {pasta}")
    setup_logging(get_settings().log_level)
    db = Session(create_engine(get_settings().migration_url), autoflush=False)
    empresa = obter_empresa(db, None, args.empresa)
    fixar_contexto(db, empresa_id=empresa.id)
    nome = args.nome_obra or pasta.name
    obra = db.scalar(select(Obra).where(Obra.empresa_id == empresa.id, Obra.nome == nome))
    if obra is None:
        sys.exit(f"Obra '{nome}' não encontrada. Rode o importar_obra antes.")
    imprimir(extrair(db, obra, pasta, refazer=args.refazer))
    db.close()


if __name__ == "__main__":
    main()
