from collections import defaultdict
from uuid import UUID

from sqlalchemy import extract, func, literal, select
from sqlalchemy.orm import Session

from app.core.erros import NaoEncontrado
from app.models import (
    Documento,
    ItemPlanilha,
    Obra,
    Orcamento,
    OrcamentoItem,
    OrcamentoItemOrigem,
    OrcamentoReferencia,
)
from app.models.orcamento import StatusOrcamento
from app.schemas.acervo import (
    Contagem,
    DocumentoResumo,
    LinhaDaObra,
    LinhaDoOrcamento,
    ObraDetalhe,
    ObraResumo,
    OrcamentoDetalhe,
    OrcamentoOrigem,
    OrcamentoResumo,
    OrcamentosPorAno,
    PainelAcervo,
    PainelObras,
    PainelOrcamentos,
    ReferenciaDoOrcamento,
    VolumeInformado,
)
from app.services.busca import itens_consultaveis

_CAMPOS_OBRA = (
    Obra.id,
    Obra.nome,
    Obra.tipologia,
    Obra.cidade,
    Obra.uf,
    Obra.ano,
    Obra.area_m2,
    Obra.status,
)
_CAMPOS_ORCAMENTO = (
    Orcamento.id,
    Orcamento.codigo,
    Orcamento.titulo,
    Orcamento.status,
    Orcamento.criado_em,
)


def listar_obras(db: Session, empresa_id: UUID) -> list[ObraResumo]:
    stmt = (
        select(*_CAMPOS_OBRA)
        .where(Obra.empresa_id == empresa_id)
        .order_by(Obra.criado_em.desc(), Obra.id.desc())
        .limit(6)
    )
    return [ObraResumo.model_validate(row) for row in db.execute(stmt).mappings()]


def detalhar_obra(
    db: Session,
    empresa_id: UUID,
    obra_id: int,
    *,
    offset: int,
    pode_ver_projetos: bool,
    pode_ver_precos: bool,
) -> ObraDetalhe:
    stmt = select(*_CAMPOS_OBRA).where(Obra.empresa_id == empresa_id, Obra.id == obra_id)
    obra = db.execute(stmt).mappings().one_or_none()
    if obra is None:
        raise NaoEncontrado("Obra não encontrada")

    documentos = []
    itens = []
    proximo_offset = None
    if pode_ver_projetos:
        documentos_stmt = (
            select(
                Documento.id,
                Documento.nome_arquivo,
                Documento.disciplina,
                Documento.revisao,
                Documento.status,
            )
            .where(Documento.empresa_id == empresa_id, Documento.obra_id == obra_id)
            .order_by(Documento.id.desc())
            .limit(20)
        )
        documentos = [
            DocumentoResumo.model_validate(row) for row in db.execute(documentos_stmt).mappings()
        ]
        custo = ItemPlanilha.custo_unitario if pode_ver_precos else literal(None)
        limite = 50
        itens_stmt = (
            itens_consultaveis(
                ItemPlanilha.id,
                ItemPlanilha.descricao,
                ItemPlanilha.unidade,
                ItemPlanilha.quantidade,
                custo.label("custo_unitario"),
                Documento.nome_arquivo,
                Documento.revisao,
                ItemPlanilha.aba,
                ItemPlanilha.linha,
            )
            .where(ItemPlanilha.empresa_id == empresa_id, ItemPlanilha.obra_id == obra_id)
            .order_by(ItemPlanilha.id)
            .offset(offset)
            .limit(limite + 1)
        )
        linhas = db.execute(itens_stmt).mappings().all()
        itens = [LinhaDaObra(**(dict(row) | {"id": str(row["id"])})) for row in linhas[:limite]]
        if len(linhas) > limite:
            proximo_offset = offset + limite

    return ObraDetalhe(
        **dict(obra),
        documentos=documentos,
        itens=itens,
        proximo_offset=proximo_offset,
        pode_ver_precos=pode_ver_precos,
    )


def listar_orcamentos(
    db: Session, empresa_id: UUID, pode_ver_precos: bool
) -> list[OrcamentoResumo]:
    total = Orcamento.total if pode_ver_precos else literal(None)
    stmt = (
        select(*_CAMPOS_ORCAMENTO, total.label("total"))
        .where(Orcamento.empresa_id == empresa_id)
        .order_by(Orcamento.criado_em.desc(), Orcamento.id.desc())
        .limit(10)
    )
    return [OrcamentoResumo.model_validate(row) for row in db.execute(stmt).mappings()]


def detalhar_orcamento(
    db: Session,
    empresa_id: UUID,
    orcamento_id: UUID,
    *,
    pode_ver_precos: bool,
    pode_ver_projetos: bool,
) -> OrcamentoDetalhe:
    total = Orcamento.total if pode_ver_precos else literal(None)
    stmt = select(*_CAMPOS_ORCAMENTO, total.label("total"), Orcamento.pedido_texto).where(
        Orcamento.empresa_id == empresa_id, Orcamento.id == orcamento_id
    )
    orcamento = db.execute(stmt).mappings().one_or_none()
    if orcamento is None:
        raise NaoEncontrado("Orçamento não encontrado")

    referencias_stmt = (
        select(
            OrcamentoReferencia.obra_id,
            Obra.nome.label("obra_nome"),
            OrcamentoReferencia.similaridade,
        )
        .join(
            Obra,
            (Obra.id == OrcamentoReferencia.obra_id)
            & (Obra.empresa_id == OrcamentoReferencia.empresa_id),
        )
        .where(
            OrcamentoReferencia.empresa_id == empresa_id,
            OrcamentoReferencia.orcamento_id == orcamento_id,
        )
        .order_by(OrcamentoReferencia.similaridade.desc().nulls_last(), Obra.id)
    )
    referencias = [
        ReferenciaDoOrcamento.model_validate(row) for row in db.execute(referencias_stmt).mappings()
    ]
    custo = OrcamentoItem.custo_unitario if pode_ver_precos else literal(None)
    itens_stmt = (
        select(
            OrcamentoItem.id,
            OrcamentoItem.descricao,
            OrcamentoItem.unidade,
            OrcamentoItem.quantidade,
            custo.label("custo_unitario"),
        )
        .where(OrcamentoItem.empresa_id == empresa_id, OrcamentoItem.orcamento_id == orcamento_id)
        .order_by(OrcamentoItem.ordem, OrcamentoItem.id)
    )
    itens = db.execute(itens_stmt).mappings().all()
    origens = defaultdict(list)
    if itens and pode_ver_projetos:
        origens_stmt = (
            itens_consultaveis(
                OrcamentoItemOrigem.orcamento_item_id,
                ItemPlanilha.id.label("item_planilha_id"),
                Obra.id.label("obra_id"),
                Obra.nome.label("obra_nome"),
                Documento.nome_arquivo,
                Documento.revisao,
                ItemPlanilha.aba,
                ItemPlanilha.linha,
            )
            .join(
                OrcamentoItemOrigem,
                (OrcamentoItemOrigem.item_planilha_id == ItemPlanilha.id)
                & (OrcamentoItemOrigem.empresa_id == ItemPlanilha.empresa_id),
            )
            .join(
                Obra,
                (Obra.id == ItemPlanilha.obra_id) & (Obra.empresa_id == ItemPlanilha.empresa_id),
            )
            .where(
                ItemPlanilha.empresa_id == empresa_id,
                OrcamentoItemOrigem.orcamento_item_id.in_([item["id"] for item in itens]),
            )
            .order_by(Documento.id, ItemPlanilha.aba, ItemPlanilha.linha)
        )
        for origem in db.execute(origens_stmt).mappings():
            dados = dict(origem) | {"item_planilha_id": str(origem["item_planilha_id"])}
            origens[origem["orcamento_item_id"]].append(OrcamentoOrigem.model_validate(dados))

    return OrcamentoDetalhe(
        **dict(orcamento),
        referencias=referencias,
        itens=[LinhaDoOrcamento(**dict(item), origens=origens[item["id"]]) for item in itens],
        pode_ver_precos=pode_ver_precos,
    )


_NAO_INFORMADO = "Não informado"


def _contar(db: Session, coluna, *filtros, limite: int | None = None) -> list[Contagem]:
    total = func.count().label("total")
    stmt = (
        select(coluna.label("nome"), total).where(*filtros).group_by(coluna).order_by(total.desc())
    )
    if limite:
        stmt = stmt.limit(limite)
    return [
        Contagem(nome=nome if nome is not None else _NAO_INFORMADO, total=n)
        for nome, n in db.execute(stmt)
    ]


def painel(
    db: Session,
    empresa_id: UUID,
    ano: int | None,
    *,
    pode_ver_orcamentos: bool,
    pode_ver_precos: bool,
) -> PainelAcervo:
    """Indicadores do acervo calculados no banco, sem amostragem nem valores presumidos."""
    ano_orcamento = extract("year", Orcamento.criado_em)
    anos = set(
        db.execute(
            select(Obra.ano).where(Obra.empresa_id == empresa_id, Obra.ano.is_not(None)).distinct()
        ).scalars()
    )
    if pode_ver_orcamentos:
        anos |= {
            int(a)
            for a in db.execute(
                select(ano_orcamento).where(Orcamento.empresa_id == empresa_id).distinct()
            ).scalars()
        }

    filtro_obra = [Obra.empresa_id == empresa_id]
    if ano is not None:
        filtro_obra.append(Obra.ano == ano)
    total_obras, area_total, area_informadas = db.execute(
        select(func.count(), func.sum(Obra.area_m2), func.count(Obra.area_m2)).where(*filtro_obra)
    ).one()
    obras = PainelObras(
        total=total_obras,
        area=VolumeInformado(total=area_total, informadas=area_informadas),
        por_tipologia=_contar(db, Obra.tipologia, *filtro_obra, limite=8),
        por_uf=_contar(db, Obra.uf, *filtro_obra, limite=10),
        por_status=_contar(db, Obra.status, *filtro_obra),
    )

    itens_stmt = itens_consultaveis(func.count()).where(ItemPlanilha.empresa_id == empresa_id)
    if ano is not None:
        itens_stmt = itens_stmt.join(
            Obra, (Obra.id == Documento.obra_id) & (Obra.empresa_id == Documento.empresa_id)
        ).where(Obra.ano == ano)
    itens_revisados = db.execute(itens_stmt).scalar_one()

    orcamentos = None
    if pode_ver_orcamentos:
        filtro_orc = [Orcamento.empresa_id == empresa_id]
        if ano is not None:
            filtro_orc.append(ano_orcamento == ano)
        aprovado = Orcamento.status == StatusOrcamento.APROVADO.value
        recusado = Orcamento.status == StatusOrcamento.RECUSADO.value
        por_ano_stmt = (
            select(
                ano_orcamento.label("ano"),
                func.count(),
                func.count().filter(aprovado),
                func.count().filter(recusado),
            )
            .where(Orcamento.empresa_id == empresa_id)
            .group_by(ano_orcamento)
            .order_by(ano_orcamento)
        )
        valor_aprovado = None
        if pode_ver_precos:
            soma, informados = db.execute(
                select(func.sum(Orcamento.total), func.count(Orcamento.total)).where(
                    *filtro_orc, aprovado
                )
            ).one()
            valor_aprovado = VolumeInformado(total=soma, informadas=informados)
        orcamentos = PainelOrcamentos(
            total=db.execute(select(func.count()).where(*filtro_orc)).scalar_one(),
            por_status=_contar(db, Orcamento.status, *filtro_orc),
            por_ano=[
                OrcamentosPorAno(ano=int(a), total=t, aprovados=ap, recusados=rc)
                for a, t, ap, rc in db.execute(por_ano_stmt)
            ],
            valor_aprovado=valor_aprovado,
        )

    return PainelAcervo(
        anos=sorted(anos),
        ano=ano,
        obras=obras,
        itens_revisados=itens_revisados,
        orcamentos=orcamentos,
    )
