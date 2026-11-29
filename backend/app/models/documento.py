import enum
from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Enum,
    ForeignKey,
    Identity,
    Index,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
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
    paginas: Mapped[int | None]  # PDF: número de páginas; nulo quando não se aplica
    # Metadados do arquivo (versão do DWG, aplicativo, título do PDF...). Nunca valores presumidos.
    metadados: Mapped[dict | None] = mapped_column(JSONB)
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


class DocumentoTexto(EmpresaMixin, TimestampMixin, Base):
    """Texto lido de um documento, por página (PDF) ou por bloco (DOCX, TXT, DXF...).

    Guarda a origem (documento e página) para citar o trecho. Não é consultável pela busca de
    itens: serve de base para extrações e para conferência humana.
    """

    __tablename__ = "documento_texto"
    __table_args__ = (
        fk_mesma_empresa("documento_texto", "obra_id", "obra"),
        fk_mesma_empresa("documento_texto", "documento_id", "documento"),
        CheckConstraint("parte > 0", name="parte_positiva"),
        Index("uq_documento_texto_parte", "documento_id", "parte", unique=True),
        Index("ix_documento_texto_empresa_obra", "empresa_id", "obra_id"),
        Index(
            "ix_documento_texto_busca",
            text("to_tsvector('portuguese'::regconfig, texto)"),
            postgresql_using="gin",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    documento_id: Mapped[int] = mapped_column(ForeignKey("documento.id", ondelete="CASCADE"))
    parte: Mapped[int]  # 1, 2, 3... na ordem do documento
    pagina: Mapped[int | None]  # só quando o formato tem página (PDF)
    metodo: Mapped[str] = mapped_column(String(20))  # pdf, docx, doc, txt, csv, dxf, html...
    texto: Mapped[str] = mapped_column(Text)
