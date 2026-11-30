from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Medida = Annotated[float, Field(allow_inf_nan=False, ge=-1e15, le=1e15)]
Texto = Annotated[str, StringConstraints(max_length=255)]
TextoObrigatorio = Annotated[str, StringConstraints(max_length=255)]
IdOpaco = Annotated[str, StringConstraints(min_length=1, max_length=128)]


class Atributos(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tipologia: TextoObrigatorio
    area: Medida | None = None
    capacidade: Medida | None = None
    comprimento: Medida | None = None
    largura: Medida | None = None
    altura: Medida | None = None
    fundacao: Texto | None = None
    uf: Texto | None = None


class CandidatoEntrada(Atributos):
    id: IdOpaco


class PedidoRanqueamento(BaseModel):
    model_config = ConfigDict(extra="forbid")

    chaves: Atributos
    candidatos: list[CandidatoEntrada]


class ComparadoSaida(BaseModel):
    campo: str
    diferenca_pct: float


class SemelhanteSaida(BaseModel):
    id: str
    similaridade: int
    comparados: list[ComparadoSaida]
    ausentes: list[str]


class RespostaRanqueamento(BaseModel):
    versao_algoritmo: str
    resultados: list[SemelhanteSaida]


class RespostaSaude(BaseModel):
    status: str
    versao_algoritmo: str
