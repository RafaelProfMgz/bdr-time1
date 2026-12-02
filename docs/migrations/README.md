# Migrations: autenticação, empresas e permissões (MVP)

Especificação do banco para o primeiro entregável: **o usuário consegue logar** (e-mail e senha, Google ou Microsoft) e o backend sabe quem ele é, a que empresa pertence e o que pode fazer.

## Divisão de responsabilidades

| Firebase Authentication (autenticação) | Traço: backend + Postgres (autorização) |
|---|---|
| Cadastro, login com e-mail e senha, Google e Microsoft | Empresas e planos |
| Senha, política de senha, recuperação de senha | Vínculo do usuário com cada empresa (`membro`) |
| Verificação de e-mail | Grupos e permissões |
| Sessão, renovação do token e logout | Empresa ativa em cada requisição |
| Bloqueio de conta e revogação de sessões | Log de acesso visto pelo backend e log de auditoria |
| Tentativas de login com falha | |

O banco do Traço **não guarda senha, sessão nem token**. Ele só conhece o `firebase_uid`.

> Estes arquivos `.sql` são a **especificação**. Não rode direto em produção.
> Quem aplica as migrações é o **Prisma** (`backend/prisma/migrations/`). A `0_base` reúne o schema que estes arquivos especificam; mudanças novas entram como migração Prisma (ver `backend/prisma/README.md`).

## Arquivos

| Ordem | Arquivo | Revisão Alembic sugerida | Conteúdo |
|---|---|---|---|
| 1 | [0001_plano_empresa.sql](0001_plano_empresa.sql) | `0002_plano_empresa` | `plano`, `empresa` |
| 2 | [0002_usuario.sql](0002_usuario.sql) | `0003_usuario` | `usuario` |
| 3 | [0003_grupo_permissao_membro.sql](0003_grupo_permissao_membro.sql) | `0004_grupo_permissao_membro` | `grupo`, `permissao`, `grupo_permissao`, `membro` |
| 4 | [0004_logs.sql](0004_logs.sql) | `0005_logs` | `log_acesso`, `log_auditoria` |
| 5 | [0005_seed.sql](0005_seed.sql) | `0006_seed_acesso` | 3 planos, 3 grupos, 10 permissões e a matriz grupo × permissão |

A revisão `0001_inicial` (tabelas `obra` e `documento`) já existe no backend; a cadeia continua a partir dela.

Os 5 arquivos foram testados em Postgres 16: criam tudo sem erro, o seed roda duas vezes sem duplicar e as constraints barram e-mail com maiúscula, permissão fora do formato, método de login desconhecido, grupo duplicado, CNPJ inválido e uma segunda linha de `login` para a mesma sessão.

## Modelo

```mermaid
erDiagram
    plano ||--o{ empresa : "assina"
    empresa ||--o{ membro : "tem"
    usuario ||--o{ membro : "participa"
    grupo ||--o{ membro : "define"
    grupo ||--o{ grupo_permissao : ""
    permissao ||--o{ grupo_permissao : ""
    empresa |o--o{ grupo : "grupos personalizados (pós-MVP)"

    plano { uuid id PK
            varchar codigo UK
            int max_usuarios
            int max_buscas_mes }
    empresa { uuid id PK
              varchar nome
              char cnpj UK
              uuid plano_id FK
              bool ativa }
    usuario { uuid id PK
              varchar firebase_uid UK
              varchar email "cópia do Firebase"
              varchar nome "cópia do Firebase" }
    membro { uuid id PK
             uuid empresa_id FK
             uuid usuario_id FK
             uuid grupo_id FK
             bool ativo }
    grupo { uuid id PK
            uuid empresa_id FK "NULL = grupo do sistema"
            varchar codigo }
    permissao { uuid id PK
                varchar codigo UK "recurso:acao" }
    log_acesso { bigint id PK
                 uuid usuario_id
                 varchar firebase_uid
                 varchar evento
                 varchar metodo
                 timestamptz auth_time }
    log_auditoria { bigint id PK
                    uuid empresa_id
                    varchar acao
                    varchar entidade
                    jsonb dados_antes
                    jsonb dados_depois }
```

| Tabela | Para que serve |
|---|---|
| `plano` | Planos do SaaS e seus limites. `NULL` no limite = ilimitado. Sem cobrança no MVP. |
| `empresa` | O tenant. Todo dado de negócio futuro (obras, orçamentos) terá `empresa_id`. |
| `usuario` | Vínculo com a conta do Firebase (`firebase_uid`). Global: pode estar em várias empresas. E-mail e nome são cópia do token, só para exibição. |
| `membro` | O acesso: liga usuário, empresa e grupo. Desativar o membro corta o acesso só àquela empresa. |
| `grupo` | Grupo de permissões: `admin`, `comercial`, `engenheiro`. Cada membro está em um grupo por empresa. `empresa_id NULL` = grupo padrão do sistema. |
| `permissao` | Ações no formato `recurso:acao` (ex.: `orcamento:criar`). O código checa a permissão, nunca o nome do grupo. |
| `grupo_permissao` | Quais permissões cada grupo tem. Matriz inicial em `0005_seed.sql`. |
| `log_acesso` | O que o backend vê: nova sessão (`login`), troca de empresa e acesso negado. Falhas de senha ficam no Firebase. |
| `log_auditoria` | Cada criação, alteração e exclusão: quem, o quê, valor antes e depois. |

### Grupos e permissões

| Grupo | Quem é | Resumo do acesso |
|---|---|---|
| `admin` | Administrador da empresa no Traço | Tudo: empresa, usuários, logs, importação, orçamentos e preços |
| `comercial` | Comercial e orçamentistas | Busca projetos, monta, salva e exporta orçamentos, vê preços |
| `engenheiro` | Engenharia, planejamento e projetos | Consulta e importa projetos, vê orçamentos, **não vê preços** |

| Permissão | admin | comercial | engenheiro |
|---|:-:|:-:|:-:|
| `empresa:editar` | ✓ | | |
| `membro:gerenciar` | ✓ | | |
| `log:ver` | ✓ | | |
| `projeto:ver` | ✓ | ✓ | ✓ |
| `projeto:importar` | ✓ | | ✓ |
| `projeto:exportar` | ✓ | ✓ | ✓ |
| `orcamento:ver` | ✓ | ✓ | ✓ |
| `orcamento:criar` | ✓ | ✓ | |
| `orcamento:exportar` | ✓ | ✓ | |
| `preco:ver` | ✓ | ✓ | |

Para mudar o que um grupo pode fazer, basta alterar `grupo_permissao`, sem mexer no código: o backend checa a permissão (`exigir_permissao("orcamento:criar")`), nunca o nome do grupo.

## Fluxo de login

```text
Front (Next.js)                          Backend (FastAPI)                          Banco
───────────────                          ─────────────────                          ─────
1. Firebase SDK: signInWith... (senha,
   Google ou Microsoft). Erros de senha,
   e-mail não verificado e conta
   bloqueada são tratados aqui.
2. a cada chamada: getIdToken()
   (o SDK renova o token sozinho)
3. GET /auth/me ──Bearer token──────────> 4. verify_id_token(check_revoked=True)
                                             inválido, expirado, revogado
                                             ou conta desativada? 401
                                          5. upsert de usuario por firebase_uid      ─> usuario
                                             (atualiza cópia de email e nome)
                                          6. INSERT log_acesso 'login' com auth_time ─> log_acesso
                                             ON CONFLICT DO NOTHING
                                             (1 linha por sessão)
                                          7. membros ativos de empresas ativas,       ─> membro, empresa,
                                             com grupo e permissões                      grupo, permissao
<── usuario + empresas + permissões ───── 8. 200
9. sem empresa? tela "Criar empresa"
   com empresa? Dashboard
10. sair: signOut() do Firebase, sem chamar o backend
```

Os passos 4 a 6 ficam numa dependência do FastAPI (`get_usuario_atual`) e rodam em **toda** rota protegida, não só no `/auth/me`. Assim o primeiro request de cada sessão já cria o usuário e registra o login, seja qual for a rota.

Dados que vêm do ID token do Firebase:

| Claim | Uso |
|---|---|
| `uid` | `usuario.firebase_uid` e `log_acesso.firebase_uid` |
| `email` (gravar em minúsculas) | `usuario.email` |
| `name` | `usuario.nome` |
| `email_verified` | Não é gravado. Se a empresa exigir e-mail verificado, o backend recusa com 403 quando vier `false` |
| `auth_time` | `log_acesso.auth_time`: identifica a sessão. Muda só quando a pessoa faz login de novo |
| `firebase.sign_in_provider` (`password`, `google.com`, `microsoft.com`) | `log_acesso.metodo` |

### Qual empresa está ativa na requisição

- O front manda o header `X-Empresa-Id` com a empresa escolhida.
- O backend **sempre** confere se existe `membro` ativo daquele usuário naquela empresa. Sem vínculo: 403 e `log_acesso(evento='acesso_negado', motivo='sem_vinculo')`.
- Se o usuário tem uma empresa só, o header é opcional.
- O `empresa_id` nunca vem do corpo da requisição nem de parâmetro de URL.

Consulta que resolve usuário, empresa e permissões numa ida ao banco:

```sql
SELECT e.id AS empresa_id, e.nome, g.codigo AS grupo,
       array_agg(pe.codigo ORDER BY pe.codigo) AS permissoes
FROM usuario u
JOIN membro m          ON m.usuario_id = u.id AND m.ativo
JOIN empresa e         ON e.id = m.empresa_id AND e.ativa
JOIN grupo g          ON g.id = m.grupo_id
JOIN grupo_permissao pp ON pp.grupo_id = g.id
JOIN permissao pe      ON pe.id = pp.permissao_id
WHERE u.firebase_uid = :firebase_uid
GROUP BY e.id, e.nome, g.codigo;
```

## Endpoints mínimos

| Método | Rota | Permissão | O que faz |
|---|---|---|---|
| `GET` | `/auth/me` | token válido | Usuário, empresas e permissões. O front chama logo após o login. |
| `POST` | `/empresas` | token válido | Onboarding: cria empresa no plano `free` e torna o usuário `admin`. Grava `log_auditoria`. |
| `GET` | `/empresas/{id}/membros` | `membro:gerenciar` | Lista membros da empresa. |
| `POST` | `/empresas/{id}/membros` | `membro:gerenciar` | Adiciona pessoa por e-mail com um grupo. Respeita `plano.max_usuarios`. Ver "Adicionar membro" abaixo. |
| `DELETE` | `/empresas/{id}/membros/{membro_id}` | `membro:gerenciar` | Desativa o membro (`ativo = false`). A conta no Firebase continua existindo. |

Não existe endpoint de login, cadastro, troca de senha nem logout no backend: tudo isso é chamada do SDK do Firebase no front.

### Adicionar membro

1. O backend busca a conta no Firebase com `auth.get_user_by_email(email)`.
2. Se não existir, cria com `auth.create_user(email=...)`, sem senha, e gera o link de definição de senha com `auth.generate_password_reset_link(email)`. O envio do link é o convite (no MVP, o próprio Firebase pode mandar o e-mail pelo front com `sendPasswordResetEmail`).
3. Faz o upsert em `usuario` com o `uid` retornado e cria o `membro`.
4. Grava `log_auditoria(acao='criar', entidade='membro')`.

Quem entrar depois com Google ou Microsoft usando o mesmo e-mail cai na mesma conta, desde que a vinculação de contas por e-mail esteja ativa (ver "Configuração do Firebase").

## Regras para quem implementar

**Modelos e migrações**
- Seguir o padrão do backend: `TimestampMixin` (`criado_em`, `atualizado_em`), naming convention de `app/db/base.py` e nomes em português.
- `atualizado_em` é atualizado pela aplicação (`onupdate` do SQLAlchemy), não por trigger.
- Toda revisão precisa de `downgrade()`: derrubar as tabelas na ordem inversa (logs → membro → grupo_permissao → permissao → grupo → usuario → empresa → plano).
- `UNIQUE NULLS NOT DISTINCT` em `grupo` exige Postgres 15+ (local e RDS usam 16). No Alembic: `sa.UniqueConstraint(..., postgresql_nulls_not_distinct=True)`.
- `gen_random_uuid()` é nativo no Postgres 13+; não precisa de extensão.

**Configuração do Firebase (console)**
- Ativar os provedores **E-mail/senha**, **Google** e **Microsoft**. O Microsoft exige registrar um app no Microsoft Entra ID e colar client ID e secret no provedor `microsoft.com`.
- Manter **"Vincular contas que usam o mesmo e-mail"** (uma conta por e-mail). Assim, senha, Google e Microsoft do mesmo e-mail viram um único `uid`.
- Em **Domínios autorizados**, incluir `localhost` e o domínio da Vercel.
- Definir a política de senha (tamanho mínimo) e ativar a proteção contra enumeração de e-mail.
- Modelos de e-mail (verificação, redefinição de senha) em português.

**Segurança no backend**
- Validar o token com `firebase_admin.auth.verify_id_token(token, check_revoked=True)` em toda rota protegida. O `check_revoked` também barra conta desativada no Firebase. Ele faz uma chamada ao Firebase; se pesar, guardar o resultado por `uid` em cache de até 5 minutos.
- Bloquear uma pessoa no sistema todo: `auth.update_user(uid, disabled=True)` e `auth.revoke_refresh_tokens(uid)` no Firebase. Bloquear só numa empresa: `membro.ativo = false`.
- Não usar custom claims do Firebase para empresa ou grupo: o usuário pode ter várias empresas, e a mudança só vale quando o token renova. A autorização fica no banco.
- Credencial do Firebase Admin (service account) vem de variável de ambiente ou Secrets Manager. Nunca no repositório.
- Nunca logar o ID token nem o corpo da requisição.

**Logs**
- `log_acesso` e `log_auditoria` só recebem `INSERT`. Em produção, o usuário do banco da aplicação deve ter só `INSERT` e `SELECT` nelas.
- Não têm FK de propósito: o log precisa sobreviver à exclusão do usuário.
- Tentativas de login com falha (senha errada, conta bloqueada) não chegam ao backend. Para consultá-las, usar os logs do Firebase (requer o upgrade para Identity Platform, que pede o plano Blaze, e o Cloud Logging ativado).
- `log_auditoria.dados_antes` e `dados_depois` não guardam token, senha nem conteúdo de documento.

## Pronto quando

- [ ] `uv run alembic upgrade head` cria as 9 tabelas e o seed; `alembic downgrade 0001_inicial` remove tudo sem erro.
- [ ] Login com e-mail e senha, Google e Microsoft cria o `usuario` no primeiro acesso e só atualiza nos seguintes.
- [ ] Cada login gera **uma** linha `login` em `log_acesso` com o método correto, mesmo com várias requisições na mesma sessão.
- [ ] Token inválido, expirado ou de conta desativada no Firebase retorna 401.
- [ ] Logout (`signOut`) e recuperação de senha funcionam só com o Firebase, sem endpoint no backend.
- [ ] Usuário sem empresa cai na tela "Criar empresa" e vira `admin` dela.
- [ ] Requisição com `X-Empresa-Id` de uma empresa da qual o usuário não é membro retorna 403 (teste automatizado).
- [ ] Usuário do grupo `comercial` recebe 403 em `POST /empresas/{id}/membros`, e do grupo `engenheiro` não recebe preços nas respostas (testes automatizados).
- [ ] Testes não chamam o Firebase real: mockar `verify_id_token`.

## Próximas migrações (fora deste entregável)

1. Adicionar `empresa_id` (FK para `empresa`, `NOT NULL`, índice composto começando por ele) em `obra`, `documento` e nas tabelas futuras de itens e orçamentos.
2. Ativar Row Level Security no Postgres quando houver mais de uma empresa real em produção.
3. Particionar `log_acesso` e `log_auditoria` por mês quando passarem de alguns milhões de linhas.
4. Convite com aceite (tabela `convite` com status e validade), se o fluxo do item "Adicionar membro" não bastar.
