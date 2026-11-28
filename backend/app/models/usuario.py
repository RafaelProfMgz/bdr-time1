from typing import TYPE_CHECKING

from sqlalchemy import Boolean, ForeignKey, String, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import EmpresaMixin

if TYPE_CHECKING:
    from app.models.empresa import Empresa
    from app.models.perfil import Perfil


class Usuario(EmpresaMixin, TimestampMixin, Base):
    __tablename__ = "usuario"

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    # Identidade no Firebase Auth (M1 do MoSCoW): o Traço não guarda senha.
    firebase_uid: Mapped[str] = mapped_column(String(128), unique=True)
    perfil_id: Mapped[int] = mapped_column(ForeignKey("perfil.id"), index=True)
    ativo: Mapped[bool] = mapped_column(Boolean, server_default=true())

    perfil: Mapped["Perfil"] = relationship(back_populates="usuarios")
    empresa: Mapped["Empresa"] = relationship()
