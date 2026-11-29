# Autenticação com Firebase

O login acontece no Firebase (e-mail e senha, Google, Microsoft). O backend só recebe o **ID token**, valida e descobre quem é a pessoa, em quais empresas está e o que pode fazer. Desenho completo e regras: [migrations/README.md](migrations/README.md).

## 1. Criar e configurar o projeto no Firebase

1. [console.firebase.google.com](https://console.firebase.google.com) → **Adicionar projeto**. Anote o **ID do projeto** (ex.: `traco-mvp`).
2. **Authentication → Método de login**, ativar:
   - **E-mail/senha**
   - **Google**
   - **Microsoft**: exige registrar um app no Microsoft Entra ID e colar o client ID e o secret.
3. **Authentication → Configurações**:
   - **Domínios autorizados**: `localhost` e o domínio da Vercel.
   - **Vinculação de contas**: manter "Vincular contas que usam o mesmo e-mail".
   - Ativar a **proteção contra enumeração de e-mail** e definir a política de senha.
4. **Configurações do projeto → Geral → Seus apps → Web (`</>`)**: registrar o app. Os valores de `firebaseConfig` vão para o front (são públicos).
5. **Configurações do projeto → Contas de serviço → Gerar nova chave privada** (opcional no começo): o JSON baixado é **segredo**. Nunca commitar.

## 2. Configurar o backend

Em `backend/.env` (lido pelo `docker compose` e pelo `uv run`). No front, a chave web vai em `frontend/.env.local` (`NEXT_PUBLIC_FIREBASE_API_KEY`) e, na Vercel, nas variáveis do projeto:

```bash
FIREBASE_PROJECT_ID=traco-mvp
# opcional: conteúdo do JSON da service account, numa linha só
FIREBASE_CREDENTIALS_JSON='{"type":"service_account",...}'
```

| Variável | Sem ela |
|---|---|
| `FIREBASE_PROJECT_ID` | Toda rota protegida falha (obrigatória) |
| `FIREBASE_CREDENTIALS_JSON` | O token é validado pela assinatura, mas sessão revogada e conta desativada no Firebase não são barradas até o token expirar (até 1 h) |
| `FIREBASE_AUTH_EMULATOR_HOST` | Usa o projeto real. Com `localhost:9099`, aceita tokens do emulador local |

Na AWS, `FIREBASE_CREDENTIALS_JSON` vem do Secrets Manager.

## 3. Rotas

| Método | Rota | Exige | O que faz |
|---|---|---|---|
| `GET` | `/auth/me` | token | Usuário e empresas com grupo e permissões. Chamar logo após o login |
| `POST` | `/empresas` | token | Cria a empresa (plano free) e torna quem criou `admin` |
| `GET` | `/membros` | `membro:gerenciar` | Membros da empresa ativa |

Toda rota protegida recebe `Authorization: Bearer <ID token>`. Rotas de empresa também recebem `X-Empresa-Id` (opcional se o usuário só tem uma empresa). Não há rota de login, cadastro, senha ou logout: tudo é chamada do SDK do Firebase no front.

Respostas: `401` token ausente, inválido, expirado ou revogado; `403` sem vínculo com a empresa ou sem a permissão (registrado em `log_acesso`); `400` usuário com várias empresas sem `X-Empresa-Id`.

## 4. No front

```ts
const cred = await signInWithEmailAndPassword(auth, email, senha); // ou signInWithPopup
const token = await cred.user.getIdToken();          // o SDK renova sozinho; chame a cada requisição
const me = await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
// me.empresas vazio → tela "Criar empresa" (POST /empresas); senão → dashboard
```

Sair: `signOut(auth)`, sem chamar o backend. Recuperar senha: `sendPasswordResetEmail(auth, email)`.
