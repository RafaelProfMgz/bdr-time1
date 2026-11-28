import unicodedata
import uuid

from sqlalchemy import Boolean, String, UniqueConstraint, true
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin
from app.models.mixins import EmpresaMixin, uuid_pk


def normalizar_descricao(texto: str) -> str:
    """Chave de comparação: minúsculas, sem acento e com espaços simples.

    "Concreto  FCK 30 MPa" e "concreto fck 30 mpa" viram o mesmo material.
    """
    sem_acento = "".join(
        c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c)
    )
    return " ".join(sem_acento.lower().split())


class Material(EmpresaMixin, TimestampMixin, Base):
    """Material ou insumo do catálogo da empresa, alimentado pelos usuários.

    Base para os orçamentos e, depois, para as estatísticas por material (M11/M12 do MoSCoW).
    """

    __tablename__ = "material"
    __table_args__ = (
        UniqueConstraint(
            "empresa_id", "descricao_normalizada", "unidade", name="uq_material_chave"
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    descricao: Mapped[str] = mapped_column(String(300))
    descricao_normalizada: Mapped[str] = mapped_column(String(300))
    unidade: Mapped[str] = mapped_column(String(20))
    categoria: Mapped[str | None] = mapped_column(String(80))
    codigo: Mapped[str | None] = mapped_column(String(60))
    ativo: Mapped[bool] = mapped_column(Boolean, server_default=true())
