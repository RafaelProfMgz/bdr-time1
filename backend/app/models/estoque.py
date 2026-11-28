"""Insumos (produtos), preços por fornecedor, depósitos e estoque."""

import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import (
    Base,
    EmpresaMixin,
    TimestampMixin,
    UUIDMixin,
    check_in,
    fk_mesma_empresa,
    uq_empresa_id,
)


class CategoriaInsumo(enum.StrEnum):
    MATERIAL = "material"
    EQUIPAMENTO = "equipamento"
    SERVICO = "servico"


class TipoMovimento(enum.StrEnum):
    ENTRADA = "entrada"
    SAIDA = "saida"
    AJUSTE = "ajuste"


class Insumo(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    """Produto, material, equipamento ou serviço comprável. O catálogo da empresa."""

    __tablename__ = "insumo"
    __table_args__ = (
        uq_empresa_id("insumo"),
        CheckConstraint(check_in("categoria", CategoriaInsumo), name="categoria_valida"),
        CheckConstraint("custo_referencia IS NULL OR custo_referencia >= 0", name="custo_positivo"),
        Index(
            "uq_insumo_empresa_codigo",
            "empresa_id",
            "codigo",
            unique=True,
            postgresql_where=text("codigo IS NOT NULL"),
        ),
        Index("ix_insumo_empresa_descricao", "empresa_id", "descricao"),
    )

    codigo: Mapped[str | None] = mapped_column(String(40))
    descricao: Mapped[str] = mapped_column(String(255))
    unidade: Mapped[str] = mapped_column(String(20))
    categoria: Mapped[str] = mapped_column(
        String(15),
        default=CategoriaInsumo.MATERIAL.value,
        server_default=CategoriaInsumo.MATERIAL.value,
    )
    custo_referencia: Mapped[Decimal | None] = mapped_column(Numeric(16, 4))  # exige preco:ver
    ativo: Mapped[bool] = mapped_column(default=True, server_default=text("true"))


class InsumoFornecedor(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    """Preço de um insumo em um fornecedor, com data de vigência (histórico de preços)."""

    __tablename__ = "insumo_fornecedor"
    __table_args__ = (
        fk_mesma_empresa("insumo_fornecedor", "insumo_id", "insumo"),
        fk_mesma_empresa("insumo_fornecedor", "fornecedor_id", "fornecedor"),
        CheckConstraint("preco >= 0", name="preco_positivo"),
        Index(
            "uq_insumo_fornecedor_vigencia",
            "insumo_id",
            "fornecedor_id",
            "vigente_desde",
            unique=True,
        ),
        Index("ix_insumo_fornecedor_fornecedor_id", "fornecedor_id"),
        Index("ix_insumo_fornecedor_empresa_id", "empresa_id"),
    )

    insumo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("insumo.id", ondelete="CASCADE"))
    fornecedor_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("fornecedor.id", ondelete="CASCADE")
    )
    codigo_no_fornecedor: Mapped[str | None] = mapped_column(String(60))
    preco: Mapped[Decimal] = mapped_column(Numeric(16, 4))
    vigente_desde: Mapped[date] = mapped_column(server_default=func.current_date())


class Deposito(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    """Local de estoque: almoxarifado central ou canteiro de uma obra."""

    __tablename__ = "deposito"
    __table_args__ = (
        uq_empresa_id("deposito"),
        fk_mesma_empresa("deposito", "obra_id", "obra"),
        Index("uq_deposito_empresa_nome", "empresa_id", "nome", unique=True),
    )

    obra_id: Mapped[int | None] = mapped_column(
        ForeignKey("obra.id", ondelete="SET NULL"), index=True
    )
    nome: Mapped[str] = mapped_column(String(120))
    ativo: Mapped[bool] = mapped_column(default=True, server_default=text("true"))


class EstoqueSaldo(EmpresaMixin, TimestampMixin, Base):
    """Saldo atual por depósito e insumo. Mantido pela aplicação a cada movimento."""

    __tablename__ = "estoque_saldo"
    __table_args__ = (
        fk_mesma_empresa("estoque_saldo", "deposito_id", "deposito"),
        fk_mesma_empresa("estoque_saldo", "insumo_id", "insumo"),
        CheckConstraint("quantidade >= 0", name="saldo_nao_negativo"),
        CheckConstraint("estoque_minimo IS NULL OR estoque_minimo >= 0", name="minimo_positivo"),
        Index("ix_estoque_saldo_insumo_id", "insumo_id"),
        Index("ix_estoque_saldo_empresa_id", "empresa_id"),
    )

    deposito_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("deposito.id", ondelete="CASCADE"), primary_key=True
    )
    insumo_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("insumo.id", ondelete="CASCADE"), primary_key=True
    )
    quantidade: Mapped[Decimal] = mapped_column(Numeric(16, 4), default=0, server_default=text("0"))
    estoque_minimo: Mapped[Decimal | None] = mapped_column(Numeric(16, 4))


class EstoqueMovimento(EmpresaMixin, Base):
    """Livro de movimentos (só INSERT). Quantidade com sinal: entrada > 0, saída < 0."""

    __tablename__ = "estoque_movimento"
    __table_args__ = (
        fk_mesma_empresa("estoque_movimento", "deposito_id", "deposito"),
        fk_mesma_empresa("estoque_movimento", "insumo_id", "insumo"),
        fk_mesma_empresa("estoque_movimento", "fornecedor_id", "fornecedor"),
        fk_mesma_empresa("estoque_movimento", "obra_id", "obra"),
        CheckConstraint(check_in("tipo", TipoMovimento), name="tipo_valido"),
        CheckConstraint(
            "(tipo = 'entrada' AND quantidade > 0) "
            "OR (tipo = 'saida' AND quantidade < 0) "
            "OR (tipo = 'ajuste' AND quantidade <> 0)",
            name="sinal_coerente",
        ),
        Index("ix_estoque_movimento_insumo", "empresa_id", "insumo_id", text("criado_em DESC")),
        Index("ix_estoque_movimento_deposito_id", "deposito_id"),
        Index("ix_estoque_movimento_obra_id", "obra_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    deposito_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("deposito.id"))
    insumo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("insumo.id"))
    tipo: Mapped[str] = mapped_column(String(10))
    quantidade: Mapped[Decimal] = mapped_column(Numeric(16, 4))
    custo_unitario: Mapped[Decimal | None] = mapped_column(Numeric(16, 4))
    fornecedor_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("fornecedor.id", ondelete="SET NULL")
    )
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="SET NULL"))
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("usuario.id", ondelete="SET NULL")
    )
    observacao: Mapped[str | None] = mapped_column(Text)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
