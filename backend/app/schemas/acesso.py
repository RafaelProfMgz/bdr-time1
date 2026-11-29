import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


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


UFS = ("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO").split()


class EnderecoEmpresa(BaseModel):
    cep: str = Field(pattern=r"^[0-9]{8}$", description="Só dígitos")
    logradouro: str = Field(min_length=2, max_length=200)
    numero: str = Field(min_length=1, max_length=20, description="Use S/N quando não houver")
    complemento: str | None = Field(default=None, max_length=100)
    bairro: str = Field(min_length=2, max_length=120)
    cidade: str = Field(min_length=2, max_length=120)
    uf: str = Field(pattern=r"^[A-Z]{2}$")

    @field_validator("uf")
    @classmethod
    def _uf_existe(cls, uf: str) -> str:
        if uf not in UFS:
            raise ValueError("UF inexistente")
        return uf


class EmpresaIn(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "nome": "Construtora Exemplo Ltda",
                    "cnpj": "12345678000190",
                    "endereco": {
                        "cep": "78455000",
                        "logradouro": "Avenida das Indústrias",
                        "numero": "100",
                        "bairro": "Distrito Industrial",
                        "cidade": "Lucas do Rio Verde",
                        "uf": "MT",
                    },
                    "termos_versao": "2026-11-28",
                }
            ]
        }
    )

    nome: str = Field(min_length=2, max_length=200)
    plano: str = Field(default="free", min_length=1, max_length=40)
    cnpj: str | None = Field(default=None, pattern=r"^[0-9]{14}$", description="Só dígitos")
    endereco: EnderecoEmpresa | None = None
    termos_versao: str | None = Field(
        default=None,
        max_length=20,
        description="Versão dos termos de uso aceita no cadastro (GET /termos no front)",
    )


class PlanoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    codigo: str
    nome: str
    max_usuarios: int | None


class EmpresaOut(BaseModel):
    id: uuid.UUID
    nome: str
    cnpj: str | None


class EmpresaDetalhe(EmpresaOut):
    """Dados cadastrais da empresa ativa. Campo não informado no cadastro vem nulo."""

    cep: str | None
    logradouro: str | None
    numero: str | None
    complemento: str | None
    bairro: str | None
    cidade: str | None
    uf: str | None
    plano: str
    grupo: str  # papel de quem consulta (admin, comercial, engenheiro...)
    max_usuarios: int | None
    pode_gerenciar_membros: bool


class MembroIn(BaseModel):
    email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    nome: str | None = Field(default=None, max_length=200)
    grupo: Literal["admin", "comercial", "engenheiro"]

    @field_validator("email", mode="before")
    @classmethod
    def _normalizar_email(cls, valor: object) -> object:
        return valor.strip().lower() if isinstance(valor, str) else valor

    @field_validator("nome")
    @classmethod
    def _normalizar_nome(cls, nome: str | None) -> str | None:
        return (nome or "").strip() or None


class MembroOut(BaseModel):
    id: uuid.UUID
    usuario_id: uuid.UUID
    email: str
    nome: str | None
    grupo: str
    ativo: bool
