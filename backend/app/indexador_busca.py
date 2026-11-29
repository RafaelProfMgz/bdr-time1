"""Mantém os índices de busca: itens revisados (fila no Postgres), texto dos documentos,
obras e orçamentos.

Obras e orçamentos são (re)indexados quando `indexado_em` é nulo ou anterior a `atualizado_em`:
um orçamento salvo pela API entra no índice no próximo ciclo (~2 s), sem a API precisar da
chave de escrita.

O texto de um documento é (re)indexado quando a leitura dele (`metadados.leitura.em`) é mais
nova que a última indexação (`metadados.texto_indexado`).
"""

import logging
from time import sleep

from sqlalchemy import Engine, create_engine, delete, func, insert, or_, select, text, update
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.indexar_historico import CONFIG_INDICE_HISTORICO, indexar_historico_lote
from app.models import (
    CampoExtraido,
    Documento,
    DocumentoTexto,
    Insumo,
    ItemBuscaPendente,
    ItemPlanilha,
    Obra,
    Orcamento,
    OrcamentoItem,
    OrcamentoReferencia,
)
from app.services.acervo import CAMPOS_MEDIDOS, numero_do_campo
from app.services.busca import (
    CAMPOS_BUSCA_ITEM,
    CAMPOS_FAIXA,
    LIMITE_PAGINACAO,
    STATUS_CONSULTAVEIS,
    itens_consultaveis,
    juntar_insumo,
)
from app.services.meili import Meili, MeiliErro

logger = logging.getLogger(__name__)
TAMANHO_LOTE = 200
DOCUMENTOS_POR_LOTE = 20
_BLOQUEIO_INDICE = text("SELECT pg_advisory_xact_lock(761131914)")
CONFIG_INDICE = {
    "searchableAttributes": [*CAMPOS_BUSCA_ITEM, "insumo_codigo", "insumo_nome"],
    "filterableAttributes": ["empresa_id", "obra_id", "insumo_id", "quantidade"],
    "displayedAttributes": ["id"],
    "pagination": {"maxTotalHits": LIMITE_PAGINACAO},
}


CONFIG_INDICE_TEXTOS = {
    "searchableAttributes": ["texto", "nome_arquivo"],
    "filterableAttributes": ["empresa_id", "obra_id", "documento_id"],
    "displayedAttributes": ["id", "texto"],
    "localizedAttributes": [{"attributePatterns": ["texto", "nome_arquivo"], "locales": ["por"]}],
    "pagination": {"maxTotalHits": LIMITE_PAGINACAO},
}


CONFIG_INDICE_OBRAS = {
    "searchableAttributes": ["nome", "codigo", "tipologia", "cidade"],
    # Medidas revisadas: filtradas por faixa em volta do valor pedido (Planejar).
    "filterableAttributes": ["empresa_id", "tipologia", "uf", "status", *CAMPOS_FAIXA],
    "displayedAttributes": ["id"],
    "localizedAttributes": [{"attributePatterns": ["*"], "locales": ["por"]}],
    "pagination": {"maxTotalHits": LIMITE_PAGINACAO},
}
CONFIG_INDICE_ORCAMENTOS = {
    "searchableAttributes": ["codigo", "titulo", "pedido_texto", "itens", "obras"],
    "filterableAttributes": ["empresa_id", "status"],
    "sortableAttributes": ["criado_em"],
    "displayedAttributes": ["id"],
    "localizedAttributes": [{"attributePatterns": ["*"], "locales": ["por"]}],
    "pagination": {"maxTotalHits": LIMITE_PAGINACAO},
}
ITENS_POR_ORCAMENTO = 300  # descrições indexadas por orçamento


def preparar_indice_textos(meili: Meili) -> None:
    preparar_indice_simples(meili, CONFIG_INDICE_TEXTOS)


def preparar_indice_simples(meili: Meili, config: dict) -> None:
    """Cria o índice (chave primária `id`) se faltar e aplica a configuração se mudou."""
    try:
        meili.requisicao("GET", meili.caminho_indice)
    except MeiliErro as exc:
        if not exc.nao_encontrado:
            raise
        meili.escrever("POST", "/indexes", {"uid": meili.indice, "primaryKey": "id"})
    configuracao = meili.requisicao("GET", f"{meili.caminho_indice}/settings")
    if any(configuracao.get(campo) != valor for campo, valor in config.items()):
        meili.escrever("PATCH", f"{meili.caminho_indice}/settings", config)


def _docs_obras(conn, ids: list) -> list[dict]:
    linhas = conn.execute(
        select(
            Obra.id, Obra.empresa_id, Obra.nome, Obra.codigo, Obra.tipologia,
            Obra.cidade, Obra.uf, Obra.ano, Obra.status, Obra.area_m2,
        ).where(Obra.id.in_(ids))
    ).mappings()  # fmt: skip
    docs = [
        dict(r)
        | {
            "empresa_id": str(r["empresa_id"]),
            "area": None if r["area_m2"] is None else float(r["area_m2"]),
        }
        for r in linhas
    ]
    # Só valor revisado entra; o que não foi revisado fica fora do documento (nunca estimado).
    medidas: dict = {}
    for obra_id, campo, valor in conn.execute(
        select(CampoExtraido.obra_id, CampoExtraido.campo, CampoExtraido.valor)
        .where(
            CampoExtraido.obra_id.in_(ids),
            CampoExtraido.campo.in_(CAMPOS_MEDIDOS),
            CampoExtraido.status.in_(STATUS_CONSULTAVEIS),
        )
        .order_by(CampoExtraido.id)
    ):
        medidas.setdefault(obra_id, {})[campo] = numero_do_campo(valor)
    for doc in docs:
        del doc["area_m2"]
        for campo, numero in medidas.get(doc["id"], {}).items():
            doc[campo] = None if numero is None else float(numero)
    return docs


def _docs_orcamentos(conn, ids: list) -> list[dict]:
    itens: dict = {}
    for orcamento_id, descricao in conn.execute(
        select(OrcamentoItem.orcamento_id, OrcamentoItem.descricao)
        .where(OrcamentoItem.orcamento_id.in_(ids))
        .order_by(OrcamentoItem.orcamento_id, OrcamentoItem.ordem)
    ):
        lista = itens.setdefault(orcamento_id, [])
        if len(lista) < ITENS_POR_ORCAMENTO:
            lista.append(descricao)
    obras: dict = {}
    for orcamento_id, nome in conn.execute(
        select(OrcamentoReferencia.orcamento_id, Obra.nome)
        .join(Obra, Obra.id == OrcamentoReferencia.obra_id)
        .where(OrcamentoReferencia.orcamento_id.in_(ids))
    ):
        obras.setdefault(orcamento_id, []).append(nome)
    linhas = conn.execute(
        select(
            Orcamento.id, Orcamento.empresa_id, Orcamento.codigo, Orcamento.titulo,
            Orcamento.status, Orcamento.pedido_texto, Orcamento.criado_em,
        ).where(Orcamento.id.in_(ids))
    ).mappings()  # fmt: skip
    return [
        dict(r)
        | {
            "id": str(r["id"]),
            "empresa_id": str(r["empresa_id"]),
            "criado_em": int(r["criado_em"].timestamp()),
            "itens": itens.get(r["id"], []),
            "obras": obras.get(r["id"], []),
        }
        for r in linhas
    ]


INDICES_POR_ALTERACAO = {"obra": (Obra, _docs_obras), "orcamento": (Orcamento, _docs_orcamentos)}


def indexar_alterados(engine: Engine, meili: Meili, tipo: str) -> int:
    """Indexa obras ou orçamentos alterados desde a última indexação. Devolve quantos."""
    modelo, montar = INDICES_POR_ALTERACAO[tipo]
    pendente = or_(modelo.indexado_em.is_(None), modelo.indexado_em < modelo.atualizado_em)
    with engine.begin() as conn:
        ids = conn.scalars(
            select(modelo.id)
            .where(pendente)
            .order_by(modelo.atualizado_em)
            .limit(TAMANHO_LOTE)
            .with_for_update(skip_locked=True)
        ).all()
        if not ids:
            return 0
        documentos = montar(conn, ids)
        if documentos:
            meili.escrever("POST", f"{meili.caminho_indice}/documents", documentos)
        # `atualizado_em` repetido: impede o onupdate de marcar a linha como alterada de novo.
        conn.execute(
            update(modelo)
            .where(modelo.id.in_(ids))
            .values(indexado_em=modelo.atualizado_em, atualizado_em=modelo.atualizado_em)
        )
    return len(ids)


LIDO_EM = Documento.metadados["leitura"]["em"].astext
INDEXADO_EM = Documento.metadados["texto_indexado"].astext


def indexar_textos_lote(engine: Engine, meili: Meili) -> int:
    """Indexa o texto dos documentos lidos depois da última indexação. Devolve quantos."""
    with engine.begin() as conn:
        docs = conn.execute(
            select(Documento.id, LIDO_EM.label("lido_em"))
            .where(LIDO_EM.is_not(None), INDEXADO_EM.is_distinct_from(LIDO_EM))
            .order_by(Documento.id)
            .limit(DOCUMENTOS_POR_LOTE)
            .with_for_update(skip_locked=True)
        ).all()
        for doc in docs:
            meili.escrever(
                "POST",
                f"{meili.caminho_indice}/documents/delete",
                {"filter": f"documento_id = {doc.id}"},
            )
            linhas = conn.execute(
                select(
                    DocumentoTexto.id,
                    DocumentoTexto.empresa_id,
                    DocumentoTexto.obra_id,
                    DocumentoTexto.documento_id,
                    DocumentoTexto.texto,
                    Documento.nome_arquivo,
                )
                .join(Documento, Documento.id == DocumentoTexto.documento_id)
                .where(DocumentoTexto.documento_id == doc.id)
            ).mappings()
            documentos = [
                dict(r) | {"id": str(r["id"]), "empresa_id": str(r["empresa_id"])} for r in linhas
            ]
            for i in range(0, len(documentos), TAMANHO_LOTE):
                meili.escrever(
                    "POST", f"{meili.caminho_indice}/documents", documentos[i : i + TAMANHO_LOTE]
                )
            conn.execute(
                update(Documento)
                .where(Documento.id == doc.id)
                .values(
                    metadados=Documento.metadados.op("||")(
                        func.jsonb_build_object("texto_indexado", doc.lido_em)
                    )
                )
            )
    return len(docs)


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
            ItemPlanilha.quantidade,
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
                "quantidade": None if row["quantidade"] is None else float(row["quantidade"]),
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
    textos = Meili(settings.meili_url, settings.meili_index_key, settings.meili_index_textos)
    obras = Meili(settings.meili_url, settings.meili_index_key, settings.meili_index_obras)
    orcamentos = Meili(
        settings.meili_url, settings.meili_index_key, settings.meili_index_orcamentos
    )
    historico = Meili(settings.meili_url, settings.meili_index_key, settings.meili_index_historico)
    engine = create_engine(settings.migration_url, pool_pre_ping=True)
    while True:
        try:
            preparar_indice(engine, meili)
            preparar_indice_textos(textos)
            preparar_indice_simples(obras, CONFIG_INDICE_OBRAS)
            preparar_indice_simples(orcamentos, CONFIG_INDICE_ORCAMENTOS)
            preparar_indice_simples(historico, CONFIG_INDICE_HISTORICO)
            logger.info("Índices de busca configurados")
            while True:
                trabalhou = (
                    indexar_alterados(engine, orcamentos, "orcamento")
                    + indexar_alterados(engine, obras, "obra")
                    + indexar_lote(engine, meili)
                    + indexar_textos_lote(engine, textos)
                    + indexar_historico_lote(engine, historico)
                )
                if not trabalhou:
                    sleep(2)
        except MeiliErro as exc:
            logger.warning("Indexação adiada: %s", exc)
        except SQLAlchemyError:
            logger.warning("Indexação adiada por erro no PostgreSQL")
        sleep(5)


if __name__ == "__main__":
    main()
