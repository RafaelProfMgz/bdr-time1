from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints


class ObraResumo(BaseModel):
    id: int
    nome: str
    tipologia: str
    cidade: str | None
    uf: str | None
    ano: int | None
    area_m2: Decimal | None
    status: str


class DocumentoResumo(BaseModel):
    id: int
    nome_arquivo: str
    disciplina: str | None
    revisao: str | None
    status: str


class OrigemPlanilha(BaseModel):
    nome_arquivo: str
    revisao: str | None
    aba: str
    linha: int


class LinhaDaObra(OrigemPlanilha):
    id: str
    descricao: str
    unidade: str | None
    quantidade: Decimal | None
    custo_unitario: Decimal | None


class ObraDetalhe(ObraResumo):
    documentos: list[DocumentoResumo]
    itens: list[LinhaDaObra]
    proximo_offset: int | None
    pode_ver_precos: bool


class OrcamentoResumo(BaseModel):
    id: UUID
    codigo: str
    titulo: str
    status: str
    criado_em: datetime
    total: Decimal | None
    autor: str | None = None
    n_itens: int = 0
    itens_sem_custo: int = 0
    cliente: str | None = None


class OrcamentosRecentes(BaseModel):
    orcamentos: list[OrcamentoResumo]
    pode_ver_precos: bool


class OrcamentoOrigem(OrigemPlanilha):
    item_planilha_id: str
    obra_id: int
    obra_nome: str


class LinhaDoOrcamento(BaseModel):
    id: UUID
    descricao: str
    unidade: str
    quantidade: Decimal
    custo_unitario: Decimal | None
    estatistica: str
    estatistica_custo: str | None
    ajustado: bool
    n_obras: int | None
    origens: list[OrcamentoOrigem]


class ReferenciaDoOrcamento(BaseModel):
    obra_id: int
    obra_nome: str
    similaridade: Decimal | None


class OrcamentoDetalhe(OrcamentoResumo):
    pedido_texto: str | None
    observacao: str | None = None
    referencias: list[ReferenciaDoOrcamento]
    itens: list[LinhaDoOrcamento]
    pode_ver_precos: bool


class ObraReferencia(ObraResumo):
    """Obra candidata a referência, com os campos de projeto revisados (nulo = não identificado)."""

    comprimento: Decimal | None
    largura: Decimal | None
    altura: Decimal | None
    capacidade: Decimal | None
    fundacao: str | None
    arquivo: str | None


class ObraReferenciaDetalhe(ObraReferencia):
    itens: list[LinhaDaObra]
    pode_ver_precos: bool


class PropostaComercial(BaseModel):
    """Orçamento visto pelo painel comercial. Campo sem dado no banco vem nulo."""

    id: UUID
    ano: int
    numero: str
    cliente: str | None
    obra: str | None
    municipio: str | None
    estado: str | None
    status: str
    categoria: str | None
    orcamentista: str | None
    solicitacao: date
    entrega: date | None
    area: Decimal | None
    concreto: Decimal | None
    aco: Decimal | None


Texto = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
EstatisticaEscolhida = Literal["media", "mediana", "moda"]


class ReferenciaNova(BaseModel):
    obra_id: int = Field(gt=0, le=2**31 - 1)
    similaridade: Decimal = Field(ge=0, le=100)  # em %, como na tela


class ItemNovo(BaseModel):
    descricao: Annotated[Texto, StringConstraints(max_length=255)]
    # A planilha de origem pode trazer quantidade sem identificar a unidade.
    unidade: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)]
    quantidade: Decimal = Field(ge=0, max_digits=16, decimal_places=4)
    custo_unitario: Decimal | None = Field(default=None, ge=0, max_digits=16, decimal_places=4)
    estatistica_quantidade: EstatisticaEscolhida
    estatistica_custo: EstatisticaEscolhida | None = None
    ajustado: bool = False
    n_obras: int = Field(ge=0, le=10_000)
    origens: list[int] = Field(default_factory=list, max_length=500)


class OrcamentoNovo(BaseModel):
    titulo: Annotated[Texto, StringConstraints(max_length=200)]
    pedido_texto: Annotated[str, StringConstraints(max_length=20_000)]
    pedido_md: Annotated[str, StringConstraints(max_length=20_000)] | None = None
    referencias: list[ReferenciaNova] = Field(default_factory=list, max_length=50)
    itens: list[ItemNovo] = Field(min_length=1, max_length=5_000)


class OrcamentoCriado(BaseModel):
    id: UUID
    codigo: str


StatusDoOrcamento = Literal["rascunho", "validado", "enviado", "aprovado", "recusado"]


class OrcamentoEdicao(BaseModel):
    """Campos enviados são alterados; os ausentes ficam como estão."""

    titulo: Annotated[Texto, StringConstraints(max_length=200)] | None = None
    pedido_texto: Annotated[str, StringConstraints(max_length=20_000)] | None = None
    observacao: Annotated[str, StringConstraints(max_length=5_000)] | None = None
    status: StatusDoOrcamento | None = None


class ItemEdicao(BaseModel):
    """Campos enviados são alterados. `custo_unitario: null` apaga o custo (não identificado)."""

    descricao: Annotated[Texto, StringConstraints(max_length=255)] | None = None
    unidade: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)] | None = None
    quantidade: Decimal | None = Field(default=None, ge=0, max_digits=16, decimal_places=4)
    custo_unitario: Decimal | None = Field(default=None, ge=0, max_digits=16, decimal_places=4)
    justificativa: Annotated[str, StringConstraints(max_length=2_000)] | None = None


class ItemManual(BaseModel):
    """Item digitado pelo orçamentista, sem obra de origem (estatística `manual`)."""

    descricao: Annotated[Texto, StringConstraints(max_length=255)]
    unidade: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)]
    quantidade: Decimal = Field(ge=0, max_digits=16, decimal_places=4)
    custo_unitario: Decimal | None = Field(default=None, ge=0, max_digits=16, decimal_places=4)
