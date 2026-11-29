from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from uuid import UUID

from sqlalchemy import Numeric, String, cast, extract, func, literal, or_, select
from sqlalchemy.orm import Session

from app.core.erros import ErroDeNegocio, NaoEncontrado, SemPermissao
from app.models import (
    CampoExtraido,
    Cliente,
    Documento,
    ItemPlanilha,
    Obra,
    Orcamento,
    OrcamentoItem,
    OrcamentoItemOrigem,
    OrcamentoReferencia,
    Usuario,
)
from app.schemas.acervo import (
    DocumentoResumo,
    ItemEdicao,
    ItemManual,
    LinhaDaObra,
    LinhaDoOrcamento,
    ObraDetalhe,
    ObraReferencia,
    ObraReferenciaDetalhe,
    ObraResumo,
    OrcamentoCriado,
    OrcamentoDetalhe,
    OrcamentoEdicao,
    OrcamentoNovo,
    OrcamentoOrigem,
    OrcamentoResumo,
    PropostaComercial,
    ReferenciaDoOrcamento,
)
from app.services.busca import STATUS_CONSULTAVEIS, itens_consultaveis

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
_AUTOR = (
    select(func.coalesce(Usuario.nome, Usuario.email))
    .where(Usuario.id == Orcamento.criado_por)
    .correlate(Orcamento)
    .scalar_subquery()
    .label("autor")
)
_CAMPOS_ORCAMENTO = (
    Orcamento.id,
    Orcamento.codigo,
    Orcamento.titulo,
    Orcamento.status,
    Orcamento.criado_em,
    _AUTOR,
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
    db: Session,
    empresa_id: UUID,
    pode_ver_precos: bool,
    limite: int = 10,
    ids: list[UUID] | None = None,
) -> list[OrcamentoResumo]:
    """Mais recentes primeiro; com `ids`, só esses e na ordem dada (ranking da busca)."""
    total = Orcamento.total if pode_ver_precos else literal(None)
    do_orcamento = (OrcamentoItem.orcamento_id == Orcamento.id) & (
        OrcamentoItem.empresa_id == Orcamento.empresa_id
    )
    n_itens = select(func.count()).where(do_orcamento).correlate(Orcamento).scalar_subquery()
    sem_custo = (
        select(func.count())
        .where(do_orcamento, OrcamentoItem.custo_unitario.is_(None))
        .correlate(Orcamento)
        .scalar_subquery()
    )
    cliente = (
        select(Cliente.nome)
        .where(Cliente.id == Orcamento.cliente_id, Cliente.empresa_id == Orcamento.empresa_id)
        .correlate(Orcamento)
        .scalar_subquery()
    )
    stmt = (
        select(
            *_CAMPOS_ORCAMENTO,
            total.label("total"),
            n_itens.label("n_itens"),
            sem_custo.label("itens_sem_custo"),
            cliente.label("cliente"),
        )
        .where(Orcamento.empresa_id == empresa_id)
        .order_by(Orcamento.criado_em.desc(), Orcamento.id.desc())
        .limit(limite)
    )
    if ids is not None:
        stmt = stmt.where(Orcamento.id.in_(ids))
    resumos = [OrcamentoResumo.model_validate(row) for row in db.execute(stmt).mappings()]
    if ids is not None:
        posicao = {orcamento_id: i for i, orcamento_id in enumerate(ids)}
        resumos.sort(key=lambda r: posicao[r.id])
    return resumos


def detalhar_orcamento(
    db: Session,
    empresa_id: UUID,
    orcamento_id: UUID,
    *,
    pode_ver_precos: bool,
    pode_ver_projetos: bool,
) -> OrcamentoDetalhe:
    total = Orcamento.total if pode_ver_precos else literal(None)
    stmt = select(
        *_CAMPOS_ORCAMENTO, total.label("total"), Orcamento.pedido_texto, Orcamento.observacao
    ).where(Orcamento.empresa_id == empresa_id, Orcamento.id == orcamento_id)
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
            OrcamentoItem.estatistica,
            OrcamentoItem.estatistica_custo,
            OrcamentoItem.ajustado,
            OrcamentoItem.n_obras,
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


# Campos de projeto lidos de `campo_extraido` revisado. Ausente = não identificado.
CAMPOS_MEDIDOS = ("comprimento", "largura", "altura", "capacidade")
_CAMPOS_PROJETO = (*CAMPOS_MEDIDOS, "fundacao")


def numero_do_campo(valor: str | None) -> Decimal | None:
    if valor is None:
        return None
    try:
        numero = Decimal(
            valor.strip().replace(".", "").replace(",", ".") if "," in valor else valor
        )
    except InvalidOperation:
        return None
    return numero if numero.is_finite() and numero > 0 else None


def _referencias(
    db: Session,
    empresa_id: UUID,
    obra_id: int | None,
    tipologia: str | None = None,
    ids: list[int] | None = None,
) -> list[ObraReferencia]:
    filtro = [Obra.empresa_id == empresa_id]
    if obra_id is not None:
        filtro.append(Obra.id == obra_id)
    if tipologia is not None:
        filtro.append(Obra.tipologia == tipologia)
    if ids is not None:
        filtro.append(Obra.id.in_(ids))
    obras = (
        db.execute(
            select(*_CAMPOS_OBRA).where(*filtro).order_by(Obra.ano.desc().nulls_last(), Obra.id)
        )
        .mappings()
        .all()
    )
    if not obras:
        return []
    ids = [obra["id"] for obra in obras]

    campos: dict[int, dict[str, str | None]] = defaultdict(dict)
    campos_stmt = (
        select(CampoExtraido.obra_id, CampoExtraido.campo, CampoExtraido.valor)
        .where(
            CampoExtraido.empresa_id == empresa_id,
            CampoExtraido.obra_id.in_(ids),
            CampoExtraido.campo.in_(_CAMPOS_PROJETO),
            CampoExtraido.status.in_(STATUS_CONSULTAVEIS),
        )
        .order_by(CampoExtraido.id)
    )
    for obra, campo, valor in db.execute(campos_stmt):
        campos[obra][campo] = valor

    # Arquivo de origem: o documento com mais itens revisados da obra.
    n_itens = func.count().label("n")
    arquivos_stmt = (
        itens_consultaveis(ItemPlanilha.obra_id, Documento.nome_arquivo, n_itens)
        .where(ItemPlanilha.empresa_id == empresa_id, ItemPlanilha.obra_id.in_(ids))
        .group_by(ItemPlanilha.obra_id, Documento.id, Documento.nome_arquivo)
        .order_by(ItemPlanilha.obra_id, n_itens.desc(), Documento.id)
    )
    arquivos: dict[int, str] = {}
    for obra, nome, _ in db.execute(arquivos_stmt):
        arquivos.setdefault(obra, nome)

    referencias = []
    for obra in obras:
        extraidos = campos[obra["id"]]
        fundacao = (extraidos.get("fundacao") or "").strip() or None
        referencias.append(
            ObraReferencia(
                **dict(obra),
                **{campo: numero_do_campo(extraidos.get(campo)) for campo in CAMPOS_MEDIDOS},
                fundacao=fundacao,
                arquivo=arquivos.get(obra["id"]),
            )
        )
    return referencias


def listar_referencias(
    db: Session, empresa_id: UUID, tipologia: str | None = None, ids: list[int] | None = None
) -> list[ObraReferencia]:
    return _referencias(db, empresa_id, None, tipologia, ids)


def detalhar_referencia(
    db: Session,
    empresa_id: UUID,
    obra_id: int,
    *,
    pode_ver_projetos: bool,
    pode_ver_precos: bool,
) -> ObraReferenciaDetalhe:
    encontradas = _referencias(db, empresa_id, obra_id)
    if not encontradas:
        raise NaoEncontrado("Obra não encontrada")
    itens = []
    if pode_ver_projetos:
        custo = ItemPlanilha.custo_unitario if pode_ver_precos else literal(None)
        stmt = (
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
            .order_by(Documento.id, ItemPlanilha.aba, ItemPlanilha.linha)
            .limit(5000)
        )
        itens = [
            LinhaDaObra(**(dict(row) | {"id": str(row["id"])}))
            for row in db.execute(stmt).mappings()
        ]
    return ObraReferenciaDetalhe(
        **encontradas[0].model_dump(), itens=itens, pode_ver_precos=pode_ver_precos
    )


def _soma_itens(unidades: tuple[str, ...], padroes: tuple[str, ...], fator=1):
    """Soma itens do orçamento por unidade e descrição; nula quando não há item que case."""
    return (
        select(func.sum(OrcamentoItem.quantidade * fator))
        .where(
            OrcamentoItem.orcamento_id == Orcamento.id,
            OrcamentoItem.empresa_id == Orcamento.empresa_id,
            func.lower(OrcamentoItem.unidade).in_(unidades),
            or_(*(OrcamentoItem.descricao.ilike(p) for p in padroes)),
        )
        .correlate(Orcamento)
        .scalar_subquery()
    )


def listar_propostas(db: Session, empresa_id: UUID) -> list[PropostaComercial]:
    """Orçamentos da empresa no formato do painel comercial, sem amostragem."""
    aco = ("aço%", "aco%", "%aço ca%", "%aco ca%")
    concreto = _soma_itens(("m³", "m3"), ("%concreto%", "conc%"))
    aco_kg = _soma_itens(("kg",), aco)
    aco_t = _soma_itens(("t", "ton"), aco, 1000)
    stmt = (
        select(
            Orcamento.id,
            cast(extract("year", Orcamento.criado_em), Numeric).label("ano"),
            Orcamento.codigo.label("numero"),
            Cliente.nome.label("cliente"),
            func.coalesce(Obra.nome, Orcamento.titulo).label("obra"),
            Obra.cidade.label("municipio"),
            func.coalesce(Obra.uf, Cliente.uf).label("estado"),
            Orcamento.status,
            Obra.tipologia.label("categoria"),
            cast(_AUTOR, String).label("orcamentista"),
            func.date(Orcamento.criado_em).label("solicitacao"),
            func.date(Orcamento.validado_em).label("entrega"),
            Obra.area_m2.label("area"),
            concreto.label("concreto"),
            func.nullif(func.coalesce(aco_kg, 0) + func.coalesce(aco_t, 0), 0).label("aco_soma"),
            (aco_kg.is_(None) & aco_t.is_(None)).label("sem_aco"),
        )
        .outerjoin(
            Cliente,
            (Cliente.id == Orcamento.cliente_id) & (Cliente.empresa_id == Orcamento.empresa_id),
        )
        .outerjoin(Obra, (Obra.id == Orcamento.obra_id) & (Obra.empresa_id == Orcamento.empresa_id))
        .where(Orcamento.empresa_id == empresa_id)
        .order_by(Orcamento.criado_em, Orcamento.id)
    )
    propostas = []
    for row in db.execute(stmt).mappings():
        dados = dict(row)
        sem_aco = dados.pop("sem_aco")
        aco_soma = dados.pop("aco_soma")
        dados["aco"] = None if sem_aco else aco_soma
        dados["ano"] = int(dados["ano"])
        propostas.append(PropostaComercial.model_validate(dados))
    return propostas


def _proximo_codigo(db: Session, empresa_id: UUID) -> str:
    prefixo = f"ORC-{datetime.now(UTC).year}-"
    existentes = db.execute(
        select(func.count()).where(
            Orcamento.empresa_id == empresa_id, Orcamento.codigo.startswith(prefixo)
        )
    ).scalar_one()
    return f"{prefixo}{existentes + 1:04d}"


def criar_orcamento(
    db: Session,
    empresa_id: UUID,
    usuario_id: UUID,
    dados: OrcamentoNovo,
    *,
    pode_ver_precos: bool,
) -> OrcamentoCriado:
    """Grava o rascunho com itens, origens e obras de referência. Só aceita dados da empresa."""
    obras_ids = {r.obra_id for r in dados.referencias}
    if obras_ids:
        achadas = set(
            db.execute(
                select(Obra.id).where(Obra.empresa_id == empresa_id, Obra.id.in_(obras_ids))
            ).scalars()
        )
        if achadas != obras_ids:
            raise ErroDeNegocio("Obra de referência não encontrada nesta empresa")
    origens_ids = {origem for item in dados.itens for origem in item.origens}
    if origens_ids:
        achados = set(
            db.execute(
                itens_consultaveis(ItemPlanilha.id).where(
                    ItemPlanilha.empresa_id == empresa_id, ItemPlanilha.id.in_(origens_ids)
                )
            ).scalars()
        )
        if achados != origens_ids:
            raise ErroDeNegocio("Item de origem não encontrado ou ainda não revisado")

    def custo(item):
        return item.custo_unitario if pode_ver_precos else None

    com_custo = [item for item in dados.itens if custo(item) is not None]
    total = (
        sum((item.quantidade * custo(item) for item in com_custo), Decimal(0)).quantize(
            Decimal("0.01")
        )
        if com_custo
        else None
    )
    orcamento = Orcamento(
        empresa_id=empresa_id,
        codigo=_proximo_codigo(db, empresa_id),
        titulo=dados.titulo,
        pedido_texto=dados.pedido_texto,
        pedido_md=dados.pedido_md,
        total=total,
        criado_por=usuario_id,
    )
    db.add(orcamento)
    db.flush()
    linhas = [
        OrcamentoItem(
            empresa_id=empresa_id,
            orcamento_id=orcamento.id,
            ordem=ordem,
            descricao=item.descricao,
            unidade=item.unidade,
            quantidade=item.quantidade,
            custo_unitario=custo(item),
            estatistica=item.estatistica_quantidade,
            estatistica_custo=item.estatistica_custo if custo(item) is not None else None,
            ajustado=item.ajustado,
            n_obras=item.n_obras,
        )
        for ordem, item in enumerate(dados.itens, start=1)
    ]
    db.add_all(linhas)
    db.flush()
    db.add_all(
        OrcamentoItemOrigem(
            empresa_id=empresa_id, orcamento_item_id=linha.id, item_planilha_id=origem
        )
        for linha, item in zip(linhas, dados.itens, strict=True)
        for origem in sorted(set(item.origens))
    )
    db.add_all(
        OrcamentoReferencia(
            empresa_id=empresa_id,
            orcamento_id=orcamento.id,
            obra_id=r.obra_id,
            similaridade=(r.similaridade / 100).quantize(Decimal("0.0001")),
        )
        for r in {r.obra_id: r for r in dados.referencias}.values()
    )
    db.commit()
    return OrcamentoCriado(id=orcamento.id, codigo=orcamento.codigo)


def _orcamento_da_empresa(db: Session, empresa_id: UUID, orcamento_id: UUID) -> Orcamento:
    orcamento = db.scalars(
        select(Orcamento)
        .where(Orcamento.empresa_id == empresa_id, Orcamento.id == orcamento_id)
        .with_for_update()
    ).one_or_none()
    if orcamento is None:
        raise NaoEncontrado("Orçamento não encontrado")
    return orcamento


def _item_do_orcamento(db: Session, orcamento: Orcamento, item_id: UUID) -> OrcamentoItem:
    item = db.scalars(
        select(OrcamentoItem).where(
            OrcamentoItem.empresa_id == orcamento.empresa_id,
            OrcamentoItem.orcamento_id == orcamento.id,
            OrcamentoItem.id == item_id,
        )
    ).one_or_none()
    if item is None:
        raise NaoEncontrado("Item não encontrado neste orçamento")
    return item


def _recalcular_total(db: Session, orcamento: Orcamento) -> None:
    """Soma quantidade × custo dos itens com custo; sem nenhum custo, o total fica nulo."""
    db.flush()
    soma, com_custo = db.execute(
        select(
            func.sum(OrcamentoItem.quantidade * OrcamentoItem.custo_unitario),
            func.count(OrcamentoItem.custo_unitario),
        ).where(
            OrcamentoItem.empresa_id == orcamento.empresa_id,
            OrcamentoItem.orcamento_id == orcamento.id,
        )
    ).one()
    orcamento.total = Decimal(soma).quantize(Decimal("0.01")) if com_custo else None


def editar_orcamento(
    db: Session,
    empresa_id: UUID,
    usuario_id: UUID,
    orcamento_id: UUID,
    dados: OrcamentoEdicao,
) -> None:
    """Altera título, pedido, observação e situação. Sair do rascunho registra quem validou."""
    orcamento = _orcamento_da_empresa(db, empresa_id, orcamento_id)
    campos = dados.model_dump(exclude_unset=True)
    if "titulo" in campos and campos["titulo"] is None:
        raise ErroDeNegocio("O título não pode ficar vazio")
    if "titulo" in campos:
        orcamento.titulo = campos["titulo"]
    for nome in ("pedido_texto", "observacao"):
        if nome in campos:
            # Texto em branco vira nulo: aparece como "não identificado", nunca como vazio.
            setattr(orcamento, nome, (campos[nome] or "").strip() or None)
    status = campos.get("status")
    if status is not None and status != orcamento.status:
        if status == "rascunho":
            orcamento.validado_por = None
            orcamento.validado_em = None
        elif orcamento.validado_por is None:
            orcamento.validado_por = usuario_id
            orcamento.validado_em = datetime.now(UTC)
        orcamento.status = status
    db.commit()


def editar_item(
    db: Session,
    empresa_id: UUID,
    orcamento_id: UUID,
    item_id: UUID,
    dados: ItemEdicao,
    *,
    pode_ver_precos: bool,
) -> None:
    """Altera um item. Mudar quantidade ou custo marca o item como ajustado."""
    orcamento = _orcamento_da_empresa(db, empresa_id, orcamento_id)
    item = _item_do_orcamento(db, orcamento, item_id)
    campos = dados.model_dump(exclude_unset=True)
    if "custo_unitario" in campos and not pode_ver_precos:
        raise SemPermissao("Sem permissão para alterar custos")
    if "descricao" in campos and campos["descricao"] is None:
        raise ErroDeNegocio("A descrição não pode ficar vazia")
    for nome in ("descricao", "unidade"):
        if campos.get(nome) is not None:
            setattr(item, nome, campos[nome])
    if campos.get("quantidade") is not None and campos["quantidade"] != item.quantidade:
        item.quantidade = campos["quantidade"]
        item.ajustado = True
    if "custo_unitario" in campos and campos["custo_unitario"] != item.custo_unitario:
        item.custo_unitario = campos["custo_unitario"]
        if item.custo_unitario is None:
            item.estatistica_custo = None
        item.ajustado = True
    if "justificativa" in campos:
        item.justificativa_ajuste = campos["justificativa"] or None
    _recalcular_total(db, orcamento)
    db.commit()


def adicionar_item(
    db: Session,
    empresa_id: UUID,
    orcamento_id: UUID,
    dados: ItemManual,
    *,
    pode_ver_precos: bool,
) -> None:
    """Item manual: sem obra de origem, estatística `manual`."""
    orcamento = _orcamento_da_empresa(db, empresa_id, orcamento_id)
    if dados.custo_unitario is not None and not pode_ver_precos:
        raise SemPermissao("Sem permissão para informar custos")
    ultima = db.scalar(
        select(func.coalesce(func.max(OrcamentoItem.ordem), 0)).where(
            OrcamentoItem.empresa_id == empresa_id, OrcamentoItem.orcamento_id == orcamento.id
        )
    )
    db.add(
        OrcamentoItem(
            empresa_id=empresa_id,
            orcamento_id=orcamento.id,
            ordem=ultima + 1,
            descricao=dados.descricao,
            unidade=dados.unidade,
            quantidade=dados.quantidade,
            custo_unitario=dados.custo_unitario,
            estatistica="manual",
            estatistica_custo="manual" if dados.custo_unitario is not None else None,
            ajustado=False,
            n_obras=None,
        )
    )
    _recalcular_total(db, orcamento)
    db.commit()


def remover_item(
    db: Session,
    empresa_id: UUID,
    orcamento_id: UUID,
    item_id: UUID,
    *,
    pode_ver_precos: bool,
) -> None:
    orcamento = _orcamento_da_empresa(db, empresa_id, orcamento_id)
    db.delete(_item_do_orcamento(db, orcamento, item_id))
    _recalcular_total(db, orcamento)
    db.commit()
