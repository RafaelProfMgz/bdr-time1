import re
import uuid

from sqlalchemy import Select, and_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Documento, DocumentoTexto, Insumo, ItemPlanilha, Obra, StatusDocumento
from app.models.planilha import StatusRevisao
from app.schemas.acervo import OrcamentoResumo
from app.schemas.busca import (
    ItemEncontrado,
    ResultadoBuscaItens,
    ResultadoBuscaTextos,
    TextoEncontrado,
)
from app.services.meili import Meili, MeiliErro

LIMITE_PAGINACAO = 1000
STATUS_CONSULTAVEIS = (StatusRevisao.APROVADO.value, StatusRevisao.CORRIGIDO.value)
CAMPOS_BUSCA_ITEM = ["descricao", "descricao_normalizada", "unidade"]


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
    insumo_id: uuid.UUID | None = None,
    mostrar_insumo: bool = True,
) -> ResultadoBuscaItens:
    settings = get_settings()
    meili = Meili(settings.meili_url, settings.meili_search_key, settings.meili_index)
    filtros = [f'empresa_id = "{empresa_id}"']
    if obra_id is not None:
        filtros.append(f"obra_id = {obra_id}")
    if insumo_id is not None:
        filtros.append(f'insumo_id = "{insumo_id}"')
    # Pedimos um hit a mais para só indicar a próxima página quando ela existir.
    parametros = {
        "q": q,
        "filter": filtros,
        "attributesToRetrieve": ["id"],
        "limit": min(limite + 1, LIMITE_PAGINACAO - offset),
        "offset": offset,
    }
    if not mostrar_insumo:
        parametros["attributesToSearchOn"] = CAMPOS_BUSCA_ITEM
    resposta = meili.requisicao("POST", f"{meili.caminho_indice}/search", parametros)
    try:
        hits = [int(hit["id"]) for hit in resposta["hits"]]
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        raise MeiliErro("Resultados inválidos do Meilisearch") from exc
    ids = hits[:limite]
    if ids:
        stmt = (
            itens_consultaveis(
                ItemPlanilha.id,
                ItemPlanilha.obra_id,
                Obra.nome.label("obra_nome"),
                ItemPlanilha.documento_id,
                Documento.nome_arquivo,
                Documento.revisao,
                ItemPlanilha.aba,
                ItemPlanilha.linha,
                ItemPlanilha.descricao,
                ItemPlanilha.unidade,
                ItemPlanilha.quantidade,
            )
            .join(
                Obra,
                and_(Obra.id == ItemPlanilha.obra_id, Obra.empresa_id == ItemPlanilha.empresa_id),
            )
            .where(ItemPlanilha.empresa_id == empresa_id, ItemPlanilha.id.in_(ids))
        )
        if obra_id is not None:
            stmt = stmt.where(ItemPlanilha.obra_id == obra_id)
        if insumo_id is not None:
            stmt = stmt.where(ItemPlanilha.insumo_id == insumo_id)
        if mostrar_insumo:
            stmt = juntar_insumo(stmt).add_columns(
                Insumo.id.label("insumo_id"),
                Insumo.codigo.label("insumo_codigo"),
                Insumo.descricao.label("insumo_nome"),
            )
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


def juntar_insumo(stmt: Select) -> Select:
    return stmt.outerjoin(
        Insumo,
        and_(Insumo.id == ItemPlanilha.insumo_id, Insumo.empresa_id == ItemPlanilha.empresa_id),
    )


MARCA_INICIO, MARCA_FIM = "«", "»"


def buscar_textos(
    db: Session,
    empresa_id: uuid.UUID,
    q: str,
    *,
    obra_id: int | None,
    limite: int,
    offset: int,
) -> ResultadoBuscaTextos:
    """Busca no texto lido dos documentos (PDF, DOCX, CSV...). Devolve o trecho e a origem."""
    settings = get_settings()
    meili = Meili(settings.meili_url, settings.meili_search_key, settings.meili_index_textos)
    filtros = [f'empresa_id = "{empresa_id}"']
    if obra_id is not None:
        filtros.append(f"obra_id = {obra_id}")
    resposta = meili.requisicao(
        "POST",
        f"{meili.caminho_indice}/search",
        {
            "q": q,
            "filter": filtros,
            "attributesToRetrieve": ["id"],
            "attributesToCrop": ["texto"],
            "cropLength": 40,
            "highlightPreTag": MARCA_INICIO,
            "highlightPostTag": MARCA_FIM,
            "attributesToHighlight": ["texto"],
            "limit": min(limite + 1, LIMITE_PAGINACAO - offset),
            "offset": offset,
        },
    )
    try:
        hits = [
            (int(h["id"]), re.sub(r"\s+", " ", str(h["_formatted"]["texto"])).strip())
            for h in resposta["hits"]
        ]
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        raise MeiliErro("Resultados inválidos do Meilisearch") from exc
    pagina_hits = hits[:limite]
    trechos = dict(pagina_hits)
    encontrados: dict[int, TextoEncontrado] = {}
    if trechos:
        # Confere no Postgres: só devolve o que ainda existe e é da empresa ativa.
        stmt = (
            select(
                DocumentoTexto.id,
                DocumentoTexto.obra_id,
                Obra.nome.label("obra_nome"),
                DocumentoTexto.documento_id,
                Documento.nome_arquivo,
                Documento.caminho_relativo.label("caminho"),
                Documento.revisao,
                DocumentoTexto.pagina,
                DocumentoTexto.metodo,
            )
            .join(
                Documento,
                and_(
                    Documento.id == DocumentoTexto.documento_id,
                    Documento.empresa_id == DocumentoTexto.empresa_id,
                ),
            )
            .join(Obra, and_(Obra.id == DocumentoTexto.obra_id, Obra.empresa_id == empresa_id))
            .where(DocumentoTexto.empresa_id == empresa_id, DocumentoTexto.id.in_(trechos))
        )
        if obra_id is not None:
            stmt = stmt.where(DocumentoTexto.obra_id == obra_id)
        for row in db.execute(stmt).mappings():
            dados = dict(row)
            encontrados[row["id"]] = TextoEncontrado(
                **(dados | {"id": str(row["id"]), "trecho": trechos[row["id"]]})
            )
    return ResultadoBuscaTextos(
        textos=[encontrados[i] for i, _ in pagina_hits if i in encontrados],
        proximo_offset=offset + limite if len(hits) > limite else None,
    )


def buscar_orcamentos(
    db: Session, empresa_id: uuid.UUID, q: str, *, pode_ver_precos: bool, limite: int
) -> list[OrcamentoResumo]:
    """Busca nos orçamentos salvos (código, título, pedido, itens e obras de referência)."""
    from app.services.acervo import listar_orcamentos

    settings = get_settings()
    meili = Meili(settings.meili_url, settings.meili_search_key, settings.meili_index_orcamentos)
    resposta = meili.requisicao(
        "POST",
        f"{meili.caminho_indice}/search",
        {
            "q": q,
            "filter": [f'empresa_id = "{empresa_id}"'],
            "attributesToRetrieve": ["id"],
            "limit": limite,
        },
    )
    try:
        ids = [uuid.UUID(str(hit["id"])) for hit in resposta["hits"]]
    except (KeyError, TypeError, ValueError) as exc:
        raise MeiliErro("Resultados inválidos do Meilisearch") from exc
    if not ids:
        return []
    # Confere no Postgres: só o que existe e é da empresa ativa, na ordem do ranking.
    return listar_orcamentos(db, empresa_id, pode_ver_precos, limite, ids=ids)


LIMITE_CANDIDATAS = 1000


def _texto_do_filtro(valor: str) -> str:
    return '"' + valor.replace("\\", "\\\\").replace('"', '\\"') + '"'


def ids_de_obras_candidatas(empresa_id: uuid.UUID, tipologia: str) -> list[int]:
    """Pré-filtro do ranking: ids das obras da empresa com a tipologia, só os ids (Meilisearch)."""
    settings = get_settings()
    meili = Meili(settings.meili_url, settings.meili_search_key, settings.meili_index_obras)
    resposta = meili.requisicao(
        "POST",
        f"{meili.caminho_indice}/search",
        {
            "q": "",
            "filter": [
                f'empresa_id = "{empresa_id}"',
                f"tipologia = {_texto_do_filtro(tipologia)}",
            ],
            "attributesToRetrieve": ["id"],
            "limit": LIMITE_CANDIDATAS,
        },
    )
    try:
        return [int(hit["id"]) for hit in resposta["hits"]]
    except (KeyError, TypeError, ValueError) as exc:
        raise MeiliErro("Resultados inválidos do Meilisearch") from exc
