from decimal import Decimal

from pydantic import BaseModel


class ItemEncontrado(BaseModel):
    id: str
    obra_id: int
    documento_id: int
    nome_arquivo: str
    revisao: str | None
    aba: str
    linha: int
    descricao: str
    unidade: str | None
    quantidade: Decimal | None


class ResultadoBuscaItens(BaseModel):
    itens: list[ItemEncontrado]
    proximo_offset: int | None
