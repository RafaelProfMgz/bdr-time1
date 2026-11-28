from typing import TYPE_CHECKING

from sqlalchemy import Boolean, ForeignKey, String, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.perfil import Perfil


class Usuario(TimestampMixin, Base):
    __tablename__ = "usuario"

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    # Hash da senha (etapa 1.6). Nunca guardar a senha em texto.
    senha_hash: Mapped[str] = mapped_column(String(255))
    perfil_id: Mapped[int] = mapped_column(ForeignKey("perfil.id"), index=True)
    ativo: Mapped[bool] = mapped_column(Boolean, server_default=true())

    perfil: Mapped["Perfil"] = relationship(back_populates="usuarios")
