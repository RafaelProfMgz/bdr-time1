import re
import unicodedata
import uuid
from difflib import SequenceMatcher

from sqlalchemy import Select, and_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import (
    Documento,
    DocumentoTexto,
    Fornecedor,
    Insumo,
    InsumoFornecedor,
    ItemPlanilha,
    Obra,
    StatusDocumento,
)
from app.models.planilha import StatusRevisao
from app.schemas.acervo import OrcamentoResumo
from app.schemas.busca import (
    ItemEncontrado,
    RegistroHistorico,
    ResultadoBuscaHistorico,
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
    quantidade: float | None = None,
    fornecedor: str | None = None,
) -> ResultadoBuscaItens:
    settings = get_settings()
    meili = Meili(settings.meili_url, settings.meili_search_key, settings.meili_index)
    filtros = [f'empresa_id = "{empresa_id}"']
    if obra_id is not None:
        filtros.append(f"obra_id = {obra_id}")
    if insumo_id is not None:
        filtros.append(f'insumo_id = "{insumo_id}"')
    fornecedores: list[str] | None = None
    if fornecedor is not None:
        fornecedores, insumos = insumos_de_fornecedor(db, empresa_id, fornecedor)
        if not insumos:
            return ResultadoBuscaItens(itens=[], proximo_offset=None, fornecedores=fornecedores)
        filtros.append("insumo_id IN [" + ", ".join(f'"{i}"' for i in insumos) + "]")
    corpo = {"q": q}
    if not mostrar_insumo:
        corpo["attributesToSearchOn"] = CAMPOS_BUSCA_ITEM
    # A faixa é escolhida na 1ª página (offset 0) e repetida nas seguintes: mesma consulta.
    faixas, fator = escolher_faixa(meili, corpo, filtros, {"quantidade": quantidade or 0})
    filtros += faixas
    # Pedimos um hit a mais para só indicar a próxima página quando ela existir.
    parametros = corpo | {
        "filter": filtros,
        "attributesToRetrieve": ["id"],
        "limit": min(limite + 1, LIMITE_PAGINACAO - offset),
        "offset": offset,
    }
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
        fator_faixa=fator,
        fornecedores=fornecedores,
    )


_PALAVRAS_IGNORADAS = {"de", "da", "do", "das", "dos", "e", "ltda", "me", "sa", "eireli", "epp"}
SEMELHANCA_NOME = 0.8


def _palavras(texto: str) -> list[str]:
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return [p for p in re.findall(r"[a-z0-9]+", sem_acento.lower()) if p not in _PALAVRAS_IGNORADAS]


def nome_parecido(termo: str, nome: str) -> bool:
    """Cada palavra do termo bate com uma do nome: começo da palavra ou erro de digitação leve."""
    palavras = _palavras(nome)
    termos = _palavras(termo)
    return bool(termos) and all(
        any(
            p.startswith(t) or SequenceMatcher(None, t, p).ratio() >= SEMELHANCA_NOME
            for p in palavras
        )
        for t in termos
    )


def insumos_de_fornecedor(
    db: Session, empresa_id: uuid.UUID, termo: str
) -> tuple[list[str], list[uuid.UUID]]:
    """Fornecedores da empresa com nome aproximado ao termo e os insumos que eles fornecem."""
    achados = {
        f.id: f.nome_fantasia or f.razao_social
        for f in db.execute(
            select(Fornecedor.id, Fornecedor.razao_social, Fornecedor.nome_fantasia).where(
                Fornecedor.empresa_id == empresa_id
            )
        )
        if nome_parecido(termo, f" {f.razao_social} {f.nome_fantasia or ''}")
    }
    if not achados:
        return [], []
    insumos = db.scalars(
        select(InsumoFornecedor.insumo_id)
        .where(
            InsumoFornecedor.empresa_id == empresa_id,
            InsumoFornecedor.fornecedor_id.in_(achados),
        )
        .distinct()
    ).all()
    return sorted(achados.values()), sorted(insumos)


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


# Medidas do índice de obras que aceitam faixa (mesmos nomes das chaves do pedido).
CAMPOS_FAIXA = ("area", "capacidade", "comprimento", "largura", "altura")
# A faixa vai de valor ÷ fator a valor × fator e abre até juntar MINIMO_CANDIDATAS obras.
# Escala multiplicativa: 1 m acha 10 m no fator 10, e 5.000 m² acha 4.000 m² já no 1,25.
FATORES_FAIXA = (1.1, 1.25, 1.5, 2, 3, 5, 10, 30)
MINIMO_CANDIDATAS = 5


def _numero_do_filtro(x: float) -> str:
    return f"{x:.4f}".rstrip("0").rstrip(".")


def _faixas(medidas: dict[str, float], fator: float) -> list[str]:
    return [
        f"{campo} {_numero_do_filtro(v / fator)} TO {_numero_do_filtro(v * fator)}"
        for campo, v in medidas.items()
    ]


def escolher_faixa(
    meili: Meili, corpo: dict, filtros: list[str], medidas: dict[str, float]
) -> tuple[list[str], float | None]:
    """Menor faixa (`FATORES_FAIXA`) com ao menos `MINIMO_CANDIDATAS` resultados.

    Devolve os filtros de faixa e o fator; sem medida, ou se nem a faixa mais larga junta o
    mínimo, devolve `([], None)` e a busca segue sem filtro de medida.
    """
    medidas = {c: v for c, v in medidas.items() if v}
    if not medidas:
        return [], None
    for fator in FATORES_FAIXA:
        faixas = _faixas(medidas, fator)
        resposta = meili.requisicao(
            "POST",
            f"{meili.caminho_indice}/search",
            corpo
            | {
                "filter": filtros + faixas,
                "attributesToRetrieve": ["id"],
                "limit": MINIMO_CANDIDATAS,
                "offset": 0,
            },
        )
        try:
            if len(resposta["hits"]) >= MINIMO_CANDIDATAS:
                return faixas, fator
        except (KeyError, TypeError) as exc:
            raise MeiliErro("Resultados inválidos do Meilisearch") from exc
    return [], None


def _buscar_ids(meili: Meili, filtros: list[str], q: str = "") -> list[int]:
    resposta = meili.requisicao(
        "POST",
        f"{meili.caminho_indice}/search",
        {"q": q, "filter": filtros, "attributesToRetrieve": ["id"], "limit": LIMITE_CANDIDATAS},
    )
    try:
        return [int(hit["id"]) for hit in resposta["hits"]]
    except (KeyError, TypeError, ValueError) as exc:
        raise MeiliErro("Resultados inválidos do Meilisearch") from exc


def ids_de_obras_candidatas(
    empresa_id: uuid.UUID, tipologia: str, medidas: dict[str, float] | None = None
) -> tuple[list[int], float | None]:
    """Pré-filtro livre do ranking (Meilisearch, só ids).

    A tipologia é busca de texto (tolera erro de digitação e palavra a mais), não filtro exato.
    Com medidas, a faixa em volta do valor abre (`FATORES_FAIXA`) até juntar
    `MINIMO_CANDIDATAS`. Se a tipologia não juntar o mínimo, busca em todas as obras da empresa:
    quem decide a ordem é o scikit-learn. Devolve os ids e o fator da faixa (`None` = sem faixa).
    """
    settings = get_settings()
    meili = Meili(settings.meili_url, settings.meili_search_key, settings.meili_index_obras)
    base = [f'empresa_id = "{empresa_id}"']
    medidas = {c: v for c, v in (medidas or {}).items() if c in CAMPOS_FAIXA}
    ids: list[int] = []
    fator = None
    for q in dict.fromkeys([tipologia.strip(), ""]):
        faixas, fator = escolher_faixa(meili, {"q": q}, base, medidas)
        ids = _buscar_ids(meili, base + faixas, q)
        if len(ids) >= MINIMO_CANDIDATAS:
            break
    return ids, fator


STATUS_CONSULTAVEIS_HISTORICO = ("aprovado", "corrigido")


def buscar_historico(
    empresa_id: uuid.UUID,
    q: str,
    *,
    tipo: str | None,
    obra_id: int | None,
    incluir_pendentes: bool,
    limite: int,
    offset: int,
) -> ResultadoBuscaHistorico:
    """Busca no histórico das planilhas (índice `_historico`). Sem `incluir_pendentes`, só o
    que passou pela revisão humana (aprovado ou corrigido)."""
    settings = get_settings()
    meili = Meili(settings.meili_url, settings.meili_search_key, settings.meili_index_historico)
    filtros = [f'empresa_id = "{empresa_id}"']
    if not incluir_pendentes:
        filtros.append(f"status IN [{', '.join(STATUS_CONSULTAVEIS_HISTORICO)}]")
    if tipo:
        filtros.append(f'tipo = "{tipo}"')
    if obra_id is not None:
        filtros.append(f"obra_id = {int(obra_id)}")
    resposta = meili.requisicao(
        "POST",
        f"{meili.caminho_indice}/search",
        {"q": q, "filter": filtros, "limit": limite, "offset": offset},
    )
    try:
        registros = [RegistroHistorico.model_validate(h) for h in resposta["hits"]]
        total = int(resposta.get("estimatedTotalHits") or len(registros))
    except (KeyError, TypeError, ValueError) as exc:
        raise MeiliErro("Resultados inválidos do Meilisearch") from exc
    return ResultadoBuscaHistorico(total_estimado=total, registros=registros)
