from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


class ItemEncontrado(BaseModel):
    id: str
    obra_id: int
    obra_nome: str
    documento_id: int
    nome_arquivo: str
    revisao: str | None
    aba: str
    linha: int
    descricao: str
    unidade: str | None
    quantidade: Decimal | None
    insumo_id: UUID | None = None
    insumo_codigo: str | None = None
    insumo_nome: str | None = None


class ResultadoBuscaItens(BaseModel):
    itens: list[ItemEncontrado]
    proximo_offset: int | None
