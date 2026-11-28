"""Entradas e saídas de insumos e orçamentos. Custos só aparecem para quem tem `preco:ver`."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.estoque import CategoriaInsumo
from app.models.orcamento import Estatistica, StatusOrcamento, TipoItem

DINHEIRO = {"ge": 0, "max_digits": 16, "decimal_places": 4}


def _texto(v: str | None) -> str | None:
    if v is None:
        return None
    v = " ".join(v.split())
    if not v:
        raise ValueError("não pode ficar vazio")
    return v


# ------------------------------------------------------------------ insumos


class InsumoIn(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "descricao": "Concreto usinado fck 30 MPa",
                    "unidade": "m³",
                    "categoria": "material",
                    "codigo": "CONC-30",
                    "custo_referencia": "577.28",
                }
            ]
        }
    )

    descricao: str = Field(min_length=1, max_length=255)
    unidade: str = Field(min_length=1, max_length=20, description="Ex.: m³, kg, m², un, h")
    categoria: CategoriaInsumo = CategoriaInsumo.MATERIAL
    codigo: str | None = Field(default=None, max_length=40)
    custo_referencia: Decimal | None = Field(
        default=None, description="Exige preco:ver", **DINHEIRO
    )

    _limpa = field_validator("descricao", "unidade", "codigo")(_texto)


class InsumoPatch(BaseModel):
    model_config = ConfigDict(json_schema_extra={"examples": [{"codigo": "CONC-30-B"}]})

    descricao: str | None = Field(default=None, min_length=1, max_length=255)
    unidade: str | None = Field(default=None, min_length=1, max_length=20)
    categoria: CategoriaInsumo | None = None
    codigo: str | None = Field(default=None, max_length=40)
    custo_referencia: Decimal | None = Field(
        default=None, description="Exige preco:ver", **DINHEIRO
    )
    ativo: bool | None = None

    _limpa = field_validator("descricao", "unidade", "codigo")(_texto)


class InsumoOut(BaseModel):
    id: uuid.UUID
    codigo: str | None
    descricao: str
    unidade: str
    categoria: str
    custo_referencia: Decimal | None  # null sem preco:ver
    ativo: bool


# ------------------------------------------------------------------ orçamentos


class ItemIn(BaseModel):
    """Item digitado pelo usuário. Com `insumo_id`, descrição e unidade podem vir do catálogo."""

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "tipo": "insumo",
                    "descricao": "Aço CA-50",
                    "unidade": "kg",
                    "quantidade": "800.5",
                    "custo_unitario": "7.20",
                    "justificativa_ajuste": "Taxa de 90 kg/m³ nos blocos",
                }
            ]
        }
    )

    tipo: TipoItem = TipoItem.INSUMO
    insumo_id: uuid.UUID | None = None
    cargo_id: uuid.UUID | None = None
    descricao: str | None = Field(default=None, min_length=1, max_length=255)
    unidade: str | None = Field(default=None, min_length=1, max_length=20)
    quantidade: Decimal = Field(ge=0, max_digits=16, decimal_places=4)
    custo_unitario: Decimal | None = Field(default=None, description="Exige preco:ver", **DINHEIRO)
    estatistica: Estatistica = Estatistica.MANUAL
    n_obras: int | None = Field(default=None, ge=0)
    justificativa_ajuste: str | None = None

    _limpa = field_validator("descricao", "unidade")(_texto)


class ItemPatch(BaseModel):
    model_config = ConfigDict(json_schema_extra={"examples": [{"quantidade": "850"}]})

    descricao: str | None = Field(default=None, min_length=1, max_length=255)
    unidade: str | None = Field(default=None, min_length=1, max_length=20)
    quantidade: Decimal | None = Field(default=None, ge=0, max_digits=16, decimal_places=4)
    custo_unitario: Decimal | None = Field(default=None, description="Exige preco:ver", **DINHEIRO)
    estatistica: Estatistica | None = None
    justificativa_ajuste: str | None = None
    ordem: int | None = Field(default=None, ge=0)

    _limpa = field_validator("descricao", "unidade")(_texto)


class OrcamentoIn(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "titulo": "Armazém graneleiro 5.000 t — Sorriso/MT",
                    "pedido_texto": "Armazém para soja, 60 x 40 m",
                    "bdi_percentual": "22.5",
                    "validade": "2026-12-31",
                    "itens": [
                        {
                            "descricao": "Concreto fck 30",
                            "unidade": "m³",
                            "quantidade": "421.42",
                            "custo_unitario": "577.28",
                        }
                    ],
                }
            ]
        }
    )

    titulo: str = Field(min_length=1, max_length=200)
    cliente_id: uuid.UUID | None = None
    obra_id: int | None = None
    pedido_texto: str | None = None
    validade: date | None = None
    bdi_percentual: Decimal | None = Field(default=None, ge=0, max_digits=6, decimal_places=2)
    observacao: str | None = None
    itens: list[ItemIn] = Field(default_factory=list, max_length=2000)

    _limpa = field_validator("titulo")(_texto)


class OrcamentoPatch(BaseModel):
    """`status`: rascunho → validado (marca quem validou) → enviado → aprovado ou recusado."""

    model_config = ConfigDict(json_schema_extra={"examples": [{"status": "validado"}]})

    titulo: str | None = Field(default=None, min_length=1, max_length=200)
    cliente_id: uuid.UUID | None = None
    obra_id: int | None = None
    pedido_texto: str | None = None
    validade: date | None = None
    bdi_percentual: Decimal | None = Field(default=None, ge=0, max_digits=6, decimal_places=2)
    observacao: str | None = None
    status: StatusOrcamento | None = None

    _limpa = field_validator("titulo")(_texto)


class ItemOut(BaseModel):
    id: uuid.UUID
    ordem: int
    tipo: str
    insumo_id: uuid.UUID | None
    cargo_id: uuid.UUID | None
    descricao: str
    unidade: str
    quantidade: Decimal
    custo_unitario: Decimal | None
    custo_total: Decimal | None
    estatistica: str
    n_obras: int | None
    justificativa_ajuste: str | None


class OrcamentoResumo(BaseModel):
    id: uuid.UUID
    codigo: str
    titulo: str
    status: str
    cliente_id: uuid.UUID | None
    obra_id: int | None
    total: Decimal | None  # null sem preco:ver ou se algum item não tem custo
    criado_por: uuid.UUID | None
    criado_em: datetime
    atualizado_em: datetime


class OrcamentoOut(OrcamentoResumo):
    pedido_texto: str | None
    validade: date | None
    bdi_percentual: Decimal | None
    observacao: str | None
    validado_por: uuid.UUID | None
    validado_em: datetime | None
    custos_ocultos: bool
    itens: list[ItemOut]
