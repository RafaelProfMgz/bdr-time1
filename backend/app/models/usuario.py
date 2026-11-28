import uuid

from sqlalchemy import CheckConstraint, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin
from app.models.mixins import uuid_pk


class Usuario(TimestampMixin, Base):
    """Vínculo com a conta do Firebase (M1 do MoSCoW). Global: pode estar em várias empresas.

    O Traço não guarda senha, sessão nem token. E-mail e nome são cópia do token,
    atualizada a cada acesso, só para exibição; a fonte da verdade é o Firebase.
    Sem UNIQUE no e-mail: quem garante unicidade é o Firebase.
    """

    __tablename__ = "usuario"
    __table_args__ = (CheckConstraint("email = lower(email)", name="email_minusculo"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    firebase_uid: Mapped[str] = mapped_column(String(128), unique=True)
    email: Mapped[str] = mapped_column(String(320), index=True)
    nome: Mapped[str | None] = mapped_column(String(200))
