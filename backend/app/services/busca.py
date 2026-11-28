import uuid

from sqlalchemy import Select, and_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Documento, ItemPlanilha, StatusDocumento
from app.models.planilha import StatusRevisao
from app.schemas.busca import ItemEncontrado, ResultadoBuscaItens
from app.services.meili import Meili, MeiliErro

LIMITE_PAGINACAO = 1000
STATUS_CONSULTAVEIS = (StatusRevisao.APROVADO.value, StatusRevisao.CORRIGIDO.value)


def itens_consultaveis(*colunas) -> Select:
    return (
        select(*colunas)
        .select_from(ItemPlanilha)
        .join(
            Documento,
            and_(
                Documento.id == ItemPlanilha.documento_id,
                Documento.empresa_id == ItemPlanilha.empresa_id,
            ),
        )
        .where(
            ItemPlanilha.status.in_(STATUS_CONSULTAVEIS),
            Documento.status != StatusDocumento.SUPERADO,
        )
    )


def buscar_itens(
    db: Session,
    empresa_id: uuid.UUID,
    q: str,
    *,
    obra_id: int | None,
    limite: int,
    offset: int,
) -> ResultadoBuscaItens:
    settings = get_settings()
    meili = Meili(settings.meili_url, settings.meili_search_key, settings.meili_index)
    filtros = [f'empresa_id = "{empresa_id}"']
    if obra_id is not None:
        filtros.append(f"obra_id = {obra_id}")
    # Pedimos um hit a mais para só indicar a próxima página quando ela existir.
    resposta = meili.requisicao(
        "POST",
        f"{meili.caminho_indice}/search",
        {
            "q": q,
            "filter": filtros,
            "attributesToRetrieve": ["id"],
            "limit": min(limite + 1, LIMITE_PAGINACAO - offset),
            "offset": offset,
        },
    )
    try:
        hits = [int(hit["id"]) for hit in resposta["hits"]]
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        raise MeiliErro("Resultados inválidos do Meilisearch") from exc
    ids = hits[:limite]
    if ids:
        stmt = itens_consultaveis(
            ItemPlanilha.id,
            ItemPlanilha.obra_id,
            ItemPlanilha.documento_id,
            Documento.nome_arquivo,
            Documento.revisao,
            ItemPlanilha.aba,
            ItemPlanilha.linha,
            ItemPlanilha.descricao,
            ItemPlanilha.unidade,
            ItemPlanilha.quantidade,
        ).where(ItemPlanilha.empresa_id == empresa_id, ItemPlanilha.id.in_(ids))
        if obra_id is not None:
            stmt = stmt.where(ItemPlanilha.obra_id == obra_id)
        itens = {
            row["id"]: ItemEncontrado(**(dict(row) | {"id": str(row["id"])}))
            for row in db.execute(stmt).mappings()
        }
    else:
        itens = {}
    return ResultadoBuscaItens(
        itens=[itens[item_id] for item_id in ids if item_id in itens],
        proximo_offset=offset + limite if len(hits) > limite else None,
    )
