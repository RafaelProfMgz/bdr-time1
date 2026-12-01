-- Importação da tabela de preços pelo lote de planilha. O lote ganha os parâmetros da revisão (convenção decimal,
-- moeda, fornecedor e vigência do lote, categorias confirmadas) e cada linha as decisões do revisor (conferência de
-- zero ou valor ambíguo, insumo associado ou novo, fornecedor da linha, justificativa da substituição).
-- O preço histórico importado não vem de um documento: a origem passa a ser o documento OU o lote de importação.
-- O arquivo idêntico (mesmo sha256 na empresa) é guardado uma vez só: os lotes seguintes ficam com `arquivo` nulo.
BEGIN;

ALTER TABLE public.importacao_lote
  ADD COLUMN parametros jsonb DEFAULT '{}'::jsonb NOT NULL,
  ALTER COLUMN arquivo DROP NOT NULL;

CREATE INDEX ix_importacao_lote_empresa_sha256 ON public.importacao_lote USING btree (empresa_id, sha256);

ALTER TABLE public.importacao_linha
  ADD COLUMN decisoes jsonb DEFAULT '{}'::jsonb NOT NULL;

ALTER TABLE public.custo_insumo_referencia
  ALTER COLUMN documento_id DROP NOT NULL,
  ADD COLUMN importacao_lote_id uuid,
  ADD CONSTRAINT ck_custo_insumo_referencia_uma_origem CHECK (((documento_id IS NULL) <> (importacao_lote_id IS NULL))),
  ADD CONSTRAINT fk_custo_insumo_referencia_importacao_lote FOREIGN KEY (empresa_id, importacao_lote_id)
    REFERENCES public.importacao_lote(empresa_id, id);

CREATE UNIQUE INDEX uq_custo_insumo_referencia_importacao ON public.custo_insumo_referencia
  USING btree (importacao_lote_id, linha) WHERE (importacao_lote_id IS NOT NULL);

COMMIT;
