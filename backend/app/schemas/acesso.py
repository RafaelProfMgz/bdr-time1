import uuid

from pydantic import BaseModel, ConfigDict, Field


class EmpresaResumo(BaseModel):
    id: uuid.UUID
    nome: str
    grupo: str
    permissoes: list[str]


class UsuarioOut(BaseModel):
    id: uuid.UUID
    email: str
    nome: str | None


class MeOut(BaseModel):
    usuario: UsuarioOut
    empresas: list[EmpresaResumo]


class EmpresaIn(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [{"nome": "Construtora Exemplo Ltda", "cnpj": "12345678000190"}]
        }
    )

    nome: str = Field(min_length=2, max_length=200)
    cnpj: str | None = Field(default=None, pattern=r"^[0-9]{14}$", description="Só dígitos")


class EmpresaOut(BaseModel):
    id: uuid.UUID
    nome: str
    cnpj: str | None


class MembroOut(BaseModel):
    id: uuid.UUID
    usuario_id: uuid.UUID
    email: str
    nome: str | None
    grupo: str
    ativo: bool
