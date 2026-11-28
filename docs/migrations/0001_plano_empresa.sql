-- 0001: planos do SaaS e empresas (tenants)
-- Alembic: revision "0002_plano_empresa", down_revision "0001_inicial"

CREATE TABLE plano (
    id              uuid         NOT NULL DEFAULT gen_random_uuid(),
    codigo          varchar(40)  NOT NULL,          -- 'free', 'pro', 'enterprise'
    nome            varchar(80)  NOT NULL,
    max_usuarios    integer,                        -- NULL = ilimitado
    max_buscas_mes  integer,                        -- NULL = ilimitado
    ativo           boolean      NOT NULL DEFAULT true,
    criado_em       timestamptz  NOT NULL DEFAULT now(),
    atualizado_em   timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT pk_plano PRIMARY KEY (id),
    CONSTRAINT uq_plano_codigo UNIQUE (codigo),
    CONSTRAINT ck_plano_limites_positivos CHECK (
        (max_usuarios IS NULL OR max_usuarios > 0)
        AND (max_buscas_mes IS NULL OR max_buscas_mes > 0)
    )
);

CREATE TABLE empresa (
    id              uuid          NOT NULL DEFAULT gen_random_uuid(),
    nome            varchar(200)  NOT NULL,
    cnpj            char(14),                       -- só dígitos; opcional no MVP
    plano_id        uuid          NOT NULL,
    ativa           boolean       NOT NULL DEFAULT true,
    criado_em       timestamptz   NOT NULL DEFAULT now(),
    atualizado_em   timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT pk_empresa PRIMARY KEY (id),
    CONSTRAINT uq_empresa_cnpj UNIQUE (cnpj),
    CONSTRAINT fk_empresa_plano_id_plano FOREIGN KEY (plano_id) REFERENCES plano (id),
    CONSTRAINT ck_empresa_cnpj_digitos CHECK (cnpj IS NULL OR cnpj ~ '^[0-9]{14}$')
);

CREATE INDEX ix_empresa_plano_id ON empresa (plano_id);
