# Escolher arquivos do OneDrive: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Botão "Do OneDrive" que abre o seletor da Microsoft, baixa no navegador os arquivos escolhidos e os entrega como `File` aos fluxos atuais de anexo e de importação.

**Architecture:** Só no front. `lib/onedrive.ts` tem as funções puras: configuração, validação do item, download e mensagens de erro. `lib/onedrive-seletor.ts` cuida do login MSAL e do protocolo do File Picker v8. `components/historico/BotaoOneDrive.tsx` é o botão com o modal que embute o seletor num `iframe`. `Arquivos.tsx` e `ZonaDeArquivo.tsx` ganham o botão e passam os `File` recebidos ao mesmo callback do input de arquivo.

**Tech Stack:** Next.js 16, React 19, TypeScript, `@azure/msal-browser` ^5.31.0 (nova), Microsoft Graph v1.0, OneDrive File Picker v8, Playwright, que também roda os testes de unidade.

**Spec:** `docs/superpowers/specs/2026-12-02-onedrive-seletor-design.md`

## Global Constraints

- Nenhuma mudança em `backend/`, `workers/`, `indexador/`, `infra/` nem no banco.
- Configuração única: `NEXT_PUBLIC_MICROSOFT_CLIENT_ID`. Sem ela, o botão não é renderizado e o resto da tela continua igual.
- Autoridade MSAL: `https://login.microsoftonline.com/organizations`, só contas corporativas. Escopo da Graph: `Files.Read.All`.
- O token da Microsoft fica só no cache do MSAL em `sessionStorage` (`cacheLocation: "sessionStorage"`). Nunca vai para a API do Traço, para logs nem para `localStorage`.
- O arquivo só vem de `graph.microsoft.com` ou do `@microsoft.graph.downloadUrl` devolvido por ela, e só vai para os fluxos existentes.
- Limite: 500 MB (`TAMANHO_MAXIMO_ARQUIVO` de `lib/historico.ts`), conferido pelo `size` do item **antes** de baixar.
- Login: popup numa aba do navegador, redirecionamento no app instalado (`appInstalado()` de `lib/instalacao.ts`).
- O seletor roda num `iframe` dentro de modal, nunca em `window.open`.
- Textos da interface em português. Visual conforme `frontend/DESIGN.md`.
- Git: branch `feat/onedrive-seletor` a partir de `develop`. Commits `feat(frontend): ...`. PR com a etapa "7.4 (parcial)".

## Review Focus

1. **Login cancelado ou popup fechado:** volta ao estado inicial sem erro vermelho. Coberto na Task 1 (`mensagemDeErroMicrosoft` devolve `null`).
2. **Arquivo acima de 500 MB ou com extensão fora de `aceitos`:** recusado antes de baixar, com o nome do arquivo na mensagem. Task 1.
3. **Download que falha (link expirado, 403, rede):** mensagem `"<nome>: não foi possível baixar do OneDrive."` e nenhum `File` parcial é entregue. Task 1.
4. **Tenant que exige aprovação do administrador (`AADSTS65001` ou `consent_required`):** mensagem dizendo que o TI precisa aprovar o acesso ao OneDrive. Task 1.
5. **Sem configuração:** nenhum botão OneDrive em anexos nem nas importações, e o envio pelo computador continua funcionando. Task 3 (e2e).

---

### Task 1: Funções puras do OneDrive

**Files:**
- Create: `frontend/lib/onedrive.ts`
- Test: `frontend/e2e/onedrive.unidade.spec.ts` (Playwright sem `page`)

**Interfaces:**
- Produces:
  - `export const oneDriveConfigurado: boolean`, que vale `Boolean(process.env.NEXT_PUBLIC_MICROSOFT_CLIENT_ID)`
  - `export type ItemOneDrive = { id: string; name: string; size: number; driveId: string; file?: { mimeType?: string } }`
  - `export function validarItem(item: ItemOneDrive, aceitos?: string): string | null`, que devolve a mensagem de erro ou `null`. `aceitos` tem o mesmo formato do atributo `accept` (por exemplo `".xlsx,.csv"`). Sem `aceitos`, aceita qualquer extensão.
  - `export async function baixarItem(item: ItemOneDrive, tokenGraph: string, buscar: typeof fetch = fetch): Promise<File>` faz `GET https://graph.microsoft.com/v1.0/drives/{driveId}/items/{id}?$select=id,name,size,file,@microsoft.graph.downloadUrl` com `Authorization: Bearer`. Em seguida faz `GET` no `downloadUrl` **sem** cabeçalho de autorização e devolve `new File([blob], item.name, { type: item.file?.mimeType ?? "" })`.
  - `export function mensagemDeErroMicrosoft(erro: unknown): string | null`

- [ ] **Step 1: Escrever os testes que falham**

```ts
import { expect, test } from "@playwright/test";
import { baixarItem, mensagemDeErroMicrosoft, validarItem, type ItemOneDrive } from "../lib/onedrive";

const item: ItemOneDrive = { id: "i1", name: "obra-ficticia.xlsx", size: 2048, driveId: "d1", file: { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } };

test("aceita item dentro do limite e da extensão", () => {
  expect(validarItem(item, ".xlsx,.csv")).toBeNull();
  expect(validarItem(item)).toBeNull();
});
test("recusa acima de 500 MB antes de baixar", () => {
  expect(validarItem({ ...item, size: 500 * 1024 * 1024 + 1 })).toBe("obra-ficticia.xlsx: acima de 500 MB.");
});
test("recusa extensão fora do aceito", () => {
  expect(validarItem({ ...item, name: "planta.dwg" }, ".xlsx,.csv")).toBe("planta.dwg: formato não aceito aqui.");
});
test("recusa arquivo vazio", () => {
  expect(validarItem({ ...item, size: 0 })).toBe("obra-ficticia.xlsx: arquivo vazio.");
});
test("baixa pelo downloadUrl sem mandar o token a ele", async () => {
  const chamadas: { url: string; auth: string | null }[] = [];
  const buscar = (async (url: string, init?: RequestInit) => {
    chamadas.push({ url, auth: new Headers(init?.headers).get("Authorization") });
    if (url.startsWith("https://graph.microsoft.com/")) return Response.json({ ...item, "@microsoft.graph.downloadUrl": "https://exemplo.sharepoint.com/download?t=x" });
    return new Response("conteudo");
  }) as typeof fetch;
  const arquivo = await baixarItem(item, "token-ficticio", buscar);
  expect(arquivo.name).toBe("obra-ficticia.xlsx");
  expect(await arquivo.text()).toBe("conteudo");
  expect(chamadas[0]).toEqual({ url: expect.stringContaining("/v1.0/drives/d1/items/i1"), auth: "Bearer token-ficticio" });
  expect(chamadas[1]).toEqual({ url: "https://exemplo.sharepoint.com/download?t=x", auth: null });
});
test("falha no download vira mensagem com o nome", async () => {
  const buscar = (async () => new Response("", { status: 403 })) as typeof fetch;
  await expect(baixarItem(item, "t", buscar)).rejects.toThrow("obra-ficticia.xlsx: não foi possível baixar do OneDrive.");
});
test("mensagens de erro da Microsoft", () => {
  expect(mensagemDeErroMicrosoft({ errorCode: "user_cancelled" })).toBeNull();
  expect(mensagemDeErroMicrosoft({ errorCode: "popup_window_error" })).toBe("O navegador bloqueou a janela da Microsoft. Permita pop-ups e tente de novo.");
  expect(mensagemDeErroMicrosoft({ errorCode: "consent_required" })).toBe("O acesso ao OneDrive precisa ser aprovado pelo administrador da Microsoft 365 da empresa.");
  expect(mensagemDeErroMicrosoft({ errorMessage: "AADSTS65001: ..." })).toBe("O acesso ao OneDrive precisa ser aprovado pelo administrador da Microsoft 365 da empresa.");
  expect(mensagemDeErroMicrosoft(new Error("x"))).toBe("Não foi possível acessar o OneDrive. Tente novamente.");
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd frontend && npx playwright test e2e/onedrive.unidade.spec.ts`
Expected: FAIL, porque `../lib/onedrive` ainda não existe.

- [ ] **Step 3: Implementar `lib/onedrive.ts` com as assinaturas do bloco Interfaces**

Importe `TAMANHO_MAXIMO_ARQUIVO` de `@/lib/historico`. A comparação de extensão ignora maiúsculas e minúsculas. `user_cancelled`, que inclui o popup fechado, devolve `null`.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd frontend && npx playwright test e2e/onedrive.unidade.spec.ts`
Expected: 7 passed.

- [ ] **Step 5: Commit**

```bash
git add frontend/lib/onedrive.ts frontend/e2e/onedrive.unidade.spec.ts
git commit -m "feat(frontend): funções do OneDrive para validar e baixar o arquivo escolhido"
```

### Task 2: Login MSAL e protocolo do File Picker v8

**Files:**
- Modify: `frontend/package.json` e `frontend/package-lock.json` (via `npm install @azure/msal-browser@^5.31.0`)
- Create: `frontend/lib/onedrive-seletor.ts`
- Modify: `frontend/.env.example`

**Interfaces:**
- Consumes: `ItemOneDrive` e `mensagemDeErroMicrosoft` (Task 1); `appInstalado()` de `@/lib/instalacao`.
- Produces:
  - `export async function tokenGraph(): Promise<string | null>` devolve um token com `Files.Read.All`. Primeiro tenta `acquireTokenSilent`; senão usa popup, ou redirecionamento no app instalado. Devolve `null` quando a página saiu para o redirecionamento.
  - `export async function concluirRedirecionamentoMicrosoft(): Promise<void>` chama `handleRedirectPromise()` uma vez. Os componentes do botão chamam no `useEffect` de montagem.
  - `export function abrirSeletor(iframe: HTMLIFrameElement, opcoes: { multiplo: boolean; aceitos?: string }): { escolhidos: Promise<ItemOneDrive[]>; fechar: () => void }`. A promessa resolve com os itens escolhidos, ou com `[]` se a pessoa fechar o seletor.

- [ ] **Step 1: Instalar a dependência**

Run: `cd frontend && npm install @azure/msal-browser@^5.31.0`
Expected: `package.json` com a dependência e lockfile atualizado pelo npm, nunca à mão.

- [ ] **Step 2: Implementar `lib/onedrive-seletor.ts`**

- `PublicClientApplication` criada sob demanda com import dinâmico, como `obterAuth` em `lib/api.ts`: `clientId` vindo da variável, autoridade `organizations`, `redirectUri: window.location.origin`, `cacheLocation: "sessionStorage"`.
- Endereço base do OneDrive: `GET https://graph.microsoft.com/v1.0/me/drive?$select=webUrl`, usando a origem do `webUrl`.
- Seletor: envia por POST um formulário com `target` igual ao `name` do iframe para `${origem}/_layouts/15/FilePicker.aspx?filePicker=${encodeURIComponent(JSON.stringify(opcoesV8))}`, com o campo `access_token` do token do recurso `${origem}/.default`. `opcoesV8 = { sdk: "8.0", entry: { oneDrive: { files: {} } }, authentication: {}, messaging: { origin: window.location.origin, channelId }, selection: { mode: multiplo ? "multiple" : "single" }, typesAndSources: { mode: "files", filters: aceitos?.split(",") } }`.
- Mensagens: aceite o `initialize` só quando `event.source === iframe.contentWindow` e o `channelId` bater. Pegue `event.ports[0]` e envie `activate`. Responda os comandos `authenticate` com o token do `resource` pedido, `pick` com sucesso (os itens vão para `{ id, name, size, driveId: parentReference.driveId, file }`) e `close` fechando.
- Confira o protocolo em https://learn.microsoft.com/onedrive/developer/controls/file-pickers/ antes de escrever. O que estiver aqui e divergir da documentação perde para a documentação.

- [ ] **Step 3: Documentar a variável em `frontend/.env.example`**

```bash
# Opcional: ID do aplicativo (cliente) registrado no Microsoft Entra ID, tipo SPA, com redirecionamento
# para o domínio do app e permissão delegada Files.Read.All. Sem ele, o botão "Do OneDrive" não aparece.
# NEXT_PUBLIC_MICROSOFT_CLIENT_ID=
```

- [ ] **Step 4: Verificar tipos e lint**

Run: `cd frontend && npm run typecheck && npm run lint`
Expected: sem erros e zero warnings.

- [ ] **Step 5: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/lib/onedrive-seletor.ts frontend/.env.example
git commit -m "feat(frontend): login Microsoft e seletor de arquivos do OneDrive"
```

### Task 3: Botão "Do OneDrive" nos anexos e nas importações

**Files:**
- Create: `frontend/components/historico/BotaoOneDrive.tsx`
- Modify: `frontend/components/historico/Arquivos.tsx` (ao lado de "escolha no computador")
- Modify: `frontend/components/historico/ZonaDeArquivo.tsx` (abaixo da zona de arrastar)
- Test: `frontend/e2e/onedrive.spec.ts`

**Interfaces:**
- Consumes: `oneDriveConfigurado`, `validarItem`, `baixarItem`, `mensagemDeErroMicrosoft` (Task 1); `tokenGraph`, `abrirSeletor`, `concluirRedirecionamentoMicrosoft` (Task 2).
- Produces: `export function BotaoOneDrive(props: { multiplo: boolean; aceitos?: string; desativado?: boolean; aoEscolher: (arquivos: File[]) => void; aoErrar: (mensagens: string[]) => void }): JSX.Element | null`, que devolve `null` quando `!oneDriveConfigurado`.

- [ ] **Step 1: Escrever o e2e que falha, sem configuração da Microsoft**

Em `e2e/onedrive.spec.ts`, usando `simularApi` e `entrar` de `e2e/api-simulada.ts` como nos outros specs:
- `test("sem configuração da Microsoft, nenhum botão do OneDrive e o envio do computador continua")`. Abra `/precos?importar=1` e uma ficha de obra com a seção de arquivos. Espere `page.getByRole("button", { name: "Do OneDrive" })` com `toHaveCount(0)` e confira que `page.getByLabel("Tabela de preços", { exact: true })` continua aceitando `setInputFiles`.

O teste já passa antes do botão existir. Ele guarda a regra para depois da Task 3, então rode agora e anote que passa.

- [ ] **Step 2: Implementar `BotaoOneDrive.tsx`**

Fluxo do clique: `tokenGraph()`. Com `null`, a página saiu para o redirecionamento e nada mais acontece. Senão, abra o modal (Radix `Dialog` de `radix-ui`, título "Escolher do OneDrive") com o `iframe` (`title="Seletor de arquivos do OneDrive"`), chame `abrirSeletor`, rode `validarItem` em cada item e `baixarItem` nos válidos, um por vez. Enquanto baixa, mostre o status `Baixando do OneDrive… <nome>`. No fim, chame `aoEscolher` com os `File` e `aoErrar` com as mensagens, que podem acontecer juntos. Se `mensagemDeErroMicrosoft` devolver `null`, feche sem mensagem. Botão `botao.secundario` com o rótulo "Do OneDrive".

- [ ] **Step 3: Ligar nos dois componentes**

- `Arquivos.tsx`: `<BotaoOneDrive multiplo desativado={Boolean(enviando)} aoEscolher={(a) => void enviar(a)} aoErrar={setErros} />`.
- `ZonaDeArquivo.tsx`: `<BotaoOneDrive multiplo={false} aceitos={aceitos} desativado={Boolean(ocupado)} aoEscolher={([a]) => a && aoEscolher(a)} aoErrar={...} />`. A zona ganha uma prop opcional `aoErrar?: (mensagens: string[]) => void`. Se o chamador não passar, mostre a mensagem num `<p role="alert">` dentro da zona. O botão fica fora do `input` absoluto, para o clique não abrir o seletor de arquivos do sistema.

- [ ] **Step 4: Rodar os testes e as verificações**

Run: `cd frontend && npx playwright test e2e/onedrive.spec.ts e2e/onedrive.unidade.spec.ts e2e/importacao-precos.spec.ts e2e/importacao.spec.ts && npm run lint && npm run typecheck && npm run build`
Expected: tudo verde, e os specs de importação existentes sem regressão.

- [ ] **Step 5: Verificação manual com uma conta corporativa de teste**

Com `NEXT_PUBLIC_MICROSOFT_CLIENT_ID` de um app de teste em `.env.local`, rode `npm run dev`. Escolha uma planilha fictícia do OneDrive na importação de preços e dois arquivos nos anexos de uma obra. Confira que os dois fluxos seguem como no envio pelo computador e que fechar o seletor não deixa erro na tela.

- [ ] **Step 6: Commit**

```bash
git add frontend/components/historico/BotaoOneDrive.tsx frontend/components/historico/Arquivos.tsx frontend/components/historico/ZonaDeArquivo.tsx frontend/e2e/onedrive.spec.ts
git commit -m "feat(frontend): escolher arquivos do OneDrive nos anexos e nas importações"
```

### Task 4: Documentar a configuração da Microsoft

**Files:**
- Create: `docs/onedrive.md`
- Add: `docs/superpowers/specs/2026-12-02-onedrive-seletor-design.md` e este plano, no mesmo commit

- [ ] **Step 1: Escrever `docs/onedrive.md`**

O documento cobre:
1. Registrar o app no Entra ID: tipo **SPA**, redirecionamentos `https://traco-woad.vercel.app` e `http://localhost:3000`, permissão delegada `Files.Read.All` e, se o tenant exigir, o consentimento do administrador.
2. Criar `NEXT_PUBLIC_MICROSOFT_CLIENT_ID` na Vercel (Production) e refazer o build, porque a variável entra no build.
3. O que a pessoa vê e o que fica de fora: sem sincronização, sem conta pessoal, sem token guardado pelo Traço.

- [ ] **Step 2: Commit**

```bash
git add docs/onedrive.md docs/superpowers/specs/2026-12-02-onedrive-seletor-design.md docs/superpowers/plans/2026-12-02-onedrive-seletor.md
git commit -m "docs(frontend): configuração do OneDrive e desenho do seletor"
```
