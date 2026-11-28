import enum
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, String, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.usuario import Usuario


class CodigoPerfil(enum.StrEnum):
    """Perfis do MVP (etapa 1.6). A migração 0002 cria uma linha para cada um."""

    ADMINISTRADOR = "administrador"
    ORCAMENTISTA = "orcamentista"
    ENGENHEIRO = "engenheiro"
    GESTOR = "gestor"


class Perfil(Base):
    __tablename__ = "perfil"

    id: Mapped[int] = mapped_column(primary_key=True)
    codigo: Mapped[str] = mapped_column(String(40), unique=True)
    nome: Mapped[str] = mapped_column(String(80))
    # Pode ver campos restritos, como cliente e custos (etapa 1.7).
    ve_campos_restritos: Mapped[bool] = mapped_column(Boolean, server_default=false())

    usuarios: Mapped[list["Usuario"]] = relationship(back_populates="perfil")
