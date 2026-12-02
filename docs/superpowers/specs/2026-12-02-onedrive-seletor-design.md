# Escolher arquivos do OneDrive (desenho curto)

Etapa do plano: 7.4 (parcial). MoSCoW: W3, só a parte de escolher arquivo, sem sincronização.

## Por quê

A empresa guarda as planilhas e documentos das obras no OneDrive/SharePoint (perto de 1 TB).
Hoje, para trazer um arquivo ao Traço, a pessoa precisa baixá-lo para o computador e enviar de
novo. A ideia é escolher o arquivo direto do OneDrive, sem esse passo, copiando só o que for
escolhido.

## Objetivos

- Botão "Do OneDrive" nos três lugares onde se escolhe arquivo hoje:
  - anexos de obra, fornecedor, orçamento, proposta e armazém (`components/historico/Arquivos.tsx`, vários arquivos);
  - importação de preços e de fornecedores (`components/historico/ZonaDeArquivo.tsx`, um arquivo).
- O arquivo escolhido vira um `File` no navegador e entra no fluxo que já existe, sem mudar nada:
  anexo vai ao S3 por URL assinada (`enviarArquivo`); importação segue para leitura e mapeamento.

## Fora do escopo

- Sincronizar pastas, importar em lote sem alguém escolher, ou guardar só o link do OneDrive.
- Mudanças no backend, no banco ou na infraestrutura.
- Contas pessoais da Microsoft (OneDrive pessoal). Decisão minha: só contas corporativas (Microsoft 365).

## O que tornaria isto um fracasso

- O Traço guardar token da Microsoft além da sessão do navegador, ou mandar token ou arquivo a um serviço que não seja a Microsoft e a própria API.
- O botão quebrar o envio pelo computador quando o OneDrive não estiver configurado.
- Funcionar na aba do navegador e falhar sem nenhum erro no app instalado, como aconteceu com o login do Google.

## Abordagens consideradas

- **A. Tudo pelo navegador (escolhida pelo usuário).** O seletor e o login Microsoft rodam no front.
  O navegador baixa o arquivo e o entrega aos fluxos atuais. Zero mudança no backend. O arquivo passa
  pelo aparelho da pessoa, o que não pesa para planilhas e PDFs comuns, e todo anexo vira cópia.
- B. Anexo por link e importação pelo navegador: evita cópia nos anexos, mas exige rota e ajuste no banco.
- C. O servidor busca da Microsoft com o token da pessoa: o arquivo não passa pelo aparelho, mas o
  backend passa a lidar com tokens da Microsoft. Fica para a sincronização de pastas.

## Como (decisões minhas, para conferir)

- **Login Microsoft só para os arquivos:** `@azure/msal-browser` (dependência nova do front), autoridade
  `organizations`, escopo delegado `Files.Read.All` da Graph. Não substitui nem mexe no login do Firebase.
  Numa aba, usar popup. No app instalado, usar redirecionamento, que volta ao próprio domínio do Traço,
  sem o problema de armazenamento de terceiros do Firebase.
- **Seletor:** o File Picker v8 da Microsoft, embutido num `iframe` dentro de um modal do Traço (no app
  instalado, um popup não é confiável). O endereço base do OneDrive vem de `GET /me/drive` (`webUrl`),
  e o seletor recebe um token desse recurso SharePoint. Múltipla escolha nos anexos e escolha única
  na importação, com o mesmo filtro de extensões do campo atual.
- **Download:** pelo `@microsoft.graph.downloadUrl` do item, que é pré-autenticado e aceita CORS.
  `/content` não serve no navegador porque devolve 302. O resultado vira `new File([blob], nome, { type })`.
  Vale o limite atual de 500 MB, conferido pelo `size` do item antes de baixar.
- **Configuração:** `NEXT_PUBLIC_MICROSOFT_CLIENT_ID` (público). Sem essa variável, o botão não aparece.
  Documentar em `.env.example` e em `docs/autenticacao-firebase.md` ou num doc próprio.
- **Entra ID (passo manual da empresa):** registrar um app do tipo SPA com redirecionamento
  `https://traco-woad.vercel.app/microsoft-retorno` e `http://localhost:3000/microsoft-retorno` (página de
  retorno exigida pelo MSAL v5), permissões delegadas `Files.Read.All` (Graph) e `MyFiles.Read` (SharePoint, usada pelo seletor). Se o
  tenant bloquear o consentimento pelos usuários, o TI precisa aprovar uma vez.
- **Textos e estados:** "Do OneDrive" ao lado de "escolha no computador"; progresso "Baixando do
  OneDrive…" antes das etapas atuais; erros em português para login cancelado, sem permissão, arquivo
  acima de 500 MB e falha de download. Visual conforme `frontend/DESIGN.md`.

## Fica para quem implementar

- Estrutura dos componentes (por exemplo, um `BotaoOneDrive` e um `lib/onedrive.ts`).
- Detalhes do protocolo de mensagens do File Picker v8, a confirmar na documentação da Microsoft.
- Testes: unidade para a conversão item → `File`, para o limite de tamanho e para o botão escondido
  sem configuração; o seletor real não entra no CI.
