import enum

from sqlalchemy import Enum


class StatusRevisao(enum.StrEnum):
    """Situação de um valor na revisão humana (Fase 3).

    Só `aprovado` e `corrigido` entram na base consultável.
    """

    PENDENTE = "pendente"
    APROVADO = "aprovado"
    CORRIGIDO = "corrigido"
    REJEITADO = "rejeitado"


STATUS_CONSULTAVEIS = (StatusRevisao.APROVADO, StatusRevisao.CORRIGIDO)


def status_revisao_enum() -> Enum:
    """Tipo Postgres `status_revisao`, compartilhado por campos extraídos e itens de planilha."""
    return Enum(
        StatusRevisao, name="status_revisao", values_callable=lambda e: [m.value for m in e]
    )
