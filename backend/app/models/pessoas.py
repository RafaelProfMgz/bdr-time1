"""Clientes, fornecedores, cargos e funcionários (mão de obra). Todos pertencem a uma empresa."""

import enum
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import CheckConstraint, ForeignKey, Index, Numeric, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    EmpresaMixin,
    TimestampMixin,
    UUIDMixin,
    check_in,
    fk_mesma_empresa,
    uq_empresa_id,
)

ATIVO = {"default": True, "server_default": text("true")}


class TipoPessoa(enum.StrEnum):
    FISICA = "fisica"
    JURIDICA = "juridica"


class TipoVinculo(enum.StrEnum):
    CLT = "clt"
    PJ = "pj"
    TERCEIRIZADO = "terceirizado"


class Cliente(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    __tablename__ = "cliente"
    __table_args__ = (
        uq_empresa_id("cliente"),
        Index("ix_cliente_empresa_id", "empresa_id"),
        CheckConstraint(check_in("tipo_pessoa", TipoPessoa), name="tipo_pessoa_valido"),
        CheckConstraint(
            "documento IS NULL OR documento ~ '^[0-9]{11}([0-9]{3})?$'", name="documento_digitos"
        ),
        Index(
            "uq_cliente_empresa_documento",
            "empresa_id",
            "documento",
            unique=True,
            postgresql_where=text("documento IS NOT NULL"),
        ),
    )

    nome: Mapped[str] = mapped_column(String(200))
    tipo_pessoa: Mapped[str] = mapped_column(
        String(10), default=TipoPessoa.JURIDICA.value, server_default=TipoPessoa.JURIDICA.value
    )
    documento: Mapped[str | None] = mapped_column(String(14))  # CPF (11) ou CNPJ (14), só dígitos
    email: Mapped[str | None] = mapped_column(String(320))
    telefone: Mapped[str | None] = mapped_column(String(30))
    cidade: Mapped[str | None] = mapped_column(String(120))
    uf: Mapped[str | None] = mapped_column(String(2))
    observacao: Mapped[str | None] = mapped_column(Text)
    ativo: Mapped[bool] = mapped_column(**ATIVO)


class Fornecedor(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    __tablename__ = "fornecedor"
    __table_args__ = (
        uq_empresa_id("fornecedor"),
        Index("ix_fornecedor_empresa_id", "empresa_id"),
        CheckConstraint("cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'", name="cnpj_digitos"),
        Index(
            "uq_fornecedor_empresa_cnpj",
            "empresa_id",
            "cnpj",
            unique=True,
            postgresql_where=text("cnpj IS NOT NULL"),
        ),
    )

    razao_social: Mapped[str] = mapped_column(String(200))
    nome_fantasia: Mapped[str | None] = mapped_column(String(200))
    cnpj: Mapped[str | None] = mapped_column(String(14))
    contato: Mapped[str | None] = mapped_column(String(120))
    email: Mapped[str | None] = mapped_column(String(320))
    telefone: Mapped[str | None] = mapped_column(String(30))
    cidade: Mapped[str | None] = mapped_column(String(120))
    uf: Mapped[str | None] = mapped_column(String(2))
    ativo: Mapped[bool] = mapped_column(**ATIVO)


class Cargo(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    """Função de um funcionário na obra (pedreiro, servente, engenheiro...)."""

    __tablename__ = "cargo"
    __table_args__ = (
        uq_empresa_id("cargo"),
        CheckConstraint("custo_hora IS NULL OR custo_hora >= 0", name="custo_hora_positivo"),
        Index("uq_cargo_empresa_nome", "empresa_id", "nome", unique=True),
    )

    nome: Mapped[str] = mapped_column(String(120))
    descricao: Mapped[str | None] = mapped_column(String(255))
    custo_hora: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))  # padrão do cargo
    ativo: Mapped[bool] = mapped_column(**ATIVO)


class Funcionario(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    """Mão de obra. `usuario_id` liga ao login quando a pessoa também usa o sistema."""

    __tablename__ = "funcionario"
    __table_args__ = (
        uq_empresa_id("funcionario"),
        fk_mesma_empresa("funcionario", "cargo_id", "cargo"),
        Index("ix_funcionario_empresa_id", "empresa_id"),
        CheckConstraint(check_in("tipo_vinculo", TipoVinculo), name="tipo_vinculo_valido"),
        CheckConstraint("cpf IS NULL OR cpf ~ '^[0-9]{11}$'", name="cpf_digitos"),
        CheckConstraint("custo_hora IS NULL OR custo_hora >= 0", name="custo_hora_positivo"),
        CheckConstraint(
            "data_desligamento IS NULL OR data_desligamento >= data_admissao",
            name="datas_coerentes",
        ),
        Index(
            "uq_funcionario_empresa_cpf",
            "empresa_id",
            "cpf",
            unique=True,
            postgresql_where=text("cpf IS NOT NULL"),
        ),
        Index(
            "uq_funcionario_empresa_matricula",
            "empresa_id",
            "matricula",
            unique=True,
            postgresql_where=text("matricula IS NOT NULL"),
        ),
    )

    cargo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cargo.id"), index=True)
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("usuario.id", ondelete="SET NULL")
    )
    nome: Mapped[str] = mapped_column(String(200))
    cpf: Mapped[str | None] = mapped_column(String(11))  # dado pessoal (LGPD): não logar
    matricula: Mapped[str | None] = mapped_column(String(30))
    tipo_vinculo: Mapped[str] = mapped_column(
        String(15), default=TipoVinculo.CLT.value, server_default=TipoVinculo.CLT.value
    )
    data_admissao: Mapped[date | None]
    data_desligamento: Mapped[date | None]
    custo_hora: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))  # se nulo, vale o do cargo
    ativo: Mapped[bool] = mapped_column(**ATIVO)

    cargo: Mapped[Cargo] = relationship(foreign_keys="Funcionario.cargo_id")
