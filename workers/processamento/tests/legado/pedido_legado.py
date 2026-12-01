"""Leitura do arquivo anexado ao pedido do cliente.

Tudo roda no backend: arquivos da BDR não vão para serviços externos.
"""

import csv
import io
import logging
from pathlib import PurePath

from tests.legado.erros import ErroDeNegocio

logger = logging.getLogger(__name__)

FORMATOS_ACEITOS = (".pdf", ".xlsx", ".csv", ".txt", ".md")
TAMANHO_MAXIMO = 10 * 1024 * 1024  # 10 MB
LIMITE_CARACTERES = 20_000  # mesmo limite de pedido_texto no orçamento
LIMITE_LINHAS_PLANILHA = 500


class ArquivoInvalido(ErroDeNegocio):
    status_code = 422
    mensagem = "Arquivo inválido"


def _decodificar(conteudo: bytes) -> str:
    for codificacao in ("utf-8-sig", "cp1252"):
        try:
            return conteudo.decode(codificacao)
        except UnicodeDecodeError:
            continue
    raise ArquivoInvalido("Não consegui ler o texto do arquivo. Salve em UTF-8 e envie de novo.")


def _ler_pdf(conteudo: bytes) -> str:
    import pdfplumber

    try:
        with pdfplumber.open(io.BytesIO(conteudo)) as pdf:
            paginas = [pagina.extract_text() or "" for pagina in pdf.pages[:50]]
    except Exception as exc:  # pdfplumber levanta vários tipos para PDF corrompido
        raise ArquivoInvalido(
            "Não consegui abrir o PDF. Confira se o arquivo não está corrompido."
        ) from exc
    texto = "\n\n".join(p.strip() for p in paginas if p.strip())
    if not texto:
        raise ArquivoInvalido(
            "O PDF não tem texto selecionável (parece digitalizado). Cole o texto do pedido."
        )
    return texto


def _linha(celulas) -> str | None:
    valores = ["" if c is None else str(c).strip() for c in celulas]
    while valores and not valores[-1]:
        valores.pop()
    return " | ".join(valores) if any(valores) else None


def _ler_xlsx(conteudo: bytes) -> str:
    from openpyxl import load_workbook

    try:
        livro = load_workbook(io.BytesIO(conteudo), read_only=True, data_only=True)
    except Exception as exc:
        raise ArquivoInvalido("Não consegui abrir a planilha XLSX.") from exc
    partes = []
    try:
        for aba in livro.worksheets:
            linhas = []
            for celulas in aba.iter_rows(values_only=True):
                linha = _linha(celulas)
                if linha:
                    linhas.append(linha)
                if len(linhas) >= LIMITE_LINHAS_PLANILHA:
                    break
            if linhas:
                partes.append(f"## Aba {aba.title}\n" + "\n".join(linhas))
    finally:
        livro.close()
    return "\n\n".join(partes)


def _ler_csv(conteudo: bytes) -> str:
    texto = _decodificar(conteudo)
    try:
        dialeto = csv.Sniffer().sniff(texto[:4096], delimiters=",;\t|")
    except csv.Error:
        dialeto = csv.excel
    linhas = []
    for celulas in csv.reader(io.StringIO(texto), dialeto):
        linha = _linha(celulas)
        if linha:
            linhas.append(linha)
        if len(linhas) >= LIMITE_LINHAS_PLANILHA:
            break
    return "\n".join(linhas)


def ler_arquivo(nome: str, conteudo: bytes) -> str:
    """Devolve o texto do arquivo do pedido. Nada é guardado: o texto volta para o front."""
    extensao = PurePath(nome or "").suffix.lower()
    if extensao not in FORMATOS_ACEITOS:
        aceitos = ", ".join(f.removeprefix(".").upper() for f in FORMATOS_ACEITOS)
        raise ArquivoInvalido(f"Formato {extensao or 'desconhecido'} não aceito. Envie {aceitos}.")
    if len(conteudo) > TAMANHO_MAXIMO:
        raise ArquivoInvalido("Arquivo maior que 10 MB. Envie um arquivo menor ou cole o texto.")
    if extensao == ".pdf":
        texto = _ler_pdf(conteudo)
    elif extensao == ".xlsx":
        texto = _ler_xlsx(conteudo)
    elif extensao == ".csv":
        texto = _ler_csv(conteudo)
    else:
        texto = _decodificar(conteudo)
    texto = texto.strip()
    if not texto:
        raise ArquivoInvalido("O arquivo está vazio.")
    return texto[:LIMITE_CARACTERES]
