"""Consultas do histórico (armazéns, indicadores, custos, quantitativos), fornecedores e preços.

Toda consulta filtra por `empresa_id` (além do RLS). Preço só sai com `pode_ver_precos`.
"""

from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, literal, or_, select, union_all
from sqlalchemy.orm import Session

from app.importar_obra import normalizar
from app.models import (
    ArmazemGraneleiro,
    ControleProposta,
    CustoCentroObra,
    CustoInsumoReferencia,
    Documento,
    DocumentoVinculo,
    Fornecedor,
    Insumo,
    InsumoFornecedor,
    LogAuditoria,
    Obra,
    ObraIndicador,
    OrcamentoPlanilhaItem,
    PlanilhaLinha,
    QuantitativoServico,
    Usuario,
)
from app.models.log import AcaoAuditoria
from app.schemas.historico import (
    ArmazemDetalhe,
    ArmazemResumo,
    CelulaOrigem,
    ContagensObra,
    CustoCentro,
    FornecedorDetalhe,
    FornecedorResumo,
    HistoricoObra,
    Indicador,
    LinhaOrcamento,
    Origem,
    PaginaOrcamento,
    PaginaPrecos,
    PaginaQuantitativos,
    Parametro,
    PrecoDetalhe,
    PrecoFornecedor,
    PrecoReferencia,
    PropostaDaObra,
    Quantitativo,
    RevisaoRegistrada,
)

FONTE_ARMAZEM = "armazens_graneleiros"


# --------------------------------------------------------------------------- armazéns


def _armazens(
    db: Session, empresa_id: UUID, armazem_id: int | None = None, obra_id: int | None = None
):
    a = ArmazemGraneleiro
    stmt = (
        select(a, Obra.nome.label("obra_nome"), Documento.nome_arquivo)
        .join(Documento, Documento.id == a.documento_id)
        .outerjoin(Obra, (Obra.id == a.obra_id) & (Obra.empresa_id == a.empresa_id))
        .where(a.empresa_id == empresa_id)
        .order_by(a.ano.desc().nulls_last(), a.obra_referencia, a.id)
    )
    if armazem_id is not None:
        stmt = stmt.where(a.id == armazem_id)
    if obra_id is not None:
        stmt = stmt.where(a.obra_id == obra_id)
    return db.execute(stmt).all()


def _armazem_resumo(row) -> ArmazemResumo:
    a = row.ArmazemGraneleiro
    return ArmazemResumo(
        id=a.id,
        obra_id=a.obra_id,
        obra_nome=row.obra_nome,
        obra_referencia=a.obra_referencia,
        ano=a.ano,
        parede=a.parede,
        vao=a.vao,
        comprimento=a.comprimento,
        projeto=a.projeto,
        tipo=a.tipo,
        produto=a.produto,
        area=a.area,
        capacidade=a.capacidade,
        tipo_estaca=a.tipo_estaca,
        peso_aco_total=a.peso_aco_total,
        taxa_aco_m2=a.taxa_aco_m2,
        status=a.status,
        origem=Origem(
            documento_id=a.documento_id, nome_arquivo=row.nome_arquivo, aba=a.aba, linha=a.linha
        ),
    )


def listar_armazens(db: Session, empresa_id: UUID) -> list[ArmazemResumo]:
    return [_armazem_resumo(r) for r in _armazens(db, empresa_id)]


def detalhar_armazem(db: Session, empresa_id: UUID, armazem_id: int) -> ArmazemDetalhe | None:
    linhas = _armazens(db, empresa_id, armazem_id)
    if not linhas:
        return None
    resumo = _armazem_resumo(linhas[0])
    a = linhas[0].ArmazemGraneleiro
    oi = ObraIndicador
    parametros = db.scalars(
        select(oi)
        .where(
            oi.empresa_id == empresa_id,
            oi.documento_id == a.documento_id,
            oi.aba == a.aba,
            oi.linha == a.linha,
            oi.fonte == FONTE_ARMAZEM,
        )
        .order_by(oi.coluna)
    ).all()
    return ArmazemDetalhe(
        **resumo.model_dump(),
        parametros=[
            Parametro(
                grupo=p.grupo,
                indicador=p.indicador,
                chave=p.chave,
                valor=p.valor,
                valor_texto=p.valor_texto,
                status=p.status,
                coluna=p.coluna,
            )
            for p in parametros
        ],
    )


# --------------------------------------------------------------------------- obra


def obra_existe(db: Session, empresa_id: UUID, obra_id: int) -> bool:
    return (
        db.scalar(select(Obra.id).where(Obra.empresa_id == empresa_id, Obra.id == obra_id))
        is not None
    )


def historico_da_obra(
    db: Session, empresa_id: UUID, obra_id: int, pode_ver_precos: bool
) -> HistoricoObra:
    oi = ObraIndicador
    indicadores = db.execute(
        select(oi, Documento.nome_arquivo)
        .join(Documento, Documento.id == oi.documento_id)
        .where(oi.empresa_id == empresa_id, oi.obra_id == obra_id, oi.fonte != FONTE_ARMAZEM)
        .order_by(oi.fonte, oi.linha, oi.coluna)
    ).all()
    custos = []
    if pode_ver_precos:
        cc = CustoCentroObra
        custos = [
            CustoCentro(
                ano=r.CustoCentroObra.ano,
                familia_codigo=r.CustoCentroObra.familia_codigo,
                familia=r.CustoCentroObra.familia,
                centro_custo_codigo=r.CustoCentroObra.centro_custo_codigo,
                centro_custo_descricao=r.CustoCentroObra.centro_custo_descricao,
                orcado=r.CustoCentroObra.orcado,
                realizado=r.CustoCentroObra.realizado,
                comprometido=r.CustoCentroObra.comprometido,
                status=r.CustoCentroObra.status,
                origem=Origem(
                    documento_id=r.CustoCentroObra.documento_id,
                    nome_arquivo=r.nome_arquivo,
                    aba=r.CustoCentroObra.aba,
                    linha=r.CustoCentroObra.linha,
                ),
            )
            for r in db.execute(
                select(cc, Documento.nome_arquivo)
                .join(Documento, Documento.id == cc.documento_id)
                .where(cc.empresa_id == empresa_id, cc.obra_id == obra_id)
                .order_by(cc.familia_codigo, cc.centro_custo_codigo, cc.linha)
            ).all()
        ]
    return HistoricoObra(
        obra_id=obra_id,
        armazens=[_armazem_resumo(r) for r in _armazens(db, empresa_id, obra_id=obra_id)],
        contagens=contagens_da_obra(db, empresa_id, obra_id),
        indicadores=[
            Indicador(
                fonte=r.ObraIndicador.fonte,
                grupo=r.ObraIndicador.grupo,
                indicador=r.ObraIndicador.indicador,
                chave=r.ObraIndicador.chave,
                valor=r.ObraIndicador.valor,
                valor_texto=r.ObraIndicador.valor_texto,
                status=r.ObraIndicador.status,
                origem=Origem(
                    documento_id=r.ObraIndicador.documento_id,
                    nome_arquivo=r.nome_arquivo,
                    aba=r.ObraIndicador.aba,
                    linha=r.ObraIndicador.linha,
                    coluna=r.ObraIndicador.coluna,
                ),
            )
            for r in indicadores
        ],
        custos=custos,
        pode_ver_precos=pode_ver_precos,
    )


def quantitativos_da_obra(
    db: Session,
    empresa_id: UUID,
    obra_id: int,
    pode_ver_precos: bool,
    busca: str | None,
    limite: int,
    deslocamento: int,
) -> PaginaQuantitativos:
    q = QuantitativoServico
    filtro = [q.empresa_id == empresa_id, q.obra_id == obra_id]
    if busca and busca.strip():
        termo = f"%{normalizar(busca)}%"
        filtro.append(or_(q.descricao_normalizada.like(termo), q.codigo_gc == busca.strip()))
    total = db.scalar(select(func.count()).select_from(q).where(*filtro)) or 0
    linhas = db.execute(
        select(q, Documento.nome_arquivo)
        .join(Documento, Documento.id == q.documento_id)
        .where(*filtro)
        .order_by(q.documento_id, q.linha)
        .limit(limite)
        .offset(deslocamento)
    ).all()
    itens = []
    for r in linhas:
        s = r.QuantitativoServico
        itens.append(
            Quantitativo(
                id=s.id,
                unidade_construtiva=s.unidade_construtiva,
                etapa=s.etapa,
                subetapa=s.subetapa,
                nivel=s.nivel,
                item=s.item,
                descricao=s.descricao,
                codigo_gc=s.codigo_gc,
                unidade=s.unidade,
                quantidade_orcada=s.quantidade_orcada,
                quantidade_projeto=s.quantidade_projeto,
                preco_unitario_orcado=s.preco_unitario_orcado if pode_ver_precos else None,
                valor_orcado=s.valor_orcado if pode_ver_precos else None,
                valor_projeto=s.valor_projeto if pode_ver_precos else None,
                tipo_desvio=s.tipo_desvio,
                status=s.status,
                origem=Origem(
                    documento_id=s.documento_id,
                    nome_arquivo=r.nome_arquivo,
                    aba=s.aba,
                    linha=s.linha,
                ),
            )
        )
    return PaginaQuantitativos(total=total, itens=itens, pode_ver_precos=pode_ver_precos)


# --------------------------------------------------------------------------- fornecedores


def _contagens_fornecedor(empresa_id: UUID):
    insumos = (
        select(func.count(InsumoFornecedor.insumo_id.distinct()))
        .where(
            InsumoFornecedor.empresa_id == empresa_id,
            InsumoFornecedor.fornecedor_id == Fornecedor.id,
        )
        .scalar_subquery()
    )
    arquivos = (
        select(func.count())
        .select_from(DocumentoVinculo)
        .where(
            DocumentoVinculo.empresa_id == empresa_id,
            DocumentoVinculo.fornecedor_id == Fornecedor.id,
        )
        .scalar_subquery()
    )
    return insumos.label("n_insumos"), arquivos.label("n_arquivos")


def _fornecedor_resumo(f: Fornecedor, n_insumos: int, n_arquivos: int) -> dict:
    return {
        "id": f.id,
        "razao_social": f.razao_social,
        "nome_fantasia": f.nome_fantasia,
        "cnpj": f.cnpj,
        "cidade": f.cidade,
        "uf": f.uf,
        "ativo": f.ativo,
        "n_insumos": n_insumos,
        "n_arquivos": n_arquivos,
    }


def listar_fornecedores(db: Session, empresa_id: UUID) -> list[FornecedorResumo]:
    n_ins, n_arq = _contagens_fornecedor(empresa_id)
    linhas = db.execute(
        select(Fornecedor, n_ins, n_arq)
        .where(Fornecedor.empresa_id == empresa_id)
        .order_by(Fornecedor.razao_social)
    ).all()
    return [FornecedorResumo(**_fornecedor_resumo(f, a, b)) for f, a, b in linhas]


def detalhar_fornecedor(
    db: Session, empresa_id: UUID, fornecedor_id: UUID, pode_ver_precos: bool
) -> FornecedorDetalhe | None:
    n_ins, n_arq = _contagens_fornecedor(empresa_id)
    linha = db.execute(
        select(Fornecedor, n_ins, n_arq).where(
            Fornecedor.empresa_id == empresa_id, Fornecedor.id == fornecedor_id
        )
    ).first()
    if not linha:
        return None
    f, a, b = linha
    precos = db.execute(
        select(InsumoFornecedor, Insumo)
        .join(
            Insumo,
            (Insumo.id == InsumoFornecedor.insumo_id) & (Insumo.empresa_id == empresa_id),
        )
        .where(
            InsumoFornecedor.empresa_id == empresa_id,
            InsumoFornecedor.fornecedor_id == fornecedor_id,
        )
        .order_by(Insumo.descricao, InsumoFornecedor.vigente_desde.desc())
    ).all()
    return FornecedorDetalhe(
        **_fornecedor_resumo(f, a, b),
        contato=f.contato,
        email=f.email,
        telefone=f.telefone,
        pode_ver_precos=pode_ver_precos,
        precos=[
            PrecoFornecedor(
                insumo_id=ins.id,
                codigo=ins.codigo,
                descricao=ins.descricao,
                unidade=ins.unidade,
                codigo_no_fornecedor=pf.codigo_no_fornecedor,
                preco=pf.preco if pode_ver_precos else None,
                vigente_desde=pf.vigente_desde,
            )
            for pf, ins in precos
        ],
    )


# --------------------------------------------------------------------------- preços


def listar_precos(
    db: Session,
    empresa_id: UUID,
    busca: str | None,
    categoria: str | None,
    limite: int,
    deslocamento: int,
) -> PaginaPrecos:
    """Preços de referência das planilhas (com origem e revisão) e preços de fornecedor."""
    c = CustoInsumoReferencia
    planilha = (
        select(
            c.id.label("id"),
            literal("planilha").label("fonte"),
            c.categoria.label("categoria"),
            c.centro_custo_codigo.label("centro_custo_codigo"),
            c.descricao.label("descricao"),
            c.descricao_normalizada.label("normalizada"),
            c.unidade.label("unidade"),
            c.preco_unitario.label("preco_unitario"),
            c.quantidade.label("quantidade"),
            literal(None).label("fornecedor"),
            literal(None).label("vigente_desde"),
            c.status.label("status"),
            c.documento_id.label("documento_id"),
            Documento.nome_arquivo.label("nome_arquivo"),
            c.aba.label("aba"),
            c.linha.label("linha"),
        )
        .join(Documento, Documento.id == c.documento_id)
        .where(c.empresa_id == empresa_id)
    )
    fornecedor = (
        select(
            literal(None).label("id"),
            literal("fornecedor").label("fonte"),
            Insumo.categoria.label("categoria"),
            literal(None).label("centro_custo_codigo"),
            Insumo.descricao.label("descricao"),
            func.lower(Insumo.descricao).label("normalizada"),
            Insumo.unidade.label("unidade"),
            InsumoFornecedor.preco.label("preco_unitario"),
            literal(None).label("quantidade"),
            Fornecedor.razao_social.label("fornecedor"),
            InsumoFornecedor.vigente_desde.label("vigente_desde"),
            literal(None).label("status"),
            literal(None).label("documento_id"),
            literal(None).label("nome_arquivo"),
            literal(None).label("aba"),
            literal(None).label("linha"),
        )
        .join(Insumo, (Insumo.id == InsumoFornecedor.insumo_id) & (Insumo.empresa_id == empresa_id))
        .join(
            Fornecedor,
            (Fornecedor.id == InsumoFornecedor.fornecedor_id)
            & (Fornecedor.empresa_id == empresa_id),
        )
        .where(InsumoFornecedor.empresa_id == empresa_id)
    )
    todos = union_all(planilha, fornecedor).subquery()
    filtro = []
    if busca and busca.strip():
        termo = f"%{normalizar(busca)}%"
        filtro.append(
            or_(
                todos.c.normalizada.like(termo),
                func.lower(todos.c.descricao).like(f"%{busca.strip().lower()}%"),
                todos.c.centro_custo_codigo == busca.strip(),
            )
        )
    if categoria:
        filtro.append(todos.c.categoria == categoria)
    total = db.scalar(select(func.count()).select_from(todos).where(*filtro)) or 0
    linhas = db.execute(
        select(todos)
        .where(*filtro)
        .order_by(todos.c.descricao, todos.c.fonte, todos.c.vigente_desde.desc().nulls_last())
        .limit(limite)
        .offset(deslocamento)
    ).all()
    return PaginaPrecos(
        total=total,
        itens=[
            PrecoReferencia(
                id=r.id,
                fonte=r.fonte,
                categoria=r.categoria,
                centro_custo_codigo=r.centro_custo_codigo,
                descricao=r.descricao,
                unidade=r.unidade,
                preco_unitario=r.preco_unitario,
                quantidade=r.quantidade,
                fornecedor=r.fornecedor,
                vigente_desde=r.vigente_desde,
                status=r.status,
                origem=Origem(
                    documento_id=r.documento_id,
                    nome_arquivo=r.nome_arquivo,
                    aba=r.aba,
                    linha=r.linha,
                )
                if r.documento_id is not None
                else None,
            )
            for r in linhas
        ],
    )


# --------------------------------------------------------------------------- contexto da IA

# Indicadores técnicos (sem dinheiro) que a IA recebe das obras semelhantes, pela chave
# normalizada do cabeçalho; a unidade é a que o próprio cabeçalho declara.
INDICADORES_IA: dict[tuple[str, str], str] = {
    ("quantitativos_globais", "area_construida"): "Área construída (m²)",
    ("quantitativos_globais", "aco_civil_kg_orc"): "Aço civil orçado (kg)",
    ("quantitativos_globais", "aco_civil_kg_proj"): "Aço civil de projeto (kg)",
    ("quantitativos_globais", "aco_ca_50_60_kg_orc"): "Aço CA-50/60 orçado (kg)",
    ("quantitativos_globais", "aco_ca_50_60_kg_proj"): "Aço CA-50/60 de projeto (kg)",
    ("quantitativos_globais", "concreto_m3_orc"): "Concreto orçado (m³)",
    ("quantitativos_globais", "concreto_m3_proj"): "Concreto de projeto (m³)",
    ("quantitativos_globais", "pre_moldado_m3_orc"): "Pré-moldado orçado (m³)",
    ("quantitativos_globais", "pre_moldado_m3_proj"): "Pré-moldado de projeto (m³)",
    ("quantitativos_globais", "isopainel_m2"): "Isopainel (m²)",
    ("historico_geral", "capacidade_toneladas"): "Capacidade (t)",
    ("historico_geral", "capacidade_sacas"): "Capacidade (sacas)",
    ("historico_geral", "prazo_real"): "Prazo real",
    ("historico_geral", "histograma_medio"): "Histograma médio",
    ("historico_geral", "m2_mes"): "m²/mês",
    ("historico_concreto", "m3_orcado"): "Concreto orçado (m³)",
    ("historico_concreto", "m3_projetado"): "Concreto projetado (m³)",
    ("historico_concreto", "m3_executado"): "Concreto executado (m³)",
}
CAMPOS_ARMAZEM_IA = (
    "obra_referencia", "tipo", "produto", "parede", "vao", "comprimento", "area",
    "tipo_estaca", "peso_aco_total", "taxa_aco_m2",
)  # fmt: skip
CONSULTAVEIS = ("aprovado", "corrigido")


def contexto_tecnico(db: Session, empresa_id: UUID, obra_ids: list[int]) -> dict[int, dict]:
    """Indicadores técnicos aprovados e armazéns aprovados de cada obra, com a origem.

    Só valores revisados (aprovado/corrigido) e sem dinheiro. Obra sem dado não aparece.
    """
    if not obra_ids:
        return {}
    contexto: dict[int, dict] = {}
    oi = ObraIndicador
    filtro_chaves = [(f, c) for f, c in INDICADORES_IA]
    linhas = db.execute(
        select(oi.obra_id, oi.fonte, oi.chave, oi.valor, oi.aba, oi.linha, Documento.nome_arquivo)
        .join(Documento, Documento.id == oi.documento_id)
        .where(
            oi.empresa_id == empresa_id,
            oi.obra_id.in_(obra_ids),
            oi.status.in_(CONSULTAVEIS),
            oi.valor.is_not(None),
            func.concat(oi.fonte, "|", oi.chave).in_([f"{f}|{c}" for f, c in filtro_chaves]),
        )
        .order_by(oi.obra_id, oi.fonte, oi.linha)
    ).all()
    for r in linhas:
        item = contexto.setdefault(r.obra_id, {"indicadores": {}, "armazens": []})
        item["indicadores"].setdefault(
            INDICADORES_IA[(r.fonte, r.chave)],
            {"valor": float(r.valor), "origem": f"{r.nome_arquivo} · {r.aba} · linha {r.linha}"},
        )
    for a in db.scalars(
        select(ArmazemGraneleiro).where(
            ArmazemGraneleiro.empresa_id == empresa_id,
            ArmazemGraneleiro.obra_id.in_(obra_ids),
            ArmazemGraneleiro.status.in_(CONSULTAVEIS),
        )
    ):
        item = contexto.setdefault(a.obra_id, {"indicadores": {}, "armazens": []})
        dados = {c: getattr(a, c) for c in CAMPOS_ARMAZEM_IA if getattr(a, c) is not None}
        item["armazens"].append(
            {k: float(v) if hasattr(v, "is_finite") else v for k, v in dados.items()}
            | {"origem": f"{a.aba} · linha {a.linha}"}
        )
    return contexto


# --------------------------------------------------------------------------- abas da obra


def _contar(db: Session, modelo, empresa_id: UUID, obra_id: int, *filtros) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(modelo)
            .where(modelo.empresa_id == empresa_id, modelo.obra_id == obra_id, *filtros)
        )
        or 0
    )


def contagens_da_obra(db: Session, empresa_id: UUID, obra_id: int) -> ContagensObra:
    o = OrcamentoPlanilhaItem
    return ContagensObra(
        propostas=_contar(db, ControleProposta, empresa_id, obra_id),
        indicadores=_contar(
            db, ObraIndicador, empresa_id, obra_id, ObraIndicador.fonte != FONTE_ARMAZEM
        ),
        custos=_contar(db, CustoCentroObra, empresa_id, obra_id),
        armazens=_contar(db, ArmazemGraneleiro, empresa_id, obra_id),
        quantitativos=_contar(db, QuantitativoServico, empresa_id, obra_id),
        orcamento=_contar(db, o, empresa_id, obra_id, o.fonte == "orcamento"),
        mc_total=_contar(db, o, empresa_id, obra_id, o.fonte == "mc_total"),
        custo_sienge=_contar(db, o, empresa_id, obra_id, o.fonte == "custo_sienge"),
    )


def propostas_da_obra(
    db: Session, empresa_id: UUID, obra_id: int, pode_ver_precos: bool
) -> list[PropostaDaObra]:
    p = ControleProposta
    linhas = db.execute(
        select(p, Documento.nome_arquivo)
        .join(Documento, Documento.id == p.documento_id)
        .where(p.empresa_id == empresa_id, p.obra_id == obra_id)
        .order_by(p.ano.desc().nulls_last(), p.numero.desc().nulls_last(), p.id)
    ).all()
    return [
        PropostaDaObra(
            **{
                c: getattr(r, c)
                for c in PropostaDaObra.model_fields
                if c not in ("origem", "venda", "custo_direto")
            },
            venda=r.venda if pode_ver_precos else None,
            custo_direto=r.custo_direto if pode_ver_precos else None,
            origem=Origem(
                documento_id=r.documento_id, nome_arquivo=arquivo, aba=r.aba, linha=r.linha
            ),
        )
        for r, arquivo in linhas
    ]


_PRECOS_ORCAMENTO = (
    "custo_unitario", "custo_total", "material", "mao_de_obra", "equipamento", "verbas",
    "eletromecanica", "venda_unitaria", "venda_total",
)  # fmt: skip


def orcamento_da_obra(
    db: Session,
    empresa_id: UUID,
    obra_id: int,
    fonte: str,
    pode_ver_precos: bool,
    busca: str | None,
    limite: int,
    deslocamento: int,
) -> PaginaOrcamento:
    """Planilha orçamentária da obra (Orçamento, MC TOTAL ou Custo Sienge), na ordem da planilha."""
    o = OrcamentoPlanilhaItem
    filtro = [o.empresa_id == empresa_id, o.obra_id == obra_id, o.fonte == fonte]
    if busca and busca.strip():
        termo = f"%{normalizar(busca)}%"
        filtro.append(
            or_(
                o.descricao_normalizada.like(termo),
                o.codigo_gc == busca.strip(),
                o.item == busca.strip(),
            )
        )
    total = db.scalar(select(func.count()).select_from(o).where(*filtro)) or 0
    linhas = db.execute(
        select(o, Documento.nome_arquivo)
        .join(Documento, Documento.id == o.documento_id)
        .where(*filtro)
        .order_by(o.documento_id, o.linha)
        .limit(limite)
        .offset(deslocamento)
    ).all()
    itens = []
    for r, arquivo in linhas:
        dados = {
            c: getattr(r, c)
            for c in LinhaOrcamento.model_fields
            if c not in ("origem", *_PRECOS_ORCAMENTO)
        }
        precos = {c: getattr(r, c) if pode_ver_precos else None for c in _PRECOS_ORCAMENTO}
        itens.append(
            LinhaOrcamento(
                **dados,
                **precos,
                origem=Origem(
                    documento_id=r.documento_id, nome_arquivo=arquivo, aba=r.aba, linha=r.linha
                ),
            )
        )
    return PaginaOrcamento(fonte=fonte, total=total, itens=itens, pode_ver_precos=pode_ver_precos)


# --------------------------------------------------------------------------- revisão de preço


class PrecoInexistente(Exception):
    pass


class RevisaoInvalida(Exception):
    pass


def _linha_planilha(db: Session, empresa_id: UUID, preco) -> list:
    """Linha de origem como está na planilha, com o cabeçalho de cada coluna (linha bruta)."""
    pl = PlanilhaLinha
    base = [pl.empresa_id == empresa_id, pl.documento_id == preco.documento_id, pl.aba == preco.aba]
    linha = db.scalar(select(pl.valores).where(*base, pl.linha == preco.linha))
    if not linha:
        return []
    # Cabeçalho: a última linha acima com "Centro de Custo" (as abas repetem o cabeçalho por seção).
    cabecalho = (
        db.scalar(
            select(pl.valores)
            .where(*base, pl.linha < preco.linha, pl.valores[0].astext == "Centro de Custo")
            .order_by(pl.linha.desc())
            .limit(1)
        )
        or []
    )
    return [
        CelulaOrigem(
            coluna=i + 1,
            cabecalho=str(cabecalho[i]).strip() if i < len(cabecalho) and cabecalho[i] else None,
            valor=v,
        )
        for i, v in enumerate(linha)
        if v not in (None, "")
    ]


def _revisoes(db: Session, empresa_id: UUID, preco_id: int) -> list:
    linhas = db.execute(
        select(LogAuditoria, Usuario.nome, Usuario.email)
        .outerjoin(Usuario, Usuario.id == LogAuditoria.usuario_id)
        .where(
            LogAuditoria.empresa_id == empresa_id,
            LogAuditoria.entidade == "custo_insumo_referencia",
            LogAuditoria.entidade_id == str(preco_id),
        )
        .order_by(LogAuditoria.criado_em.desc())
    ).all()
    return [
        RevisaoRegistrada(
            acao=(log.dados_depois or {}).get("revisao", log.acao),
            usuario=nome or email,
            em=log.criado_em,
            justificativa=(log.dados_depois or {}).get("justificativa"),
            antes=log.dados_antes,
            depois={
                k: v
                for k, v in (log.dados_depois or {}).items()
                if k not in ("revisao", "justificativa")
            },
        )  # fmt: skip
        for log, nome, email in linhas
    ]


def detalhar_preco(db: Session, empresa_id: UUID, preco_id: int):
    c = CustoInsumoReferencia
    linha = db.execute(
        select(c, Documento.nome_arquivo, Usuario.nome, Usuario.email)
        .join(Documento, Documento.id == c.documento_id)
        .outerjoin(Usuario, Usuario.id == c.revisado_por)
        .where(c.empresa_id == empresa_id, c.id == preco_id)
    ).first()
    if linha is None:
        raise PrecoInexistente
    p, arquivo, nome, email = linha
    return PrecoDetalhe(
        id=p.id,
        fonte="planilha",
        categoria=p.categoria,
        centro_custo_codigo=p.centro_custo_codigo,
        descricao=p.descricao,
        unidade=p.unidade,
        preco_unitario=p.preco_unitario,
        quantidade=p.quantidade,
        fornecedor=None,
        vigente_desde=None,
        status=p.status,
        origem=Origem(documento_id=p.documento_id, nome_arquivo=arquivo, aba=p.aba, linha=p.linha),
        revisado_por=nome or email,
        revisado_em=p.revisado_em,
        linha_planilha=_linha_planilha(db, empresa_id, p),
        revisoes=_revisoes(db, empresa_id, p.id),
    )


_CAMPOS_CORRIGIVEIS = ("descricao", "unidade", "preco_unitario", "centro_custo_codigo")
_STATUS_DA_ACAO = {"aprovar": "aprovado", "corrigir": "corrigido", "rejeitar": "rejeitado"}


def revisar_preco(db: Session, empresa_id: UUID, usuario_id: UUID, preco_id: int, revisao):
    """Aprova, corrige ou rejeita um preço da planilha e registra antes/depois na auditoria."""
    p = db.scalar(
        select(CustoInsumoReferencia).where(
            CustoInsumoReferencia.empresa_id == empresa_id, CustoInsumoReferencia.id == preco_id
        )
    )
    if p is None:
        raise PrecoInexistente
    if revisao.acao in ("corrigir", "rejeitar") and not revisao.justificativa:
        raise RevisaoInvalida("Informe a justificativa para corrigir ou rejeitar.")
    mudancas = {}
    if revisao.acao == "corrigir":
        correcao = revisao.correcao.model_dump(exclude_none=True) if revisao.correcao else {}
        mudancas = {k: v for k, v in correcao.items() if getattr(p, k) != v}
        if not mudancas:
            raise RevisaoInvalida("Informe ao menos um valor diferente do atual para corrigir.")

    def _json(v):
        return str(v) if isinstance(v, Decimal) else v

    antes = {"status": p.status, **{k: _json(getattr(p, k)) for k in mudancas}}
    for campo, valor in mudancas.items():
        setattr(p, campo, valor)
        if campo == "descricao":
            p.descricao_normalizada = normalizar(valor)
    p.status = _STATUS_DA_ACAO[revisao.acao]
    p.revisado_por = usuario_id
    p.revisado_em = datetime.now(UTC)
    db.add(
        LogAuditoria(
            empresa_id=empresa_id,
            usuario_id=usuario_id,
            acao=AcaoAuditoria.ALTERAR.value,
            entidade="custo_insumo_referencia",
            entidade_id=str(p.id),
            dados_antes=antes,
            dados_depois={
                "revisao": revisao.acao,
                "justificativa": revisao.justificativa,
                "status": p.status,
                **{k: _json(v) for k, v in mudancas.items()},
            },
        )
    )
    db.commit()
    return detalhar_preco(db, empresa_id, preco_id)


# --------------------------------------------------------------------------- fornecedor


class CnpjInvalido(Exception):
    pass


class FornecedorDuplicado(Exception):
    pass


def cnpj_valido(cnpj: str) -> bool:
    """14 dígitos, não todos iguais, com os dois dígitos verificadores corretos."""
    if len(cnpj) != 14 or not cnpj.isdigit() or len(set(cnpj)) == 1:
        return False
    for tamanho in (12, 13):
        pesos = list(range(tamanho - 7, 1, -1)) + list(range(9, 1, -1))
        soma = sum(int(d) * p for d, p in zip(cnpj[:tamanho], pesos, strict=True))
        digito = 0 if soma % 11 < 2 else 11 - soma % 11
        if int(cnpj[tamanho]) != digito:
            return False
    return True


def criar_fornecedor(db: Session, empresa_id: UUID, usuario_id: UUID, novo) -> FornecedorResumo:
    cnpj = "".join(ch for ch in (novo.cnpj or "") if ch.isdigit()) or None
    if cnpj is not None and not cnpj_valido(cnpj):
        raise CnpjInvalido
    if cnpj and db.scalar(
        select(Fornecedor.id).where(Fornecedor.empresa_id == empresa_id, Fornecedor.cnpj == cnpj)
    ):
        raise FornecedorDuplicado
    dados = novo.model_dump(exclude_none=True) | {"cnpj": cnpj}
    f = Fornecedor(empresa_id=empresa_id, **{k: v for k, v in dados.items() if v is not None})
    db.add(f)
    db.flush()
    db.add(
        LogAuditoria(
            empresa_id=empresa_id,
            usuario_id=usuario_id,
            acao=AcaoAuditoria.CRIAR.value,
            entidade="fornecedor",
            entidade_id=str(f.id),
            dados_depois=dados,
        )
    )
    db.commit()
    return FornecedorResumo(**_fornecedor_resumo(f, 0, 0))
