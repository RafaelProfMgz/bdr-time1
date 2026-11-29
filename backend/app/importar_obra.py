"""Importa a pasta de uma obra da BDR para o banco (documentos e linhas de planilha).

Uso (com o Postgres no ar, `docker compose up postgres`, e migrações aplicadas):

    uv run python -m app.importar_obra "/caminho/da/obra" --criar-empresa "BDR"
    uv run python -m app.importar_obra "/caminho/da/obra" --empresa-id <uuid>
    uv run python -m app.importar_obra "/caminho/da/obra" --dry-run     # não toca no banco

O que faz
- Cada arquivo vira uma linha em `documento` (hash, tamanho no nome do caminho, revisão e
  disciplina só quando aparecem no caminho). Arquivos com o mesmo conteúdo entram uma vez.
- Planilhas (.xlsx, .xlsm, .xlsb) viram linhas em `item_planilha` com aba e linha de origem.
  Só entram abas com cabeçalho reconhecível (descrição + unidade, quantidade ou custo).
- Tudo nasce `pendente` (revisão humana). Valor ausente ou inválido (`#REF!`, texto) é NULL.
- Rodar de novo não duplica: documento é achado pelo hash e item pela origem
  (documento, aba, linha).
- Nada sai da máquina: o conteúdo dos arquivos não é enviado a serviço externo nem logado.
- PDF, DWG, IFC etc. são só catalogados; o conteúdo não é lido. `.xls` antigo também.
"""

import argparse
import datetime as dt
import hashlib
import logging
import math
import re
import sys
import unicodedata
import uuid
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.db.tenant import fixar_contexto
from app.models import Documento, Empresa, ItemPlanilha, Obra, PlanilhaLinha, Plano
from app.models.documento import StatusDocumento
from app.models.planilha import StatusRevisao

logger = logging.getLogger("importar_obra")

NAO_IDENTIFICADO = "não identificado"
EXT_PLANILHA = {".xlsx", ".xlsm", ".xlsb"}
IGNORAR_SUFIXOS = {".dwl", ".dwl2"}  # arquivos de trava do AutoCAD
LINHAS_VAZIAS_MAX = 1000  # para de ler a aba após tantas linhas vazias seguidas
LOTE = 1000
LINHAS_BRUTAS_MAX = 20000  # por aba sem itens reconhecidos
TEXTO_CELULA_MAX = 2000

# Limites das colunas Numeric (precisão - escala): valor acima vira NULL, nunca é truncado.
LIMITES = {
    "quantidade": 10**12,
    "coeficiente": 10**10,
    "custo_unitario": 10**12,
    "custo_total": 10**14,
}
ESCALAS = {"quantidade": 4, "coeficiente": 6, "custo_unitario": 4, "custo_total": 2}

CODIGO = {"item", "codigo", "cod", "cod. item", "n", "no", "it"}

SINONIMOS: dict[str, set[str]] = {
    "descricao": {
        "descricao",
        "descricao do servico",
        "discriminacao",
        "servico",
        "servicos",
        "material",
        "materiais",
        "mao de obra",
        "insumo",
        "insumos",
        "componentes",
        "equipamentos",
        "equipamento",
        "especificacao",
    },  # fmt: skip
    "unidade": {"un", "unid", "unidade", "und", "un."},
    "quantidade": {"qtd", "qtde", "quantidade", "qtd total", "quant"},
    "coeficiente": {"coef", "coeficiente", "consumo"},
    "custo_unitario": {
        "r$/un",
        "custo unit insumo",
        "custo unitario",
        "valor unitario",
        "preco unitario",
        "custo unit",
        "vl unit",
        "r$ unit",
        "valor unit",
    },  # fmt: skip
    "custo_total": {"custo orcado", "orcado", "valor total", "custo total", "total", "preco total"},
}


def normalizar(texto: str) -> str:
    """Minúsculas, sem acento, espaços colapsados e sem pontuação final."""
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", sem_acento.lower()).strip(" .:")


def numero(valor: Any, campo: str) -> Decimal | None:
    """Converte para Decimal só quando é número de verdade e cabe na coluna; senão None."""
    if isinstance(valor, bool) or valor is None:
        return None
    if isinstance(valor, str):
        try:
            valor = float(valor.strip())
        except ValueError:
            return None
    if not isinstance(valor, int | float | Decimal):
        return None
    if isinstance(valor, float) and not math.isfinite(valor):
        return None
    dec = Decimal(repr(valor)) if isinstance(valor, float) else Decimal(valor)
    if abs(dec) >= LIMITES[campo]:
        return None
    return round(dec, ESCALAS[campo])


def codigo_do_item(valor: Any) -> str | None:
    """Código do item como aparece na planilha (`1.1.1.1`); inteiro sem `.0`."""
    if isinstance(valor, bool) or valor is None:
        return None
    if isinstance(valor, float) and valor.is_integer():
        valor = int(valor)
    cod = str(valor).strip()
    return cod if cod and len(cod) <= 40 else None


def texto(valor: Any) -> str | None:
    if isinstance(valor, str) and valor.strip():
        return valor.strip()
    return None


def detectar_cabecalho(linha: tuple) -> dict[str, int] | None:
    """Mapeia campo -> índice de coluna se a linha for um cabeçalho de itens, senão None.

    Exige a coluna de descrição e ao menos outras duas colunas conhecidas. Unidade, quantidade e
    custos só valem à direita da descrição, para não confundir painéis laterais da planilha.
    """
    normalizadas = [normalizar(c) if isinstance(c, str) else "" for c in linha]
    desc = next((i for i, c in enumerate(normalizadas) if c in SINONIMOS["descricao"]), None)
    if desc is None:
        return None
    mapa = {"descricao": desc}
    for campo, nomes in SINONIMOS.items():
        if campo == "descricao":
            continue
        idx = next((i for i, c in enumerate(normalizadas) if i > desc and c in nomes), None)
        if idx is not None:
            mapa[campo] = idx
    if len(mapa) < 3:
        return None
    # O código fica à esquerda da descrição; pega o mais próximo.
    cod = next((i for i in range(desc - 1, -1, -1) if normalizadas[i] in CODIGO), None)
    if cod is not None:
        mapa["codigo"] = cod
    return mapa


def extrair_itens(linhas: Iterable[tuple[int, tuple]]) -> Iterator[dict]:
    """Recebe (número da linha, valores) e devolve os itens de uma aba."""
    mapa: dict[str, int] | None = None
    for numero_linha, valores in linhas:
        cab = detectar_cabecalho(valores)
        if cab:
            mapa = cab
            continue
        if mapa is None:
            continue

        def celula(campo: str, valores: tuple = valores, mapa: dict[str, int] = mapa) -> Any:
            i = mapa.get(campo)
            return valores[i] if i is not None and i < len(valores) else None

        descricao = texto(celula("descricao"))
        if not descricao or not re.search(r"[A-Za-zÀ-ÿ]", descricao):
            continue
        unidade = texto(celula("unidade"))
        item = {
            "linha": numero_linha,
            "codigo": codigo_do_item(celula("codigo")),
            "descricao": descricao,
            "descricao_normalizada": normalizar(descricao),
            "unidade": unidade if unidade and len(unidade) <= 20 else None,
            **{c: numero(celula(c), c) for c in ESCALAS},
        }
        if any(item[c] is not None for c in ("unidade", *ESCALAS)):
            yield item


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


def abas_da_planilha(caminho: Path) -> Iterator[tuple[str, Iterator[tuple[int, tuple]]]]:
    """Devolve (nome da aba, linhas) lendo valores já calculados (fórmulas em cache)."""
    ext = caminho.suffix.lower()
    if ext == ".xlsb":
        from pyxlsb import open_workbook

        with open_workbook(str(caminho)) as wb:
            for nome in wb.sheets:
                with wb.get_sheet(nome) as aba:

                    def linhas(aba=aba) -> Iterator[tuple[int, tuple]]:
                        for row in aba.rows():
                            if row:
                                yield row[0].r + 1, tuple(c.v for c in row[:40])

                    yield nome, linhas()
        return
    from openpyxl import load_workbook

    wb = load_workbook(caminho, read_only=True, data_only=True)
    try:
        for aba in wb.worksheets:
            yield aba.title, _linhas_openpyxl(aba)
    finally:
        wb.close()


_REVISAO = re.compile(r"(?<![A-Za-z0-9])(?:R|REV\.?\s?)(\d{1,3})(?![A-Za-z0-9])", re.IGNORECASE)


def revisao_do_nome(nome: str) -> str | None:
    """Última revisão que aparece no nome (`_R07`, `REV.005`); None se não houver."""
    achados = _REVISAO.findall(Path(nome).stem)
    return f"R{achados[-1]}" if achados else None


def disciplina_do_caminho(relativo: Path) -> str | None:
    """Pasta onde o arquivo está, conforme a organização da obra (sem interpretar o nome)."""
    pastas = relativo.parts[:-1]
    if not pastas:
        return None
    return (pastas[1] if len(pastas) > 1 else pastas[0])[:80]


def sha256_do_arquivo(caminho: Path) -> str:
    h = hashlib.sha256()
    with caminho.open("rb") as f:
        for bloco in iter(lambda: f.read(1024 * 1024), b""):
            h.update(bloco)
    return h.hexdigest()


def listar_arquivos(pasta: Path) -> list[Path]:
    arquivos = []
    for p in sorted(pasta.rglob("*")):
        if not p.is_file() or p.name.startswith("~$"):
            continue
        if p.suffix.lower() in IGNORAR_SUFIXOS:
            continue
        arquivos.append(p)
    return arquivos


@dataclass
class Resumo:
    arquivos: int = 0
    documentos_novos: int = 0
    duplicados: list[tuple[str, str]] = field(default_factory=list)
    planilhas_lidas: int = 0
    itens: int = 0  # itens de planilha da obra, contados no banco ao final
    linhas_brutas: int = 0
    planilhas_sem_itens: int = 0
    erros: list[str] = field(default_factory=list)


def valor_bruto(valor: Any) -> Any:
    """Célula como JSON: número, texto ou data ISO. Vazio, erro do Excel e NaN viram None."""
    if valor is None or isinstance(valor, bool):
        return valor
    if isinstance(valor, float):
        return valor if math.isfinite(valor) else None
    if isinstance(valor, int):
        return valor
    if isinstance(valor, Decimal):
        return float(valor)
    if isinstance(valor, dt.datetime | dt.date | dt.time):
        return valor.isoformat()
    texto_ = str(valor).strip()
    if not texto_ or texto_.startswith("#"):
        return None
    return texto_[:TEXTO_CELULA_MAX]


def linha_bruta(valores: tuple) -> list | None:
    """Valores sem as células vazias do fim; None se a linha toda estiver vazia."""
    vals = [valor_bruto(v) for v in valores]
    while vals and vals[-1] is None:
        vals.pop()
    return vals or None


def ler_planilha(caminho: Path) -> tuple[list[tuple[str, dict]], list[tuple[str, int, list]]]:
    """Devolve (itens reconhecidos, linhas brutas das abas sem itens), cada um com a aba."""
    itens: list[tuple[str, dict]] = []
    brutas: list[tuple[str, int, list]] = []
    for aba, linhas in abas_da_planilha(caminho):
        nome = aba[:120]
        linhas = list(linhas)
        da_aba = list(extrair_itens(linhas))
        if da_aba:
            itens.extend((nome, i) for i in da_aba)
            continue
        for numero_linha, valores in linhas[:LINHAS_BRUTAS_MAX]:
            bruta = linha_bruta(valores)
            if bruta:
                brutas.append((nome, numero_linha, bruta))
    return itens, brutas


def obter_empresa(db: Session, empresa_id: str | None, criar: str | None) -> Empresa:
    if empresa_id:
        empresa = db.get(Empresa, uuid.UUID(empresa_id))
        if not empresa:
            sys.exit(f"Empresa {empresa_id} não existe.")
        return empresa
    assert criar  # noqa: S101
    empresa = db.scalar(select(Empresa).where(Empresa.nome == criar))
    if empresa:
        return empresa
    plano = db.scalar(select(Plano).order_by(Plano.criado_em).limit(1))
    if not plano:
        sys.exit("Nenhum plano cadastrado. Rode `uv run alembic upgrade head` primeiro.")
    empresa = Empresa(nome=criar, plano_id=plano.id)
    db.add(empresa)
    db.commit()
    return empresa


def importar(pasta: Path, *, empresa_id: str | None, criar_empresa: str | None,
             nome_obra: str, dry_run: bool) -> Resumo:  # fmt: skip
    resumo = Resumo()
    arquivos = listar_arquivos(pasta)
    resumo.arquivos = len(arquivos)
    vistos: dict[str, str] = {}

    db: Session | None = None
    empresa = obra = None
    if not dry_run:
        db = Session(create_engine(get_settings().migration_url), autoflush=False)
        empresa = obter_empresa(db, empresa_id, criar_empresa)
        fixar_contexto(db, empresa_id=empresa.id)
        obra = db.scalar(select(Obra).where(Obra.empresa_id == empresa.id, Obra.nome == nome_obra))
        if not obra:
            obra = Obra(empresa_id=empresa.id, nome=nome_obra, tipologia=NAO_IDENTIFICADO)
            db.add(obra)
            db.commit()

    for n, caminho in enumerate(arquivos, start=1):
        relativo = caminho.relative_to(pasta)
        sha = sha256_do_arquivo(caminho)
        if sha in vistos:
            resumo.duplicados.append((str(relativo), vistos[sha]))
            continue
        vistos[sha] = str(relativo)
        e_planilha = caminho.suffix.lower() in EXT_PLANILHA

        documento = None
        if db is not None:
            documento = db.scalar(
                select(Documento).where(Documento.empresa_id == empresa.id, Documento.sha256 == sha)
            )
            if not documento:
                s3_key = f"local/{empresa.id}/obra-{obra.id}/{relativo.as_posix()}"
                if len(s3_key) > 512 or len(caminho.name) > 255:
                    resumo.erros.append(f"{relativo}: caminho longo demais, não importado")
                    continue
                documento = Documento(
                    empresa_id=empresa.id,
                    obra_id=obra.id,
                    nome_arquivo=caminho.name,
                    caminho_relativo=relativo.as_posix(),
                    extensao=caminho.suffix.lower().lstrip(".")[:10] or None,
                    tamanho_bytes=caminho.stat().st_size,
                    disciplina=disciplina_do_caminho(relativo),
                    revisao=revisao_do_nome(caminho.name),
                    s3_key=s3_key,
                    sha256=sha,
                    status=StatusDocumento.NA_FILA,
                )
                db.add(documento)
                db.commit()
                resumo.documentos_novos += 1

        if not e_planilha:
            continue
        resumo.planilhas_lidas += 1
        try:
            itens, brutas = ler_planilha(caminho)
        except Exception as exc:  # noqa: BLE001  planilha corrompida não pode parar o lote
            resumo.erros.append(f"{relativo}: {type(exc).__name__}")
            if db is not None and documento is not None:
                db.rollback()
                documento.status = StatusDocumento.ERRO
                db.commit()
            continue

        if not itens:
            resumo.planilhas_sem_itens += 1
        logger.info(
            "[%d/%d] %s: %d itens, %d linhas brutas",
            n,
            len(arquivos),
            relativo,
            len(itens),
            len(brutas),
        )
        if db is None or documento is None:
            resumo.itens += len(itens)
            resumo.linhas_brutas += len(brutas)
            continue
        for i in range(0, len(itens), LOTE):
            linhas = [
                {
                    "empresa_id": empresa.id,
                    "obra_id": obra.id,
                    "documento_id": documento.id,
                    "aba": aba,
                    "status": StatusRevisao.PENDENTE.value,
                    **item,
                }
                for aba, item in itens[i : i + LOTE]
            ]
            db.execute(
                pg_insert(ItemPlanilha)
                .values(linhas)
                .on_conflict_do_nothing(index_elements=["documento_id", "aba", "linha"])
            )
        for i in range(0, len(brutas), LOTE):
            db.execute(
                pg_insert(PlanilhaLinha)
                .values(
                    [
                        {
                            "empresa_id": empresa.id,
                            "obra_id": obra.id,
                            "documento_id": documento.id,
                            "aba": aba,
                            "linha": numero_linha,
                            "valores": valores,
                        }
                        for aba, numero_linha, valores in brutas[i : i + LOTE]
                    ]
                )
                .on_conflict_do_nothing(index_elements=["documento_id", "aba", "linha"])
            )
        documento.status = StatusDocumento.CONCLUIDO
        db.commit()

    if db is not None:
        resumo.itens = db.scalar(
            select(func.count()).select_from(ItemPlanilha).where(ItemPlanilha.obra_id == obra.id)
        )
        resumo.linhas_brutas = db.scalar(
            select(func.count()).select_from(PlanilhaLinha).where(PlanilhaLinha.obra_id == obra.id)
        )
        db.close()
    return resumo


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("pasta", type=Path, help="pasta raiz da obra")
    destino = p.add_mutually_exclusive_group()
    destino.add_argument("--empresa-id", help="uuid de uma empresa existente")
    destino.add_argument("--criar-empresa", metavar="NOME", help="usa ou cria a empresa pelo nome")
    p.add_argument("--nome-obra", help="padrão: nome da pasta")
    p.add_argument("--dry-run", action="store_true", help="lê tudo, mas não grava no banco")
    args = p.parse_args(argv)

    if not args.pasta.is_dir():
        sys.exit(f"Pasta não encontrada: {args.pasta}")
    if not args.dry_run and not (args.empresa_id or args.criar_empresa):
        sys.exit("Informe --empresa-id ou --criar-empresa (ou use --dry-run).")

    setup_logging(get_settings().log_level)
    r = importar(
        args.pasta.resolve(),
        empresa_id=args.empresa_id,
        criar_empresa=args.criar_empresa,
        nome_obra=args.nome_obra or args.pasta.resolve().name,
        dry_run=args.dry_run,
    )
    print(
        f"\n{'DRY-RUN: ' if args.dry_run else ''}"
        f"arquivos: {r.arquivos} | documentos novos: {r.documentos_novos} | "
        f"duplicados por conteúdo: {len(r.duplicados)}\n"
        f"planilhas lidas: {r.planilhas_lidas} (sem itens reconhecidos: {r.planilhas_sem_itens}) | "
        f"itens de planilha: {r.itens} | linhas brutas: {r.linhas_brutas} | erros: {len(r.erros)}"
    )
    for erro in r.erros:
        print(f"  erro: {erro}")


if __name__ == "__main__":
    main()
