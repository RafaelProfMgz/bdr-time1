"""Atualiza o índice dos itens quando o insumo vinculado muda."""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

_ENFILEIRAR_EXISTENTES = """
    INSERT INTO public.item_busca_pendente (item_id)
    SELECT id FROM public.item_planilha
    WHERE insumo_id IS NOT NULL AND status IN ('aprovado', 'corrigido')
"""


def upgrade() -> None:
    op.execute("""
        CREATE TRIGGER enfileirar_vinculo_insumo_busca
        AFTER UPDATE OF insumo_id ON public.item_planilha
        FOR EACH ROW WHEN (OLD.insumo_id IS DISTINCT FROM NEW.insumo_id)
        EXECUTE FUNCTION public.enfileirar_item_busca()
    """)
    op.execute("""
        CREATE FUNCTION public.enfileirar_itens_insumo_busca() RETURNS trigger
        LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        BEGIN
            INSERT INTO public.item_busca_pendente (item_id)
            SELECT id FROM public.item_planilha
            WHERE insumo_id = NEW.id AND status IN ('aprovado', 'corrigido');
            RETURN NULL;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER enfileirar_itens_insumo_busca
        AFTER UPDATE OF codigo, descricao ON public.insumo
        FOR EACH ROW
        WHEN (OLD.codigo IS DISTINCT FROM NEW.codigo
            OR OLD.descricao IS DISTINCT FROM NEW.descricao)
        EXECUTE FUNCTION public.enfileirar_itens_insumo_busca()
    """)
    op.execute("REVOKE ALL ON FUNCTION public.enfileirar_itens_insumo_busca() FROM PUBLIC")
    op.execute(_ENFILEIRAR_EXISTENTES)


def downgrade() -> None:
    op.execute("DROP TRIGGER enfileirar_itens_insumo_busca ON public.insumo")
    op.execute("DROP FUNCTION public.enfileirar_itens_insumo_busca()")
    op.execute("DROP TRIGGER enfileirar_vinculo_insumo_busca ON public.item_planilha")
    op.execute(_ENFILEIRAR_EXISTENTES)
