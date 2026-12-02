-- Migração de base: reproduz o schema inteiro do head do Alembic (revisão 0018).
-- Bancos que já estão no head do Alembic NÃO executam este arquivo: veja prisma/README.md
-- (prisma migrate resolve --applied 0_base).

-- Papel do app em runtime: sem superuser, sem BYPASSRLS e sem ser dono das tabelas, para o RLS valer.
-- A senha não fica no Git: o serviço migrate do Compose a define com ALTER ROLE depois do deploy.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'traco_app') THEN
    CREATE ROLE traco_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Vale só até o fim desta migração (a transação implícita do script).
SELECT pg_catalog.set_config('search_path', '', true);
SET LOCAL check_function_bodies = false;

--
-- Name: status_documento; Type: TYPE; Schema: public
--

CREATE TYPE public.status_documento AS ENUM (
    'na_fila',
    'processando',
    'concluido',
    'erro',
    'superado'
);

--
-- Name: app_empresa_id(); Type: FUNCTION; Schema: public
--

CREATE FUNCTION public.app_empresa_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('app.empresa_id', true), '')::uuid $$;

--
-- Name: app_firebase_uid(); Type: FUNCTION; Schema: public
--

CREATE FUNCTION public.app_firebase_uid() RETURNS text
    LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('app.firebase_uid', true), '') $$;

--
-- Name: app_usuario_id(); Type: FUNCTION; Schema: public
--

CREATE FUNCTION public.app_usuario_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('app.usuario_id', true), '')::uuid $$;

--
-- Name: enfileirar_item_busca(); Type: FUNCTION; Schema: public
--

CREATE FUNCTION public.enfileirar_item_busca() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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
        $$;

--
-- Name: enfileirar_itens_documento_busca(); Type: FUNCTION; Schema: public
--

CREATE FUNCTION public.enfileirar_itens_documento_busca() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
        BEGIN
            INSERT INTO public.item_busca_pendente (item_id)
            SELECT id FROM public.item_planilha
            WHERE documento_id = NEW.id AND status IN ('aprovado', 'corrigido');
            RETURN NULL;
        END;
        $$;

--
-- Name: enfileirar_itens_insumo_busca(); Type: FUNCTION; Schema: public
--

CREATE FUNCTION public.enfileirar_itens_insumo_busca() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
        BEGIN
            INSERT INTO public.item_busca_pendente (item_id)
            SELECT id FROM public.item_planilha
            WHERE insumo_id = NEW.id AND status IN ('aprovado', 'corrigido');
            RETURN NULL;
        END;
        $$;

--
-- Name: armazem_graneleiro; Type: TABLE; Schema: public
--

CREATE TABLE public.armazem_graneleiro (
    id bigint NOT NULL,
    obra_id integer,
    obra_referencia character varying(255) NOT NULL,
    ano smallint,
    parede character varying(40),
    vao numeric(18,4),
    comprimento numeric(18,4),
    projeto character varying(80),
    tipo character varying(80),
    produto character varying(120),
    area numeric(18,4),
    capacidade numeric(18,4),
    tipo_estaca character varying(80),
    peso_aco_total numeric(18,4),
    taxa_aco_m2 numeric(18,4),
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_armazem_graneleiro_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_armazem_graneleiro_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: armazem_graneleiro_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.armazem_graneleiro ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.armazem_graneleiro_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: campo_extraido; Type: TABLE; Schema: public
--

CREATE TABLE public.campo_extraido (
    id bigint NOT NULL,
    empresa_id uuid NOT NULL,
    obra_id integer NOT NULL,
    documento_id integer NOT NULL,
    campo character varying(80) NOT NULL,
    valor text,
    unidade character varying(20),
    pagina integer,
    trecho text,
    confianca numeric(4,3),
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_por uuid,
    revisado_em timestamp with time zone,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_campo_extraido_confianca_0_a_1 CHECK (((confianca IS NULL) OR ((confianca >= (0)::numeric) AND (confianca <= (1)::numeric)))),
    CONSTRAINT ck_campo_extraido_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: campo_extraido_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.campo_extraido ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.campo_extraido_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: cargo; Type: TABLE; Schema: public
--

CREATE TABLE public.cargo (
    empresa_id uuid NOT NULL,
    nome character varying(120) NOT NULL,
    descricao character varying(255),
    custo_hora numeric(12,2),
    ativo boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_cargo_custo_hora_positivo CHECK (((custo_hora IS NULL) OR (custo_hora >= (0)::numeric)))
);

--
-- Name: centro_custo; Type: TABLE; Schema: public
--

CREATE TABLE public.centro_custo (
    id bigint NOT NULL,
    codigo character varying(20) NOT NULL,
    nome character varying(255),
    familia_codigo character varying(20),
    familia_nome character varying(255),
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_centro_custo_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_centro_custo_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: centro_custo_descricao; Type: TABLE; Schema: public
--

CREATE TABLE public.centro_custo_descricao (
    id bigint NOT NULL,
    descricao text NOT NULL,
    descricao_normalizada text NOT NULL,
    centro_custo_codigo character varying(20),
    especificacao character varying(255),
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_centro_custo_descricao_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_centro_custo_descricao_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: centro_custo_descricao_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.centro_custo_descricao ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.centro_custo_descricao_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: centro_custo_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.centro_custo ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.centro_custo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: cliente; Type: TABLE; Schema: public
--

CREATE TABLE public.cliente (
    empresa_id uuid NOT NULL,
    nome character varying(200) NOT NULL,
    tipo_pessoa character varying(10) DEFAULT 'juridica'::character varying NOT NULL,
    documento character varying(14),
    email character varying(320),
    telefone character varying(30),
    cidade character varying(120),
    uf character varying(2),
    observacao text,
    ativo boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_cliente_documento_digitos CHECK (((documento IS NULL) OR ((documento)::text ~ '^[0-9]{11}([0-9]{3})?$'::text))),
    CONSTRAINT ck_cliente_tipo_pessoa_valido CHECK ((tipo_pessoa IN ('fisica', 'juridica')))
);

--
-- Name: controle_proposta; Type: TABLE; Schema: public
--

CREATE TABLE public.controle_proposta (
    id bigint NOT NULL,
    obra_id integer,
    ano smallint,
    numero character varying(20),
    codificacao character varying(255),
    cliente character varying(255),
    descricao text,
    municipio character varying(120),
    uf character varying(2),
    captacao character varying(80),
    solicitacao date,
    inicio date,
    meta date,
    entrega date,
    data_fechamento date,
    status_orcamento character varying(40),
    status_elaboracao character varying(40),
    percentual_orcado numeric(7,2),
    revisao character varying(20),
    categoria character varying(80),
    segmento character varying(80),
    tipo character varying(80),
    porte character varying(40),
    obra_codigo character varying(30),
    obra_nome character varying(255),
    prazo_contratado character varying(60),
    custo_direto numeric(18,2),
    percentual_impostos numeric(12,6),
    impostos numeric(18,2),
    percentual_margem numeric(12,6),
    margem numeric(18,2),
    ir_csll numeric(18,2),
    percentual_margem_liquida numeric(12,6),
    margem_liquida numeric(18,2),
    venda numeric(18,2),
    venda_civil numeric(18,2),
    aco_civil_kg numeric(18,4),
    aco_ca_kg numeric(18,4),
    concreto_m3 numeric(18,4),
    pre_moldado_m3 numeric(18,4),
    telha numeric(18,4),
    isopainel_m2 numeric(18,4),
    area_m2 numeric(18,4),
    orcamentista character varying(120),
    responsavel_execucao character varying(120),
    analista_projeto character varying(120),
    observacao text,
    extras jsonb,
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_controle_proposta_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_controle_proposta_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: controle_proposta_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.controle_proposta ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.controle_proposta_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: custo_centro_obra; Type: TABLE; Schema: public
--

CREATE TABLE public.custo_centro_obra (
    id bigint NOT NULL,
    obra_id integer,
    obra_referencia character varying(255) NOT NULL,
    ano smallint,
    familia_codigo character varying(20),
    familia character varying(255),
    centro_custo_codigo character varying(20),
    centro_custo_descricao character varying(255),
    centro_custo_original_codigo character varying(20),
    centro_custo_original_descricao character varying(255),
    orcado numeric(18,2),
    realizado numeric(18,2),
    comprometido numeric(18,2),
    classe_custo character varying(120),
    tipo_obra character varying(120),
    caracteristica character varying(120),
    status_obra character varying(40),
    area_construida_m2 numeric(18,4),
    capacidade_armazenagem numeric(18,4),
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_custo_centro_obra_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_custo_centro_obra_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: custo_centro_obra_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.custo_centro_obra ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.custo_centro_obra_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: custo_insumo_referencia; Type: TABLE; Schema: public
--

CREATE TABLE public.custo_insumo_referencia (
    id bigint NOT NULL,
    categoria character varying(20) NOT NULL,
    centro_custo_codigo character varying(20),
    descricao text NOT NULL,
    descricao_normalizada text NOT NULL,
    unidade character varying(20),
    preco_unitario numeric(18,4),
    quantidade numeric(18,4),
    custo_orcado numeric(18,2),
    tipo character varying(80),
    referencia character varying(255),
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_custo_insumo_referencia_categoria_valida CHECK ((categoria IN ('material', 'mao_de_obra', 'equipamento', 'verba', 'eletromecanica'))),
    CONSTRAINT ck_custo_insumo_referencia_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_custo_insumo_referencia_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: custo_insumo_referencia_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.custo_insumo_referencia ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.custo_insumo_referencia_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: deposito; Type: TABLE; Schema: public
--

CREATE TABLE public.deposito (
    empresa_id uuid NOT NULL,
    obra_id integer,
    nome character varying(120) NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: documento; Type: TABLE; Schema: public
--

CREATE TABLE public.documento (
    id integer NOT NULL,
    obra_id integer,
    nome_arquivo character varying(255) NOT NULL,
    disciplina character varying(80),
    revisao character varying(20),
    data_documento date,
    s3_key character varying(512) NOT NULL,
    sha256 character varying(64) NOT NULL,
    status public.status_documento NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    empresa_id uuid NOT NULL,
    caminho_relativo text,
    extensao character varying(10),
    tamanho_bytes bigint,
    paginas integer,
    metadados jsonb,
    CONSTRAINT ck_documento_tamanho_positivo CHECK (((tamanho_bytes IS NULL) OR (tamanho_bytes >= 0)))
);

--
-- Name: documento_id_seq; Type: SEQUENCE; Schema: public
--

CREATE SEQUENCE public.documento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: documento_id_seq; Type: SEQUENCE OWNED BY; Schema: public
--

ALTER SEQUENCE public.documento_id_seq OWNED BY public.documento.id;

--
-- Name: documento_texto; Type: TABLE; Schema: public
--

CREATE TABLE public.documento_texto (
    id bigint NOT NULL,
    empresa_id uuid NOT NULL,
    obra_id integer NOT NULL,
    documento_id integer NOT NULL,
    parte integer NOT NULL,
    pagina integer,
    metodo character varying(20) NOT NULL,
    texto text NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_documento_texto_ck_documento_texto_parte_positiva CHECK ((parte > 0))
);

--
-- Name: documento_texto_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.documento_texto ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.documento_texto_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: documento_vinculo; Type: TABLE; Schema: public
--

CREATE TABLE public.documento_vinculo (
    id bigint NOT NULL,
    documento_id integer NOT NULL,
    obra_id integer,
    fornecedor_id uuid,
    orcamento_id uuid,
    controle_proposta_id bigint,
    armazem_graneleiro_id bigint,
    criado_por uuid,
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_documento_vinculo_uma_entidade CHECK ((num_nonnulls(obra_id, fornecedor_id, orcamento_id, controle_proposta_id, armazem_graneleiro_id) = 1))
);

--
-- Name: documento_vinculo_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.documento_vinculo ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.documento_vinculo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: empresa; Type: TABLE; Schema: public
--

CREATE TABLE public.empresa (
    nome character varying(200) NOT NULL,
    cnpj character varying(14),
    plano_id uuid NOT NULL,
    ativa boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    cep character varying(8),
    logradouro character varying(200),
    numero character varying(20),
    complemento character varying(100),
    bairro character varying(120),
    cidade character varying(120),
    uf character varying(2),
    termos_versao character varying(20),
    termos_aceitos_em timestamp with time zone,
    termos_aceitos_por uuid
);

--
-- Name: estoque_movimento; Type: TABLE; Schema: public
--

CREATE TABLE public.estoque_movimento (
    id bigint NOT NULL,
    empresa_id uuid NOT NULL,
    deposito_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    tipo character varying(10) NOT NULL,
    quantidade numeric(16,4) NOT NULL,
    custo_unitario numeric(16,4),
    fornecedor_id uuid,
    obra_id integer,
    usuario_id uuid,
    observacao text,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_estoque_movimento_sinal_coerente CHECK (((((tipo)::text = 'entrada'::text) AND (quantidade > (0)::numeric)) OR (((tipo)::text = 'saida'::text) AND (quantidade < (0)::numeric)) OR (((tipo)::text = 'ajuste'::text) AND (quantidade <> (0)::numeric)))),
    CONSTRAINT ck_estoque_movimento_tipo_valido CHECK ((tipo IN ('entrada', 'saida', 'ajuste')))
);

--
-- Name: estoque_movimento_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.estoque_movimento ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.estoque_movimento_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: estoque_saldo; Type: TABLE; Schema: public
--

CREATE TABLE public.estoque_saldo (
    deposito_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    empresa_id uuid NOT NULL,
    quantidade numeric(16,4) DEFAULT 0 NOT NULL,
    estoque_minimo numeric(16,4),
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_estoque_saldo_minimo_positivo CHECK (((estoque_minimo IS NULL) OR (estoque_minimo >= (0)::numeric))),
    CONSTRAINT ck_estoque_saldo_saldo_nao_negativo CHECK ((quantidade >= (0)::numeric))
);

--
-- Name: fornecedor; Type: TABLE; Schema: public
--

CREATE TABLE public.fornecedor (
    empresa_id uuid NOT NULL,
    razao_social character varying(200) NOT NULL,
    nome_fantasia character varying(200),
    cnpj character varying(14),
    contato character varying(120),
    email character varying(320),
    telefone character varying(30),
    cidade character varying(120),
    uf character varying(2),
    ativo boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_fornecedor_cnpj_digitos CHECK (((cnpj IS NULL) OR ((cnpj)::text ~ '^[0-9]{14}$'::text)))
);

--
-- Name: funcionario; Type: TABLE; Schema: public
--

CREATE TABLE public.funcionario (
    empresa_id uuid NOT NULL,
    cargo_id uuid NOT NULL,
    usuario_id uuid,
    nome character varying(200) NOT NULL,
    cpf character varying(11),
    matricula character varying(30),
    tipo_vinculo character varying(15) DEFAULT 'clt'::character varying NOT NULL,
    data_admissao date,
    data_desligamento date,
    custo_hora numeric(12,2),
    ativo boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_funcionario_cpf_digitos CHECK (((cpf IS NULL) OR ((cpf)::text ~ '^[0-9]{11}$'::text))),
    CONSTRAINT ck_funcionario_custo_hora_positivo CHECK (((custo_hora IS NULL) OR (custo_hora >= (0)::numeric))),
    CONSTRAINT ck_funcionario_datas_coerentes CHECK (((data_desligamento IS NULL) OR (data_desligamento >= data_admissao))),
    CONSTRAINT ck_funcionario_tipo_vinculo_valido CHECK ((tipo_vinculo IN ('clt', 'pj', 'terceirizado')))
);

--
-- Name: grupo; Type: TABLE; Schema: public
--

CREATE TABLE public.grupo (
    empresa_id uuid,
    codigo character varying(40) NOT NULL,
    nome character varying(80) NOT NULL,
    descricao character varying(255),
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: grupo_permissao; Type: TABLE; Schema: public
--

CREATE TABLE public.grupo_permissao (
    grupo_id uuid NOT NULL,
    permissao_id uuid NOT NULL
);

--
-- Name: insumo; Type: TABLE; Schema: public
--

CREATE TABLE public.insumo (
    empresa_id uuid NOT NULL,
    codigo character varying(40),
    descricao character varying(255) NOT NULL,
    unidade character varying(20) NOT NULL,
    categoria character varying(15) DEFAULT 'material'::character varying NOT NULL,
    custo_referencia numeric(16,4),
    ativo boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_insumo_categoria_valida CHECK ((categoria IN ('material', 'equipamento', 'servico'))),
    CONSTRAINT ck_insumo_custo_positivo CHECK (((custo_referencia IS NULL) OR (custo_referencia >= (0)::numeric)))
);

--
-- Name: insumo_fornecedor; Type: TABLE; Schema: public
--

CREATE TABLE public.insumo_fornecedor (
    empresa_id uuid NOT NULL,
    insumo_id uuid NOT NULL,
    fornecedor_id uuid NOT NULL,
    codigo_no_fornecedor character varying(60),
    preco numeric(16,4) NOT NULL,
    vigente_desde date DEFAULT CURRENT_DATE NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_insumo_fornecedor_preco_positivo CHECK ((preco >= (0)::numeric))
);

--
-- Name: item_busca_pendente; Type: TABLE; Schema: public
--

CREATE TABLE public.item_busca_pendente (
    id bigint NOT NULL,
    item_id bigint NOT NULL
);

--
-- Name: item_busca_pendente_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.item_busca_pendente ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.item_busca_pendente_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: item_planilha; Type: TABLE; Schema: public
--

CREATE TABLE public.item_planilha (
    id bigint NOT NULL,
    empresa_id uuid NOT NULL,
    obra_id integer NOT NULL,
    documento_id integer NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    descricao text NOT NULL,
    descricao_normalizada text,
    unidade character varying(20),
    quantidade numeric(16,4),
    coeficiente numeric(16,6),
    custo_unitario numeric(16,4),
    custo_total numeric(16,2),
    insumo_id uuid,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_por uuid,
    revisado_em timestamp with time zone,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    codigo character varying(40),
    CONSTRAINT ck_item_planilha_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_item_planilha_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: item_planilha_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.item_planilha ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.item_planilha_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: log_acesso; Type: TABLE; Schema: public
--

CREATE TABLE public.log_acesso (
    id bigint NOT NULL,
    usuario_id uuid,
    empresa_id uuid,
    firebase_uid character varying(128) NOT NULL,
    evento character varying(30) NOT NULL,
    metodo character varying(30),
    auth_time timestamp with time zone,
    motivo character varying(255),
    ip inet,
    user_agent character varying(512),
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_log_acesso_evento_valido CHECK ((evento IN ('login', 'troca_empresa', 'acesso_negado'))),
    CONSTRAINT ck_log_acesso_login_tem_auth_time CHECK ((((evento)::text <> 'login'::text) OR (auth_time IS NOT NULL))),
    CONSTRAINT ck_log_acesso_metodo_valido CHECK (((metodo IS NULL) OR (metodo IN ('password', 'google.com', 'microsoft.com'))))
);

--
-- Name: log_acesso_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.log_acesso ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.log_acesso_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: log_auditoria; Type: TABLE; Schema: public
--

CREATE TABLE public.log_auditoria (
    id bigint NOT NULL,
    empresa_id uuid,
    usuario_id uuid,
    acao character varying(30) NOT NULL,
    entidade character varying(60) NOT NULL,
    entidade_id character varying(64) NOT NULL,
    dados_antes jsonb,
    dados_depois jsonb,
    ip inet,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_log_auditoria_acao_valida CHECK ((acao IN ('criar', 'alterar', 'excluir')))
);

--
-- Name: log_auditoria_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.log_auditoria ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.log_auditoria_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: membro; Type: TABLE; Schema: public
--

CREATE TABLE public.membro (
    empresa_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    grupo_id uuid NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: obra; Type: TABLE; Schema: public
--

CREATE TABLE public.obra (
    id integer NOT NULL,
    nome character varying(200) NOT NULL,
    tipologia character varying(80) NOT NULL,
    cidade character varying(120),
    uf character varying(2),
    ano integer,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    empresa_id uuid NOT NULL,
    cliente_id uuid,
    area_m2 numeric(14,2),
    status character varying(20) DEFAULT 'concluida'::character varying NOT NULL,
    inicio date,
    fim date,
    codigo character varying(30),
    indexado_em timestamp with time zone,
    CONSTRAINT ck_obra_ck_obra_area_positiva CHECK (((area_m2 IS NULL) OR (area_m2 > (0)::numeric))),
    CONSTRAINT ck_obra_ck_obra_datas_coerentes CHECK (((fim IS NULL) OR (inicio IS NULL) OR (fim >= inicio))),
    CONSTRAINT ck_obra_ck_obra_status_valido CHECK ((status IN ('planejada', 'em_andamento', 'concluida')))
);

--
-- Name: obra_funcionario; Type: TABLE; Schema: public
--

CREATE TABLE public.obra_funcionario (
    empresa_id uuid NOT NULL,
    obra_id integer NOT NULL,
    funcionario_id uuid NOT NULL,
    inicio date NOT NULL,
    fim date,
    horas_previstas numeric(10,2),
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_obra_funcionario_datas_coerentes CHECK (((fim IS NULL) OR (fim >= inicio))),
    CONSTRAINT ck_obra_funcionario_horas_positivas CHECK (((horas_previstas IS NULL) OR (horas_previstas >= (0)::numeric)))
);

--
-- Name: obra_id_seq; Type: SEQUENCE; Schema: public
--

CREATE SEQUENCE public.obra_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: obra_id_seq; Type: SEQUENCE OWNED BY; Schema: public
--

ALTER SEQUENCE public.obra_id_seq OWNED BY public.obra.id;

--
-- Name: obra_indicador; Type: TABLE; Schema: public
--

CREATE TABLE public.obra_indicador (
    id bigint NOT NULL,
    obra_id integer,
    obra_referencia character varying(255) NOT NULL,
    fonte character varying(60) NOT NULL,
    coluna smallint NOT NULL,
    grupo character varying(120),
    indicador character varying(255) NOT NULL,
    chave character varying(120) NOT NULL,
    valor numeric(24,6),
    valor_texto text,
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_obra_indicador_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_obra_indicador_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: obra_indicador_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.obra_indicador ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.obra_indicador_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: orcamento; Type: TABLE; Schema: public
--

CREATE TABLE public.orcamento (
    empresa_id uuid NOT NULL,
    codigo character varying(30) NOT NULL,
    titulo character varying(200) NOT NULL,
    cliente_id uuid,
    obra_id integer,
    pedido_texto text,
    pedido_md text,
    status character varying(15) DEFAULT 'rascunho'::character varying NOT NULL,
    validade date,
    bdi_percentual numeric(6,2),
    total numeric(16,2),
    observacao text,
    criado_por uuid,
    validado_por uuid,
    validado_em timestamp with time zone,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_orcamento_bdi_positivo CHECK (((bdi_percentual IS NULL) OR (bdi_percentual >= (0)::numeric))),
    CONSTRAINT ck_orcamento_status_valido CHECK ((status IN ('rascunho', 'validado', 'enviado', 'aprovado', 'recusado'))),
    CONSTRAINT ck_orcamento_total_positivo CHECK (((total IS NULL) OR (total >= (0)::numeric))),
    CONSTRAINT ck_orcamento_validado_por_pessoa CHECK (((status NOT IN ('validado', 'enviado', 'aprovado', 'recusado')) OR (validado_por IS NOT NULL)))
);

--
-- Name: orcamento_item; Type: TABLE; Schema: public
--

CREATE TABLE public.orcamento_item (
    empresa_id uuid NOT NULL,
    orcamento_id uuid NOT NULL,
    ordem integer NOT NULL,
    tipo character varying(15) DEFAULT 'insumo'::character varying NOT NULL,
    insumo_id uuid,
    cargo_id uuid,
    descricao character varying(255) NOT NULL,
    unidade character varying(20) NOT NULL,
    quantidade numeric(16,4) NOT NULL,
    custo_unitario numeric(16,4),
    estatistica character varying(10) DEFAULT 'mediana'::character varying NOT NULL,
    n_obras integer,
    justificativa_ajuste text,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    estatistica_custo character varying(10),
    ajustado boolean DEFAULT false NOT NULL,
    CONSTRAINT ck_orcamento_item_custo_positivo CHECK (((custo_unitario IS NULL) OR (custo_unitario >= (0)::numeric))),
    CONSTRAINT ck_orcamento_item_estatistica_custo_valida CHECK (((estatistica_custo IS NULL) OR (estatistica_custo IN ('media', 'mediana', 'moda', 'manual')))),
    CONSTRAINT ck_orcamento_item_estatistica_valida CHECK ((estatistica IN ('media', 'mediana', 'moda', 'manual'))),
    CONSTRAINT ck_orcamento_item_quantidade_positiva CHECK ((quantidade >= (0)::numeric)),
    CONSTRAINT ck_orcamento_item_tipo_valido CHECK ((tipo IN ('insumo', 'mao_de_obra', 'outro')))
);

--
-- Name: orcamento_item_origem; Type: TABLE; Schema: public
--

CREATE TABLE public.orcamento_item_origem (
    orcamento_item_id uuid NOT NULL,
    item_planilha_id bigint NOT NULL,
    empresa_id uuid NOT NULL
);

--
-- Name: orcamento_planilha_item; Type: TABLE; Schema: public
--

CREATE TABLE public.orcamento_planilha_item (
    id bigint NOT NULL,
    obra_id integer,
    fonte character varying(20) NOT NULL,
    nivel character varying(10),
    item character varying(40),
    codigo_gc character varying(20),
    descricao text NOT NULL,
    descricao_normalizada text NOT NULL,
    unidade character varying(20),
    quantidade numeric(18,4),
    custo_unitario numeric(18,4),
    custo_total numeric(18,2),
    material numeric(18,2),
    mao_de_obra numeric(18,2),
    equipamento numeric(18,2),
    verbas numeric(18,2),
    eletromecanica numeric(18,2),
    risco numeric(18,2),
    fd numeric(18,2),
    margem numeric(12,6),
    venda_unitaria numeric(18,4),
    venda_total numeric(18,2),
    memorial_parametro character varying(255),
    memorial_unidade character varying(20),
    memorial_valor numeric(24,6),
    memorial_texto text,
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    indexado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    CONSTRAINT ck_orcamento_planilha_item_fonte_valida CHECK ((fonte IN ('orcamento', 'mc_total', 'custo_sienge'))),
    CONSTRAINT ck_orcamento_planilha_item_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_orcamento_planilha_item_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: orcamento_planilha_item_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.orcamento_planilha_item ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.orcamento_planilha_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: orcamento_referencia; Type: TABLE; Schema: public
--

CREATE TABLE public.orcamento_referencia (
    orcamento_id uuid NOT NULL,
    obra_id integer NOT NULL,
    empresa_id uuid NOT NULL,
    similaridade numeric(5,4),
    CONSTRAINT ck_orcamento_referencia_similaridade_0_a_1 CHECK (((similaridade IS NULL) OR ((similaridade >= (0)::numeric) AND (similaridade <= (1)::numeric))))
);

--
-- Name: permissao; Type: TABLE; Schema: public
--

CREATE TABLE public.permissao (
    codigo character varying(80) NOT NULL,
    descricao character varying(255),
    id uuid DEFAULT gen_random_uuid() NOT NULL
);

--
-- Name: planilha_linha; Type: TABLE; Schema: public
--

CREATE TABLE public.planilha_linha (
    id bigint NOT NULL,
    empresa_id uuid NOT NULL,
    obra_id integer,
    documento_id integer NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    valores jsonb NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_planilha_linha_ck_planilha_linha_linha_positiva CHECK ((linha > 0))
);

--
-- Name: planilha_linha_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.planilha_linha ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.planilha_linha_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: plano; Type: TABLE; Schema: public
--

CREATE TABLE public.plano (
    codigo character varying(40) NOT NULL,
    nome character varying(80) NOT NULL,
    max_usuarios integer,
    max_buscas_mes integer,
    ativo boolean DEFAULT true NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: proposta_obra; Type: TABLE; Schema: public
--

CREATE TABLE public.proposta_obra (
    id bigint NOT NULL,
    empresa_id uuid NOT NULL,
    obra_id integer NOT NULL,
    documento_id integer NOT NULL,
    numero character varying(30),
    revisao character varying(20),
    fase character varying(40),
    titulo character varying(255),
    local character varying(255),
    objeto text,
    resumo text,
    validade date,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_por uuid,
    revisado_em timestamp with time zone,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_proposta_obra_ck_proposta_obra_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: proposta_obra_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.proposta_obra ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.proposta_obra_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: quantitativo_servico; Type: TABLE; Schema: public
--

CREATE TABLE public.quantitativo_servico (
    id bigint NOT NULL,
    obra_id integer,
    unidade_construtiva character varying(255),
    etapa character varying(255),
    subetapa character varying(255),
    projeto character varying(255),
    nivel character varying(40),
    item character varying(40),
    descricao text NOT NULL,
    descricao_normalizada text NOT NULL,
    codigo_gc character varying(20),
    unidade character varying(20),
    quantidade_orcada numeric(18,4),
    preco_unitario_orcado numeric(18,4),
    valor_orcado numeric(18,2),
    quantidade_projeto numeric(18,4),
    valor_projeto numeric(18,2),
    desvio_quantidade numeric(18,4),
    desvio_valor numeric(18,2),
    tipo_desvio character varying(80),
    observacao text,
    empresa_id uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    aba character varying(120) NOT NULL,
    linha integer NOT NULL,
    status character varying(15) DEFAULT 'pendente'::character varying NOT NULL,
    revisado_em timestamp with time zone,
    documento_id integer NOT NULL,
    revisado_por uuid,
    indexado_em timestamp with time zone,
    CONSTRAINT ck_quantitativo_servico_linha_positiva CHECK ((linha > 0)),
    CONSTRAINT ck_quantitativo_servico_status_valido CHECK ((status IN ('pendente', 'aprovado', 'corrigido', 'rejeitado')))
);

--
-- Name: quantitativo_servico_id_seq; Type: SEQUENCE; Schema: public
--

ALTER TABLE public.quantitativo_servico ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.quantitativo_servico_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: usuario; Type: TABLE; Schema: public
--

CREATE TABLE public.usuario (
    firebase_uid character varying(128) NOT NULL,
    email character varying(320) NOT NULL,
    nome character varying(200),
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: documento id; Type: DEFAULT; Schema: public
--

ALTER TABLE ONLY public.documento ALTER COLUMN id SET DEFAULT nextval('public.documento_id_seq'::regclass);

--
-- Name: obra id; Type: DEFAULT; Schema: public
--

ALTER TABLE ONLY public.obra ALTER COLUMN id SET DEFAULT nextval('public.obra_id_seq'::regclass);

--
-- Name: armazem_graneleiro pk_armazem_graneleiro; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.armazem_graneleiro
    ADD CONSTRAINT pk_armazem_graneleiro PRIMARY KEY (id);

--
-- Name: campo_extraido pk_campo_extraido; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.campo_extraido
    ADD CONSTRAINT pk_campo_extraido PRIMARY KEY (id);

--
-- Name: cargo pk_cargo; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.cargo
    ADD CONSTRAINT pk_cargo PRIMARY KEY (id);

--
-- Name: centro_custo pk_centro_custo; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo
    ADD CONSTRAINT pk_centro_custo PRIMARY KEY (id);

--
-- Name: centro_custo_descricao pk_centro_custo_descricao; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo_descricao
    ADD CONSTRAINT pk_centro_custo_descricao PRIMARY KEY (id);

--
-- Name: cliente pk_cliente; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.cliente
    ADD CONSTRAINT pk_cliente PRIMARY KEY (id);

--
-- Name: controle_proposta pk_controle_proposta; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.controle_proposta
    ADD CONSTRAINT pk_controle_proposta PRIMARY KEY (id);

--
-- Name: custo_centro_obra pk_custo_centro_obra; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_centro_obra
    ADD CONSTRAINT pk_custo_centro_obra PRIMARY KEY (id);

--
-- Name: custo_insumo_referencia pk_custo_insumo_referencia; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_insumo_referencia
    ADD CONSTRAINT pk_custo_insumo_referencia PRIMARY KEY (id);

--
-- Name: deposito pk_deposito; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.deposito
    ADD CONSTRAINT pk_deposito PRIMARY KEY (id);

--
-- Name: documento pk_documento; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT pk_documento PRIMARY KEY (id);

--
-- Name: documento_texto pk_documento_texto; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_texto
    ADD CONSTRAINT pk_documento_texto PRIMARY KEY (id);

--
-- Name: documento_vinculo pk_documento_vinculo; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT pk_documento_vinculo PRIMARY KEY (id);

--
-- Name: empresa pk_empresa; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT pk_empresa PRIMARY KEY (id);

--
-- Name: estoque_movimento pk_estoque_movimento; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT pk_estoque_movimento PRIMARY KEY (id);

--
-- Name: estoque_saldo pk_estoque_saldo; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_saldo
    ADD CONSTRAINT pk_estoque_saldo PRIMARY KEY (deposito_id, insumo_id);

--
-- Name: fornecedor pk_fornecedor; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.fornecedor
    ADD CONSTRAINT pk_fornecedor PRIMARY KEY (id);

--
-- Name: funcionario pk_funcionario; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.funcionario
    ADD CONSTRAINT pk_funcionario PRIMARY KEY (id);

--
-- Name: grupo pk_grupo; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.grupo
    ADD CONSTRAINT pk_grupo PRIMARY KEY (id);

--
-- Name: grupo_permissao pk_grupo_permissao; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.grupo_permissao
    ADD CONSTRAINT pk_grupo_permissao PRIMARY KEY (grupo_id, permissao_id);

--
-- Name: insumo pk_insumo; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo
    ADD CONSTRAINT pk_insumo PRIMARY KEY (id);

--
-- Name: insumo_fornecedor pk_insumo_fornecedor; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo_fornecedor
    ADD CONSTRAINT pk_insumo_fornecedor PRIMARY KEY (id);

--
-- Name: item_busca_pendente pk_item_busca_pendente; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_busca_pendente
    ADD CONSTRAINT pk_item_busca_pendente PRIMARY KEY (id);

--
-- Name: item_planilha pk_item_planilha; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT pk_item_planilha PRIMARY KEY (id);

--
-- Name: log_acesso pk_log_acesso; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.log_acesso
    ADD CONSTRAINT pk_log_acesso PRIMARY KEY (id);

--
-- Name: log_auditoria pk_log_auditoria; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.log_auditoria
    ADD CONSTRAINT pk_log_auditoria PRIMARY KEY (id);

--
-- Name: membro pk_membro; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.membro
    ADD CONSTRAINT pk_membro PRIMARY KEY (id);

--
-- Name: obra pk_obra; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra
    ADD CONSTRAINT pk_obra PRIMARY KEY (id);

--
-- Name: obra_funcionario pk_obra_funcionario; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_funcionario
    ADD CONSTRAINT pk_obra_funcionario PRIMARY KEY (id);

--
-- Name: obra_indicador pk_obra_indicador; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_indicador
    ADD CONSTRAINT pk_obra_indicador PRIMARY KEY (id);

--
-- Name: orcamento pk_orcamento; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT pk_orcamento PRIMARY KEY (id);

--
-- Name: orcamento_item pk_orcamento_item; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT pk_orcamento_item PRIMARY KEY (id);

--
-- Name: orcamento_item_origem pk_orcamento_item_origem; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item_origem
    ADD CONSTRAINT pk_orcamento_item_origem PRIMARY KEY (orcamento_item_id, item_planilha_id);

--
-- Name: orcamento_planilha_item pk_orcamento_planilha_item; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_planilha_item
    ADD CONSTRAINT pk_orcamento_planilha_item PRIMARY KEY (id);

--
-- Name: orcamento_referencia pk_orcamento_referencia; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_referencia
    ADD CONSTRAINT pk_orcamento_referencia PRIMARY KEY (orcamento_id, obra_id);

--
-- Name: permissao pk_permissao; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.permissao
    ADD CONSTRAINT pk_permissao PRIMARY KEY (id);

--
-- Name: planilha_linha pk_planilha_linha; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.planilha_linha
    ADD CONSTRAINT pk_planilha_linha PRIMARY KEY (id);

--
-- Name: plano pk_plano; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.plano
    ADD CONSTRAINT pk_plano PRIMARY KEY (id);

--
-- Name: proposta_obra pk_proposta_obra; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.proposta_obra
    ADD CONSTRAINT pk_proposta_obra PRIMARY KEY (id);

--
-- Name: quantitativo_servico pk_quantitativo_servico; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.quantitativo_servico
    ADD CONSTRAINT pk_quantitativo_servico PRIMARY KEY (id);

--
-- Name: usuario pk_usuario; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.usuario
    ADD CONSTRAINT pk_usuario PRIMARY KEY (id);

--
-- Name: armazem_graneleiro uq_armazem_graneleiro_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.armazem_graneleiro
    ADD CONSTRAINT uq_armazem_graneleiro_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: cargo uq_cargo_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.cargo
    ADD CONSTRAINT uq_cargo_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: cliente uq_cliente_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.cliente
    ADD CONSTRAINT uq_cliente_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: controle_proposta uq_controle_proposta_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.controle_proposta
    ADD CONSTRAINT uq_controle_proposta_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: deposito uq_deposito_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.deposito
    ADD CONSTRAINT uq_deposito_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: documento uq_documento_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT uq_documento_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: documento uq_documento_s3_key; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT uq_documento_s3_key UNIQUE (s3_key);

--
-- Name: documento uq_documento_sha256; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT uq_documento_sha256 UNIQUE (sha256);

--
-- Name: empresa uq_empresa_cnpj; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT uq_empresa_cnpj UNIQUE (cnpj);

--
-- Name: fornecedor uq_fornecedor_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.fornecedor
    ADD CONSTRAINT uq_fornecedor_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: funcionario uq_funcionario_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.funcionario
    ADD CONSTRAINT uq_funcionario_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: grupo uq_grupo_empresa_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.grupo
    ADD CONSTRAINT uq_grupo_empresa_id UNIQUE NULLS NOT DISTINCT (empresa_id, codigo);

--
-- Name: insumo uq_insumo_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo
    ADD CONSTRAINT uq_insumo_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: item_planilha uq_item_planilha_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT uq_item_planilha_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: membro uq_membro_empresa_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.membro
    ADD CONSTRAINT uq_membro_empresa_id UNIQUE (empresa_id, usuario_id);

--
-- Name: obra uq_obra_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra
    ADD CONSTRAINT uq_obra_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: orcamento uq_orcamento_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT uq_orcamento_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: orcamento_item uq_orcamento_item_empresa_id_id; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT uq_orcamento_item_empresa_id_id UNIQUE (empresa_id, id);

--
-- Name: permissao uq_permissao_codigo; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.permissao
    ADD CONSTRAINT uq_permissao_codigo UNIQUE (codigo);

--
-- Name: plano uq_plano_codigo; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.plano
    ADD CONSTRAINT uq_plano_codigo UNIQUE (codigo);

--
-- Name: usuario uq_usuario_firebase_uid; Type: CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.usuario
    ADD CONSTRAINT uq_usuario_firebase_uid UNIQUE (firebase_uid);

--
-- Name: ix_armazem_graneleiro_empresa_area; Type: INDEX; Schema: public
--

CREATE INDEX ix_armazem_graneleiro_empresa_area ON public.armazem_graneleiro USING btree (empresa_id, area);

--
-- Name: ix_armazem_graneleiro_empresa_capacidade; Type: INDEX; Schema: public
--

CREATE INDEX ix_armazem_graneleiro_empresa_capacidade ON public.armazem_graneleiro USING btree (empresa_id, capacidade);

--
-- Name: ix_armazem_graneleiro_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_armazem_graneleiro_empresa_obra ON public.armazem_graneleiro USING btree (empresa_id, obra_id);

--
-- Name: ix_armazem_graneleiro_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_armazem_graneleiro_empresa_status ON public.armazem_graneleiro USING btree (empresa_id, status);

--
-- Name: ix_armazem_graneleiro_empresa_tipo; Type: INDEX; Schema: public
--

CREATE INDEX ix_armazem_graneleiro_empresa_tipo ON public.armazem_graneleiro USING btree (empresa_id, tipo);

--
-- Name: ix_campo_extraido_documento_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_campo_extraido_documento_id ON public.campo_extraido USING btree (documento_id);

--
-- Name: ix_campo_extraido_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_campo_extraido_empresa_obra ON public.campo_extraido USING btree (empresa_id, obra_id);

--
-- Name: ix_centro_custo_descricao_empresa_cc; Type: INDEX; Schema: public
--

CREATE INDEX ix_centro_custo_descricao_empresa_cc ON public.centro_custo_descricao USING btree (empresa_id, centro_custo_codigo);

--
-- Name: ix_centro_custo_descricao_empresa_desc; Type: INDEX; Schema: public
--

CREATE INDEX ix_centro_custo_descricao_empresa_desc ON public.centro_custo_descricao USING btree (empresa_id, descricao_normalizada);

--
-- Name: ix_centro_custo_descricao_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_centro_custo_descricao_empresa_status ON public.centro_custo_descricao USING btree (empresa_id, status);

--
-- Name: ix_centro_custo_empresa_familia; Type: INDEX; Schema: public
--

CREATE INDEX ix_centro_custo_empresa_familia ON public.centro_custo USING btree (empresa_id, familia_codigo);

--
-- Name: ix_centro_custo_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_centro_custo_empresa_status ON public.centro_custo USING btree (empresa_id, status);

--
-- Name: ix_cliente_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_cliente_empresa_id ON public.cliente USING btree (empresa_id);

--
-- Name: ix_controle_proposta_empresa_ano; Type: INDEX; Schema: public
--

CREATE INDEX ix_controle_proposta_empresa_ano ON public.controle_proposta USING btree (empresa_id, ano);

--
-- Name: ix_controle_proposta_empresa_cliente; Type: INDEX; Schema: public
--

CREATE INDEX ix_controle_proposta_empresa_cliente ON public.controle_proposta USING btree (empresa_id, cliente);

--
-- Name: ix_controle_proposta_empresa_codificacao; Type: INDEX; Schema: public
--

CREATE INDEX ix_controle_proposta_empresa_codificacao ON public.controle_proposta USING btree (empresa_id, codificacao);

--
-- Name: ix_controle_proposta_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_controle_proposta_empresa_obra ON public.controle_proposta USING btree (empresa_id, obra_id);

--
-- Name: ix_controle_proposta_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_controle_proposta_empresa_status ON public.controle_proposta USING btree (empresa_id, status);

--
-- Name: ix_controle_proposta_empresa_status_orc; Type: INDEX; Schema: public
--

CREATE INDEX ix_controle_proposta_empresa_status_orc ON public.controle_proposta USING btree (empresa_id, status_orcamento);

--
-- Name: ix_custo_centro_obra_empresa_cc; Type: INDEX; Schema: public
--

CREATE INDEX ix_custo_centro_obra_empresa_cc ON public.custo_centro_obra USING btree (empresa_id, centro_custo_codigo);

--
-- Name: ix_custo_centro_obra_empresa_familia; Type: INDEX; Schema: public
--

CREATE INDEX ix_custo_centro_obra_empresa_familia ON public.custo_centro_obra USING btree (empresa_id, familia_codigo);

--
-- Name: ix_custo_centro_obra_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_custo_centro_obra_empresa_obra ON public.custo_centro_obra USING btree (empresa_id, obra_id);

--
-- Name: ix_custo_centro_obra_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_custo_centro_obra_empresa_status ON public.custo_centro_obra USING btree (empresa_id, status);

--
-- Name: ix_custo_insumo_referencia_empresa_cat; Type: INDEX; Schema: public
--

CREATE INDEX ix_custo_insumo_referencia_empresa_cat ON public.custo_insumo_referencia USING btree (empresa_id, categoria);

--
-- Name: ix_custo_insumo_referencia_empresa_cc; Type: INDEX; Schema: public
--

CREATE INDEX ix_custo_insumo_referencia_empresa_cc ON public.custo_insumo_referencia USING btree (empresa_id, centro_custo_codigo);

--
-- Name: ix_custo_insumo_referencia_empresa_desc; Type: INDEX; Schema: public
--

CREATE INDEX ix_custo_insumo_referencia_empresa_desc ON public.custo_insumo_referencia USING btree (empresa_id, descricao_normalizada);

--
-- Name: ix_custo_insumo_referencia_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_custo_insumo_referencia_empresa_status ON public.custo_insumo_referencia USING btree (empresa_id, status);

--
-- Name: ix_deposito_obra_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_deposito_obra_id ON public.deposito USING btree (obra_id);

--
-- Name: ix_documento_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_empresa_id ON public.documento USING btree (empresa_id);

--
-- Name: ix_documento_obra_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_obra_id ON public.documento USING btree (obra_id);

--
-- Name: ix_documento_texto_busca; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_texto_busca ON public.documento_texto USING gin (to_tsvector('portuguese'::regconfig, texto));

--
-- Name: ix_documento_texto_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_texto_empresa_obra ON public.documento_texto USING btree (empresa_id, obra_id);

--
-- Name: ix_documento_vinculo_empresa_armazem_graneleiro_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_vinculo_empresa_armazem_graneleiro_id ON public.documento_vinculo USING btree (empresa_id, armazem_graneleiro_id);

--
-- Name: ix_documento_vinculo_empresa_controle_proposta_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_vinculo_empresa_controle_proposta_id ON public.documento_vinculo USING btree (empresa_id, controle_proposta_id);

--
-- Name: ix_documento_vinculo_empresa_fornecedor_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_vinculo_empresa_fornecedor_id ON public.documento_vinculo USING btree (empresa_id, fornecedor_id);

--
-- Name: ix_documento_vinculo_empresa_obra_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_vinculo_empresa_obra_id ON public.documento_vinculo USING btree (empresa_id, obra_id);

--
-- Name: ix_documento_vinculo_empresa_orcamento_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_documento_vinculo_empresa_orcamento_id ON public.documento_vinculo USING btree (empresa_id, orcamento_id);

--
-- Name: ix_empresa_plano_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_empresa_plano_id ON public.empresa USING btree (plano_id);

--
-- Name: ix_estoque_movimento_deposito_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_estoque_movimento_deposito_id ON public.estoque_movimento USING btree (deposito_id);

--
-- Name: ix_estoque_movimento_insumo; Type: INDEX; Schema: public
--

CREATE INDEX ix_estoque_movimento_insumo ON public.estoque_movimento USING btree (empresa_id, insumo_id, criado_em DESC);

--
-- Name: ix_estoque_movimento_obra_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_estoque_movimento_obra_id ON public.estoque_movimento USING btree (obra_id);

--
-- Name: ix_estoque_saldo_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_estoque_saldo_empresa_id ON public.estoque_saldo USING btree (empresa_id);

--
-- Name: ix_estoque_saldo_insumo_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_estoque_saldo_insumo_id ON public.estoque_saldo USING btree (insumo_id);

--
-- Name: ix_fornecedor_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_fornecedor_empresa_id ON public.fornecedor USING btree (empresa_id);

--
-- Name: ix_funcionario_cargo_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_funcionario_cargo_id ON public.funcionario USING btree (cargo_id);

--
-- Name: ix_funcionario_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_funcionario_empresa_id ON public.funcionario USING btree (empresa_id);

--
-- Name: ix_grupo_permissao_permissao_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_grupo_permissao_permissao_id ON public.grupo_permissao USING btree (permissao_id);

--
-- Name: ix_insumo_empresa_descricao; Type: INDEX; Schema: public
--

CREATE INDEX ix_insumo_empresa_descricao ON public.insumo USING btree (empresa_id, descricao);

--
-- Name: ix_insumo_fornecedor_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_insumo_fornecedor_empresa_id ON public.insumo_fornecedor USING btree (empresa_id);

--
-- Name: ix_insumo_fornecedor_fornecedor_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_insumo_fornecedor_fornecedor_id ON public.insumo_fornecedor USING btree (fornecedor_id);

--
-- Name: ix_item_planilha_documento_consultavel; Type: INDEX; Schema: public
--

CREATE INDEX ix_item_planilha_documento_consultavel ON public.item_planilha USING btree (documento_id, id) WHERE (status IN ('aprovado', 'corrigido'));

--
-- Name: ix_item_planilha_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_item_planilha_empresa_obra ON public.item_planilha USING btree (empresa_id, obra_id);

--
-- Name: ix_item_planilha_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_item_planilha_empresa_status ON public.item_planilha USING btree (empresa_id, status);

--
-- Name: ix_item_planilha_insumo_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_item_planilha_insumo_id ON public.item_planilha USING btree (insumo_id);

--
-- Name: ix_log_acesso_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_log_acesso_empresa_id ON public.log_acesso USING btree (empresa_id, criado_em DESC);

--
-- Name: ix_log_acesso_usuario_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_log_acesso_usuario_id ON public.log_acesso USING btree (usuario_id, criado_em DESC);

--
-- Name: ix_log_auditoria_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_log_auditoria_empresa_id ON public.log_auditoria USING btree (empresa_id, criado_em DESC);

--
-- Name: ix_log_auditoria_entidade; Type: INDEX; Schema: public
--

CREATE INDEX ix_log_auditoria_entidade ON public.log_auditoria USING btree (entidade, entidade_id);

--
-- Name: ix_membro_grupo_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_membro_grupo_id ON public.membro USING btree (grupo_id);

--
-- Name: ix_membro_usuario_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_membro_usuario_id ON public.membro USING btree (usuario_id);

--
-- Name: ix_obra_cliente_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_cliente_id ON public.obra USING btree (cliente_id);

--
-- Name: ix_obra_empresa_id_tipologia; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_empresa_id_tipologia ON public.obra USING btree (empresa_id, tipologia);

--
-- Name: ix_obra_funcionario_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_funcionario_empresa_id ON public.obra_funcionario USING btree (empresa_id);

--
-- Name: ix_obra_funcionario_funcionario_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_funcionario_funcionario_id ON public.obra_funcionario USING btree (funcionario_id);

--
-- Name: ix_obra_indicador_empresa_chave; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_indicador_empresa_chave ON public.obra_indicador USING btree (empresa_id, chave);

--
-- Name: ix_obra_indicador_empresa_fonte; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_indicador_empresa_fonte ON public.obra_indicador USING btree (empresa_id, fonte);

--
-- Name: ix_obra_indicador_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_indicador_empresa_obra ON public.obra_indicador USING btree (empresa_id, obra_id);

--
-- Name: ix_obra_indicador_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_indicador_empresa_status ON public.obra_indicador USING btree (empresa_id, status);

--
-- Name: ix_obra_tipologia; Type: INDEX; Schema: public
--

CREATE INDEX ix_obra_tipologia ON public.obra USING btree (tipologia);

--
-- Name: ix_orcamento_cliente_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_cliente_id ON public.orcamento USING btree (cliente_id);

--
-- Name: ix_orcamento_empresa_criado_em; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_empresa_criado_em ON public.orcamento USING btree (empresa_id, criado_em);

--
-- Name: ix_orcamento_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_empresa_status ON public.orcamento USING btree (empresa_id, status);

--
-- Name: ix_orcamento_item_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_item_empresa_id ON public.orcamento_item USING btree (empresa_id);

--
-- Name: ix_orcamento_item_insumo_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_item_insumo_id ON public.orcamento_item USING btree (insumo_id);

--
-- Name: ix_orcamento_item_orcamento_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_item_orcamento_id ON public.orcamento_item USING btree (orcamento_id, ordem);

--
-- Name: ix_orcamento_item_origem_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_item_origem_empresa_id ON public.orcamento_item_origem USING btree (empresa_id);

--
-- Name: ix_orcamento_item_origem_item_planilha_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_item_origem_item_planilha_id ON public.orcamento_item_origem USING btree (item_planilha_id);

--
-- Name: ix_orcamento_planilha_item_documento; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_planilha_item_documento ON public.orcamento_planilha_item USING btree (documento_id, fonte);

--
-- Name: ix_orcamento_planilha_item_empresa_desc; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_planilha_item_empresa_desc ON public.orcamento_planilha_item USING btree (empresa_id, descricao_normalizada);

--
-- Name: ix_orcamento_planilha_item_empresa_gc; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_planilha_item_empresa_gc ON public.orcamento_planilha_item USING btree (empresa_id, codigo_gc);

--
-- Name: ix_orcamento_planilha_item_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_planilha_item_empresa_obra ON public.orcamento_planilha_item USING btree (empresa_id, obra_id);

--
-- Name: ix_orcamento_planilha_item_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_planilha_item_empresa_status ON public.orcamento_planilha_item USING btree (empresa_id, status);

--
-- Name: ix_orcamento_referencia_empresa_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_referencia_empresa_id ON public.orcamento_referencia USING btree (empresa_id);

--
-- Name: ix_orcamento_referencia_obra_id; Type: INDEX; Schema: public
--

CREATE INDEX ix_orcamento_referencia_obra_id ON public.orcamento_referencia USING btree (obra_id);

--
-- Name: ix_planilha_linha_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_planilha_linha_empresa_obra ON public.planilha_linha USING btree (empresa_id, obra_id);

--
-- Name: ix_proposta_obra_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_proposta_obra_empresa_obra ON public.proposta_obra USING btree (empresa_id, obra_id);

--
-- Name: ix_quantitativo_servico_empresa_desc; Type: INDEX; Schema: public
--

CREATE INDEX ix_quantitativo_servico_empresa_desc ON public.quantitativo_servico USING btree (empresa_id, descricao_normalizada);

--
-- Name: ix_quantitativo_servico_empresa_gc; Type: INDEX; Schema: public
--

CREATE INDEX ix_quantitativo_servico_empresa_gc ON public.quantitativo_servico USING btree (empresa_id, codigo_gc);

--
-- Name: ix_quantitativo_servico_empresa_obra; Type: INDEX; Schema: public
--

CREATE INDEX ix_quantitativo_servico_empresa_obra ON public.quantitativo_servico USING btree (empresa_id, obra_id);

--
-- Name: ix_quantitativo_servico_empresa_status; Type: INDEX; Schema: public
--

CREATE INDEX ix_quantitativo_servico_empresa_status ON public.quantitativo_servico USING btree (empresa_id, status);

--
-- Name: ix_usuario_email; Type: INDEX; Schema: public
--

CREATE INDEX ix_usuario_email ON public.usuario USING btree (email);

--
-- Name: uq_armazem_graneleiro_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_armazem_graneleiro_origem ON public.armazem_graneleiro USING btree (documento_id, aba, linha);

--
-- Name: uq_cargo_empresa_nome; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_cargo_empresa_nome ON public.cargo USING btree (empresa_id, nome);

--
-- Name: uq_centro_custo_descricao_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_centro_custo_descricao_origem ON public.centro_custo_descricao USING btree (documento_id, aba, linha);

--
-- Name: uq_centro_custo_empresa_codigo; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_centro_custo_empresa_codigo ON public.centro_custo USING btree (empresa_id, codigo);

--
-- Name: uq_centro_custo_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_centro_custo_origem ON public.centro_custo USING btree (documento_id, aba, linha);

--
-- Name: uq_cliente_empresa_documento; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_cliente_empresa_documento ON public.cliente USING btree (empresa_id, documento) WHERE (documento IS NOT NULL);

--
-- Name: uq_controle_proposta_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_controle_proposta_origem ON public.controle_proposta USING btree (documento_id, aba, linha);

--
-- Name: uq_custo_centro_obra_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_custo_centro_obra_origem ON public.custo_centro_obra USING btree (documento_id, aba, linha);

--
-- Name: uq_custo_insumo_referencia_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_custo_insumo_referencia_origem ON public.custo_insumo_referencia USING btree (documento_id, aba, linha);

--
-- Name: uq_deposito_empresa_nome; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_deposito_empresa_nome ON public.deposito USING btree (empresa_id, nome);

--
-- Name: uq_documento_texto_parte; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_documento_texto_parte ON public.documento_texto USING btree (documento_id, parte);

--
-- Name: uq_documento_vinculo_armazem_graneleiro_id; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_documento_vinculo_armazem_graneleiro_id ON public.documento_vinculo USING btree (documento_id, armazem_graneleiro_id) WHERE (armazem_graneleiro_id IS NOT NULL);

--
-- Name: uq_documento_vinculo_controle_proposta_id; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_documento_vinculo_controle_proposta_id ON public.documento_vinculo USING btree (documento_id, controle_proposta_id) WHERE (controle_proposta_id IS NOT NULL);

--
-- Name: uq_documento_vinculo_fornecedor_id; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_documento_vinculo_fornecedor_id ON public.documento_vinculo USING btree (documento_id, fornecedor_id) WHERE (fornecedor_id IS NOT NULL);

--
-- Name: uq_documento_vinculo_obra_id; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_documento_vinculo_obra_id ON public.documento_vinculo USING btree (documento_id, obra_id) WHERE (obra_id IS NOT NULL);

--
-- Name: uq_documento_vinculo_orcamento_id; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_documento_vinculo_orcamento_id ON public.documento_vinculo USING btree (documento_id, orcamento_id) WHERE (orcamento_id IS NOT NULL);

--
-- Name: uq_fornecedor_empresa_cnpj; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_fornecedor_empresa_cnpj ON public.fornecedor USING btree (empresa_id, cnpj) WHERE (cnpj IS NOT NULL);

--
-- Name: uq_funcionario_empresa_cpf; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_funcionario_empresa_cpf ON public.funcionario USING btree (empresa_id, cpf) WHERE (cpf IS NOT NULL);

--
-- Name: uq_funcionario_empresa_matricula; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_funcionario_empresa_matricula ON public.funcionario USING btree (empresa_id, matricula) WHERE (matricula IS NOT NULL);

--
-- Name: uq_insumo_empresa_codigo; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_insumo_empresa_codigo ON public.insumo USING btree (empresa_id, codigo) WHERE (codigo IS NOT NULL);

--
-- Name: uq_insumo_fornecedor_vigencia; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_insumo_fornecedor_vigencia ON public.insumo_fornecedor USING btree (insumo_id, fornecedor_id, vigente_desde);

--
-- Name: uq_item_planilha_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_item_planilha_origem ON public.item_planilha USING btree (documento_id, aba, linha);

--
-- Name: uq_log_acesso_sessao; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_log_acesso_sessao ON public.log_acesso USING btree (firebase_uid, auth_time) WHERE ((evento)::text = 'login'::text);

--
-- Name: uq_obra_funcionario_periodo; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_obra_funcionario_periodo ON public.obra_funcionario USING btree (obra_id, funcionario_id, inicio);

--
-- Name: uq_obra_indicador_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_obra_indicador_origem ON public.obra_indicador USING btree (documento_id, aba, linha, coluna);

--
-- Name: uq_orcamento_empresa_codigo; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_orcamento_empresa_codigo ON public.orcamento USING btree (empresa_id, codigo);

--
-- Name: uq_orcamento_planilha_item_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_orcamento_planilha_item_origem ON public.orcamento_planilha_item USING btree (documento_id, aba, linha);

--
-- Name: uq_planilha_linha_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_planilha_linha_origem ON public.planilha_linha USING btree (documento_id, aba, linha);

--
-- Name: uq_proposta_obra_documento; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_proposta_obra_documento ON public.proposta_obra USING btree (documento_id);

--
-- Name: uq_quantitativo_servico_origem; Type: INDEX; Schema: public
--

CREATE UNIQUE INDEX uq_quantitativo_servico_origem ON public.quantitativo_servico USING btree (documento_id, aba, linha);

--
-- Name: item_planilha enfileirar_item_busca; Type: TRIGGER; Schema: public
--

CREATE TRIGGER enfileirar_item_busca AFTER INSERT OR DELETE OR UPDATE OF id, empresa_id, obra_id, documento_id, descricao, descricao_normalizada, unidade, status ON public.item_planilha FOR EACH ROW EXECUTE FUNCTION public.enfileirar_item_busca();

--
-- Name: documento enfileirar_itens_documento_busca; Type: TRIGGER; Schema: public
--

CREATE TRIGGER enfileirar_itens_documento_busca AFTER UPDATE OF status ON public.documento FOR EACH ROW WHEN (((old.status = 'superado'::public.status_documento) IS DISTINCT FROM (new.status = 'superado'::public.status_documento))) EXECUTE FUNCTION public.enfileirar_itens_documento_busca();

--
-- Name: insumo enfileirar_itens_insumo_busca; Type: TRIGGER; Schema: public
--

CREATE TRIGGER enfileirar_itens_insumo_busca AFTER UPDATE OF codigo, descricao ON public.insumo FOR EACH ROW WHEN ((((old.codigo)::text IS DISTINCT FROM (new.codigo)::text) OR ((old.descricao)::text IS DISTINCT FROM (new.descricao)::text))) EXECUTE FUNCTION public.enfileirar_itens_insumo_busca();

--
-- Name: item_planilha enfileirar_vinculo_insumo_busca; Type: TRIGGER; Schema: public
--

CREATE TRIGGER enfileirar_vinculo_insumo_busca AFTER UPDATE OF insumo_id ON public.item_planilha FOR EACH ROW WHEN ((old.insumo_id IS DISTINCT FROM new.insumo_id)) EXECUTE FUNCTION public.enfileirar_item_busca();

--
-- Name: armazem_graneleiro fk_armazem_graneleiro_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.armazem_graneleiro
    ADD CONSTRAINT fk_armazem_graneleiro_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: armazem_graneleiro fk_armazem_graneleiro_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.armazem_graneleiro
    ADD CONSTRAINT fk_armazem_graneleiro_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: armazem_graneleiro fk_armazem_graneleiro_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.armazem_graneleiro
    ADD CONSTRAINT fk_armazem_graneleiro_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: armazem_graneleiro fk_armazem_graneleiro_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.armazem_graneleiro
    ADD CONSTRAINT fk_armazem_graneleiro_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: armazem_graneleiro fk_armazem_graneleiro_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.armazem_graneleiro
    ADD CONSTRAINT fk_armazem_graneleiro_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE SET NULL;

--
-- Name: armazem_graneleiro fk_armazem_graneleiro_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.armazem_graneleiro
    ADD CONSTRAINT fk_armazem_graneleiro_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: campo_extraido fk_campo_extraido_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.campo_extraido
    ADD CONSTRAINT fk_campo_extraido_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: campo_extraido fk_campo_extraido_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.campo_extraido
    ADD CONSTRAINT fk_campo_extraido_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: campo_extraido fk_campo_extraido_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.campo_extraido
    ADD CONSTRAINT fk_campo_extraido_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: campo_extraido fk_campo_extraido_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.campo_extraido
    ADD CONSTRAINT fk_campo_extraido_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: campo_extraido fk_campo_extraido_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.campo_extraido
    ADD CONSTRAINT fk_campo_extraido_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: campo_extraido fk_campo_extraido_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.campo_extraido
    ADD CONSTRAINT fk_campo_extraido_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: cargo fk_cargo_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.cargo
    ADD CONSTRAINT fk_cargo_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: centro_custo_descricao fk_centro_custo_descricao_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo_descricao
    ADD CONSTRAINT fk_centro_custo_descricao_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: centro_custo_descricao fk_centro_custo_descricao_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo_descricao
    ADD CONSTRAINT fk_centro_custo_descricao_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: centro_custo_descricao fk_centro_custo_descricao_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo_descricao
    ADD CONSTRAINT fk_centro_custo_descricao_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: centro_custo_descricao fk_centro_custo_descricao_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo_descricao
    ADD CONSTRAINT fk_centro_custo_descricao_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: centro_custo fk_centro_custo_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo
    ADD CONSTRAINT fk_centro_custo_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: centro_custo fk_centro_custo_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo
    ADD CONSTRAINT fk_centro_custo_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: centro_custo fk_centro_custo_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo
    ADD CONSTRAINT fk_centro_custo_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: centro_custo fk_centro_custo_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.centro_custo
    ADD CONSTRAINT fk_centro_custo_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: cliente fk_cliente_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.cliente
    ADD CONSTRAINT fk_cliente_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: controle_proposta fk_controle_proposta_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.controle_proposta
    ADD CONSTRAINT fk_controle_proposta_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: controle_proposta fk_controle_proposta_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.controle_proposta
    ADD CONSTRAINT fk_controle_proposta_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: controle_proposta fk_controle_proposta_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.controle_proposta
    ADD CONSTRAINT fk_controle_proposta_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: controle_proposta fk_controle_proposta_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.controle_proposta
    ADD CONSTRAINT fk_controle_proposta_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: controle_proposta fk_controle_proposta_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.controle_proposta
    ADD CONSTRAINT fk_controle_proposta_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE SET NULL;

--
-- Name: controle_proposta fk_controle_proposta_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.controle_proposta
    ADD CONSTRAINT fk_controle_proposta_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: custo_centro_obra fk_custo_centro_obra_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_centro_obra
    ADD CONSTRAINT fk_custo_centro_obra_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: custo_centro_obra fk_custo_centro_obra_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_centro_obra
    ADD CONSTRAINT fk_custo_centro_obra_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: custo_centro_obra fk_custo_centro_obra_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_centro_obra
    ADD CONSTRAINT fk_custo_centro_obra_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: custo_centro_obra fk_custo_centro_obra_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_centro_obra
    ADD CONSTRAINT fk_custo_centro_obra_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: custo_centro_obra fk_custo_centro_obra_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_centro_obra
    ADD CONSTRAINT fk_custo_centro_obra_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: custo_centro_obra fk_custo_centro_obra_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_centro_obra
    ADD CONSTRAINT fk_custo_centro_obra_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: custo_insumo_referencia fk_custo_insumo_referencia_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_insumo_referencia
    ADD CONSTRAINT fk_custo_insumo_referencia_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: custo_insumo_referencia fk_custo_insumo_referencia_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_insumo_referencia
    ADD CONSTRAINT fk_custo_insumo_referencia_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: custo_insumo_referencia fk_custo_insumo_referencia_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_insumo_referencia
    ADD CONSTRAINT fk_custo_insumo_referencia_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: custo_insumo_referencia fk_custo_insumo_referencia_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.custo_insumo_referencia
    ADD CONSTRAINT fk_custo_insumo_referencia_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: deposito fk_deposito_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.deposito
    ADD CONSTRAINT fk_deposito_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: deposito fk_deposito_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.deposito
    ADD CONSTRAINT fk_deposito_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: deposito fk_deposito_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.deposito
    ADD CONSTRAINT fk_deposito_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE SET NULL;

--
-- Name: documento fk_documento_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT fk_documento_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: documento fk_documento_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT fk_documento_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: documento fk_documento_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT fk_documento_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id);

--
-- Name: documento_texto fk_documento_texto_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_texto
    ADD CONSTRAINT fk_documento_texto_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: documento_texto fk_documento_texto_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_texto
    ADD CONSTRAINT fk_documento_texto_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: documento_texto fk_documento_texto_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_texto
    ADD CONSTRAINT fk_documento_texto_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: documento_texto fk_documento_texto_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_texto
    ADD CONSTRAINT fk_documento_texto_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: documento_texto fk_documento_texto_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_texto
    ADD CONSTRAINT fk_documento_texto_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: documento_vinculo fk_documento_vinculo_armazem_graneleiro_id_armazem_graneleiro; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_armazem_graneleiro_id_armazem_graneleiro FOREIGN KEY (armazem_graneleiro_id) REFERENCES public.armazem_graneleiro(id) ON DELETE CASCADE;

--
-- Name: documento_vinculo fk_documento_vinculo_armazem_graneleiro_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_armazem_graneleiro_id_mesma_empresa FOREIGN KEY (empresa_id, armazem_graneleiro_id) REFERENCES public.armazem_graneleiro(empresa_id, id);

--
-- Name: documento_vinculo fk_documento_vinculo_controle_proposta_id_controle_proposta; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_controle_proposta_id_controle_proposta FOREIGN KEY (controle_proposta_id) REFERENCES public.controle_proposta(id) ON DELETE CASCADE;

--
-- Name: documento_vinculo fk_documento_vinculo_controle_proposta_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_controle_proposta_id_mesma_empresa FOREIGN KEY (empresa_id, controle_proposta_id) REFERENCES public.controle_proposta(empresa_id, id);

--
-- Name: documento_vinculo fk_documento_vinculo_criado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_criado_por_usuario FOREIGN KEY (criado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: documento_vinculo fk_documento_vinculo_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: documento_vinculo fk_documento_vinculo_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: documento_vinculo fk_documento_vinculo_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: documento_vinculo fk_documento_vinculo_fornecedor_id_fornecedor; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_fornecedor_id_fornecedor FOREIGN KEY (fornecedor_id) REFERENCES public.fornecedor(id) ON DELETE CASCADE;

--
-- Name: documento_vinculo fk_documento_vinculo_fornecedor_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_fornecedor_id_mesma_empresa FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES public.fornecedor(empresa_id, id);

--
-- Name: documento_vinculo fk_documento_vinculo_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: documento_vinculo fk_documento_vinculo_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: documento_vinculo fk_documento_vinculo_orcamento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_orcamento_id_mesma_empresa FOREIGN KEY (empresa_id, orcamento_id) REFERENCES public.orcamento(empresa_id, id);

--
-- Name: documento_vinculo fk_documento_vinculo_orcamento_id_orcamento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.documento_vinculo
    ADD CONSTRAINT fk_documento_vinculo_orcamento_id_orcamento FOREIGN KEY (orcamento_id) REFERENCES public.orcamento(id) ON DELETE CASCADE;

--
-- Name: empresa fk_empresa_plano_id_plano; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT fk_empresa_plano_id_plano FOREIGN KEY (plano_id) REFERENCES public.plano(id);

--
-- Name: empresa fk_empresa_termos_aceitos_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT fk_empresa_termos_aceitos_por_usuario FOREIGN KEY (termos_aceitos_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: estoque_movimento fk_estoque_movimento_deposito_id_deposito; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_deposito_id_deposito FOREIGN KEY (deposito_id) REFERENCES public.deposito(id);

--
-- Name: estoque_movimento fk_estoque_movimento_deposito_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_deposito_id_mesma_empresa FOREIGN KEY (empresa_id, deposito_id) REFERENCES public.deposito(empresa_id, id);

--
-- Name: estoque_movimento fk_estoque_movimento_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: estoque_movimento fk_estoque_movimento_fornecedor_id_fornecedor; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_fornecedor_id_fornecedor FOREIGN KEY (fornecedor_id) REFERENCES public.fornecedor(id) ON DELETE SET NULL;

--
-- Name: estoque_movimento fk_estoque_movimento_fornecedor_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_fornecedor_id_mesma_empresa FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES public.fornecedor(empresa_id, id);

--
-- Name: estoque_movimento fk_estoque_movimento_insumo_id_insumo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_insumo_id_insumo FOREIGN KEY (insumo_id) REFERENCES public.insumo(id);

--
-- Name: estoque_movimento fk_estoque_movimento_insumo_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_insumo_id_mesma_empresa FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumo(empresa_id, id);

--
-- Name: estoque_movimento fk_estoque_movimento_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: estoque_movimento fk_estoque_movimento_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE SET NULL;

--
-- Name: estoque_movimento fk_estoque_movimento_usuario_id_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_movimento
    ADD CONSTRAINT fk_estoque_movimento_usuario_id_usuario FOREIGN KEY (usuario_id) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: estoque_saldo fk_estoque_saldo_deposito_id_deposito; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_saldo
    ADD CONSTRAINT fk_estoque_saldo_deposito_id_deposito FOREIGN KEY (deposito_id) REFERENCES public.deposito(id) ON DELETE CASCADE;

--
-- Name: estoque_saldo fk_estoque_saldo_deposito_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_saldo
    ADD CONSTRAINT fk_estoque_saldo_deposito_id_mesma_empresa FOREIGN KEY (empresa_id, deposito_id) REFERENCES public.deposito(empresa_id, id);

--
-- Name: estoque_saldo fk_estoque_saldo_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_saldo
    ADD CONSTRAINT fk_estoque_saldo_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: estoque_saldo fk_estoque_saldo_insumo_id_insumo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_saldo
    ADD CONSTRAINT fk_estoque_saldo_insumo_id_insumo FOREIGN KEY (insumo_id) REFERENCES public.insumo(id) ON DELETE CASCADE;

--
-- Name: estoque_saldo fk_estoque_saldo_insumo_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.estoque_saldo
    ADD CONSTRAINT fk_estoque_saldo_insumo_id_mesma_empresa FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumo(empresa_id, id);

--
-- Name: fornecedor fk_fornecedor_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.fornecedor
    ADD CONSTRAINT fk_fornecedor_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: funcionario fk_funcionario_cargo_id_cargo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.funcionario
    ADD CONSTRAINT fk_funcionario_cargo_id_cargo FOREIGN KEY (cargo_id) REFERENCES public.cargo(id);

--
-- Name: funcionario fk_funcionario_cargo_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.funcionario
    ADD CONSTRAINT fk_funcionario_cargo_id_mesma_empresa FOREIGN KEY (empresa_id, cargo_id) REFERENCES public.cargo(empresa_id, id);

--
-- Name: funcionario fk_funcionario_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.funcionario
    ADD CONSTRAINT fk_funcionario_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: funcionario fk_funcionario_usuario_id_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.funcionario
    ADD CONSTRAINT fk_funcionario_usuario_id_usuario FOREIGN KEY (usuario_id) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: grupo fk_grupo_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.grupo
    ADD CONSTRAINT fk_grupo_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: grupo_permissao fk_grupo_permissao_grupo_id_grupo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.grupo_permissao
    ADD CONSTRAINT fk_grupo_permissao_grupo_id_grupo FOREIGN KEY (grupo_id) REFERENCES public.grupo(id) ON DELETE CASCADE;

--
-- Name: grupo_permissao fk_grupo_permissao_permissao_id_permissao; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.grupo_permissao
    ADD CONSTRAINT fk_grupo_permissao_permissao_id_permissao FOREIGN KEY (permissao_id) REFERENCES public.permissao(id) ON DELETE CASCADE;

--
-- Name: insumo fk_insumo_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo
    ADD CONSTRAINT fk_insumo_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: insumo_fornecedor fk_insumo_fornecedor_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo_fornecedor
    ADD CONSTRAINT fk_insumo_fornecedor_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: insumo_fornecedor fk_insumo_fornecedor_fornecedor_id_fornecedor; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo_fornecedor
    ADD CONSTRAINT fk_insumo_fornecedor_fornecedor_id_fornecedor FOREIGN KEY (fornecedor_id) REFERENCES public.fornecedor(id) ON DELETE CASCADE;

--
-- Name: insumo_fornecedor fk_insumo_fornecedor_fornecedor_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo_fornecedor
    ADD CONSTRAINT fk_insumo_fornecedor_fornecedor_id_mesma_empresa FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES public.fornecedor(empresa_id, id);

--
-- Name: insumo_fornecedor fk_insumo_fornecedor_insumo_id_insumo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo_fornecedor
    ADD CONSTRAINT fk_insumo_fornecedor_insumo_id_insumo FOREIGN KEY (insumo_id) REFERENCES public.insumo(id) ON DELETE CASCADE;

--
-- Name: insumo_fornecedor fk_insumo_fornecedor_insumo_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.insumo_fornecedor
    ADD CONSTRAINT fk_insumo_fornecedor_insumo_id_mesma_empresa FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumo(empresa_id, id);

--
-- Name: item_planilha fk_item_planilha_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT fk_item_planilha_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: item_planilha fk_item_planilha_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT fk_item_planilha_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: item_planilha fk_item_planilha_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT fk_item_planilha_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: item_planilha fk_item_planilha_insumo_id_insumo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT fk_item_planilha_insumo_id_insumo FOREIGN KEY (insumo_id) REFERENCES public.insumo(id) ON DELETE SET NULL;

--
-- Name: item_planilha fk_item_planilha_insumo_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT fk_item_planilha_insumo_id_mesma_empresa FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumo(empresa_id, id);

--
-- Name: item_planilha fk_item_planilha_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT fk_item_planilha_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: item_planilha fk_item_planilha_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT fk_item_planilha_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: item_planilha fk_item_planilha_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.item_planilha
    ADD CONSTRAINT fk_item_planilha_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: membro fk_membro_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.membro
    ADD CONSTRAINT fk_membro_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: membro fk_membro_grupo_id_grupo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.membro
    ADD CONSTRAINT fk_membro_grupo_id_grupo FOREIGN KEY (grupo_id) REFERENCES public.grupo(id);

--
-- Name: membro fk_membro_usuario_id_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.membro
    ADD CONSTRAINT fk_membro_usuario_id_usuario FOREIGN KEY (usuario_id) REFERENCES public.usuario(id) ON DELETE CASCADE;

--
-- Name: obra fk_obra_cliente_id_cliente; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra
    ADD CONSTRAINT fk_obra_cliente_id_cliente FOREIGN KEY (cliente_id) REFERENCES public.cliente(id) ON DELETE SET NULL;

--
-- Name: obra fk_obra_cliente_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra
    ADD CONSTRAINT fk_obra_cliente_id_mesma_empresa FOREIGN KEY (empresa_id, cliente_id) REFERENCES public.cliente(empresa_id, id);

--
-- Name: obra fk_obra_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra
    ADD CONSTRAINT fk_obra_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: obra_funcionario fk_obra_funcionario_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_funcionario
    ADD CONSTRAINT fk_obra_funcionario_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: obra_funcionario fk_obra_funcionario_funcionario_id_funcionario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_funcionario
    ADD CONSTRAINT fk_obra_funcionario_funcionario_id_funcionario FOREIGN KEY (funcionario_id) REFERENCES public.funcionario(id) ON DELETE CASCADE;

--
-- Name: obra_funcionario fk_obra_funcionario_funcionario_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_funcionario
    ADD CONSTRAINT fk_obra_funcionario_funcionario_id_mesma_empresa FOREIGN KEY (empresa_id, funcionario_id) REFERENCES public.funcionario(empresa_id, id);

--
-- Name: obra_funcionario fk_obra_funcionario_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_funcionario
    ADD CONSTRAINT fk_obra_funcionario_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: obra_funcionario fk_obra_funcionario_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_funcionario
    ADD CONSTRAINT fk_obra_funcionario_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: obra_indicador fk_obra_indicador_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_indicador
    ADD CONSTRAINT fk_obra_indicador_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: obra_indicador fk_obra_indicador_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_indicador
    ADD CONSTRAINT fk_obra_indicador_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: obra_indicador fk_obra_indicador_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_indicador
    ADD CONSTRAINT fk_obra_indicador_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: obra_indicador fk_obra_indicador_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_indicador
    ADD CONSTRAINT fk_obra_indicador_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: obra_indicador fk_obra_indicador_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_indicador
    ADD CONSTRAINT fk_obra_indicador_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: obra_indicador fk_obra_indicador_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.obra_indicador
    ADD CONSTRAINT fk_obra_indicador_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: orcamento fk_orcamento_cliente_id_cliente; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT fk_orcamento_cliente_id_cliente FOREIGN KEY (cliente_id) REFERENCES public.cliente(id) ON DELETE SET NULL;

--
-- Name: orcamento fk_orcamento_cliente_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT fk_orcamento_cliente_id_mesma_empresa FOREIGN KEY (empresa_id, cliente_id) REFERENCES public.cliente(empresa_id, id);

--
-- Name: orcamento fk_orcamento_criado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT fk_orcamento_criado_por_usuario FOREIGN KEY (criado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: orcamento fk_orcamento_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT fk_orcamento_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: orcamento_item fk_orcamento_item_cargo_id_cargo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT fk_orcamento_item_cargo_id_cargo FOREIGN KEY (cargo_id) REFERENCES public.cargo(id) ON DELETE SET NULL;

--
-- Name: orcamento_item fk_orcamento_item_cargo_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT fk_orcamento_item_cargo_id_mesma_empresa FOREIGN KEY (empresa_id, cargo_id) REFERENCES public.cargo(empresa_id, id);

--
-- Name: orcamento_item fk_orcamento_item_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT fk_orcamento_item_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: orcamento_item fk_orcamento_item_insumo_id_insumo; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT fk_orcamento_item_insumo_id_insumo FOREIGN KEY (insumo_id) REFERENCES public.insumo(id) ON DELETE SET NULL;

--
-- Name: orcamento_item fk_orcamento_item_insumo_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT fk_orcamento_item_insumo_id_mesma_empresa FOREIGN KEY (empresa_id, insumo_id) REFERENCES public.insumo(empresa_id, id);

--
-- Name: orcamento_item fk_orcamento_item_orcamento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT fk_orcamento_item_orcamento_id_mesma_empresa FOREIGN KEY (empresa_id, orcamento_id) REFERENCES public.orcamento(empresa_id, id);

--
-- Name: orcamento_item fk_orcamento_item_orcamento_id_orcamento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item
    ADD CONSTRAINT fk_orcamento_item_orcamento_id_orcamento FOREIGN KEY (orcamento_id) REFERENCES public.orcamento(id) ON DELETE CASCADE;

--
-- Name: orcamento_item_origem fk_orcamento_item_origem_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item_origem
    ADD CONSTRAINT fk_orcamento_item_origem_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: orcamento_item_origem fk_orcamento_item_origem_item_planilha_id_item_planilha; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item_origem
    ADD CONSTRAINT fk_orcamento_item_origem_item_planilha_id_item_planilha FOREIGN KEY (item_planilha_id) REFERENCES public.item_planilha(id) ON DELETE CASCADE;

--
-- Name: orcamento_item_origem fk_orcamento_item_origem_item_planilha_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item_origem
    ADD CONSTRAINT fk_orcamento_item_origem_item_planilha_id_mesma_empresa FOREIGN KEY (empresa_id, item_planilha_id) REFERENCES public.item_planilha(empresa_id, id);

--
-- Name: orcamento_item_origem fk_orcamento_item_origem_orcamento_item_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item_origem
    ADD CONSTRAINT fk_orcamento_item_origem_orcamento_item_id_mesma_empresa FOREIGN KEY (empresa_id, orcamento_item_id) REFERENCES public.orcamento_item(empresa_id, id);

--
-- Name: orcamento_item_origem fk_orcamento_item_origem_orcamento_item_id_orcamento_item; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_item_origem
    ADD CONSTRAINT fk_orcamento_item_origem_orcamento_item_id_orcamento_item FOREIGN KEY (orcamento_item_id) REFERENCES public.orcamento_item(id) ON DELETE CASCADE;

--
-- Name: orcamento fk_orcamento_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT fk_orcamento_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: orcamento fk_orcamento_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT fk_orcamento_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE SET NULL;

--
-- Name: orcamento_planilha_item fk_orcamento_planilha_item_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_planilha_item
    ADD CONSTRAINT fk_orcamento_planilha_item_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: orcamento_planilha_item fk_orcamento_planilha_item_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_planilha_item
    ADD CONSTRAINT fk_orcamento_planilha_item_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: orcamento_planilha_item fk_orcamento_planilha_item_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_planilha_item
    ADD CONSTRAINT fk_orcamento_planilha_item_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: orcamento_planilha_item fk_orcamento_planilha_item_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_planilha_item
    ADD CONSTRAINT fk_orcamento_planilha_item_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: orcamento_planilha_item fk_orcamento_planilha_item_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_planilha_item
    ADD CONSTRAINT fk_orcamento_planilha_item_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: orcamento_planilha_item fk_orcamento_planilha_item_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_planilha_item
    ADD CONSTRAINT fk_orcamento_planilha_item_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: orcamento_referencia fk_orcamento_referencia_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_referencia
    ADD CONSTRAINT fk_orcamento_referencia_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: orcamento_referencia fk_orcamento_referencia_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_referencia
    ADD CONSTRAINT fk_orcamento_referencia_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: orcamento_referencia fk_orcamento_referencia_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_referencia
    ADD CONSTRAINT fk_orcamento_referencia_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: orcamento_referencia fk_orcamento_referencia_orcamento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_referencia
    ADD CONSTRAINT fk_orcamento_referencia_orcamento_id_mesma_empresa FOREIGN KEY (empresa_id, orcamento_id) REFERENCES public.orcamento(empresa_id, id);

--
-- Name: orcamento_referencia fk_orcamento_referencia_orcamento_id_orcamento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento_referencia
    ADD CONSTRAINT fk_orcamento_referencia_orcamento_id_orcamento FOREIGN KEY (orcamento_id) REFERENCES public.orcamento(id) ON DELETE CASCADE;

--
-- Name: orcamento fk_orcamento_validado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.orcamento
    ADD CONSTRAINT fk_orcamento_validado_por_usuario FOREIGN KEY (validado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: planilha_linha fk_planilha_linha_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.planilha_linha
    ADD CONSTRAINT fk_planilha_linha_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: planilha_linha fk_planilha_linha_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.planilha_linha
    ADD CONSTRAINT fk_planilha_linha_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: planilha_linha fk_planilha_linha_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.planilha_linha
    ADD CONSTRAINT fk_planilha_linha_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: planilha_linha fk_planilha_linha_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.planilha_linha
    ADD CONSTRAINT fk_planilha_linha_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: planilha_linha fk_planilha_linha_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.planilha_linha
    ADD CONSTRAINT fk_planilha_linha_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: proposta_obra fk_proposta_obra_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.proposta_obra
    ADD CONSTRAINT fk_proposta_obra_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: proposta_obra fk_proposta_obra_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.proposta_obra
    ADD CONSTRAINT fk_proposta_obra_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: proposta_obra fk_proposta_obra_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.proposta_obra
    ADD CONSTRAINT fk_proposta_obra_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: proposta_obra fk_proposta_obra_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.proposta_obra
    ADD CONSTRAINT fk_proposta_obra_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: proposta_obra fk_proposta_obra_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.proposta_obra
    ADD CONSTRAINT fk_proposta_obra_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: proposta_obra fk_proposta_obra_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.proposta_obra
    ADD CONSTRAINT fk_proposta_obra_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: quantitativo_servico fk_quantitativo_servico_documento_id_documento; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.quantitativo_servico
    ADD CONSTRAINT fk_quantitativo_servico_documento_id_documento FOREIGN KEY (documento_id) REFERENCES public.documento(id) ON DELETE CASCADE;

--
-- Name: quantitativo_servico fk_quantitativo_servico_documento_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.quantitativo_servico
    ADD CONSTRAINT fk_quantitativo_servico_documento_id_mesma_empresa FOREIGN KEY (empresa_id, documento_id) REFERENCES public.documento(empresa_id, id);

--
-- Name: quantitativo_servico fk_quantitativo_servico_empresa_id_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.quantitativo_servico
    ADD CONSTRAINT fk_quantitativo_servico_empresa_id_empresa FOREIGN KEY (empresa_id) REFERENCES public.empresa(id) ON DELETE CASCADE;

--
-- Name: quantitativo_servico fk_quantitativo_servico_obra_id_mesma_empresa; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.quantitativo_servico
    ADD CONSTRAINT fk_quantitativo_servico_obra_id_mesma_empresa FOREIGN KEY (empresa_id, obra_id) REFERENCES public.obra(empresa_id, id);

--
-- Name: quantitativo_servico fk_quantitativo_servico_obra_id_obra; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.quantitativo_servico
    ADD CONSTRAINT fk_quantitativo_servico_obra_id_obra FOREIGN KEY (obra_id) REFERENCES public.obra(id) ON DELETE CASCADE;

--
-- Name: quantitativo_servico fk_quantitativo_servico_revisado_por_usuario; Type: FK CONSTRAINT; Schema: public
--

ALTER TABLE ONLY public.quantitativo_servico
    ADD CONSTRAINT fk_quantitativo_servico_revisado_por_usuario FOREIGN KEY (revisado_por) REFERENCES public.usuario(id) ON DELETE SET NULL;

--
-- Name: armazem_graneleiro; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.armazem_graneleiro ENABLE ROW LEVEL SECURITY;

--
-- Name: campo_extraido; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.campo_extraido ENABLE ROW LEVEL SECURITY;

--
-- Name: cargo; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.cargo ENABLE ROW LEVEL SECURITY;

--
-- Name: centro_custo; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.centro_custo ENABLE ROW LEVEL SECURITY;

--
-- Name: centro_custo_descricao; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.centro_custo_descricao ENABLE ROW LEVEL SECURITY;

--
-- Name: cliente; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.cliente ENABLE ROW LEVEL SECURITY;

--
-- Name: controle_proposta; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.controle_proposta ENABLE ROW LEVEL SECURITY;

--
-- Name: empresa criar; Type: POLICY; Schema: public
--

CREATE POLICY criar ON public.empresa FOR INSERT WITH CHECK ((id = public.app_empresa_id()));

--
-- Name: grupo criar; Type: POLICY; Schema: public
--

CREATE POLICY criar ON public.grupo FOR INSERT WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: log_acesso criar; Type: POLICY; Schema: public
--

CREATE POLICY criar ON public.log_acesso FOR INSERT WITH CHECK (true);

--
-- Name: log_auditoria criar; Type: POLICY; Schema: public
--

CREATE POLICY criar ON public.log_auditoria FOR INSERT WITH CHECK (true);

--
-- Name: membro criar; Type: POLICY; Schema: public
--

CREATE POLICY criar ON public.membro FOR INSERT WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: usuario criar; Type: POLICY; Schema: public
--

CREATE POLICY criar ON public.usuario FOR INSERT WITH CHECK (((firebase_uid)::text = public.app_firebase_uid()));

--
-- Name: custo_centro_obra; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.custo_centro_obra ENABLE ROW LEVEL SECURITY;

--
-- Name: custo_insumo_referencia; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.custo_insumo_referencia ENABLE ROW LEVEL SECURITY;

--
-- Name: deposito; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.deposito ENABLE ROW LEVEL SECURITY;

--
-- Name: documento; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.documento ENABLE ROW LEVEL SECURITY;

--
-- Name: documento_texto; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.documento_texto ENABLE ROW LEVEL SECURITY;

--
-- Name: documento_vinculo; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.documento_vinculo ENABLE ROW LEVEL SECURITY;

--
-- Name: empresa editar; Type: POLICY; Schema: public
--

CREATE POLICY editar ON public.empresa FOR UPDATE USING ((id = public.app_empresa_id())) WITH CHECK ((id = public.app_empresa_id()));

--
-- Name: grupo editar; Type: POLICY; Schema: public
--

CREATE POLICY editar ON public.grupo FOR UPDATE USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: membro editar; Type: POLICY; Schema: public
--

CREATE POLICY editar ON public.membro FOR UPDATE USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: usuario editar; Type: POLICY; Schema: public
--

CREATE POLICY editar ON public.usuario FOR UPDATE USING (((id = public.app_usuario_id()) OR ((firebase_uid)::text = public.app_firebase_uid()))) WITH CHECK (((id = public.app_usuario_id()) OR ((firebase_uid)::text = public.app_firebase_uid())));

--
-- Name: empresa; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.empresa ENABLE ROW LEVEL SECURITY;

--
-- Name: estoque_movimento; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.estoque_movimento ENABLE ROW LEVEL SECURITY;

--
-- Name: estoque_saldo; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.estoque_saldo ENABLE ROW LEVEL SECURITY;

--
-- Name: grupo excluir; Type: POLICY; Schema: public
--

CREATE POLICY excluir ON public.grupo FOR DELETE USING ((empresa_id = public.app_empresa_id()));

--
-- Name: membro excluir; Type: POLICY; Schema: public
--

CREATE POLICY excluir ON public.membro FOR DELETE USING ((empresa_id = public.app_empresa_id()));

--
-- Name: fornecedor; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.fornecedor ENABLE ROW LEVEL SECURITY;

--
-- Name: funcionario; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.funcionario ENABLE ROW LEVEL SECURITY;

--
-- Name: grupo; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.grupo ENABLE ROW LEVEL SECURITY;

--
-- Name: insumo; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.insumo ENABLE ROW LEVEL SECURITY;

--
-- Name: insumo_fornecedor; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.insumo_fornecedor ENABLE ROW LEVEL SECURITY;

--
-- Name: armazem_graneleiro isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.armazem_graneleiro USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: campo_extraido isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.campo_extraido USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: cargo isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.cargo USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: centro_custo isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.centro_custo USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: centro_custo_descricao isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.centro_custo_descricao USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: cliente isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.cliente USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: controle_proposta isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.controle_proposta USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: custo_centro_obra isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.custo_centro_obra USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: custo_insumo_referencia isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.custo_insumo_referencia USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: deposito isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.deposito USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: documento isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.documento USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: documento_texto isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.documento_texto USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: documento_vinculo isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.documento_vinculo USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: estoque_movimento isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.estoque_movimento USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: estoque_saldo isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.estoque_saldo USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: fornecedor isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.fornecedor USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: funcionario isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.funcionario USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: insumo isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.insumo USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: insumo_fornecedor isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.insumo_fornecedor USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: item_planilha isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.item_planilha USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: obra isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.obra USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: obra_funcionario isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.obra_funcionario USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: obra_indicador isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.obra_indicador USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: orcamento isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.orcamento USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: orcamento_item isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.orcamento_item USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: orcamento_item_origem isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.orcamento_item_origem USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: orcamento_planilha_item isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.orcamento_planilha_item USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: orcamento_referencia isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.orcamento_referencia USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: planilha_linha isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.planilha_linha USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: proposta_obra isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.proposta_obra USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: quantitativo_servico isolamento_empresa; Type: POLICY; Schema: public
--

CREATE POLICY isolamento_empresa ON public.quantitativo_servico USING ((empresa_id = public.app_empresa_id())) WITH CHECK ((empresa_id = public.app_empresa_id()));

--
-- Name: item_busca_pendente; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.item_busca_pendente ENABLE ROW LEVEL SECURITY;

--
-- Name: item_planilha; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.item_planilha ENABLE ROW LEVEL SECURITY;

--
-- Name: empresa ler; Type: POLICY; Schema: public
--

CREATE POLICY ler ON public.empresa FOR SELECT USING (((id = public.app_empresa_id()) OR (EXISTS ( SELECT 1
   FROM public.membro m
  WHERE ((m.empresa_id = empresa.id) AND (m.usuario_id = public.app_usuario_id()) AND m.ativo)))));

--
-- Name: grupo ler; Type: POLICY; Schema: public
--

CREATE POLICY ler ON public.grupo FOR SELECT USING (((empresa_id IS NULL) OR (empresa_id = public.app_empresa_id())));

--
-- Name: log_acesso ler; Type: POLICY; Schema: public
--

CREATE POLICY ler ON public.log_acesso FOR SELECT USING (((empresa_id = public.app_empresa_id()) OR (usuario_id = public.app_usuario_id()) OR ((firebase_uid)::text = public.app_firebase_uid())));

--
-- Name: log_auditoria ler; Type: POLICY; Schema: public
--

CREATE POLICY ler ON public.log_auditoria FOR SELECT USING (((empresa_id = public.app_empresa_id()) OR (usuario_id = public.app_usuario_id())));

--
-- Name: membro ler; Type: POLICY; Schema: public
--

CREATE POLICY ler ON public.membro FOR SELECT USING (((empresa_id = public.app_empresa_id()) OR (usuario_id = public.app_usuario_id())));

--
-- Name: usuario ler; Type: POLICY; Schema: public
--

CREATE POLICY ler ON public.usuario FOR SELECT USING (((id = public.app_usuario_id()) OR ((firebase_uid)::text = public.app_firebase_uid()) OR (EXISTS ( SELECT 1
   FROM public.membro m
  WHERE ((m.usuario_id = usuario.id) AND (m.empresa_id = public.app_empresa_id()))))));

--
-- Name: log_acesso; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.log_acesso ENABLE ROW LEVEL SECURITY;

--
-- Name: log_auditoria; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.log_auditoria ENABLE ROW LEVEL SECURITY;

--
-- Name: membro; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.membro ENABLE ROW LEVEL SECURITY;

--
-- Name: obra; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.obra ENABLE ROW LEVEL SECURITY;

--
-- Name: obra_funcionario; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.obra_funcionario ENABLE ROW LEVEL SECURITY;

--
-- Name: obra_indicador; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.obra_indicador ENABLE ROW LEVEL SECURITY;

--
-- Name: orcamento; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.orcamento ENABLE ROW LEVEL SECURITY;

--
-- Name: orcamento_item; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.orcamento_item ENABLE ROW LEVEL SECURITY;

--
-- Name: orcamento_item_origem; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.orcamento_item_origem ENABLE ROW LEVEL SECURITY;

--
-- Name: orcamento_planilha_item; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.orcamento_planilha_item ENABLE ROW LEVEL SECURITY;

--
-- Name: orcamento_referencia; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.orcamento_referencia ENABLE ROW LEVEL SECURITY;

--
-- Name: planilha_linha; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.planilha_linha ENABLE ROW LEVEL SECURITY;

--
-- Name: proposta_obra; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.proposta_obra ENABLE ROW LEVEL SECURITY;

--
-- Name: quantitativo_servico; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.quantitativo_servico ENABLE ROW LEVEL SECURITY;

--
-- Name: usuario; Type: ROW SECURITY; Schema: public
--

ALTER TABLE public.usuario ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: pg_database_owner
--

GRANT USAGE ON SCHEMA public TO traco_app;

--
-- Name: FUNCTION enfileirar_item_busca(); Type: ACL; Schema: public
--

REVOKE ALL ON FUNCTION public.enfileirar_item_busca() FROM PUBLIC;

--
-- Name: FUNCTION enfileirar_itens_documento_busca(); Type: ACL; Schema: public
--

REVOKE ALL ON FUNCTION public.enfileirar_itens_documento_busca() FROM PUBLIC;

--
-- Name: FUNCTION enfileirar_itens_insumo_busca(); Type: ACL; Schema: public
--

REVOKE ALL ON FUNCTION public.enfileirar_itens_insumo_busca() FROM PUBLIC;

--
-- Name: TABLE armazem_graneleiro; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.armazem_graneleiro TO traco_app;

--
-- Name: SEQUENCE armazem_graneleiro_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.armazem_graneleiro_id_seq TO traco_app;

--
-- Name: TABLE campo_extraido; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.campo_extraido TO traco_app;

--
-- Name: SEQUENCE campo_extraido_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.campo_extraido_id_seq TO traco_app;

--
-- Name: TABLE cargo; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.cargo TO traco_app;

--
-- Name: TABLE centro_custo; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.centro_custo TO traco_app;

--
-- Name: TABLE centro_custo_descricao; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.centro_custo_descricao TO traco_app;

--
-- Name: SEQUENCE centro_custo_descricao_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.centro_custo_descricao_id_seq TO traco_app;

--
-- Name: SEQUENCE centro_custo_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.centro_custo_id_seq TO traco_app;

--
-- Name: TABLE cliente; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.cliente TO traco_app;

--
-- Name: TABLE controle_proposta; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.controle_proposta TO traco_app;

--
-- Name: SEQUENCE controle_proposta_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.controle_proposta_id_seq TO traco_app;

--
-- Name: TABLE custo_centro_obra; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.custo_centro_obra TO traco_app;

--
-- Name: SEQUENCE custo_centro_obra_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.custo_centro_obra_id_seq TO traco_app;

--
-- Name: TABLE custo_insumo_referencia; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.custo_insumo_referencia TO traco_app;

--
-- Name: SEQUENCE custo_insumo_referencia_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.custo_insumo_referencia_id_seq TO traco_app;

--
-- Name: TABLE deposito; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.deposito TO traco_app;

--
-- Name: TABLE documento; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.documento TO traco_app;

--
-- Name: SEQUENCE documento_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.documento_id_seq TO traco_app;

--
-- Name: TABLE documento_texto; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.documento_texto TO traco_app;

--
-- Name: SEQUENCE documento_texto_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.documento_texto_id_seq TO traco_app;

--
-- Name: TABLE documento_vinculo; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.documento_vinculo TO traco_app;

--
-- Name: SEQUENCE documento_vinculo_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.documento_vinculo_id_seq TO traco_app;

--
-- Name: TABLE empresa; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.empresa TO traco_app;

--
-- Name: TABLE estoque_movimento; Type: ACL; Schema: public
--

GRANT SELECT,INSERT ON TABLE public.estoque_movimento TO traco_app;

--
-- Name: SEQUENCE estoque_movimento_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.estoque_movimento_id_seq TO traco_app;

--
-- Name: TABLE estoque_saldo; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.estoque_saldo TO traco_app;

--
-- Name: TABLE fornecedor; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.fornecedor TO traco_app;

--
-- Name: TABLE funcionario; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.funcionario TO traco_app;

--
-- Name: TABLE grupo; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.grupo TO traco_app;

--
-- Name: TABLE grupo_permissao; Type: ACL; Schema: public
--

GRANT SELECT ON TABLE public.grupo_permissao TO traco_app;

--
-- Name: TABLE insumo; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.insumo TO traco_app;

--
-- Name: TABLE insumo_fornecedor; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.insumo_fornecedor TO traco_app;

--
-- Name: SEQUENCE item_busca_pendente_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.item_busca_pendente_id_seq TO traco_app;

--
-- Name: TABLE item_planilha; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.item_planilha TO traco_app;

--
-- Name: SEQUENCE item_planilha_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.item_planilha_id_seq TO traco_app;

--
-- Name: TABLE log_acesso; Type: ACL; Schema: public
--

GRANT SELECT,INSERT ON TABLE public.log_acesso TO traco_app;

--
-- Name: SEQUENCE log_acesso_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.log_acesso_id_seq TO traco_app;

--
-- Name: TABLE log_auditoria; Type: ACL; Schema: public
--

GRANT SELECT,INSERT ON TABLE public.log_auditoria TO traco_app;

--
-- Name: SEQUENCE log_auditoria_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.log_auditoria_id_seq TO traco_app;

--
-- Name: TABLE membro; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.membro TO traco_app;

--
-- Name: TABLE obra; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.obra TO traco_app;

--
-- Name: TABLE obra_funcionario; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.obra_funcionario TO traco_app;

--
-- Name: SEQUENCE obra_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.obra_id_seq TO traco_app;

--
-- Name: TABLE obra_indicador; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.obra_indicador TO traco_app;

--
-- Name: SEQUENCE obra_indicador_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.obra_indicador_id_seq TO traco_app;

--
-- Name: TABLE orcamento; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.orcamento TO traco_app;

--
-- Name: TABLE orcamento_item; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.orcamento_item TO traco_app;

--
-- Name: TABLE orcamento_item_origem; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.orcamento_item_origem TO traco_app;

--
-- Name: TABLE orcamento_planilha_item; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.orcamento_planilha_item TO traco_app;

--
-- Name: SEQUENCE orcamento_planilha_item_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.orcamento_planilha_item_id_seq TO traco_app;

--
-- Name: TABLE orcamento_referencia; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.orcamento_referencia TO traco_app;

--
-- Name: TABLE permissao; Type: ACL; Schema: public
--

GRANT SELECT ON TABLE public.permissao TO traco_app;

--
-- Name: TABLE planilha_linha; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.planilha_linha TO traco_app;

--
-- Name: SEQUENCE planilha_linha_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.planilha_linha_id_seq TO traco_app;

--
-- Name: TABLE plano; Type: ACL; Schema: public
--

GRANT SELECT ON TABLE public.plano TO traco_app;

--
-- Name: TABLE proposta_obra; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.proposta_obra TO traco_app;

--
-- Name: SEQUENCE proposta_obra_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.proposta_obra_id_seq TO traco_app;

--
-- Name: TABLE quantitativo_servico; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.quantitativo_servico TO traco_app;

--
-- Name: SEQUENCE quantitativo_servico_id_seq; Type: ACL; Schema: public
--

GRANT SELECT,USAGE ON SEQUENCE public.quantitativo_servico_id_seq TO traco_app;

--
-- Name: TABLE usuario; Type: ACL; Schema: public
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.usuario TO traco_app;

--
-- PostgreSQL database dump complete
--

-- Dados iniciais: planos, grupos de sistema, permissões e a matriz grupo x permissão.
INSERT INTO public.plano (codigo, nome, max_usuarios, max_buscas_mes) VALUES
  ('free', 'Free', 3, 100),
  ('pro', 'Pro', 20, 2000),
  ('enterprise', 'Enterprise', NULL, NULL)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.grupo (empresa_id, codigo, nome, descricao) VALUES
  (NULL, 'admin', 'Administrador', 'Gerencia a empresa, os usuários, a base de dados e os logs'),
  (NULL, 'comercial', 'Comercial', 'Busca referências, monta e exporta orçamentos, vê preços'),
  (NULL, 'engenheiro', 'Engenheiro', 'Consulta e importa referências técnicas, sem acesso a preços')
ON CONFLICT (empresa_id, codigo) DO NOTHING;

INSERT INTO public.permissao (codigo, descricao) VALUES
  ('empresa:editar', 'Editar dados da empresa'),
  ('membro:gerenciar', 'Adicionar, remover e trocar grupo de usuários'),
  ('log:ver', 'Ver logs de acesso e auditoria da empresa'),
  ('projeto:ver', 'Ver projetos e itens de planilha'),
  ('projeto:importar', 'Importar planilhas e documentos'),
  ('projeto:exportar', 'Exportar PDF de projetos'),
  ('orcamento:ver', 'Ver orçamentos da empresa'),
  ('orcamento:criar', 'Criar e editar orçamentos'),
  ('orcamento:exportar', 'Exportar orçamentos'),
  ('preco:ver', 'Ver custos e preços'),
  ('obra:ver', 'Ver obras'),
  ('obra:gerenciar', 'Criar e editar obras e alocar funcionários'),
  ('cliente:ver', 'Ver clientes'),
  ('cliente:gerenciar', 'Criar e editar clientes'),
  ('fornecedor:ver', 'Ver fornecedores'),
  ('fornecedor:gerenciar', 'Criar e editar fornecedores'),
  ('insumo:ver', 'Ver o catálogo de insumos'),
  ('insumo:gerenciar', 'Criar e editar insumos e preços por fornecedor'),
  ('estoque:ver', 'Ver saldos e movimentos de estoque'),
  ('estoque:movimentar', 'Lançar entradas, saídas e ajustes de estoque'),
  ('funcionario:ver', 'Ver funcionários e cargos'),
  ('funcionario:gerenciar', 'Criar e editar funcionários e cargos')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.grupo_permissao (grupo_id, permissao_id)
SELECT g.id, p.id
FROM public.grupo g
JOIN public.permissao p ON true
WHERE g.empresa_id IS NULL AND (
  g.codigo = 'admin'
  OR (g.codigo = 'comercial' AND p.codigo IN (
    'projeto:ver', 'projeto:exportar', 'orcamento:ver', 'orcamento:criar', 'orcamento:exportar',
    'preco:ver', 'obra:ver', 'cliente:ver', 'cliente:gerenciar', 'fornecedor:ver', 'insumo:ver',
    'estoque:ver'))
  OR (g.codigo = 'engenheiro' AND p.codigo IN (
    'projeto:ver', 'projeto:importar', 'projeto:exportar', 'orcamento:ver', 'obra:ver',
    'obra:gerenciar', 'fornecedor:ver', 'insumo:ver', 'insumo:gerenciar', 'estoque:ver',
    'estoque:movimentar', 'funcionario:ver'))
)
ON CONFLICT DO NOTHING;
