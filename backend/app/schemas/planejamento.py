from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.acervo import ObraReferencia

Medida = Decimal | None


class ChavesDoPedido(BaseModel):
    """Chaves extraídas do pedido. Nulo = não informado (nunca é preenchido com estimativa)."""

    tipologia: str = Field(min_length=1, max_length=80)
    area: Medida = Field(default=None, ge=0, le=10**9, description="Área construída em m²")
    capacidade: Medida = Field(default=None, ge=0, le=10**9)
    comprimento: Medida = Field(default=None, ge=0, le=10**6, description="Em metros")
    largura: Medida = Field(default=None, ge=0, le=10**6, description="Em metros")
    altura: Medida = Field(default=None, ge=0, le=10**6, description="Em metros")
    fundacao: str | None = Field(default=None, min_length=1, max_length=80)
    uf: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")


class CampoComparado(BaseModel):
    campo: str
    diferenca_pct: float = Field(description="(valor da obra − valor do pedido) / pedido × 100")


class ObraSemelhante(BaseModel):
    obra: ObraReferencia
    similaridade: int = Field(ge=0, le=100)
    comparados: list[CampoComparado]
    ausentes: list[str] = Field(description="Campos do pedido sem valor na obra")


class ObrasSemelhantes(BaseModel):
    semelhantes: list[ObraSemelhante]
    fator_faixa: float | None = Field(
        default=None,
        description=(
            "Faixa usada no pré-filtro: medidas entre valor ÷ fator e valor × fator. "
            "Nulo = sem filtro de medida (toda a tipologia foi ranqueada)."
        ),
    )


class PerguntaAoAssistente(BaseModel):
    pergunta: str = Field(min_length=3, max_length=2000, description="Pedido em texto livre")


class RespostaDoAssistente(ObrasSemelhantes):
    entendimento: str = Field(
        description="Pedido original, com eventuais linhas de preços removidas"
    )
    chaves: ChavesDoPedido = Field(description="Chaves que a IA montou para a busca")
    resposta: str | None = Field(
        description=(
            "Resumo em markdown dos registros retornados, sem estimativas ou recomendações de "
            "engenharia. Mantém nulo como opção para compatibilidade com clientes anteriores."
        )
    )
    modelo: str
