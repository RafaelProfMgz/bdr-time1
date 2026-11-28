import enum
from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import EmpresaMixin

if TYPE_CHECKING:
    from app.models.campo_extraido import CampoExtraido
    from app.models.item_planilha import ItemPlanilha
    from app.models.obra import Obra


class StatusDocumento(enum.StrEnum):
    NA_FILA = "na_fila"
    PROCESSANDO = "processando"
    CONCLUIDO = "concluido"
    ERRO = "erro"
    SUPERADO = "superado"


class Documento(EmpresaMixin, TimestampMixin, Base):
    __tablename__ = "documento"

    id: Mapped[int] = mapped_column(primary_key=True)
    obra_id: Mapped[int] = mapped_column(ForeignKey("obra.id"), index=True)
    nome_arquivo: Mapped[str] = mapped_column(String(255))
    disciplina: Mapped[str | None] = mapped_column(String(80))
    revisao: Mapped[str | None] = mapped_column(String(20))
    data_documento: Mapped[date | None]
    s3_key: Mapped[str] = mapped_column(String(512), unique=True)
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    status: Mapped[StatusDocumento] = mapped_column(
        Enum(
            StatusDocumento, name="status_documento", values_callable=lambda e: [m.value for m in e]
        ),
        default=StatusDocumento.NA_FILA,
    )

    obra: Mapped["Obra"] = relationship(back_populates="documentos")
    campos: Mapped[list["CampoExtraido"]] = relationship(back_populates="documento")
    itens: Mapped[list["ItemPlanilha"]] = relationship(back_populates="documento")
