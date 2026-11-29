import enum
from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, CheckConstraint, Enum, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, EmpresaMixin, TimestampMixin, fk_mesma_empresa, uq_empresa_id

if TYPE_CHECKING:
    from app.models.obra import Obra


class StatusDocumento(enum.StrEnum):
    NA_FILA = "na_fila"
    PROCESSANDO = "processando"
    CONCLUIDO = "concluido"
    ERRO = "erro"
    SUPERADO = "superado"


class Documento(EmpresaMixin, TimestampMixin, Base):
    __tablename__ = "documento"

    __table_args__ = (
        uq_empresa_id("documento"),
        fk_mesma_empresa("documento", "obra_id", "obra"),
        Index("ix_documento_empresa_id", "empresa_id"),
        CheckConstraint("tamanho_bytes IS NULL OR tamanho_bytes >= 0", name="tamanho_positivo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    obra_id: Mapped[int] = mapped_column(ForeignKey("obra.id"), index=True)
    nome_arquivo: Mapped[str] = mapped_column(String(255))
    disciplina: Mapped[str | None] = mapped_column(String(80))
    revisao: Mapped[str | None] = mapped_column(String(20))
    data_documento: Mapped[date | None]
    caminho_relativo: Mapped[str | None] = mapped_column(Text)  # dentro da pasta da obra
    extensao: Mapped[str | None] = mapped_column(String(10))
    tamanho_bytes: Mapped[int | None] = mapped_column(BigInteger)
    s3_key: Mapped[str] = mapped_column(String(512), unique=True)
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    status: Mapped[StatusDocumento] = mapped_column(
        Enum(
            StatusDocumento, name="status_documento", values_callable=lambda e: [m.value for m in e]
        ),
        default=StatusDocumento.NA_FILA,
    )

    obra: Mapped["Obra"] = relationship(
        back_populates="documentos", foreign_keys="Documento.obra_id"
    )
