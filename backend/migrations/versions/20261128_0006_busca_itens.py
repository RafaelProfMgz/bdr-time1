"""Índice de itens revisados e fila transacional para o Meilisearch."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "item_busca_pendente",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("item_id", sa.BigInteger(), nullable=False),
    )
    op.execute("ALTER TABLE public.item_busca_pendente ENABLE ROW LEVEL SECURITY")
    op.create_index(
        "ix_item_planilha_documento_consultavel",
        "item_planilha",
        ["documento_id", "id"],
        postgresql_where=sa.text("status IN ('aprovado', 'corrigido')"),
    )

    # As funções podem enfileirar pela role do app sem liberar acesso à fila interna.
    op.execute("""
        CREATE FUNCTION public.enfileirar_item_busca() RETURNS trigger
        LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        BEGIN
            IF TG_OP <> 'INSERT' AND OLD.status IN ('aprovado', 'corrigido') THEN
                INSERT INTO public.item_busca_pendente (item_id) VALUES (OLD.id);
            ELSIF TG_OP <> 'DELETE' AND NEW.status IN ('aprovado', 'corrigido') THEN
                INSERT INTO public.item_busca_pendente (item_id) VALUES (NEW.id);
            END IF;
            IF TG_OP = 'UPDATE' AND OLD.id <> NEW.id
               AND OLD.status IN ('aprovado', 'corrigido')
               AND NEW.status IN ('aprovado', 'corrigido') THEN
                INSERT INTO public.item_busca_pendente (item_id) VALUES (NEW.id);
            END IF;
            RETURN NULL;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER enfileirar_item_busca
        AFTER INSERT OR DELETE OR UPDATE OF id, empresa_id, obra_id, documento_id,
            descricao, descricao_normalizada, unidade, status ON public.item_planilha
        FOR EACH ROW EXECUTE FUNCTION public.enfileirar_item_busca()
    """)
    op.execute("""
        CREATE FUNCTION public.enfileirar_itens_documento_busca() RETURNS trigger
        LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        BEGIN
            INSERT INTO public.item_busca_pendente (item_id)
            SELECT id FROM public.item_planilha
            WHERE documento_id = NEW.id AND status IN ('aprovado', 'corrigido');
            RETURN NULL;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER enfileirar_itens_documento_busca
        AFTER UPDATE OF status ON public.documento FOR EACH ROW
        WHEN ((OLD.status = 'superado') IS DISTINCT FROM (NEW.status = 'superado'))
        EXECUTE FUNCTION public.enfileirar_itens_documento_busca()
    """)
    op.execute("REVOKE ALL ON FUNCTION public.enfileirar_item_busca() FROM PUBLIC")
    op.execute("REVOKE ALL ON FUNCTION public.enfileirar_itens_documento_busca() FROM PUBLIC")
    op.execute("""
        INSERT INTO public.item_busca_pendente (item_id)
        SELECT i.id FROM public.item_planilha i
        JOIN public.documento d ON d.id = i.documento_id AND d.empresa_id = i.empresa_id
        WHERE i.status IN ('aprovado', 'corrigido') AND d.status <> 'superado'
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER enfileirar_itens_documento_busca ON public.documento")
    op.execute("DROP TRIGGER enfileirar_item_busca ON public.item_planilha")
    op.execute("DROP FUNCTION public.enfileirar_itens_documento_busca()")
    op.execute("DROP FUNCTION public.enfileirar_item_busca()")
    op.drop_index("ix_item_planilha_documento_consultavel", table_name="item_planilha")
    op.drop_table("item_busca_pendente")
