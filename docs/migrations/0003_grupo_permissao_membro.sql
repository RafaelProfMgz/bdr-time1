-- 0003: grupos, permissões e vínculo usuário x empresa
-- Alembic: revision "0004_grupo_permissao_membro", down_revision "0003_usuario"

-- Grupo com empresa_id NULL = grupo padrão do sistema (admin, comercial, engenheiro).
-- Cada membro pertence a um grupo por empresa; as permissões vêm do grupo.
-- Grupo com empresa_id preenchido = grupo personalizado da empresa (pós-MVP, a estrutura já aceita).
CREATE TABLE grupo (
    id              uuid          NOT NULL DEFAULT gen_random_uuid(),
    empresa_id      uuid,
    codigo          varchar(40)   NOT NULL,
    nome            varchar(80)   NOT NULL,
    descricao       varchar(255),
    criado_em       timestamptz   NOT NULL DEFAULT now(),
    atualizado_em   timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT pk_grupo PRIMARY KEY (id),
    CONSTRAINT fk_grupo_empresa_id_empresa FOREIGN KEY (empresa_id)
        REFERENCES empresa (id) ON DELETE CASCADE,
    -- NULLS NOT DISTINCT (Postgres 15+): impede dois grupos de sistema com o mesmo código
    CONSTRAINT uq_grupo_empresa_id UNIQUE NULLS NOT DISTINCT (empresa_id, codigo)
);

-- Permissão no formato "recurso:acao", ex.: "orcamento:criar".
CREATE TABLE permissao (
    id              uuid          NOT NULL DEFAULT gen_random_uuid(),
    codigo          varchar(80)   NOT NULL,
    descricao       varchar(255),
    criado_em       timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT pk_permissao PRIMARY KEY (id),
    CONSTRAINT uq_permissao_codigo UNIQUE (codigo),
    CONSTRAINT ck_permissao_formato CHECK (codigo ~ '^[a-z_]+:[a-z_]+$')
);

CREATE TABLE grupo_permissao (
    grupo_id        uuid NOT NULL,
    permissao_id    uuid NOT NULL,
    CONSTRAINT pk_grupo_permissao PRIMARY KEY (grupo_id, permissao_id),
    CONSTRAINT fk_grupo_permissao_grupo_id_grupo FOREIGN KEY (grupo_id)
        REFERENCES grupo (id) ON DELETE CASCADE,
    CONSTRAINT fk_grupo_permissao_permissao_id_permissao FOREIGN KEY (permissao_id)
        REFERENCES permissao (id) ON DELETE CASCADE
);

CREATE INDEX ix_grupo_permissao_permissao_id ON grupo_permissao (permissao_id);

-- Membro = acesso de um usuário a uma empresa, com um grupo.
CREATE TABLE membro (
    id              uuid          NOT NULL DEFAULT gen_random_uuid(),
    empresa_id      uuid          NOT NULL,
    usuario_id      uuid          NOT NULL,
    grupo_id        uuid          NOT NULL,
    ativo           boolean       NOT NULL DEFAULT true,
    criado_em       timestamptz   NOT NULL DEFAULT now(),
    atualizado_em   timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT pk_membro PRIMARY KEY (id),
    CONSTRAINT uq_membro_empresa_id UNIQUE (empresa_id, usuario_id),
    CONSTRAINT fk_membro_empresa_id_empresa FOREIGN KEY (empresa_id)
        REFERENCES empresa (id) ON DELETE CASCADE,
    CONSTRAINT fk_membro_usuario_id_usuario FOREIGN KEY (usuario_id)
        REFERENCES usuario (id) ON DELETE CASCADE,
    CONSTRAINT fk_membro_grupo_id_grupo FOREIGN KEY (grupo_id) REFERENCES grupo (id)
);

CREATE INDEX ix_membro_usuario_id ON membro (usuario_id);
CREATE INDEX ix_membro_grupo_id ON membro (grupo_id);
