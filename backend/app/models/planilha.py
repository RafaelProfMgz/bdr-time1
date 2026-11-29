"""Dados extraídos dos documentos e planilhas, sempre com a origem (arquivo, aba, linha, página)."""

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
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import (
    Base,
    EmpresaMixin,
    TimestampMixin,
    check_in,
    fk_mesma_empresa,
    uq_empresa_id,
)


class StatusRevisao(enum.StrEnum):
    """Nada entra na base consultável sem revisão humana (aprovado ou corrigido)."""

    PENDENTE = "pendente"
    APROVADO = "aprovado"
    CORRIGIDO = "corrigido"
    REJEITADO = "rejeitado"


class ItemPlanilha(EmpresaMixin, TimestampMixin, Base):
    """Uma linha de planilha de uma obra: serviço, composição ou insumo."""

    __tablename__ = "item_planilha"
    __table_args__ = (
        uq_empresa_id("item_planilha"),
        fk_mesma_empresa("item_planilha", "obra_id", "obra"),
        fk_mesma_empresa("item_planilha", "documento_id", "documento"),
        fk_mesma_empresa("item_planilha", "insumo_id", "insumo"),
        CheckConstraint(check_in("status", StatusRevisao), name="status_valido"),
        CheckConstraint("linha > 0", name="linha_positiva"),
        Index("uq_item_planilha_origem", "documento_id", "aba", "linha", unique=True),
        Index("ix_item_planilha_empresa_obra", "empresa_id", "obra_id"),
        Index("ix_item_planilha_empresa_status", "empresa_id", "status"),
        Index("ix_item_planilha_insumo_id", "insumo_id"),
        Index(
            "ix_item_planilha_documento_consultavel",
            "documento_id",
            "id",
            postgresql_where=text("status IN ('aprovado', 'corrigido')"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    documento_id: Mapped[int] = mapped_column(ForeignKey("documento.id", ondelete="CASCADE"))
    aba: Mapped[str] = mapped_column(String(120))
    linha: Mapped[int]
    codigo: Mapped[str | None] = mapped_column(String(40))  # item da EAP, ex.: 1.1.1.1
    descricao: Mapped[str] = mapped_column(Text)
    descricao_normalizada: Mapped[str | None] = mapped_column(Text)  # para agrupar e buscar
    unidade: Mapped[str | None] = mapped_column(String(20))
    quantidade: Mapped[Decimal | None] = mapped_column(Numeric(16, 4))
    coeficiente: Mapped[Decimal | None] = mapped_column(Numeric(16, 6))
    custo_unitario: Mapped[Decimal | None] = mapped_column(Numeric(16, 4))  # exige preco:ver
    custo_total: Mapped[Decimal | None] = mapped_column(Numeric(16, 2))  # exige preco:ver
    insumo_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("insumo.id", ondelete="SET NULL")
    )
    status: Mapped[str] = mapped_column(
        String(15),
        default=StatusRevisao.PENDENTE.value,
        server_default=StatusRevisao.PENDENTE.value,
    )
    revisado_por: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("usuario.id", ondelete="SET NULL")
    )
    revisado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ItemBuscaPendente(Base):
    """Fila interna da busca. Guarda o ID mesmo após a exclusão do item."""

    __tablename__ = "item_busca_pendente"

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    item_id: Mapped[int] = mapped_column(BigInteger)


class CampoExtraido(EmpresaMixin, TimestampMixin, Base):
    """Valor extraído de um documento (tipologia, área, capacidade...) com a evidência."""

    __tablename__ = "campo_extraido"
    __table_args__ = (
        fk_mesma_empresa("campo_extraido", "obra_id", "obra"),
        fk_mesma_empresa("campo_extraido", "documento_id", "documento"),
        CheckConstraint(check_in("status", StatusRevisao), name="status_valido"),
        CheckConstraint("confianca IS NULL OR confianca BETWEEN 0 AND 1", name="confianca_0_a_1"),
        Index("ix_campo_extraido_empresa_obra", "empresa_id", "obra_id"),
        Index("ix_campo_extraido_documento_id", "documento_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    documento_id: Mapped[int] = mapped_column(ForeignKey("documento.id", ondelete="CASCADE"))
    campo: Mapped[str] = mapped_column(String(80))
    valor: Mapped[str | None] = mapped_column(Text)  # nulo = não identificado
    unidade: Mapped[str | None] = mapped_column(String(20))
    pagina: Mapped[int | None]
    trecho: Mapped[str | None] = mapped_column(Text)
    confianca: Mapped[Decimal | None] = mapped_column(Numeric(4, 3))
    status: Mapped[str] = mapped_column(
        String(15),
        default=StatusRevisao.PENDENTE.value,
        server_default=StatusRevisao.PENDENTE.value,
    )
    revisado_por: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("usuario.id", ondelete="SET NULL")
    )
    revisado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PlanilhaLinha(EmpresaMixin, TimestampMixin, Base):
    """Linha de uma aba sem estrutura de itens reconhecida (cronogramas, listas de peças...).

    Guarda os valores como estão na célula, com a origem (documento, aba, linha). Não é
    consultável pela busca: serve de base para novas extrações e conferência.
    """

    __tablename__ = "planilha_linha"
    __table_args__ = (
        fk_mesma_empresa("planilha_linha", "obra_id", "obra"),
        fk_mesma_empresa("planilha_linha", "documento_id", "documento"),
        CheckConstraint("linha > 0", name="linha_positiva"),
        Index("uq_planilha_linha_origem", "documento_id", "aba", "linha", unique=True),
        Index("ix_planilha_linha_empresa_obra", "empresa_id", "obra_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    # Nulo: planilha da empresa inteira (gestão), sem obra específica.
    obra_id: Mapped[int | None] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    documento_id: Mapped[int] = mapped_column(ForeignKey("documento.id", ondelete="CASCADE"))
    aba: Mapped[str] = mapped_column(String(120))
    linha: Mapped[int]
    valores: Mapped[list] = mapped_column(JSONB)  # uma entrada por coluna; nulo = célula vazia
    # Busca (Meilisearch): reindexa quando nulo ou anterior a `atualizado_em`.
    indexado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PropostaObra(EmpresaMixin, TimestampMixin, Base):
    """Proposta comercial de uma obra (PTC), lida do documento, com número, revisão e fase.

    Cada linha aponta para o documento de onde saiu. Campo ausente no documento fica nulo.
    Nasce `pendente`: só vale como referência depois da revisão humana.
    """

    __tablename__ = "proposta_obra"
    __table_args__ = (
        fk_mesma_empresa("proposta_obra", "obra_id", "obra"),
        fk_mesma_empresa("proposta_obra", "documento_id", "documento"),
        CheckConstraint(check_in("status", StatusRevisao), name="status_valido"),
        Index("uq_proposta_obra_documento", "documento_id", unique=True),
        Index("ix_proposta_obra_empresa_obra", "empresa_id", "obra_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    obra_id: Mapped[int] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    documento_id: Mapped[int] = mapped_column(ForeignKey("documento.id", ondelete="CASCADE"))
    numero: Mapped[str | None] = mapped_column(String(30))  # ex.: 25_001
    revisao: Mapped[str | None] = mapped_column(String(20))  # ex.: R07
    fase: Mapped[str | None] = mapped_column(String(40))  # ex.: Fase A
    titulo: Mapped[str | None] = mapped_column(String(255))
    local: Mapped[str | None] = mapped_column(String(255))
    objeto: Mapped[str | None] = mapped_column(Text)
    resumo: Mapped[str | None] = mapped_column(Text)
    validade: Mapped[date | None]
    status: Mapped[str] = mapped_column(
        String(15),
        default=StatusRevisao.PENDENTE.value,
        server_default=StatusRevisao.PENDENTE.value,
    )
    revisado_por: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("usuario.id", ondelete="SET NULL")
    )
    revisado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
