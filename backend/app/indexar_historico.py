"""Índice de busca do histórico das planilhas de gestão (Meilisearch, `<índice>_historico`).

Um documento por registro de cada tabela do histórico e por linha bruta de planilha, com o
texto pesquisável (descrições, nomes, códigos). Valores em dinheiro não entram no índice: a busca
devolve a referência (tabela, id, origem) e o detalhe sai do banco, com a permissão de cada um.

Indexação incremental, como obras e orçamentos: o registro entra quando `indexado_em` é nulo ou
anterior a `atualizado_em` (aprovar uma aba muda `atualizado_em` e reindexa o status).
Roda no loop do `app.indexador_busca`; `uv run python -m app.indexar_historico` indexa tudo
de uma vez (útil depois de uma importação grande).
"""

import logging
from collections.abc import Callable
from typing import Any

from sqlalchemy import create_engine, or_, select, update
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.models import (
    ArmazemGraneleiro,
    CentroCusto,
    CentroCustoDescricao,
    ControleProposta,
    CustoCentroObra,
    CustoInsumoReferencia,
    Documento,
    ObraIndicador,
    OrcamentoPlanilhaItem,
    PlanilhaLinha,
    QuantitativoServico,
)
from app.services.meili import Meili

logger = logging.getLogger("indexar_historico")

LOTE = 1000
TEXTO_MAX = 2000
STATUS_BRUTO = "bruto"  # linha bruta de planilha: base de conferência, nunca consultável

CONFIG_INDICE_HISTORICO = {
    "searchableAttributes": ["titulo", "texto", "codigo"],
    "filterableAttributes": ["empresa_id", "tipo", "status", "obra_id", "documento_id", "aba"],
    "displayedAttributes": [
        "id", "tipo", "registro_id", "titulo", "codigo", "obra_id", "status",
        "documento_id", "arquivo", "aba", "linha",
    ],
    "localizedAttributes": [{"attributePatterns": ["*"], "locales": ["por"]}],
    "pagination": {"maxTotalHits": 1000},
}  # fmt: skip


def _juntar(*partes: Any) -> str:
    vistos: list[str] = []
    for p in partes:
        if p is None:
            continue
        t = str(p).strip()
        if t and t not in vistos:
            vistos.append(t)
    return " · ".join(vistos)[:TEXTO_MAX]


# tabela -> (modelo, título, texto extra, código). Só campos de texto: nada de dinheiro.
Montador = Callable[[Any], str | None]
TABELAS: dict[str, tuple[type, Montador, Montador, Montador]] = {
    "controle_proposta": (
        ControleProposta,
        lambda r: _juntar(r.codificacao, r.descricao) or None,
        lambda r: _juntar(
            r.cliente,
            r.municipio,
            r.uf,
            r.categoria,
            r.segmento,
            r.tipo,
            r.status_orcamento,
            r.orcamentista,
            r.obra_nome,
            r.observacao,
        ),
        lambda r: r.obra_codigo,
    ),
    "custo_centro_obra": (
        CustoCentroObra,
        lambda r: _juntar(r.centro_custo_descricao, r.obra_referencia),
        lambda r: _juntar(r.familia, r.classe_custo, r.tipo_obra, r.caracteristica),
        lambda r: r.centro_custo_codigo,
    ),
    "centro_custo": (
        CentroCusto,
        lambda r: _juntar(r.nome),
        lambda r: _juntar(r.familia_nome),
        lambda r: r.codigo,
    ),
    "centro_custo_descricao": (
        CentroCustoDescricao,
        lambda r: r.descricao,
        lambda r: _juntar(r.especificacao),
        lambda r: r.centro_custo_codigo,
    ),
    "quantitativo_servico": (
        QuantitativoServico,
        lambda r: r.descricao,
        lambda r: _juntar(
            r.unidade_construtiva, r.etapa, r.subetapa, r.projeto, r.unidade, r.tipo_desvio
        ),
        lambda r: r.codigo_gc,
    ),
    "custo_insumo_referencia": (
        CustoInsumoReferencia,
        lambda r: r.descricao,
        lambda r: _juntar(r.categoria, r.unidade, r.tipo, r.referencia),
        lambda r: r.centro_custo_codigo,
    ),
    "obra_indicador": (
        ObraIndicador,
        lambda r: _juntar(r.indicador, r.obra_referencia),
        lambda r: _juntar(r.grupo, r.fonte, r.valor_texto),
        lambda r: None,
    ),
    "armazem_graneleiro": (
        ArmazemGraneleiro,
        lambda r: _juntar("Armazém", r.obra_referencia),
        lambda r: _juntar(r.tipo, r.produto, r.tipo_estaca, r.projeto, r.parede),
        lambda r: None,
    ),
    "orcamento_planilha_item": (
        OrcamentoPlanilhaItem,
        lambda r: r.descricao,
        lambda r: _juntar(r.unidade, r.memorial_parametro, r.memorial_texto, r.fonte),
        lambda r: _juntar(r.item, r.codigo_gc) or None,
    ),
    "planilha_linha": (
        PlanilhaLinha,
        lambda r: _juntar(*[v for v in r.valores if isinstance(v, str)][:3]) or None,
        # Só células de texto: números (quantidades, preços) ficam fora do índice.
        lambda r: _juntar(*(v for v in r.valores if isinstance(v, str))),
        lambda r: None,
    ),
}


def _documentos(tabela: str, linhas: list) -> list[dict]:
    _, titulo, texto, codigo = TABELAS[tabela]
    docs = []
    for r, arquivo in linhas:
        docs.append(
            {
                "id": f"{tabela}-{r.id}",
                "tipo": tabela,
                "registro_id": r.id,
                "empresa_id": str(r.empresa_id),
                "obra_id": r.obra_id if hasattr(r, "obra_id") else None,
                "status": getattr(r, "status", STATUS_BRUTO),
                "documento_id": r.documento_id,
                "arquivo": arquivo,
                "aba": r.aba,
                "linha": r.linha,
                "titulo": titulo(r) or r.aba,
                "texto": texto(r) or "",
                "codigo": codigo(r),
            }
        )
    return docs


def indexar_historico_lote(engine: Engine, meili: Meili, lote: int = LOTE) -> int:
    """Indexa até `lote` registros alterados de cada tabela. Devolve quantos."""
    total = 0
    for tabela, (modelo, *_resto) in TABELAS.items():
        pendente = or_(modelo.indexado_em.is_(None), modelo.indexado_em < modelo.atualizado_em)
        with Session(engine) as db:
            pares = db.execute(
                select(modelo, Documento.nome_arquivo)
                .join(Documento, Documento.id == modelo.documento_id)
                .where(pendente)
                .order_by(modelo.id)
                .limit(lote)
            ).all()
            if not pares:
                continue
            meili.escrever("POST", f"{meili.caminho_indice}/documents", _documentos(tabela, pares))
            db.execute(
                update(modelo)
                .where(modelo.id.in_([r.id for r, _ in pares]))
                .values(indexado_em=modelo.atualizado_em, atualizado_em=modelo.atualizado_em)
            )
            db.commit()
        total += len(pares)
    return total


def main() -> None:
    from app.indexador_busca import preparar_indice_simples

    settings = get_settings()
    setup_logging(settings.log_level)
    meili = Meili(settings.meili_url, settings.meili_index_key, settings.meili_index_historico)
    engine = create_engine(settings.migration_url)
    preparar_indice_simples(meili, CONFIG_INDICE_HISTORICO)
    feitos = 0
    while n := indexar_historico_lote(engine, meili, lote=5000):
        feitos += n
        logger.info("Histórico indexado: %s registros", feitos)
    print(f"Histórico indexado: {feitos} registros.")


if __name__ == "__main__":
    main()
