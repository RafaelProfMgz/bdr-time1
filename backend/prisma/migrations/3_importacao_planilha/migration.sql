-- Lotes de importação de planilha (CSV, XLSX, XLSM) revisados antes de entrar no cadastro. O lote guarda o arquivo
-- original, o hash, a leitura (aba, cabeçalho, separador) e o mapeamento das colunas; a chave de idempotência
-- (tipo + hash + leitura + mapeamento) é única por empresa, então reenviar o mesmo arquivo devolve o mesmo lote.
-- As linhas ficam aqui até a confirmação: nada aparece nas consultas do cadastro só por ter sido enviado.
BEGIN;

CREATE TABLE public.importacao_lote (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    tipo character varying(40) NOT NULL,
    estado character varying(20) DEFAULT 'em_revisao' NOT NULL,
    nome_arquivo character varying(255) NOT NULL,
    formato character varying(5) NOT NULL,
    arquivo bytea NOT NULL,
    sha256 character varying(64) NOT NULL,
    chave character varying(64) NOT NULL,
    aba character varying(31),
    linha_cabecalho integer NOT NULL,
    separador character varying(1),
    cabecalhos jsonb NOT NULL,
    mapeamento jsonb NOT NULL,
    alertas jsonb DEFAULT '[]'::jsonb NOT NULL,
    total_linhas integer NOT NULL,
    criados integer,
    atualizados integer,
    ignorados integer,
    excluidas integer,
    enviado_por uuid,
    confirmado_por uuid,
    confirmado_em timestamp with time zone,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pk_importacao_lote PRIMARY KEY (id),
    CONSTRAINT uq_importacao_lote_empresa_id_id UNIQUE (empresa_id, id),
    CONSTRAINT uq_importacao_lote_chave UNIQUE (empresa_id, tipo, chave),
    CONSTRAINT ck_importacao_lote_tipo CHECK (((tipo)::text ~ '^[a-z_]+$'::text)),
    CONSTRAINT ck_importacao_lote_estado CHECK (((estado)::text = ANY (ARRAY['em_revisao'::text, 'confirmado'::text]))),
    CONSTRAINT ck_importacao_lote_formato CHECK (((formato)::text = ANY (ARRAY['csv'::text, 'xlsx'::text, 'xlsm'::text]))),
    CONSTRAINT ck_importacao_lote_separador CHECK (((separador IS NULL) OR ((separador)::text = ANY (ARRAY[','::text, ';'::text])))),
    CONSTRAINT ck_importacao_lote_linha_cabecalho CHECK ((linha_cabecalho > 0)),
    CONSTRAINT ck_importacao_lote_total_linhas CHECK ((total_linhas >= 0)),
    CONSTRAINT ck_importacao_lote_confirmacao CHECK ((((estado)::text = 'confirmado'::text) = (confirmado_em IS NOT NULL))),
    CONSTRAINT fk_importacao_lote_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE,
    CONSTRAINT fk_importacao_lote_enviado_por_usuario FOREIGN KEY (enviado_por) REFERENCES public.usuario(id) ON DELETE SET NULL,
    CONSTRAINT fk_importacao_lote_confirmado_por_usuario FOREIGN KEY (confirmado_por) REFERENCES public.usuario(id) ON DELETE SET NULL
);

CREATE TABLE public.importacao_linha (
    empresa_id uuid NOT NULL,
    lote_id uuid NOT NULL,
    numero integer NOT NULL,
    celulas jsonb NOT NULL,
    edicoes jsonb DEFAULT '{}'::jsonb NOT NULL,
    excluida boolean DEFAULT false NOT NULL,
    acao character varying(20),
    alvo_id character varying(64),
    alvo_versao character varying(40),
    resultado character varying(20),
    entidade_id character varying(64),
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pk_importacao_linha PRIMARY KEY (lote_id, numero),
    CONSTRAINT ck_importacao_linha_numero CHECK ((numero > 0)),
    CONSTRAINT ck_importacao_linha_resultado CHECK (((resultado IS NULL)
      OR ((resultado)::text = ANY (ARRAY['criado'::text, 'atualizado'::text, 'ignorado'::text, 'excluida'::text])))),
    CONSTRAINT fk_importacao_linha_lote_mesma_empresa FOREIGN KEY (empresa_id, lote_id)
      REFERENCES public.importacao_lote(empresa_id, id) ON DELETE CASCADE
);

CREATE INDEX ix_importacao_linha_empresa_id ON public.importacao_linha USING btree (empresa_id);

ALTER TABLE public.importacao_lote ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.importacao_linha ENABLE ROW LEVEL SECURITY;

CREATE POLICY isolamento_empresa ON public.importacao_lote
  USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));
CREATE POLICY isolamento_empresa ON public.importacao_linha
  USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

GRANT SELECT, INSERT, UPDATE ON TABLE public.importacao_lote TO traco_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.importacao_linha TO traco_app;

COMMIT;
