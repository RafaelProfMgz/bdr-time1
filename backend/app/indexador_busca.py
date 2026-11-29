"""Consome a fila transacional do Postgres e mantém o índice de itens revisados."""

import logging
from time import sleep

from sqlalchemy import Engine, create_engine, delete, insert, select, text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.models import Insumo, ItemBuscaPendente, ItemPlanilha
from app.services.busca import (
    CAMPOS_BUSCA_ITEM,
    LIMITE_PAGINACAO,
    itens_consultaveis,
    juntar_insumo,
)
from app.services.meili import Meili, MeiliErro

logger = logging.getLogger(__name__)
TAMANHO_LOTE = 200
_BLOQUEIO_INDICE = text("SELECT pg_advisory_xact_lock(761131914)")
CONFIG_INDICE = {
    "searchableAttributes": [*CAMPOS_BUSCA_ITEM, "insumo_codigo", "insumo_nome"],
    "filterableAttributes": ["empresa_id", "obra_id", "insumo_id"],
    "displayedAttributes": ["id"],
    "pagination": {"maxTotalHits": LIMITE_PAGINACAO},
}


def preparar_indice(engine: Engine, meili: Meili) -> None:
    caminho = meili.caminho_indice
    try:
        indice = meili.requisicao("GET", caminho)
    except MeiliErro as exc:
        if not exc.nao_encontrado:
            raise
        # Grave o backfill antes de criar o índice, para sobreviver a um reinício nessa etapa.
        with engine.begin() as conn:
            conn.execute(_BLOQUEIO_INDICE)
            existentes = select(ItemBuscaPendente.item_id)
            itens = itens_consultaveis(ItemPlanilha.id).where(ItemPlanilha.id.not_in(existentes))
            conn.execute(insert(ItemBuscaPendente).from_select(["item_id"], itens))
        meili.escrever("POST", "/indexes", {"uid": meili.indice, "primaryKey": "id"})
    else:
        if indice.get("primaryKey") != "id":
            raise MeiliErro("A chave primária do índice precisa ser id")

    configuracao = meili.requisicao("GET", f"{caminho}/settings")
    if any(configuracao.get(campo) != valor for campo, valor in CONFIG_INDICE.items()):
        meili.escrever("PATCH", f"{caminho}/settings", CONFIG_INDICE)


def indexar_lote(engine: Engine, meili: Meili) -> int:
    with engine.begin() as conn:
        # Um consumidor por vez, inclusive se o serviço for reiniciado com sobreposição.
        conn.execute(_BLOQUEIO_INDICE)
        eventos = conn.execute(
            select(ItemBuscaPendente.id, ItemBuscaPendente.item_id)
            .order_by(ItemBuscaPendente.id)
            .limit(TAMANHO_LOTE)
        ).all()
        if not eventos:
            return 0

        ids = {evento.item_id for evento in eventos}
        stmt = itens_consultaveis(
            ItemPlanilha.id,
            ItemPlanilha.empresa_id,
            ItemPlanilha.obra_id,
            ItemPlanilha.descricao,
            ItemPlanilha.descricao_normalizada,
            ItemPlanilha.unidade,
            Insumo.id.label("insumo_id"),
            Insumo.codigo.label("insumo_codigo"),
            Insumo.descricao.label("insumo_nome"),
        ).where(ItemPlanilha.id.in_(ids))
        documentos = [
            dict(row)
            | {
                "id": str(row["id"]),
                "empresa_id": str(row["empresa_id"]),
                "insumo_id": str(row["insumo_id"]) if row["insumo_id"] is not None else None,
            }
            for row in conn.execute(juntar_insumo(stmt)).mappings()
        ]
        caminho = f"{meili.caminho_indice}/documents"
        if documentos:
            meili.escrever("POST", caminho, documentos)
        removidos = sorted({str(item_id) for item_id in ids} - {doc["id"] for doc in documentos})
        if removidos:
            meili.escrever("POST", f"{caminho}/delete-batch", removidos)

        conn.execute(
            delete(ItemBuscaPendente).where(ItemBuscaPendente.id.in_([e.id for e in eventos]))
        )
    return len(eventos)


def main() -> None:
    settings = get_settings()
    setup_logging(settings.log_level)
    meili = Meili(settings.meili_url, settings.meili_index_key, settings.meili_index)
    engine = create_engine(settings.migration_url, pool_pre_ping=True)
    while True:
        try:
            preparar_indice(engine, meili)
            logger.info("Índice de busca configurado")
            while True:
                if not indexar_lote(engine, meili):
                    sleep(2)
        except MeiliErro as exc:
            logger.warning("Indexação adiada: %s", exc)
        except SQLAlchemyError:
            logger.warning("Indexação adiada por erro no PostgreSQL")
        sleep(5)


if __name__ == "__main__":
    main()
