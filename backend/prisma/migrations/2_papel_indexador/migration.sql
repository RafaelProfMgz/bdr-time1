-- Papel do indexador do Meilisearch: lê o que vai para os índices e grava só os marcadores de indexação.
-- Sem superuser, sem BYPASSRLS e sem ser dono das tabelas. A senha não fica no Git: o serviço migrate a
-- define com ALTER ROLE (DB_INDEXADOR_PASSWORD), como faz com o traco_app.
--
-- O indexador enxerga todas as empresas por políticas de RLS próprias (TO traco_indexador), somadas às de
-- isolamento por empresa, que continuam valendo para o traco_app. Cada documento indexado carrega o
-- empresa_id e a API filtra a busca por ele. A escrita fica limitada pelos GRANTs de coluna aos marcadores.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'traco_indexador') THEN
    CREATE ROLE traco_indexador LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Marcador do índice de textos numa coluna própria, para o indexador não precisar gravar em metadados.
ALTER TABLE public.documento ADD COLUMN texto_indexado text;
UPDATE public.documento
   SET texto_indexado = metadados ->> 'texto_indexado', metadados = metadados - 'texto_indexado'
 WHERE metadados ? 'texto_indexado';

GRANT USAGE ON SCHEMA public TO traco_indexador;

-- Fila de itens alterados (tabela de controle, alimentada pelos gatilhos).
GRANT SELECT, INSERT, DELETE ON TABLE public.item_busca_pendente TO traco_indexador;
CREATE POLICY indexador ON public.item_busca_pendente TO traco_indexador USING (true) WITH CHECK (true);

-- Só leitura.
DO $$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'item_planilha', 'insumo', 'documento_texto', 'campo_extraido', 'orcamento_item', 'orcamento_referencia'
  ] LOOP
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO traco_indexador', tabela);
    EXECUTE format('CREATE POLICY indexador_leitura ON public.%I FOR SELECT TO traco_indexador USING (true)', tabela);
  END LOOP;
END
$$;

-- Leitura e marcador (indexado_em). O UPDATE também cobre o SELECT ... FOR UPDATE do indexador.
DO $$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'obra', 'orcamento', 'controle_proposta', 'custo_centro_obra', 'centro_custo', 'centro_custo_descricao',
    'quantitativo_servico', 'custo_insumo_referencia', 'obra_indicador', 'armazem_graneleiro',
    'orcamento_planilha_item', 'planilha_linha'
  ] LOOP
    EXECUTE format('GRANT SELECT, UPDATE (indexado_em) ON TABLE public.%I TO traco_indexador', tabela);
    EXECUTE format('CREATE POLICY indexador_leitura ON public.%I FOR SELECT TO traco_indexador USING (true)', tabela);
    EXECUTE format(
      'CREATE POLICY indexador_marcador ON public.%I FOR UPDATE TO traco_indexador USING (true) WITH CHECK (true)', tabela
    );
  END LOOP;
END
$$;

GRANT SELECT, UPDATE (texto_indexado) ON TABLE public.documento TO traco_indexador;
CREATE POLICY indexador_leitura ON public.documento FOR SELECT TO traco_indexador USING (true);
CREATE POLICY indexador_marcador ON public.documento FOR UPDATE TO traco_indexador USING (true) WITH CHECK (true);

COMMIT;
