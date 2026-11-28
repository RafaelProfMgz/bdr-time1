import re
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class EmpresaDoUsuarioOut(BaseModel):
    id: uuid.UUID
    nome: str
    grupo: str
    permissoes: list[str]


class UsuarioAtualOut(BaseModel):
    """Resposta do GET /auth/me (docs/migrations, fluxo de login, passo 8)."""

    id: uuid.UUID
    email: str
    nome: str | None
    empresas: list[EmpresaDoUsuarioOut]


class EmpresaCriar(BaseModel):
    """O plano é sempre o padrão (free) e quem cria vira admin; nada disso vem do front."""

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [{"nome": "Construtora Exemplo Ltda", "cnpj": "12.345.678/0001-90"}]
        }
    )

    nome: str = Field(min_length=1, max_length=200)
    cnpj: str | None = Field(default=None, description="14 dígitos; pontuação é ignorada")

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("informe o nome")
        return v

    @field_validator("cnpj")
    @classmethod
    def _cnpj(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        digitos = re.sub(r"\D", "", v)
        if len(digitos) != 14:
            raise ValueError("CNPJ deve ter 14 dígitos")
        return digitos


class UsuarioResumoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    nome: str | None


class MembroOut(BaseModel):
    id: uuid.UUID
    usuario: UsuarioResumoOut
    grupo: str
    ativo: bool


class MembroCriadoOut(MembroOut):
    """`conta_criada`: a conta do Firebase foi criada agora, sem senha.

    O front envia o convite com `sendPasswordResetEmail` do SDK do Firebase.
    """

    conta_criada: bool


class MembroCriar(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [{"email": "orcamentista@exemplo.com", "grupo": "comercial"}]
        }
    )

    email: str = Field(pattern=EMAIL, max_length=320)
    grupo: str = Field(min_length=1, max_length=40, description="Código do grupo, ex.: comercial")
