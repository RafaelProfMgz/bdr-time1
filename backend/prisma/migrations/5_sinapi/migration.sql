-- Base SINAPI (Caixa): insumos, composições e itens das composições, por UF, mês e regime. Dado público e igual
-- para todas as empresas: sem empresa_id e sem RLS. O papel de runtime só lê; quem grava é o comando de importação,
-- com o papel dono, numa transação que troca a referência inteira (reimportar o mesmo trio substitui a anterior).
-- Ausência de preço, custo ou coeficiente fica NULL, nunca zero.
BEGIN;

-- Texto de busca sem acento e em minúsculas, igual na coluna gerada e no parâmetro da consulta.
CREATE FUNCTION public.sinapi_normalizar(texto text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT lower(translate(texto,
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'))
$$;

CREATE TABLE public.sinapi_referencia (
    id bigint GENERATED ALWAYS AS IDENTITY,
    uf character(2) NOT NULL,
    mes date NOT NULL,
    regime character varying(20) NOT NULL,
    arquivo character varying(255) NOT NULL,
    sha256 character varying(64) NOT NULL,
    importado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pk_sinapi_referencia PRIMARY KEY (id),
    CONSTRAINT uq_sinapi_referencia_uf_mes_regime UNIQUE (uf, mes, regime),
    CONSTRAINT ck_sinapi_referencia_uf CHECK ((uf = ANY (ARRAY[
      'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
      'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'
    ]::bpchar[]))),
    CONSTRAINT ck_sinapi_referencia_mes CHECK ((mes = date_trunc('month', mes)::date)),
    CONSTRAINT ck_sinapi_referencia_regime CHECK (((regime)::text = ANY (ARRAY['desonerado'::text, 'nao_desonerado'::text]))),
    CONSTRAINT ck_sinapi_referencia_sha256 CHECK (((sha256)::text ~ '^[0-9a-f]{64}$'::text))
);

CREATE TABLE public.sinapi_insumo (
    referencia_id bigint NOT NULL,
    codigo character varying(20) NOT NULL,
    descricao text NOT NULL,
    descricao_busca text GENERATED ALWAYS AS (public.sinapi_normalizar(descricao)) STORED,
    unidade character varying(20),
    classificacao character varying(120),
    origem_preco character varying(10),
    preco numeric(18,4),
    linha integer NOT NULL,
    CONSTRAINT pk_sinapi_insumo PRIMARY KEY (referencia_id, codigo),
    CONSTRAINT ck_sinapi_insumo_codigo CHECK (((codigo)::text ~ '^[1-9][0-9]*$'::text)),
    CONSTRAINT ck_sinapi_insumo_linha CHECK ((linha > 0)),
    CONSTRAINT fk_sinapi_insumo_referencia FOREIGN KEY (referencia_id)
      REFERENCES public.sinapi_referencia(id) ON DELETE CASCADE
);

CREATE TABLE public.sinapi_composicao (
    referencia_id bigint NOT NULL,
    codigo character varying(20) NOT NULL,
    descricao text NOT NULL,
    descricao_busca text GENERATED ALWAYS AS (public.sinapi_normalizar(descricao)) STORED,
    unidade character varying(20),
    grupo character varying(255),
    situacao character varying(40),
    custo numeric(18,4),
    percentual_as numeric(12,6),
    linha integer NOT NULL,
    CONSTRAINT pk_sinapi_composicao PRIMARY KEY (referencia_id, codigo),
    CONSTRAINT ck_sinapi_composicao_codigo CHECK (((codigo)::text ~ '^[1-9][0-9]*$'::text)),
    CONSTRAINT ck_sinapi_composicao_linha CHECK ((linha > 0)),
    CONSTRAINT fk_sinapi_composicao_referencia FOREIGN KEY (referencia_id)
      REFERENCES public.sinapi_referencia(id) ON DELETE CASCADE
);

-- Cada item aponta para um insumo OU para uma composição filha da mesma referência.
CREATE TABLE public.sinapi_composicao_item (
    referencia_id bigint NOT NULL,
    composicao_codigo character varying(20) NOT NULL,
    ordem integer NOT NULL,
    insumo_codigo character varying(20),
    composicao_filha_codigo character varying(20),
    descricao text,
    unidade character varying(20),
    coeficiente numeric(20,10),
    linha integer NOT NULL,
    CONSTRAINT pk_sinapi_composicao_item PRIMARY KEY (referencia_id, composicao_codigo, ordem),
    CONSTRAINT ck_sinapi_composicao_item_um_alvo CHECK ((num_nonnulls(insumo_codigo, composicao_filha_codigo) = 1)),
    CONSTRAINT ck_sinapi_composicao_item_nao_ela_mesma CHECK (((composicao_filha_codigo IS NULL)
      OR ((composicao_filha_codigo)::text <> (composicao_codigo)::text))),
    CONSTRAINT ck_sinapi_composicao_item_ordem CHECK ((ordem > 0)),
    CONSTRAINT ck_sinapi_composicao_item_linha CHECK ((linha > 0)),
    CONSTRAINT fk_sinapi_composicao_item_composicao FOREIGN KEY (referencia_id, composicao_codigo)
      REFERENCES public.sinapi_composicao(referencia_id, codigo) ON DELETE CASCADE,
    CONSTRAINT fk_sinapi_composicao_item_insumo FOREIGN KEY (referencia_id, insumo_codigo)
      REFERENCES public.sinapi_insumo(referencia_id, codigo) ON DELETE CASCADE,
    CONSTRAINT fk_sinapi_composicao_item_composicao_filha FOREIGN KEY (referencia_id, composicao_filha_codigo)
      REFERENCES public.sinapi_composicao(referencia_id, codigo) ON DELETE CASCADE
);

CREATE INDEX ix_sinapi_composicao_item_insumo ON public.sinapi_composicao_item
  USING btree (referencia_id, insumo_codigo) WHERE (insumo_codigo IS NOT NULL);
CREATE INDEX ix_sinapi_composicao_item_composicao_filha ON public.sinapi_composicao_item
  USING btree (referencia_id, composicao_filha_codigo) WHERE (composicao_filha_codigo IS NOT NULL);

REVOKE ALL ON TABLE public.sinapi_referencia, public.sinapi_insumo, public.sinapi_composicao,
  public.sinapi_composicao_item FROM PUBLIC;
GRANT SELECT ON TABLE public.sinapi_referencia TO traco_app;
GRANT SELECT ON TABLE public.sinapi_insumo TO traco_app;
GRANT SELECT ON TABLE public.sinapi_composicao TO traco_app;
GRANT SELECT ON TABLE public.sinapi_composicao_item TO traco_app;

COMMIT;
