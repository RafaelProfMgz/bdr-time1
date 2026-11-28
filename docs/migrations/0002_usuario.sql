-- 0002: usuários (vínculo com o Firebase)
-- Alembic: revision "0003_usuario", down_revision "0002_plano_empresa"
--
-- Toda a autenticação é do Firebase: cadastro, senha, login social, verificação de e-mail,
-- recuperação de senha, sessão, logout e bloqueio de conta. Nada disso é guardado aqui.
-- Esta tabela só liga o firebase_uid às empresas e grupos do Traço (autorização).
-- email e nome são cópia do token, atualizada a cada acesso, usada para exibir e listar membros.
-- A fonte da verdade desses dados é o Firebase.

CREATE TABLE usuario (
    id               uuid          NOT NULL DEFAULT gen_random_uuid(),
    firebase_uid     varchar(128)  NOT NULL,        -- claim "uid" do ID token
    email            varchar(320)  NOT NULL,        -- cópia do Firebase, em minúsculas
    nome             varchar(200),                  -- cópia do Firebase
    criado_em        timestamptz   NOT NULL DEFAULT now(),
    atualizado_em    timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT pk_usuario PRIMARY KEY (id),
    CONSTRAINT uq_usuario_firebase_uid UNIQUE (firebase_uid),
    CONSTRAINT ck_usuario_email_minusculo CHECK (email = lower(email))
);

-- Sem UNIQUE no e-mail: quem garante unicidade é o Firebase, e a cópia local pode ficar
-- defasada por alguns instantes quando o usuário troca de e-mail.
CREATE INDEX ix_usuario_email ON usuario (email);
