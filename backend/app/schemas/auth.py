from pydantic import BaseModel, ConfigDict, Field

EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class PerfilOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    codigo: str
    nome: str
    ve_campos_restritos: bool


class EmpresaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nome: str
    slug: str


class UsuarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nome: str
    email: str
    ativo: bool
    perfil: PerfilOut


class UsuarioAtualOut(UsuarioOut):
    empresa: EmpresaOut


class UsuarioCriar(BaseModel):
    """O usuário precisa já existir no Firebase (login feito ou criado no console)."""

    nome: str = Field(min_length=1, max_length=200)
    email: str = Field(pattern=EMAIL, max_length=254)
    perfil: str = Field(description="Código do perfil, ex.: orcamentista")


class UsuarioAtualizar(BaseModel):
    nome: str | None = Field(default=None, min_length=1, max_length=200)
    perfil: str | None = None
    ativo: bool | None = None
