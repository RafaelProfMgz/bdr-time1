from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, declared_attr, mapped_column


class EmpresaMixin:
    """Coluna `empresa_id` obrigatória e indexada (isolamento multiempresa, M2 do MoSCoW).

    A empresa vem sempre do token no backend; o front nunca a envia.
    """

    @declared_attr
    def empresa_id(cls) -> Mapped[int]:
        return mapped_column(ForeignKey("empresa.id"), index=True)
