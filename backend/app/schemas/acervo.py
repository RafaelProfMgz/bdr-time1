from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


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
    origens: list[OrcamentoOrigem]


class ReferenciaDoOrcamento(BaseModel):
    obra_id: int
    obra_nome: str
    similaridade: Decimal | None


class OrcamentoDetalhe(OrcamentoResumo):
    pedido_texto: str | None
    referencias: list[ReferenciaDoOrcamento]
    itens: list[LinhaDoOrcamento]
    pode_ver_precos: bool


class Contagem(BaseModel):
    nome: str
    total: int


class VolumeInformado(BaseModel):
    """Soma só o que foi informado; `total` nulo quando nenhuma obra tem o dado."""

    total: Decimal | None
    informadas: int


class OrcamentosPorAno(BaseModel):
    ano: int
    total: int
    aprovados: int
    recusados: int


class PainelObras(BaseModel):
    total: int
    area: VolumeInformado
    por_tipologia: list[Contagem]
    por_uf: list[Contagem]
    por_status: list[Contagem]


class PainelOrcamentos(BaseModel):
    total: int
    por_status: list[Contagem]
    por_ano: list[OrcamentosPorAno]
    valor_aprovado: VolumeInformado | None  # nulo sem a permissão preco:ver


class PainelAcervo(BaseModel):
    anos: list[int]
    ano: int | None
    obras: PainelObras
    itens_revisados: int
    orcamentos: PainelOrcamentos | None  # nulo sem a permissão orcamento:ver
