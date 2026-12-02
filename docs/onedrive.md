# Escolher arquivos do OneDrive

Nos anexos (obra, fornecedor, orçamento, proposta e armazém) e na importação de preços e de
fornecedores, o botão **Do OneDrive** abre o seletor de arquivos da Microsoft. Os arquivos
escolhidos são baixados no navegador e seguem o mesmo caminho de um arquivo escolhido no
computador: o anexo vai ao S3 e a importação vai para a leitura e o mapeamento das colunas, depois
para a revisão.

O Traço copia só o que a pessoa escolhe. Ele não sincroniza pastas e não guarda link nem token da
Microsoft: o token fica no `sessionStorage` do navegador, gerenciado pelo MSAL, e só é enviado à
Microsoft. Funciona com contas corporativas (Microsoft 365). O OneDrive pessoal não é aceito.

Sem `NEXT_PUBLIC_MICROSOFT_CLIENT_ID`, o botão não aparece e nada muda.

## 1. Registrar o app no Microsoft Entra ID

Quem faz: o administrador da Microsoft 365 da empresa.

1. [entra.microsoft.com](https://entra.microsoft.com) → **Aplicativos** → **Registros de aplicativo** → **Novo registro**.
   - Nome: `Traço`.
   - Tipos de conta: **Somente contas neste diretório organizacional**, ou **Contas em qualquer diretório organizacional** se mais de uma empresa for usar.
   - URI de redirecionamento: plataforma **Aplicativo de página única (SPA)**, `https://traco-woad.vercel.app/microsoft-retorno`.
2. Em **Autenticação**, adicione também `http://localhost:3000/microsoft-retorno` para desenvolvimento.
3. Em **Permissões de API**:
   - **Microsoft Graph** → Delegadas → `Files.Read.All`.
   - **SharePoint** → Delegadas → `MyFiles.Read`, que o seletor usa para listar os arquivos.
   - Se a empresa não deixa os usuários consentirem sozinhos, clique em **Conceder consentimento do administrador**.
4. Copie o **ID do aplicativo (cliente)** da tela **Visão geral**. Ele é público, não é segredo.

## 2. Configurar o front

- **Vercel:** em Settings → Environment Variables (Production), crie `NEXT_PUBLIC_MICROSOFT_CLIENT_ID` com o ID copiado e refaça o deploy. A variável entra no código durante o build.
- **Local:** coloque a mesma variável em `frontend/.env.local`.

Se o domínio do app mudar, troque o URI de redirecionamento no Entra ID.

## 3. Erros que a pessoa pode ver

| Mensagem | Causa |
|---|---|
| O acesso ao OneDrive precisa ser aprovado pelo administrador… | O tenant exige consentimento do administrador (passo 1.3) |
| O navegador bloqueou a janela da Microsoft… | Pop-ups bloqueados na aba do navegador |
| `<arquivo>: acima de 500 MB.` / `formato não aceito aqui.` | O arquivo foi recusado antes de baixar |
| `<arquivo>: não foi possível baixar do OneDrive.` | O link de download expirou, a pessoa não tem permissão ou houve falha de rede |

Desenho e plano: `docs/superpowers/specs/2026-12-02-onedrive-seletor-design.md` e
`docs/superpowers/plans/2026-12-02-onedrive-seletor.md`.
