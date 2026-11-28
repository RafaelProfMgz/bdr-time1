import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _texto(v: str | None) -> str | None:
    if v is None:
        return None
    v = " ".join(v.split())
    if not v:
        raise ValueError("não pode ficar vazio")
    return v


# --- materiais ---


class MaterialCriar(BaseModel):
    descricao: str = Field(min_length=1, max_length=300)
    unidade: str = Field(min_length=1, max_length=20, description="Ex.: m³, kg, m², un")
    categoria: str | None = Field(default=None, max_length=80)
    codigo: str | None = Field(default=None, max_length=60)

    _limpa = field_validator("descricao", "unidade", "categoria", "codigo")(_texto)


class MaterialAtualizar(BaseModel):
    descricao: str | None = Field(default=None, min_length=1, max_length=300)
    unidade: str | None = Field(default=None, min_length=1, max_length=20)
    categoria: str | None = Field(default=None, max_length=80)
    codigo: str | None = Field(default=None, max_length=60)
    ativo: bool | None = None

    _limpa = field_validator("descricao", "unidade", "categoria", "codigo")(_texto)


class MaterialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    descricao: str
    unidade: str
    categoria: str | None
    codigo: str | None
    ativo: bool


# --- orçamentos ---


class ItemCriar(BaseModel):
    """Item digitado pelo usuário. Com `material_id`, descrição e unidade podem vir do catálogo."""

    material_id: uuid.UUID | None = None
    descricao: str | None = Field(default=None, min_length=1, max_length=300)
    unidade: str | None = Field(default=None, min_length=1, max_length=20)
    quantidade: Decimal = Field(ge=0, max_digits=18, decimal_places=4)
    custo_unitario: Decimal | None = Field(
        default=None, ge=0, max_digits=18, decimal_places=4, description="Exige preco:ver"
    )
    observacao: str | None = None
    ordem: int | None = Field(default=None, ge=0)

    _limpa = field_validator("descricao", "unidade")(_texto)


class ItemAtualizar(BaseModel):
    descricao: str | None = Field(default=None, min_length=1, max_length=300)
    unidade: str | None = Field(default=None, min_length=1, max_length=20)
    quantidade: Decimal | None = Field(default=None, ge=0, max_digits=18, decimal_places=4)
    custo_unitario: Decimal | None = Field(default=None, ge=0, max_digits=18, decimal_places=4)
    observacao: str | None = None
    ordem: int | None = Field(default=None, ge=0)

    _limpa = field_validator("descricao", "unidade")(_texto)


class OrcamentoCriar(BaseModel):
    titulo: str = Field(min_length=1, max_length=200)
    descricao: str | None = None
    itens: list[ItemCriar] = Field(default_factory=list, max_length=2000)

    _limpa = field_validator("titulo")(_texto)


class OrcamentoAtualizar(BaseModel):
    titulo: str | None = Field(default=None, min_length=1, max_length=200)
    descricao: str | None = None
    status: str | None = Field(default=None, pattern="^(rascunho|finalizado)$")

    _limpa = field_validator("titulo")(_texto)


class ItemOut(BaseModel):
    id: uuid.UUID
    material_id: uuid.UUID | None
    descricao: str
    unidade: str
    quantidade: Decimal
    custo_unitario: Decimal | None
    custo_total: Decimal | None
    observacao: str | None
    ordem: int


class AutorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    nome: str | None
    email: str


class OrcamentoResumoOut(BaseModel):
    id: uuid.UUID
    titulo: str
    status: str
    autor: AutorOut
    quantidade_itens: int
    criado_em: str
    atualizado_em: str


class OrcamentoOut(OrcamentoResumoOut):
    descricao: str | None
    itens: list[ItemOut]
    # None quando algum item está sem custo ou quando o usuário não pode ver preços.
    total: Decimal | None
    custos_ocultos: bool
