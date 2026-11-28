from pydantic import BaseModel, Field


class Erro(BaseModel):
    """Formato de todos os erros da API (exceto 422, que lista os campos inválidos)."""

    detail: str = Field(examples=["exige a permissão orcamento:criar"])
