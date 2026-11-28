import uuid

from sqlalchemy import ForeignKey, Uuid
from sqlalchemy.orm import Mapped, declared_attr, mapped_column


def uuid_pk() -> Mapped[uuid.UUID]:
    """Chave primária UUID. No Postgres o default é gen_random_uuid() (definido na migração)."""
    return mapped_column(Uuid, primary_key=True, default=uuid.uuid4)


class EmpresaMixin:
    """Coluna `empresa_id` obrigatória e indexada (isolamento multiempresa, M2 do MoSCoW).

    A empresa ativa vem do header `X-Empresa-Id`, sempre conferido contra `membro`;
    nunca do corpo da requisição.
    """

    @declared_attr
    def empresa_id(cls) -> Mapped[uuid.UUID]:
        return mapped_column(ForeignKey("empresa.id"), index=True)
