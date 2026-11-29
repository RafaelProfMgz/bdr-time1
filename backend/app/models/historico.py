"""Histórico da empresa lido das planilhas de gestão (controle de propostas, custos por centro de
custo, quantitativos orçado x projeto, indicadores por obra e preços de referência).

Regras que valem para todas as tabelas daqui:
- Cada linha guarda a origem: documento, aba e linha da planilha (e a coluna, quando é uma célula).
- Valor ausente ou inválido (`#REF!`, texto onde se espera número) fica NULL, nunca média ou
  estimativa. Zero que está na planilha fica zero: quem decide se vale é a revisão humana.
- Tudo nasce `pendente`: só entra na base consultável depois da revisão humana.
- Isoladas por empresa (RLS, ver `app/db/rls.py`) e indexadas por `empresa_id`.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, declared_attr, mapped_column

from app.db.base import (
    Base,
    EmpresaMixin,
    TimestampMixin,
    check_in,
    fk_mesma_empresa,
    uq_empresa_id,
)
from app.models.planilha import StatusRevisao

# Valores monetários e quantidades das planilhas de gestão passam de bilhões em centavos.
DINHEIRO = Numeric(18, 2)
QUANTIDADE = Numeric(18, 4)
PRECO = Numeric(18, 4)
FRACAO = Numeric(12, 6)  # percentuais como fração (0,13 = 13%), como estão na planilha


class OrigemRevisaoMixin:
    """Origem na planilha (documento, aba, linha) e revisão humana."""

    @declared_attr
    def documento_id(cls) -> Mapped[int]:  # noqa: N805
        return mapped_column(ForeignKey("documento.id", ondelete="CASCADE"))

    aba: Mapped[str] = mapped_column(String(120))
    linha: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(
        String(15),
        default=StatusRevisao.PENDENTE.value,
        server_default=StatusRevisao.PENDENTE.value,
    )

    @declared_attr
    def revisado_por(cls) -> Mapped[uuid.UUID | None]:  # noqa: N805
        return mapped_column(ForeignKey("usuario.id", ondelete="SET NULL"))

    revisado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Busca (Meilisearch): reindexa quando nulo ou anterior a `atualizado_em`.
    indexado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


def _args_origem(tabela: str, *extras, origem: tuple[str, ...] = ("documento_id", "aba", "linha")):
    """Restrições comuns: mesma empresa, status válido, linha > 0 e unicidade pela origem."""
    return (
        fk_mesma_empresa(tabela, "documento_id", "documento"),
        CheckConstraint(check_in("status", StatusRevisao), name="status_valido"),
        CheckConstraint("linha > 0", name="linha_positiva"),
        Index(f"uq_{tabela}_origem", *origem, unique=True),
        Index(f"ix_{tabela}_empresa_status", "empresa_id", "status"),
        *extras,
    )


class CentroCusto(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Centro de custo da gestão de custos (GC) e a família a que pertence."""

    __tablename__ = "centro_custo"
    __table_args__ = _args_origem(
        "centro_custo",
        Index("uq_centro_custo_empresa_codigo", "empresa_id", "codigo", unique=True),
        Index("ix_centro_custo_empresa_familia", "empresa_id", "familia_codigo"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    codigo: Mapped[str] = mapped_column(String(20))  # ex.: 102
    nome: Mapped[str | None] = mapped_column(String(255))  # ex.: Alimentação
    familia_codigo: Mapped[str | None] = mapped_column(String(20))  # ex.: 100
    familia_nome: Mapped[str | None] = mapped_column(String(255))


class CentroCustoDescricao(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Descrição de serviço ou insumo classificada num centro de custo (planilha Dados GC)."""

    __tablename__ = "centro_custo_descricao"
    __table_args__ = _args_origem(
        "centro_custo_descricao",
        Index("ix_centro_custo_descricao_empresa_desc", "empresa_id", "descricao_normalizada"),
        Index("ix_centro_custo_descricao_empresa_cc", "empresa_id", "centro_custo_codigo"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    descricao: Mapped[str] = mapped_column(Text)
    descricao_normalizada: Mapped[str] = mapped_column(Text)
    centro_custo_codigo: Mapped[str | None] = mapped_column(String(20))
    especificacao: Mapped[str | None] = mapped_column(String(255))


class ControleProposta(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Proposta do controle de orçamentos (Gestão Comercial): uma linha por proposta/revisão.

    Quantitativos com a unidade que a própria planilha declara (aço em kg, concreto e
    pré-moldado em m³, isopainel e área em m²). Colunas sem campo próprio ficam em `extras`,
    pelo cabeçalho original.
    """

    __tablename__ = "controle_proposta"
    __table_args__ = _args_origem(
        "controle_proposta",
        uq_empresa_id("controle_proposta"),
        fk_mesma_empresa("controle_proposta", "obra_id", "obra"),
        Index("ix_controle_proposta_empresa_ano", "empresa_id", "ano"),
        Index("ix_controle_proposta_empresa_status_orc", "empresa_id", "status_orcamento"),
        Index("ix_controle_proposta_empresa_obra", "empresa_id", "obra_id"),
        Index("ix_controle_proposta_empresa_codificacao", "empresa_id", "codificacao"),
        Index("ix_controle_proposta_empresa_cliente", "empresa_id", "cliente"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="SET NULL"))
    ano: Mapped[int | None] = mapped_column(SmallInteger)  # 22 na planilha = 2022
    numero: Mapped[str | None] = mapped_column(String(20))  # ex.: 010
    codificacao: Mapped[str | None] = mapped_column(String(255))  # ex.: 22_010 - Cliente - Obra
    cliente: Mapped[str | None] = mapped_column(String(255))
    descricao: Mapped[str | None] = mapped_column(Text)
    municipio: Mapped[str | None] = mapped_column(String(120))
    uf: Mapped[str | None] = mapped_column(String(2))
    captacao: Mapped[str | None] = mapped_column(String(80))
    solicitacao: Mapped[date | None]
    inicio: Mapped[date | None]
    meta: Mapped[date | None]
    entrega: Mapped[date | None]
    data_fechamento: Mapped[date | None]
    status_orcamento: Mapped[str | None] = mapped_column(String(40))  # Aceito, Cancelado...
    status_elaboracao: Mapped[str | None] = mapped_column(String(40))
    percentual_orcado: Mapped[Decimal | None] = mapped_column(Numeric(7, 2))  # 0 a 100
    revisao: Mapped[str | None] = mapped_column(String(20))  # ex.: R05
    categoria: Mapped[str | None] = mapped_column(String(80))
    segmento: Mapped[str | None] = mapped_column(String(80))
    tipo: Mapped[str | None] = mapped_column(String(80))
    porte: Mapped[str | None] = mapped_column(String(40))
    obra_codigo: Mapped[str | None] = mapped_column(String(30))  # Nº Sienge
    obra_nome: Mapped[str | None] = mapped_column(String(255))  # Nº e Nome da Obra
    prazo_contratado: Mapped[str | None] = mapped_column(String(60))  # texto: "180 Dias"
    custo_direto: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    percentual_impostos: Mapped[Decimal | None] = mapped_column(FRACAO)
    impostos: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    percentual_margem: Mapped[Decimal | None] = mapped_column(FRACAO)
    margem: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    ir_csll: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    percentual_margem_liquida: Mapped[Decimal | None] = mapped_column(FRACAO)
    margem_liquida: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    venda: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    venda_civil: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    aco_civil_kg: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    aco_ca_kg: Mapped[Decimal | None] = mapped_column(QUANTIDADE)  # CA-50/60
    concreto_m3: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    pre_moldado_m3: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    telha: Mapped[Decimal | None] = mapped_column(QUANTIDADE)  # unidade não declarada
    isopainel_m2: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    area_m2: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    orcamentista: Mapped[str | None] = mapped_column(String(120))
    responsavel_execucao: Mapped[str | None] = mapped_column(String(120))
    analista_projeto: Mapped[str | None] = mapped_column(String(120))
    observacao: Mapped[str | None] = mapped_column(Text)
    extras: Mapped[dict | None] = mapped_column(JSONB)


class CustoCentroObra(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Custo de uma obra num centro de custo: orçado, realizado e comprometido (GC)."""

    __tablename__ = "custo_centro_obra"
    __table_args__ = _args_origem(
        "custo_centro_obra",
        fk_mesma_empresa("custo_centro_obra", "obra_id", "obra"),
        Index("ix_custo_centro_obra_empresa_obra", "empresa_id", "obra_id"),
        Index("ix_custo_centro_obra_empresa_cc", "empresa_id", "centro_custo_codigo"),
        Index("ix_custo_centro_obra_empresa_familia", "empresa_id", "familia_codigo"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    obra_referencia: Mapped[str] = mapped_column(String(255))  # texto original da planilha
    ano: Mapped[int | None] = mapped_column(SmallInteger)
    familia_codigo: Mapped[str | None] = mapped_column(String(20))
    familia: Mapped[str | None] = mapped_column(String(255))
    centro_custo_codigo: Mapped[str | None] = mapped_column(String(20))  # CC atual
    centro_custo_descricao: Mapped[str | None] = mapped_column(String(255))
    centro_custo_original_codigo: Mapped[str | None] = mapped_column(String(20))
    centro_custo_original_descricao: Mapped[str | None] = mapped_column(String(255))
    orcado: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    realizado: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    comprometido: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    classe_custo: Mapped[str | None] = mapped_column(String(120))
    tipo_obra: Mapped[str | None] = mapped_column(String(120))
    caracteristica: Mapped[str | None] = mapped_column(String(120))
    status_obra: Mapped[str | None] = mapped_column(String(40))
    area_construida_m2: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    capacidade_armazenagem: Mapped[Decimal | None] = mapped_column(QUANTIDADE)  # sem unidade


class QuantitativoServico(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Serviço do controle de quantitativos da obra: quantidade e valor orçados x de projeto."""

    __tablename__ = "quantitativo_servico"
    __table_args__ = _args_origem(
        "quantitativo_servico",
        fk_mesma_empresa("quantitativo_servico", "obra_id", "obra"),
        Index("ix_quantitativo_servico_empresa_obra", "empresa_id", "obra_id"),
        Index("ix_quantitativo_servico_empresa_gc", "empresa_id", "codigo_gc"),
        Index("ix_quantitativo_servico_empresa_desc", "empresa_id", "descricao_normalizada"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    unidade_construtiva: Mapped[str | None] = mapped_column(String(255))
    etapa: Mapped[str | None] = mapped_column(String(255))
    subetapa: Mapped[str | None] = mapped_column(String(255))
    projeto: Mapped[str | None] = mapped_column(String(255))
    nivel: Mapped[str | None] = mapped_column(String(40))
    item: Mapped[str | None] = mapped_column(String(40))
    descricao: Mapped[str] = mapped_column(Text)
    descricao_normalizada: Mapped[str] = mapped_column(Text)
    codigo_gc: Mapped[str | None] = mapped_column(String(20))
    unidade: Mapped[str | None] = mapped_column(String(20))
    quantidade_orcada: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    preco_unitario_orcado: Mapped[Decimal | None] = mapped_column(PRECO)
    valor_orcado: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    quantidade_projeto: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    valor_projeto: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    desvio_quantidade: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    desvio_valor: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    tipo_desvio: Mapped[str | None] = mapped_column(String(80))
    observacao: Mapped[str | None] = mapped_column(Text)


class CustoInsumoReferencia(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Preço unitário usado num orçamento (abas Materiais, Mão de Obra, Equipamentos e Fretes)."""

    __tablename__ = "custo_insumo_referencia"
    __table_args__ = _args_origem(
        "custo_insumo_referencia",
        CheckConstraint(
            "categoria IN ('material', 'mao_de_obra', 'equipamento', 'verba', 'eletromecanica')",
            name="categoria_valida",
        ),
        Index("ix_custo_insumo_referencia_empresa_cat", "empresa_id", "categoria"),
        Index("ix_custo_insumo_referencia_empresa_cc", "empresa_id", "centro_custo_codigo"),
        Index("ix_custo_insumo_referencia_empresa_desc", "empresa_id", "descricao_normalizada"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    categoria: Mapped[str] = mapped_column(String(20))
    centro_custo_codigo: Mapped[str | None] = mapped_column(String(20))
    descricao: Mapped[str] = mapped_column(Text)
    descricao_normalizada: Mapped[str] = mapped_column(Text)
    unidade: Mapped[str | None] = mapped_column(String(20))
    preco_unitario: Mapped[Decimal | None] = mapped_column(PRECO)
    quantidade: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    custo_orcado: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    tipo: Mapped[str | None] = mapped_column(String(80))  # Operacional, Terceirizada, Terraplanagem
    referencia: Mapped[str | None] = mapped_column(String(255))  # fonte do preço, se informada


class ObraIndicador(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Um indicador histórico de uma obra: uma célula das planilhas de histórico.

    Formato longo (obra, indicador, valor) porque cada planilha de histórico tem dezenas de
    colunas diferentes. `indicador` é o cabeçalho original; `chave` é a forma normalizada para
    consulta; `grupo` é o bloco do cabeçalho (ex.: ESTACAS) quando a planilha agrupa colunas.
    """

    __tablename__ = "obra_indicador"
    __table_args__ = _args_origem(
        "obra_indicador",
        fk_mesma_empresa("obra_indicador", "obra_id", "obra"),
        Index("ix_obra_indicador_empresa_obra", "empresa_id", "obra_id"),
        Index("ix_obra_indicador_empresa_chave", "empresa_id", "chave"),
        Index("ix_obra_indicador_empresa_fonte", "empresa_id", "fonte"),
        origem=("documento_id", "aba", "linha", "coluna"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    obra_referencia: Mapped[str] = mapped_column(String(255))  # texto original da planilha
    fonte: Mapped[str] = mapped_column(String(60))  # ex.: historico_geral, armazens_graneleiros
    coluna: Mapped[int] = mapped_column(SmallInteger)  # 1 = coluna A
    grupo: Mapped[str | None] = mapped_column(String(120))
    indicador: Mapped[str] = mapped_column(String(255))
    chave: Mapped[str] = mapped_column(String(120))
    valor: Mapped[Decimal | None] = mapped_column(Numeric(24, 6))
    valor_texto: Mapped[str | None] = mapped_column(Text)  # quando a célula não é número


class ArmazemGraneleiro(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Um armazém graneleiro do histórico técnico (aba Armazéns Graneleiros): uma linha por armazém.

    Aqui ficam a identificação e as medidas usadas para filtrar e comparar, como estão na
    planilha (sem unidade presumida). Os demais parâmetros (estacas, blocos, pilares, placas,
    túnel, telhas, metálica...) ficam célula a célula em `obra_indicador`, com a mesma origem
    (documento, aba, linha) e `fonte = 'armazens_graneleiros'`.
    """

    __tablename__ = "armazem_graneleiro"
    __table_args__ = _args_origem(
        "armazem_graneleiro",
        uq_empresa_id("armazem_graneleiro"),
        fk_mesma_empresa("armazem_graneleiro", "obra_id", "obra"),
        Index("ix_armazem_graneleiro_empresa_obra", "empresa_id", "obra_id"),
        Index("ix_armazem_graneleiro_empresa_tipo", "empresa_id", "tipo"),
        Index("ix_armazem_graneleiro_empresa_capacidade", "empresa_id", "capacidade"),
        Index("ix_armazem_graneleiro_empresa_area", "empresa_id", "area"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="SET NULL"))
    obra_referencia: Mapped[str] = mapped_column(String(255))  # texto original (Obra)
    ano: Mapped[int | None] = mapped_column(SmallInteger)
    parede: Mapped[str | None] = mapped_column(String(40))
    vao: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    comprimento: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    projeto: Mapped[str | None] = mapped_column(String(80))  # coluna Proj
    tipo: Mapped[str | None] = mapped_column(String(80))  # ex.: Semi-V
    produto: Mapped[str | None] = mapped_column(String(120))
    area: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    capacidade: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    tipo_estaca: Mapped[str | None] = mapped_column(String(80))
    peso_aco_total: Mapped[Decimal | None] = mapped_column(QUANTIDADE)  # Peso Aço TOTAL
    taxa_aco_m2: Mapped[Decimal | None] = mapped_column(QUANTIDADE)  # Tx Aço AZ / m²


class OrcamentoPlanilhaItem(EmpresaMixin, TimestampMixin, OrigemRevisaoMixin, Base):
    """Linha da planilha orçamentária (abas Orçamento, MC TOTAL e Custo Sienge): hierarquia de
    etapas, composições e insumos com quantidade, custo e composição do preço.

    O memorial de cálculo que a planilha mantém à esquerda da mesma linha (ex.: "Comprimento do
    armazém | m | 282") fica em `memorial_*`. `fonte` diz de qual aba veio.
    """

    __tablename__ = "orcamento_planilha_item"
    __table_args__ = _args_origem(
        "orcamento_planilha_item",
        fk_mesma_empresa("orcamento_planilha_item", "obra_id", "obra"),
        CheckConstraint("fonte IN ('orcamento', 'mc_total', 'custo_sienge')", name="fonte_valida"),
        Index("ix_orcamento_planilha_item_empresa_obra", "empresa_id", "obra_id"),
        Index("ix_orcamento_planilha_item_empresa_gc", "empresa_id", "codigo_gc"),
        Index("ix_orcamento_planilha_item_empresa_desc", "empresa_id", "descricao_normalizada"),
        Index("ix_orcamento_planilha_item_documento", "documento_id", "fonte"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    fonte: Mapped[str] = mapped_column(String(20))
    nivel: Mapped[str | None] = mapped_column(String(10))
    item: Mapped[str | None] = mapped_column(String(40))  # ex.: 1.1.1.1
    codigo_gc: Mapped[str | None] = mapped_column(String(20))
    descricao: Mapped[str] = mapped_column(Text)
    descricao_normalizada: Mapped[str] = mapped_column(Text)
    unidade: Mapped[str | None] = mapped_column(String(20))
    quantidade: Mapped[Decimal | None] = mapped_column(QUANTIDADE)
    custo_unitario: Mapped[Decimal | None] = mapped_column(PRECO)
    custo_total: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    material: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    mao_de_obra: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    equipamento: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    verbas: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    eletromecanica: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    risco: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    fd: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    margem: Mapped[Decimal | None] = mapped_column(FRACAO)
    venda_unitaria: Mapped[Decimal | None] = mapped_column(PRECO)
    venda_total: Mapped[Decimal | None] = mapped_column(DINHEIRO)
    memorial_parametro: Mapped[str | None] = mapped_column(String(255))
    memorial_unidade: Mapped[str | None] = mapped_column(String(20))
    memorial_valor: Mapped[Decimal | None] = mapped_column(Numeric(24, 6))
    memorial_texto: Mapped[str | None] = mapped_column(Text)
