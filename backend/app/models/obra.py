from typing import TYPE_CHECKING

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import EmpresaMixin

if TYPE_CHECKING:
    from app.models.documento import Documento
    from app.models.indicador import Indicador


class Obra(EmpresaMixin, TimestampMixin, Base):
    __tablename__ = "obra"

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(200))
    tipologia: Mapped[str] = mapped_column(String(80), index=True)
    cidade: Mapped[str | None] = mapped_column(String(120))
    # Restrito (etapa 1.7): só perfis com `ve_campos_restritos`.
    cliente: Mapped[str | None] = mapped_column(String(200))
    uf: Mapped[str | None] = mapped_column(String(2))
    ano: Mapped[int | None]

    documentos: Mapped[list["Documento"]] = relationship(back_populates="obra")
    indicadores: Mapped[list["Indicador"]] = relationship(back_populates="obra")
