from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field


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
    fator_faixa: float | None = Field(
        default=None,
        description="Quantidade entre valor ÷ fator e valor × fator. Nulo = sem filtro.",
    )
    fornecedores: list[str] | None = Field(
        default=None, description="Fornecedores com nome parecido ao pedido (filtro `fornecedor`)."
    )


class TextoEncontrado(BaseModel):
    """Trecho de documento achado na busca. Texto bruto, sem revisão: conferir no documento."""

    id: str
    obra_id: int
    obra_nome: str
    documento_id: int
    nome_arquivo: str
    caminho: str | None
    revisao: str | None
    pagina: int | None
    metodo: str
    trecho: str  # recorte com os termos entre « »


class ResultadoBuscaTextos(BaseModel):
    textos: list[TextoEncontrado]
    proximo_offset: int | None
    revisado: bool = False  # texto lido do arquivo, não passou por revisão humana
