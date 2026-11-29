"""Orçamentos gerados a partir das obras de referência, com itens e rastreabilidade."""

import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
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


class StatusOrcamento(enum.StrEnum):
    RASCUNHO = "rascunho"
    VALIDADO = "validado"  # revisado por uma pessoa
    ENVIADO = "enviado"
    APROVADO = "aprovado"
    RECUSADO = "recusado"


class TipoItem(enum.StrEnum):
    INSUMO = "insumo"
    MAO_DE_OBRA = "mao_de_obra"
    OUTRO = "outro"


class Estatistica(enum.StrEnum):
    MEDIA = "media"
    MEDIANA = "mediana"
    MODA = "moda"
    MANUAL = "manual"


class Orcamento(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    __tablename__ = "orcamento"
    __table_args__ = (
        uq_empresa_id("orcamento"),
        fk_mesma_empresa("orcamento", "cliente_id", "cliente"),
        fk_mesma_empresa("orcamento", "obra_id", "obra"),
        CheckConstraint(check_in("status", StatusOrcamento), name="status_valido"),
        CheckConstraint("total IS NULL OR total >= 0", name="total_positivo"),
        CheckConstraint("bdi_percentual IS NULL OR bdi_percentual >= 0", name="bdi_positivo"),
        CheckConstraint(
            "status NOT IN ('validado', 'enviado', 'aprovado', 'recusado') "
            "OR validado_por IS NOT NULL",
            name="validado_por_pessoa",
        ),
        Index("ix_orcamento_empresa_criado_em", "empresa_id", "criado_em"),
        Index("ix_orcamento_empresa_status", "empresa_id", "status"),
        Index("ix_orcamento_cliente_id", "cliente_id"),
        Index(
            "uq_orcamento_empresa_codigo",
            "empresa_id",
            "codigo",
            unique=True,
        ),
    )

    codigo: Mapped[str] = mapped_column(String(30))  # numeração legível, ex.: ORC-2026-0001
    titulo: Mapped[str] = mapped_column(String(200))
    cliente_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("cliente.id", ondelete="SET NULL")
    )
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="SET NULL"))
    pedido_texto: Mapped[str | None] = mapped_column(Text)  # o que o usuário pediu
    pedido_md: Mapped[str | None] = mapped_column(Text)  # MD com as chaves de busca
    status: Mapped[str] = mapped_column(
        String(15),
        default=StatusOrcamento.RASCUNHO.value,
        server_default=StatusOrcamento.RASCUNHO.value,
    )
    validade: Mapped[date | None]
    bdi_percentual: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))
    total: Mapped[Decimal | None] = mapped_column(Numeric(16, 2))  # exige preco:ver
    observacao: Mapped[str | None] = mapped_column(Text)
    criado_por: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("usuario.id", ondelete="SET NULL")
    )
    validado_por: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("usuario.id", ondelete="SET NULL")
    )
    validado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Última indexação no Meilisearch; nulo ou anterior a `atualizado_em` = pendente.
    indexado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class OrcamentoItem(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    __tablename__ = "orcamento_item"
    __table_args__ = (
        uq_empresa_id("orcamento_item"),
        fk_mesma_empresa("orcamento_item", "orcamento_id", "orcamento"),
        fk_mesma_empresa("orcamento_item", "insumo_id", "insumo"),
        fk_mesma_empresa("orcamento_item", "cargo_id", "cargo"),
        CheckConstraint(check_in("tipo", TipoItem), name="tipo_valido"),
        CheckConstraint(check_in("estatistica", Estatistica), name="estatistica_valida"),
        CheckConstraint(
            f"estatistica_custo IS NULL OR {check_in('estatistica_custo', Estatistica)}",
            name="estatistica_custo_valida",
        ),
        CheckConstraint("quantidade >= 0", name="quantidade_positiva"),
        CheckConstraint("custo_unitario IS NULL OR custo_unitario >= 0", name="custo_positivo"),
        Index("ix_orcamento_item_orcamento_id", "orcamento_id", "ordem"),
        Index("ix_orcamento_item_empresa_id", "empresa_id"),
        Index("ix_orcamento_item_insumo_id", "insumo_id"),
    )

    orcamento_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orcamento.id", ondelete="CASCADE"))
    ordem: Mapped[int]
    tipo: Mapped[str] = mapped_column(
        String(15), default=TipoItem.INSUMO.value, server_default=TipoItem.INSUMO.value
    )
    insumo_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("insumo.id", ondelete="SET NULL")
    )
    cargo_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("cargo.id", ondelete="SET NULL"))
    descricao: Mapped[str] = mapped_column(String(255))
    unidade: Mapped[str] = mapped_column(String(20))
    quantidade: Mapped[Decimal] = mapped_column(Numeric(16, 4))
    custo_unitario: Mapped[Decimal | None] = mapped_column(
        Numeric(16, 4)
    )  # nulo = não identificado
    estatistica: Mapped[str] = mapped_column(
        String(10), default=Estatistica.MEDIANA.value, server_default=Estatistica.MEDIANA.value
    )
    # Estatística usada no custo; nula quando nenhuma obra de referência tinha custo.
    estatistica_custo: Mapped[str | None] = mapped_column(String(10))
    ajustado: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    n_obras: Mapped[int | None]  # em quantas obras de referência o item apareceu
    justificativa_ajuste: Mapped[str | None] = mapped_column(Text)


class OrcamentoReferencia(EmpresaMixin, Base):
    """Obras usadas como referência no orçamento, com o grau de similaridade."""

    __tablename__ = "orcamento_referencia"
    __table_args__ = (
        fk_mesma_empresa("orcamento_referencia", "orcamento_id", "orcamento"),
        fk_mesma_empresa("orcamento_referencia", "obra_id", "obra"),
        CheckConstraint(
            "similaridade IS NULL OR similaridade BETWEEN 0 AND 1", name="similaridade_0_a_1"
        ),
        Index("ix_orcamento_referencia_obra_id", "obra_id"),
        Index("ix_orcamento_referencia_empresa_id", "empresa_id"),
    )

    orcamento_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orcamento.id", ondelete="CASCADE"), primary_key=True
    )
    obra_id: Mapped[int] = mapped_column(
        ForeignKey("obra.id", ondelete="CASCADE"), primary_key=True
    )
    similaridade: Mapped[Decimal | None] = mapped_column(Numeric(5, 4))


class OrcamentoItemOrigem(EmpresaMixin, Base):
    """De quais linhas de planilha veio cada item sugerido (obra, arquivo, aba, linha)."""

    __tablename__ = "orcamento_item_origem"
    __table_args__ = (
        fk_mesma_empresa("orcamento_item_origem", "orcamento_item_id", "orcamento_item"),
        fk_mesma_empresa("orcamento_item_origem", "item_planilha_id", "item_planilha"),
        Index("ix_orcamento_item_origem_item_planilha_id", "item_planilha_id"),
        Index("ix_orcamento_item_origem_empresa_id", "empresa_id"),
    )

    orcamento_item_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orcamento_item.id", ondelete="CASCADE"), primary_key=True
    )
    item_planilha_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("item_planilha.id", ondelete="CASCADE"), primary_key=True
    )
