-- 0004: log de acesso e log de auditoria
-- Alembic: revision "0005_logs", down_revision "0004_grupo_permissao_membro"
--
-- As duas tabelas só recebem INSERT. A aplicação nunca faz UPDATE nem DELETE nelas.
-- Chave bigint (identity) em vez de uuid: tabela de alto volume, inserção sequencial e índice menor.
-- Não há FK para usuario/empresa de propósito: o log precisa sobreviver à exclusão do usuário.
--
-- O login acontece no Firebase, entre o navegador e o Google; o backend não vê a tentativa.
-- Por isso log_acesso registra o que o backend enxerga:
--   'login'          primeira requisição de uma nova sessão (auth_time novo no token)
--   'troca_empresa'  usuário mudou a empresa ativa
--   'acesso_negado'  token válido, mas sem vínculo ativo com a empresa ou sem a permissão
-- Senha errada e conta bloqueada ficam nos logs do próprio Firebase.

CREATE TABLE log_acesso (
    id              bigint        GENERATED ALWAYS AS IDENTITY,
    usuario_id      uuid,
    empresa_id      uuid,                           -- empresa ativa na requisição, se houver
    firebase_uid    varchar(128)  NOT NULL,
    evento          varchar(30)   NOT NULL,
    metodo          varchar(30),                    -- claim firebase.sign_in_provider
    auth_time       timestamptz,                    -- claim auth_time: quando o login aconteceu
    motivo          varchar(255),                   -- ex.: 'sem_vinculo', 'sem_permissao:preco:ver'
    ip              inet,
    user_agent      varchar(512),
    criado_em       timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT pk_log_acesso PRIMARY KEY (id),
    CONSTRAINT ck_log_acesso_evento CHECK (
        evento IN ('login', 'troca_empresa', 'acesso_negado')
    ),
    CONSTRAINT ck_log_acesso_metodo CHECK (
        metodo IS NULL OR metodo IN ('password', 'google.com', 'microsoft.com')
    ),
    CONSTRAINT ck_log_acesso_login_tem_auth_time CHECK (evento <> 'login' OR auth_time IS NOT NULL)
);

-- Garante uma linha de 'login' por sessão do Firebase, mesmo com várias requisições em paralelo.
-- O backend faz INSERT ... ON CONFLICT DO NOTHING a cada requisição autenticada.
CREATE UNIQUE INDEX uq_log_acesso_sessao ON log_acesso (firebase_uid, auth_time)
    WHERE evento = 'login';

CREATE INDEX ix_log_acesso_usuario_id ON log_acesso (usuario_id, criado_em DESC);
CREATE INDEX ix_log_acesso_empresa_id ON log_acesso (empresa_id, criado_em DESC);

CREATE TABLE log_auditoria (
    id              bigint        GENERATED ALWAYS AS IDENTITY,
    empresa_id      uuid,                           -- NULL para ações globais (ex.: plano)
    usuario_id      uuid,                           -- quem fez a ação
    acao            varchar(30)   NOT NULL,
    entidade        varchar(60)   NOT NULL,         -- nome da tabela, ex.: 'membro'
    entidade_id     varchar(64)   NOT NULL,         -- id do registro afetado (texto: aceita uuid e int)
    dados_antes     jsonb,                          -- NULL em 'criar'
    dados_depois    jsonb,                          -- NULL em 'excluir'
    ip              inet,
    criado_em       timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT pk_log_auditoria PRIMARY KEY (id),
    CONSTRAINT ck_log_auditoria_acao CHECK (acao IN ('criar', 'alterar', 'excluir'))
);

CREATE INDEX ix_log_auditoria_empresa_id ON log_auditoria (empresa_id, criado_em DESC);
CREATE INDEX ix_log_auditoria_entidade ON log_auditoria (entidade, entidade_id);
