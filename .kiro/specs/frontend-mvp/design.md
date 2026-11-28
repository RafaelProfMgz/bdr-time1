# Design Document: frontend-mvp

## Overview

O front do Traço (Next.js 16 App Router, React 19, TypeScript, Tailwind 4, em `traco-time-main/frontend/`) já percorre o fluxo principal do MVP em modo de demonstração: login fictício, dashboard, página Projetar com entrada estilo chat, lista de obras semelhantes, dialog da obra, quadro de materiais com média, mediana e moda, montagem da sugestão de orçamento e orçamento salvo no `localStorage`. Tudo roda sobre o acervo fictício de `lib/acervo-demo.ts`, atrás da fachada `lib/servico.ts`.

Esta feature faz duas coisas. Primeiro, liga o front ao Firebase Authentication e à API FastAPI real: login por e-mail e senha, Google e Microsoft; ID token em toda requisição; empresa ativa vinda de `GET /auth/me`, com `X-Empresa-Id` quando o usuário participa de mais de uma empresa; criação de empresa (`POST /empresas`); tela de membros (`GET /membros`); rotas protegidas e tratamento de 401 e 403. As telas cujas rotas ainda não existem no backend (planejamentos, obras, orçamentos) continuam no modo demonstração, mas a fachada passa a ser assíncrona, recebe o contexto da sessão (empresa e permissões) e imita o contrato da API. Cada função da fachada pode ser trocada pela rota real depois sem mexer nas telas.

Segundo, completa o que falta do MVP sobre os dados de demonstração: PDF do projeto e do orçamento com estatísticas e origem (M15), exportação XLSX e CSV do orçamento (S1), explicação completa do ranking (S2), alerta de validação da engenharia com limite central (S3), lacunas do pedido no orçamento salvo (S4) e motivo obrigatório ao ajustar quantidade ou custo sugerido (S5). O aviso fixo de referência histórica (M16) passa a aparecer também nas exportações.

### Situação atual e o que muda

| Item | Já existe no código | Falta ou muda |
|---|---|---|
| M1 Login | `app/login/page.tsx` grava uma sessão fictícia no `localStorage` (`lib/armazenamento.ts`) | Firebase com 3 métodos, criar conta, recuperar senha, sair pelo SDK |
| M2 Multiempresa | Nome fixo "Construtora Demonstração" | Empresa ativa de `GET /auth/me`, `X-Empresa-Id`, troca de empresa, dados de demonstração separados por empresa |
| Rotas protegidas | `AppShell` redireciona quando não há sessão local | Guarda por estado da sessão (anônimo, sem empresa, escolher empresa, pronto), retorno seguro após o login |
| M5 Dashboard | Lê orçamentos do `localStorage` e obras de `listarObras()` (síncrono) | Fachada assíncrona com estados de carregando, erro e vazio |
| M6 a M14 | Fluxo completo sobre o acervo fictício | Fachada com contexto e permissões; `NovoOrcamento` sem id, autor e data (preenchidos pela fachada, como fará a API) |
| M15 PDF | `window.print()` em `/obras/[id]` e `/orcamentos/[id]`; CSS de impressão em `globals.css` | O dialog abre a impressão direto (`?imprimir=1`); o PDF do orçamento mostra estatísticas, alertas, ajustes e chaves do pedido |
| M16 Aviso | `AvisoHistorico` na lista, no quadro, na ficha e no orçamento | Também no XLSX, no CSV e no cabeçalho impresso |
| S1 XLSX/CSV | Não existe | XLSX com abas Orçamento, Origens e Pedido; CSV com `;` |
| S2 Explicação | Chips de diferença % e campos ausentes no dialog (`FichaObra`) | Fundação e UF (igual ou diferente) na explicação; resumo na linha da lista |
| S3 Alerta | Texto na lista com `LIMITE_VALIDACAO_PCT = 30` fixo na página Projetar | Limite em `lib/config.ts`; `Alerta` no dialog; alertas gravados no orçamento e impressos |
| S4 Lacunas | Lacunas no erro e no resultado da busca | Chaves do pedido (com "não identificado") no orçamento salvo e nas exportações |
| S5 Justificativa | Flag `ajustado` sem motivo | Motivo obrigatório, autor, data e valor sugerido gravados no item |
| Membros | Não existe | Tela `/membros` (exige `membro:gerenciar`) |
| Permissões | Não existe | Ações escondidas ou desabilitadas por permissão; preços ocultos sem `preco:ver` |
| Testes | Nenhum teste no front | Vitest, fast-check e Testing Library; passo `npm run test` no CI |

Fora do escopo: rotas novas no backend, convite de usuários (C6), orçamento salvo voltando ao índice (S6), fila assíncrona (S7), edição de perfis (S8), valores fora da curva (S9) e testes ponta a ponta automatizados.

## Architecture

```mermaid
graph TD
    subgraph Navegador
        T[Telas em app/] --> C[Componentes em components/]
        T --> G[GuardaSessao]
        G --> SP[SessaoProvider]
        C --> SP
        T --> F[Fachada lib/servico.ts]
        C --> EX[Exportação lib/exportacao.ts]
        SP --> AG[Gateway de auth lib/auth.ts]
        SP --> CTX[Contexto da sessão lib/contexto.ts]
        SP --> RT[Rotas da API lib/api/rotas.ts]
        RT --> CA[Cliente da API lib/api/cliente.ts]
        CA --> AG
        CA --> CTX
        F --> SD[Implementação demo lib/servico-demo.ts]
        F -.futuro.-> SA[Implementação API lib/servico-api.ts]
        SA -.-> CA
        SD --> CTX
        SD --> AC[Acervo fictício lib/acervo-demo.ts]
        SD --> LS[(localStorage por empresa)]
        EX --> WX[write-excel-file, carregado sob demanda]
        EX --> BL[Blob e download]
    end
    AG --> FB[Firebase Authentication]
    CA --> API[API FastAPI: /auth/me, /empresas, /membros]
    API --> FB
```

Decisões de arquitetura:

- **Autenticação só no cliente.** O Firebase Web SDK roda no navegador e guarda a sessão na persistência padrão dele (IndexedDB). O Traço não grava token em `localStorage` nem em cookie. Não há `proxy`/middleware: a proteção de rota é feita pelo `GuardaSessao` no cliente e a proteção real é a API, que valida o token em toda requisição. Alternativa descartada: cookie de sessão com Firebase Admin no servidor Next, que exigiria segredo no Vercel e uma segunda validação.
- **Sem login de demonstração.** O login fictício sai do build. Para desenvolver sem projeto Firebase, usa-se o emulador do Firebase Auth (`NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST`), que o backend também aceita (`FIREBASE_AUTH_EMULATOR_HOST`). Sem configuração do Firebase, a tela de login mostra "Login não configurado neste ambiente". Alternativa descartada: manter as duas formas de login, com risco de a fictícia chegar à produção.
- **Fachada por função.** `lib/servico.ts` mantém um mapa `IMPLEMENTACAO` de função para `"demo"` ou `"api"`. Trocar uma rota é mudar uma entrada e escrever o adaptador em `lib/servico-api.ts`. As telas só importam de `lib/servico.ts`.
- **Contexto da sessão fora do React.** `lib/contexto.ts` guarda empresa ativa, permissões e autor num módulo. O cliente da API e a fachada demo leem dali, e as telas não precisam passar empresa para cada chamada. O `SessaoProvider` grava o contexto antes de o estado virar `pronto`. Como a guarda só renderiza as telas no estado `pronto`, nenhuma tela chama a fachada sem contexto.
- **Troca de empresa remonta as telas.** O `AppShell` renderiza o conteúdo com `key = empresa.id` e navega para `/dashboard`. Nenhum estado da empresa anterior sobrevive na tela.
- **PDF por impressão do navegador.** Mantém `window.print()` e o CSS de impressão atual, sem biblioteca de PDF. O dialog abre `/obras/{id}?imprimir=1` em nova aba e a página imprime sozinha quando os dados carregam.
- **XLSX gerado no navegador.** `write-excel-file` é carregado com `import()` só no clique de exportar. O CSV é gerado por função própria, sem dependência.

### Rotas

| Rota | Grupo | Exige | Novo ou alterado |
|---|---|---|---|
| `/` | raiz | nada (redireciona pelo estado) | alterado |
| `/login` | raiz | nada | alterado (Firebase) |
| `/empresa/nova` | `(conta)` | usuário logado | novo |
| `/empresa/escolher` | `(conta)` | usuário logado com mais de uma empresa | novo |
| `/dashboard` | `(app)` | empresa ativa | alterado (fachada assíncrona) |
| `/projetar` | `(app)` | empresa ativa, `projeto:ver` | alterado |
| `/obras/[id]` | `(app)` | empresa ativa, `projeto:ver` | alterado (impressão automática) |
| `/orcamentos/[id]` | `(app)` | empresa ativa, `orcamento:ver` | alterado (estatísticas, exportação) |
| `/membros` | `(app)` | empresa ativa, `membro:gerenciar` | novo |

## Sequence Diagrams

### Login, sincronização e empresa ativa

```mermaid
sequenceDiagram
    participant U as Usuário
    participant L as Tela /login
    participant AG as lib/auth.ts
    participant FB as Firebase Auth
    participant SP as SessaoProvider
    participant API as API FastAPI
    participant LS as localStorage

    U->>L: e-mail e senha, Google ou Microsoft
    L->>AG: entrarComSenha / entrarComGoogle / entrarComMicrosoft
    AG->>FB: signInWith...
    FB-->>SP: onAuthStateChanged(usuário)
    SP->>SP: estado = sincronizando
    SP->>API: GET /auth/me (Authorization: Bearer token)
    API-->>SP: { usuario, empresas[] }
    SP->>LS: ler traco:empresa-ativa:{uid}
    SP->>SP: resolverEmpresaAtiva(empresas, idSalvo)
    alt nenhuma empresa
        SP-->>L: estado = sem-empresa → /empresa/nova
    else mais de uma e nenhuma salva
        SP-->>L: estado = escolher-empresa → /empresa/escolher
    else empresa resolvida
        SP->>SP: definirContexto(empresa, permissões, autor)
        SP-->>L: estado = pronto → destinoSeguro(volta) ou /dashboard
    end
```

### Requisição protegida com renovação de token e acesso negado

```mermaid
sequenceDiagram
    participant T as Tela
    participant CA as Cliente da API
    participant AG as lib/auth.ts
    participant API as API FastAPI
    participant SP as SessaoProvider

    T->>CA: listarMembros()
    CA->>AG: obterToken(forcar = falso)
    CA->>API: GET /membros + Authorization + X-Empresa-Id
    alt 401
        API-->>CA: 401 {"detail": "Sessão expirada"}
        CA->>AG: obterToken(forcar = verdadeiro)
        CA->>API: GET /membros (segunda e última tentativa)
        alt 401 de novo
            API-->>CA: 401
            CA->>SP: aoSessaoExpirada(detalhe)
            SP->>AG: sair()
            SP-->>T: /login?motivo=sessao
        end
    else 403
        API-->>CA: 403 {"detail": "Sem permissão"}
        CA->>SP: aoAcessoNegado() (ressincroniza /auth/me, no máximo a cada 10 s)
        CA-->>T: ErroApi(403, detalhe)
    else 2xx
        API-->>CA: JSON
        CA-->>T: dados
    end
```

### Salvar orçamento com ajuste justificado (S5) no modo demonstração

```mermaid
sequenceDiagram
    participant U as Orçamentista
    participant M as MontadorOrcamento
    participant AJ as lib/ajuste.ts
    participant P as Página Projetar
    participant F as Fachada (demo)
    participant LS as localStorage

    U->>M: altera a quantidade sugerida
    M->>AJ: foiAjustado(sugerido, informado, casas)
    AJ-->>M: verdadeiro → mostra "Motivo do ajuste"
    U->>M: Salvar orçamento
    M->>AJ: validarOrcamento(nome, linhas)
    alt há erros
        AJ-->>M: lista de erros → mensagens nos campos
    else válido
        M->>AJ: montarItens(linhas, autor, agora)
        M->>P: aoSalvar(nome, itens)
        P->>F: salvarOrcamento(NovoOrcamento)
        F->>F: exigir("orcamento:criar"); preencher id, autor, criadoEm
        F->>LS: gravar em traco:orcamentos:{empresaId}
        F-->>P: Orcamento
        P-->>U: /orcamentos/{id}
    end
```

### Exportação do orçamento (S1, M15)

```mermaid
sequenceDiagram
    participant U as Usuário
    participant B as BotoesExportacao
    participant EX as lib/exportacao.ts
    participant WX as write-excel-file
    participant N as Navegador

    U->>B: Exportar XLSX
    B->>EX: planilhasDoOrcamento(orcamento, empresa)
    EX-->>B: abas Orçamento, Origens, Pedido
    B->>WX: import() sob demanda + gerar Blob
    WX-->>B: Blob
    B->>N: baixarArquivo(blob, nomeArquivo(nome, hoje, "xlsx"))
    U->>B: Exportar CSV
    B->>EX: gerarCsv(tabelaCsvDoOrcamento(orcamento, empresa))
    B->>N: baixarArquivo(Blob com BOM UTF-8, nomeArquivo(..., "csv"))
    U->>B: Exportar PDF
    B->>N: window.print() (CSS de impressão)
```

## Components and Interfaces

Todas as interfaces abaixo estão em pseudocódigo. Os nomes de arquivo indicam onde ficam no front.

### Componente 1: Configuração (`lib/config.ts`)

**Propósito**: ler as variáveis `NEXT_PUBLIC_*` e as constantes de negócio do front num único lugar.

```pascal
INTERFACE Config
  FUNCTION urlApi(): Texto | NULO                 // NEXT_PUBLIC_API_URL, sem barra final
  FUNCTION configFirebase(): ConfigFirebase | NULO // NULO se faltar apiKey, authDomain, projectId ou appId
  FUNCTION hostEmuladorAuth(): Texto | NULO        // NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST
  CONSTANT LIMITE_VALIDACAO_PCT: Numero = 30      // S3, provisório (pendência 4 do plano)
  CONSTANT TEMPO_LIMITE_API_MS: Numero = 20000
END INTERFACE
```

**Responsabilidades**:
- Acessar cada variável pelo nome literal (`process.env.NEXT_PUBLIC_API_URL`), porque o Next só embute no bundle os acessos literais.
- Nunca ler variável sem o prefixo `NEXT_PUBLIC_`.

### Componente 2: Gateway de autenticação (`lib/firebase.ts`, `lib/auth.ts`, `lib/erros-auth.ts`)

**Propósito**: isolar o Firebase Web SDK. Nenhuma tela importa `firebase/*` diretamente.

```pascal
INTERFACE GatewayAuth
  FUNCTION obterAuth(): Auth | NULO               // inicializa sob demanda, só no navegador
  PROCEDURE entrarComSenha(email: Texto, senha: Texto)
  PROCEDURE cadastrarComSenha(email: Texto, senha: Texto, nome: Texto | NULO)
  PROCEDURE entrarComGoogle()                      // popup, prompt=select_account
  PROCEDURE entrarComMicrosoft()                   // popup, provedor "microsoft.com", prompt=select_account
  PROCEDURE recuperarSenha(email: Texto)
  PROCEDURE sair()
  FUNCTION obterToken(forcar: Booleano): Texto | NULO
  FUNCTION observarUsuario(callback: (UsuarioFirebase | NULO) → Nada): CancelarInscricao
END INTERFACE

INTERFACE ErrosAuth
  FUNCTION mensagemErroAuth(codigo: Texto): Texto | NULO  // NULO = usuário cancelou; não mostrar erro
END INTERFACE
```

**Responsabilidades**:
- `obterAuth` chama `initializeApp` uma única vez (`getApps()`), `getAuth` e, se houver host do emulador, `connectAuthEmulator`. Nunca roda durante a pré-renderização no servidor: só é chamado dentro de efeitos e handlers.
- `cadastrarComSenha` cria a conta, grava `displayName` com `updateProfile` e força a renovação do token, para que `GET /auth/me` receba a claim `name`.
- Erros do SDK viram `ErroAuth(codigo, mensagem)` com a mensagem de `mensagemErroAuth`.
- `recuperarSenha` não revela se o e-mail existe: a tela mostra sempre "Se houver conta com este e-mail, enviamos o link."

### Componente 3: Cliente da API (`lib/api/cliente.ts`, `lib/api/rotas.ts`, `lib/api/schema.d.ts`)

**Propósito**: única porta de saída para a API. Coloca o token e a empresa ativa, renova o token uma vez em caso de 401 e converte erros.

```pascal
STRUCTURE DependenciasCliente
  baseUrl: Texto
  obterToken: (forcar: Booleano) → Promessa<Texto | NULO>
  obterEmpresaId: () → UUID | NULO
  aoSessaoExpirada: (detalhe: Texto) → Nada
  aoAcessoNegado: () → Nada
  buscar: Fetch                                    // injetável nos testes
  tempoLimiteMs: Numero
END STRUCTURE

STRUCTURE DefinicaoRota
  metodo: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  caminho: Texto
  protegida: Booleano
  comEmpresa: Booleano                             // envia X-Empresa-Id
END STRUCTURE

INTERFACE ClienteApi
  FUNCTION requisitar<T>(rota: DefinicaoRota, corpo: Json | NULO): Promessa<T>
END INTERFACE

INTERFACE RotasApi                                 // tipos gerados de docs/api/openapi.json
  FUNCTION obterMe(): Promessa<MeOut>                       // GET /auth/me, protegida, sem empresa
  FUNCTION criarEmpresa(dados: EmpresaIn): Promessa<EmpresaOut>  // POST /empresas, protegida, sem empresa
  FUNCTION listarMembros(): Promessa<Lista<MembroOut>>      // GET /membros, protegida, com empresa
END INTERFACE

FUNCTION criarClienteApi(deps: DependenciasCliente): ClienteApi
FUNCTION montarCabecalhos(token: Texto | NULO, rota: DefinicaoRota, empresaId: UUID | NULO, temCorpo: Booleano): Mapa<Texto, Texto>
FUNCTION interpretarErro(status: Inteiro, corpo: Json | NULO): ErroApi
```

**Responsabilidades**:
- Montar a URL a partir de `urlApi()`. Sem URL configurada, lança `ErroApi(0, "API não configurada neste ambiente.")` sem chamar a rede.
- Enviar `X-Empresa-Id` só nas rotas com `comEmpresa = verdadeiro`. A empresa nunca vai no corpo nem na URL.
- Cancelar a requisição após `tempoLimiteMs` com `AbortController`.
- Os tipos `MeOut`, `EmpresaIn`, `EmpresaOut`, `MembroOut` vêm de `lib/api/schema.d.ts`, gerado por `npm run api:tipos` (`openapi-typescript ../docs/api/openapi.json -o lib/api/schema.d.ts`).

### Componente 4: Sessão (`lib/sessao/estado.ts`, `lib/sessao/SessaoProvider.tsx`, `lib/contexto.ts`)

**Propósito**: máquina de estados da sessão, empresa ativa, permissões e regras de redirecionamento.

```pascal
INTERFACE Sessao                                   // exposta por useSessao()
  estado: EstadoSessao
  FUNCTION temPermissao(codigo: Texto): Booleano   // falso fora do estado pronto
  PROCEDURE trocarEmpresa(empresaId: UUID)
  PROCEDURE recarregar()                           // chama GET /auth/me de novo
  PROCEDURE sair()
END INTERFACE

INTERFACE EstadoPuro                               // lib/sessao/estado.ts, sem React
  FUNCTION resolverEmpresaAtiva(empresas: Lista<EmpresaResumo>, idSalvo: UUID | NULO): ResolucaoEmpresa
  FUNCTION redirecionamento(estado: EstadoSessao, caminho: Texto, volta: Texto | NULO): Texto | NULO
  FUNCTION podeRenderizar(estado: EstadoSessao, caminho: Texto): Booleano
  FUNCTION destinoSeguro(volta: Texto | NULO): Texto
  FUNCTION classificarRota(caminho: Texto): "publica" | "conta" | "app" | "raiz"
END INTERFACE

INTERFACE ContextoGlobal                           // lib/contexto.ts
  PROCEDURE definirContexto(c: ContextoSessao | NULO)
  FUNCTION contextoAtual(): ContextoSessao | NULO
END INTERFACE
```

**Responsabilidades**:
- Assinar `observarUsuario`. Ao mudar o `uid`, chamar `GET /auth/me` uma vez; renovações horárias do token não disparam nova chamada.
- Guardar a última empresa escolhida em `localStorage` na chave `traco:empresa-ativa:{uid}`. Só o UUID, nada mais.
- Gravar o contexto (`definirContexto`) antes de mudar o estado para `pronto`, e apagá-lo (`definirContexto(NULO)`) ao sair ou perder a empresa.
- Ressincronizar com `GET /auth/me` quando o cliente avisar 403, no máximo uma vez a cada 10 s. Se a empresa ativa sumiu da lista, voltar a resolver a empresa.

### Componente 5: Guarda e casca das telas (`components/GuardaSessao.tsx`, `components/AppShell.tsx`, `components/SeletorEmpresa.tsx`, `components/ExigePermissao.tsx`)

**Propósito**: decidir o que renderizar em cada rota a partir do estado da sessão.

```pascal
COMPONENT GuardaSessao(nivel: "usuario" | "empresa", filhos)
  // Usa redirecionamento() e podeRenderizar(); enquanto redireciona ou carrega, mostra "Carregando…".
  // No estado erro, mostra Alerta danger com a mensagem e o botão "Tentar de novo" (recarregar()).

COMPONENT AppShell(filhos)
  // GuardaSessao nivel="empresa"; cabeçalho com Logo, navegação, SeletorEmpresa, nome do usuário e Sair.
  // Link "Membros" só com temPermissao("membro:gerenciar").
  // Faixa de demonstração quando algum modo(funcao) = "demo":
  //   "Obras, planejamentos e orçamentos usam acervo fictício até a API publicar essas rotas."
  // Conteúdo renderizado com chave = empresa.id.

COMPONENT SeletorEmpresa()
  // Uma empresa: mostra o nome. Mais de uma: <select> rotulado "Empresa ativa".
  // Ao trocar: trocarEmpresa(id) e navegar para /dashboard.

COMPONENT ExigePermissao(codigo: Texto, filhos)
  // Sem a permissão: card "Você não tem permissão para ver esta tela. Fale com o administrador da empresa."
```

### Componente 6: Fachada de dados (`lib/servico.ts`, `lib/servico-demo.ts`, `lib/useDados.ts`)

**Propósito**: mesma assinatura das rotas futuras da API. Hoje tudo usa a implementação demo.

```pascal
INTERFACE ServicoDados
  FUNCTION lerArquivoDoPedido(arquivo: Arquivo): Promessa<Texto>           // inalterada
  FUNCTION planejar(pedido: Texto): Promessa<ResultadoPlanejamento>       // futura POST /planejamentos, exige projeto:ver
  FUNCTION listarObrasRecentes(limite: Inteiro): Promessa<Lista<Obra>>    // futura GET /obras, exige projeto:ver
  FUNCTION obterObra(id: Texto): Promessa<Obra | NULO>                    // futura GET /obras/{id}, exige projeto:ver
  FUNCTION listarOrcamentos(limite: Inteiro): Promessa<Lista<Orcamento>>  // futura GET /orcamentos, exige orcamento:ver
  FUNCTION obterOrcamento(id: Texto): Promessa<Orcamento | NULO>          // futura GET /orcamentos/{id}, exige orcamento:ver
  FUNCTION salvarOrcamento(dados: NovoOrcamento): Promessa<Orcamento>     // futura POST /orcamentos, exige orcamento:criar
  FUNCTION modo(funcao: NomeFuncao): "demo" | "api"
END INTERFACE

CONSTANT IMPLEMENTACAO: Mapa<NomeFuncao, "demo" | "api"> = todas "demo"

FUNCTION useDados<T>(carregar: () → Promessa<T>, dependencias: Lista): EstadoDados<T>
```

**Responsabilidades**:
- `NULO` em `obterObra` e `obterOrcamento` significa "não existe ou é de outra empresa", como o 404 da API.
- A implementação demo checa a permissão no contexto e lança `ErroApi(403, "Sem permissão")` quando falta, igual à API.
- Sem `preco:ver`, a implementação demo devolve todo custo como `NULO` e marca o resultado com `precosOcultos = verdadeiro`, igual ao contrato da API ("para os demais vêm null").
- Orçamentos de demonstração ficam em `traco:orcamentos:{empresaId}`. A chave antiga `traco:orcamentos` deixa de ser lida e não é apagada.
- `useDados` devolve `Carregando`, `Erro(ErroApi)` ou `Pronto(T)` e ignora respostas de chamadas antigas quando as dependências mudam.

### Componente 7: Explicação do ranking e alerta da engenharia (`lib/explicacao.ts`, `lib/ranking.ts`, `components/PorQueObra.tsx`)

**Propósito**: S2 e S3 numa função pura usada pela lista, pelo dialog, pela página da obra e pelo orçamento salvo.

```pascal
INTERFACE Explicacao
  FUNCTION explicarSemelhanca(s: ObraSemelhante): ExplicacaoObra
  FUNCTION resumoExplicacao(e: ExplicacaoObra): Texto     // linha curta para a tabela de resultados
  FUNCTION alertasEngenharia(comparados: Lista<Comparacao>, limitePct: Numero): Lista<Texto>
END INTERFACE

COMPONENT PorQueObra(semelhante: ObraSemelhante, compacto: Booleano)
  // compacto: uma linha na lista ("Coincide: Fundação, UF · Área +3% · 1 campo não identificado")
  // completo: chips (diferença %, igual/diferente, não identificado na obra)
  //           + Alerta warning "Requer validação da engenharia" com os motivos
```

**Responsabilidades**:
- `ranquear` passa a registrar, além das comparações numéricas, os campos categóricos comparados (fundação e UF) com `igual` verdadeiro ou falso. O cálculo da similaridade não muda.
- O percentual é sempre a diferença da obra em relação ao pedido (`diferencaPct`, como hoje). O motivo do alerta usa a mesma base: "Área da referência 42% maior que a do pedido".

### Componente 8: Montador do orçamento com justificativa (`components/MontadorOrcamento.tsx`, `lib/ajuste.ts`)

**Propósito**: S5. Exigir motivo quando o valor informado difere do sugerido e gravar o ajuste com autor e data.

```pascal
INTERFACE Ajuste
  FUNCTION lerDecimal(texto: Texto): Numero | NULO        // movida do componente; pt-BR; rejeita negativo
  FUNCTION paraTexto(valor: Numero, casas: Inteiro): Texto // movida do componente
  FUNCTION foiAjustado(sugerido: Numero | NULO, informado: Numero | NULO, casas: Inteiro): Booleano
  FUNCTION motivoValido(motivo: Texto | NULO): Booleano   // 3 a 500 caracteres após trim
  FUNCTION validarOrcamento(nome: Texto, linhas: Lista<LinhaMontador>): Lista<ErroValidacao>
  FUNCTION montarItens(linhas: Lista<LinhaMontador>, autor: Texto, agora: DataHora): Lista<ItemOrcamento>
END INTERFACE
```

**Responsabilidades**:
- Linha ajustada e incluída mostra o campo "Motivo do ajuste" logo abaixo, com rótulo visível, `aria-describedby` para o erro e o valor sugerido em texto ("Sugerido: 1.234,00 m³, mediana").
- Sem `orcamento:criar`, a seção mostra "Seu grupo pode consultar referências, mas não criar orçamentos." no lugar do montador.
- Sem `preco:ver`, as colunas de custo mostram o chip "preço restrito" e não são editáveis.

### Componente 9: Exportação (`lib/exportacao.ts`, `components/BotoesExportacao.tsx`, `lib/useImpressaoAutomatica.ts`)

**Propósito**: S1 e M15.

```pascal
INTERFACE Exportacao
  FUNCTION planilhasDoOrcamento(o: Orcamento, empresa: Texto, geradoEm: DataHora): Lista<Aba>
  FUNCTION tabelaCsvDoOrcamento(o: Orcamento, empresa: Texto, geradoEm: DataHora): Lista<Lista<Celula>>
  FUNCTION gerarCsv(linhas: Lista<Lista<Celula>>): Texto      // ";" + CRLF; sem BOM (o BOM entra no Blob)
  FUNCTION textoCelulaCsv(c: Celula): Texto                    // formata, protege fórmula, aplica aspas
  FUNCTION formatarFonte(f: Origem): Texto                     // "obra · arquivo · aba X · linha N"
  FUNCTION nomeArquivo(base: Texto, data: Data, extensao: "xlsx" | "csv"): Texto
  PROCEDURE exportarXlsx(abas: Lista<Aba>, nome: Texto)        // import("write-excel-file/browser")
  PROCEDURE baixarArquivo(conteudo: Blob, nome: Texto)
END INTERFACE

COMPONENT BotoesExportacao(orcamento: Orcamento)
  // "Exportar PDF" (primário), "Exportar XLSX" e "Exportar CSV" (secundários); só com orcamento:exportar.
  // Estado "Gerando…" no botão clicado; erro em Alerta danger abaixo dos botões.

PROCEDURE useImpressaoAutomatica(pronto: Booleano)
  // Lê ?imprimir=1 (useSearchParams, dentro de Suspense); quando pronto, chama window.print() uma vez.
```

### Componente 10: Telas novas e alteradas

```pascal
PAGE Login                    // app/login/page.tsx
  // Modos: "entrar" | "criar-conta" | "recuperar". Campos com rótulo visível; validação ao sair do campo e ao enviar.
  // ?motivo=sessao → Alerta warning "Sua sessão expirou. Entre de novo."
  // configFirebase() = NULO → Alerta danger "Login não configurado neste ambiente." e botões desabilitados.

PAGE NovaEmpresa              // app/(conta)/empresa/nova/page.tsx
  // Campos: Nome da empresa (2 a 200 caracteres), CNPJ (opcional, aceita máscara, 14 dígitos).
  // POST /empresas → recarregar() → trocarEmpresa(nova.id) → /dashboard.

PAGE EscolherEmpresa          // app/(conta)/empresa/escolher/page.tsx
  // Lista as empresas com nome e grupo; "Entrar nesta empresa"; link "Criar outra empresa".

PAGE Membros                  // app/(app)/membros/page.tsx
  // ExigePermissao("membro:gerenciar"); tabela Nome, E-mail, Grupo, Situação (badge Ativo/Inativo).
  // Nota: "Convites por e-mail ainda não estão disponíveis."

PAGE Dashboard, Projetar, DetalheObra, DetalheOrcamento   // alteradas para a fachada assíncrona,
  // PorQueObra, BotoesExportacao, useImpressaoAutomatica e permissões.
```

## Data Models

### Modelo 1: Sessão

```pascal
STRUCTURE UsuarioSessao
  id: UUID                 // usuario.id da API
  uid: Texto               // uid do Firebase
  email: Texto
  nome: Texto | NULO
END STRUCTURE

STRUCTURE EmpresaResumo    // espelha EmpresaResumo do openapi.json
  id: UUID
  nome: Texto
  grupo: Texto             // "admin" | "comercial" | "engenheiro" | código personalizado
  permissoes: Lista<Texto> // formato recurso:acao
END STRUCTURE

STRUCTURE EstadoSessao
  VARIANT Iniciando
  VARIANT NaoConfigurado
  VARIANT Anonimo(motivo: "sessao" | NULO)
  VARIANT Sincronizando(uid: Texto)
  VARIANT Erro(mensagem: Texto)
  VARIANT SemEmpresa(usuario: UsuarioSessao)
  VARIANT EscolherEmpresa(usuario: UsuarioSessao, empresas: Lista<EmpresaResumo>)
  VARIANT Pronto(usuario: UsuarioSessao, empresas: Lista<EmpresaResumo>, empresa: EmpresaResumo)
END STRUCTURE

STRUCTURE ResolucaoEmpresa
  VARIANT SemEmpresa
  VARIANT PrecisaEscolher
  VARIANT Escolhida(empresa: EmpresaResumo)
END STRUCTURE

STRUCTURE ContextoSessao
  usuarioId: UUID
  autor: Texto             // nome do usuário ou, sem nome, o e-mail
  empresaId: UUID
  permissoes: Conjunto<Texto>
END STRUCTURE
```

**Regras de validação**:
- `Pronto.empresa` pertence a `Pronto.empresas`.
- `ContextoSessao` existe se e somente se o estado é `Pronto`.
- O tipo `Sessao` atual de `lib/tipos.ts` (nome, email, empresa, metodo) é removido; quem usava `sessao.nome` passa a usar `contexto.autor` ou `usuario.nome`.

### Modelo 2: Erros

```pascal
STRUCTURE ErroApi                     // estende Error
  status: Inteiro                     // 0 = rede, tempo esgotado ou API não configurada
  mensagem: Texto                     // sempre não vazia, em português
  campos: Mapa<Texto, Texto>          // 422: último elemento de loc → msg
END STRUCTURE

STRUCTURE ErroPedido EXTENDS ErroApi  // status 422; já existe, passa a estender ErroApi
  lacunas: Lista<Texto>
END STRUCTURE

STRUCTURE ErroAuth                    // estende Error
  codigo: Texto                       // código do Firebase, ex.: "auth/invalid-credential"
  mensagem: Texto
END STRUCTURE

STRUCTURE ErroValidacao
  campo: "nome" | "itens" | "quantidade" | "motivo"
  chave: Texto | NULO                 // chave do material quando o erro é de uma linha
  mensagem: Texto
END STRUCTURE
```

### Modelo 3: Ranking com explicação (alteração de `ObraSemelhante`)

```pascal
STRUCTURE Comparacao                  // substitui { campo, diferencaPct }
  campo: Texto                        // rótulo de ROTULOS
  valorPedido: Numero
  valorObra: Numero
  unidade: Texto | NULO
  diferencaPct: Numero                // (valorObra − valorPedido) / valorPedido × 100; 0 se valorPedido = 0
END STRUCTURE

STRUCTURE ComparacaoCategorica        // novo
  campo: Texto                        // "Tipo de fundação" | "UF"
  igual: Booleano
END STRUCTURE

STRUCTURE ObraSemelhante
  obra: Obra
  similaridade: Inteiro               // 0 a 100
  comparados: Lista<Comparacao>
  categoricos: Lista<ComparacaoCategorica>   // novo
  ausentes: Lista<Texto>
END STRUCTURE

STRUCTURE ExplicacaoObra
  numericos: Lista<Comparacao>
  coincidentes: Lista<Texto>          // categóricos iguais
  divergentes: Lista<Texto>           // categóricos diferentes
  ausentes: Lista<Texto>
  alertas: Lista<Texto>               // alertasEngenharia(numericos, LIMITE_VALIDACAO_PCT)
END STRUCTURE
```

**Regras de validação**:
- Cada campo comparável presente no pedido aparece em exatamente uma destas listas: `comparados`, `categoricos` ou `ausentes`.

### Modelo 4: Orçamento (alteração de `ItemOrcamento` e `Orcamento`)

```pascal
STRUCTURE AjusteItem                  // novo (S5)
  motivo: Texto                       // 3 a 500 caracteres após trim
  autor: Texto
  em: DataHoraISO
  quantidadeSugerida: Numero | NULO
  custoSugerido: Numero | NULO
END STRUCTURE

STRUCTURE ItemOrcamento
  chave: Texto
  descricao: Texto
  unidade: Texto
  estatisticaQuantidade: "media" | "mediana" | "moda"
  estatisticaCusto: "media" | "mediana" | "moda"
  quantidade: Numero
  custoUnitario: Numero | NULO
  ajustado: Booleano                  // mantido; igual a (ajuste ≠ NULO)
  ajuste: AjusteItem | NULO           // novo
  resumoQuantidade: ResumoEstatistico | NULO   // novo: cópia das estatísticas no momento de salvar
  resumoTaxaM2: ResumoEstatistico | NULO       // novo
  resumoCusto: ResumoEstatistico | NULO        // novo
  n: Inteiro
  obras: Lista<Texto>
  origens: Lista<Origem>
END STRUCTURE

STRUCTURE ObraReferencia
  id: Texto
  nome: Texto
  similaridade: Inteiro
  alertas: Lista<Texto>               // novo (S3), motivos no momento de salvar
END STRUCTURE

STRUCTURE NovoOrcamento               // novo: o que a tela envia (corpo da futura POST /orcamentos)
  nome: Texto
  pedido: Texto
  chaves: ChavesPedido
  itens: Lista<ItemOrcamento>
  obrasReferencia: Lista<ObraReferencia>
END STRUCTURE

STRUCTURE Orcamento EXTENDS NovoOrcamento
  id: Texto                           // preenchido pela fachada (no futuro, pela API)
  autor: Texto                        // idem
  criadoEm: DataHoraISO               // idem
  precosOcultos: Booleano             // novo: verdadeiro quando o leitor não tem preco:ver
END STRUCTURE
```

**Regras de validação**:
- `nome` não vazio após trim; pelo menos um item; toda `quantidade` ≥ 0 e finita.
- `ajuste ≠ NULO` exige `motivoValido(ajuste.motivo)`.
- Orçamento salvo antes desta feature é lido com `normalizarOrcamento`: campos novos ausentes viram `NULO`, `[]` ou `falso`. A tela mostra "não registrado" (texto `muted`) para estatísticas que o orçamento antigo não guardou, para não confundir com "não identificado" no documento de origem.

### Modelo 5: Exportação

```pascal
STRUCTURE Celula
  VARIANT TextoC(valor: Texto)
  VARIANT NumeroC(valor: Numero, casas: Inteiro)
  VARIANT MoedaC(valor: Numero)       // R$, 2 casas
  VARIANT Ausente                     // "não identificado"
  VARIANT NaoRegistrado               // "não registrado" (orçamento antigo)
  VARIANT Vazia
END STRUCTURE

STRUCTURE Aba
  nome: "Orçamento" | "Origens" | "Pedido"
  linhas: Lista<Lista<Celula>>
  larguras: Lista<Inteiro>            // em caracteres
END STRUCTURE
```

Colunas da aba Orçamento e do CSV, nesta ordem: Material, Unidade, Quantidade, Base da quantidade (Mediana, Média, Moda ou Ajustada), Qtd. média, Qtd. mediana, Qtd. moda, Qtd. mín., Qtd. máx., n, Custo unitário (R$), Base do custo, Custo mediana, Custo moda, Total (R$), Ajustado (Sim/Não), Motivo do ajuste, Obras de referência, Origens. Antes do cabeçalho vêm o nome do orçamento, o aviso `AVISO_HISTORICO`, a empresa, o autor com a data, a data de geração e as obras de referência com similaridade e alertas.

A aba Origens tem uma linha por origem de cada item: Material, Obra, Arquivo, Aba, Linha. A aba Pedido tem o texto do pedido e uma linha por chave (rótulo, valor ou "não identificado").

## Algorithmic Pseudocode

### A1. Sincronização da sessão

```pascal
ALGORITHM sincronizarSessao(usuarioFirebase)
INPUT: usuarioFirebase of type UsuarioFirebase | NULO
OUTPUT: novo estado of type EstadoSessao (efeito: contexto global)

BEGIN
  IF configFirebase() = NULO THEN
    definirContexto(NULO)
    RETURN NaoConfigurado
  END IF

  IF usuarioFirebase = NULO THEN
    definirContexto(NULO)
    RETURN Anonimo(motivoPendente)
  END IF

  definirEstado(Sincronizando(usuarioFirebase.uid))
  TRY
    me ← rotas.obterMe()
  CATCH ErroApi e
    IF e.status = 401 THEN
      RETURN Anonimo("sessao")            // aoSessaoExpirada já chamou sair()
    END IF
    RETURN Erro(e.mensagem)
  END TRY

  usuario ← UsuarioSessao(me.usuario.id, usuarioFirebase.uid, me.usuario.email, me.usuario.nome)
  idSalvo ← lerLocal("traco:empresa-ativa:" + usuarioFirebase.uid)
  resolucao ← resolverEmpresaAtiva(me.empresas, idSalvo)

  MATCH resolucao WITH
    | SemEmpresa →
        definirContexto(NULO)
        RETURN SemEmpresa(usuario)
    | PrecisaEscolher →
        definirContexto(NULO)
        RETURN EscolherEmpresa(usuario, me.empresas)
    | Escolhida(empresa) →
        gravarLocal("traco:empresa-ativa:" + usuarioFirebase.uid, empresa.id)
        definirContexto(ContextoSessao(usuario.id, usuario.nome OU usuario.email, empresa.id, Conjunto(empresa.permissoes)))
        RETURN Pronto(usuario, me.empresas, empresa)     // só depois de definirContexto
  END MATCH
END
```

**Preconditions:**
- Chamado pelo `SessaoProvider` a cada mudança de `uid` informada por `observarUsuario`, e por `recarregar()`.

**Postconditions:**
- O contexto global existe se e somente se o estado devolvido é `Pronto`.
- No estado `Pronto`, `empresa ∈ empresas` e o contexto tem `empresaId = empresa.id` e as permissões dessa empresa.
- Uma resposta de `obterMe` de um `uid` que já não é o atual é descartada (a chamada guarda o `uid` e compara antes de aplicar).

**Loop Invariants:** N/A

### A2. Resolução da empresa ativa

```pascal
ALGORITHM resolverEmpresaAtiva(empresas, idSalvo)
INPUT: empresas of type Lista<EmpresaResumo>, idSalvo of type UUID | NULO
OUTPUT: resultado of type ResolucaoEmpresa

BEGIN
  IF tamanho(empresas) = 0 THEN
    RETURN SemEmpresa
  END IF
  IF tamanho(empresas) = 1 THEN
    RETURN Escolhida(empresas[0])
  END IF
  IF idSalvo ≠ NULO THEN
    FOR each e IN empresas DO
      // invariante: nenhuma empresa anterior tem id = idSalvo
      IF e.id = idSalvo THEN
        RETURN Escolhida(e)
      END IF
    END FOR
  END IF
  RETURN PrecisaEscolher
END
```

**Preconditions:**
- `empresas` não tem ids repetidos (garantido pela API).

**Postconditions:**
- `SemEmpresa` se e somente se a lista é vazia.
- `Escolhida(e)` implica `e ∈ empresas`.
- `PrecisaEscolher` se e somente se há mais de uma empresa e `idSalvo` não está na lista.

**Loop Invariants:**
- Todas as empresas já percorridas têm `id ≠ idSalvo`.

### A3. Requisição protegida

```pascal
ALGORITHM requisitar(rota, corpo)
INPUT: rota of type DefinicaoRota, corpo of type Json | NULO
OUTPUT: resposta of type T (ou lança ErroApi)

BEGIN
  IF deps.baseUrl = NULO THEN
    RAISE ErroApi(0, "API não configurada neste ambiente.")
  END IF
  empresaId ← deps.obterEmpresaId()
  IF rota.comEmpresa AND empresaId = NULO THEN
    RAISE ErroApi(0, "Escolha uma empresa antes de continuar.")
  END IF

  forcar ← falso
  FOR tentativa FROM 1 TO 2 DO
    // invariante: tentativa = 2 somente se a tentativa 1 recebeu 401
    token ← NULO
    IF rota.protegida THEN
      token ← deps.obterToken(forcar)
      IF token = NULO THEN
        deps.aoSessaoExpirada("Sua sessão expirou. Entre de novo.")
        RAISE ErroApi(401, "Sua sessão expirou. Entre de novo.")
      END IF
    END IF

    cabecalhos ← montarCabecalhos(token, rota, empresaId, corpo ≠ NULO)
    TRY
      resp ← deps.buscar(deps.baseUrl + rota.caminho, rota.metodo, cabecalhos, json(corpo), tempoLimite = deps.tempoLimiteMs)
    CATCH TempoEsgotado
      RAISE ErroApi(0, "A API não respondeu a tempo. Tente de novo.")
    CATCH FalhaDeRede
      RAISE ErroApi(0, "Não foi possível falar com a API. Verifique a conexão.")
    END TRY

    IF resp.status = 401 AND rota.protegida AND tentativa = 1 THEN
      forcar ← verdadeiro
      CONTINUE
    END IF

    IF resp.status = 401 THEN
      erro ← interpretarErro(401, lerJsonSeguro(resp))
      deps.aoSessaoExpirada(erro.mensagem)
      RAISE erro
    END IF
    IF resp.status = 403 THEN
      deps.aoAcessoNegado()
      RAISE interpretarErro(403, lerJsonSeguro(resp))
    END IF
    IF resp.status < 200 OR resp.status > 299 THEN
      RAISE interpretarErro(resp.status, lerJsonSeguro(resp))
    END IF
    IF resp.status = 204 THEN
      RETURN NULO
    END IF
    RETURN lerJson(resp)
  END FOR
END
```

**Preconditions:**
- `deps` completo; `rota.caminho` começa com "/" e não contém o id da empresa.

**Postconditions:**
- No máximo 2 chamadas a `deps.buscar`; a segunda só acontece depois de um 401 numa rota protegida e usa token renovado.
- `aoSessaoExpirada` é chamado se e somente se não há token ou as duas tentativas receberam 401.
- `aoAcessoNegado` é chamado se e somente se a resposta final é 403.
- O corpo enviado é exatamente `corpo`; o cliente não acrescenta `empresa_id`.

**Loop Invariants:**
- Na tentativa 2, `forcar = verdadeiro` e a tentativa 1 terminou com 401.

### A4. Interpretação de erros

```pascal
ALGORITHM interpretarErro(status, corpo)
INPUT: status of type Inteiro, corpo of type Json | NULO
OUTPUT: erro of type ErroApi

BEGIN
  PADRAO ← {
    400: "Requisição inválida.",
    401: "Sua sessão expirou. Entre de novo.",
    403: "Você não tem permissão para esta ação.",
    404: "Não encontrado.",
    409: "Conflito com um registro existente.",
    422: "Confira os campos destacados.",
    503: "Autenticação não configurada no servidor."
  }
  mensagem ← PADRAO[status] SE existir, SENÃO
             (status ≥ 500 ? "Erro na API. Tente de novo em instantes." : "Não foi possível concluir a ação.")
  campos ← Mapa vazio

  IF corpo é objeto AND corpo.detail é Texto AND trim(corpo.detail) ≠ "" THEN
    mensagem ← trim(corpo.detail)
  ELSE IF status = 422 AND corpo é objeto AND corpo.detail é Lista THEN
    FOR each item IN corpo.detail DO
      // invariante: campos só contém pares (Texto, Texto) não vazios
      IF item.loc é Lista não vazia AND item.msg é Texto THEN
        campos[texto(último(item.loc))] ← item.msg
      END IF
    END FOR
  END IF

  RETURN ErroApi(status, mensagem, campos)
END
```

**Preconditions:**
- `status` entre 400 e 599; `corpo` é qualquer valor JSON ou `NULO` (corpo ilegível vira `NULO` em `lerJsonSeguro`).

**Postconditions:**
- Nunca lança; `erro.status = status`; `erro.mensagem` não vazia.
- Se `corpo.detail` é texto não vazio, `erro.mensagem = trim(corpo.detail)`.

**Loop Invariants:**
- Cada entrada de `campos` veio de um item com `loc` e `msg` válidos.

### A5. Redirecionamento sem laço

```pascal
ALGORITHM redirecionamento(estado, caminho, volta)
INPUT: estado of type EstadoSessao, caminho of type Texto, volta of type Texto | NULO
OUTPUT: destino of type Texto | NULO        // NULO = fica na rota atual

BEGIN
  tipo ← classificarRota(caminho)           // "publica" (/login), "conta" (/empresa/...), "app", "raiz" (/)

  MATCH estado WITH
    | Iniciando | Sincronizando(_) | Erro(_) →
        RETURN NULO                          // a guarda mostra carregando ou erro, sem dados
    | NaoConfigurado | Anonimo(_) →
        IF tipo = "publica" THEN RETURN NULO END IF
        IF tipo = "raiz" THEN RETURN "/login" END IF
        RETURN "/login?volta=" + codificar(caminho)
    | SemEmpresa(_) →
        IF caminho = "/empresa/nova" THEN RETURN NULO END IF
        RETURN "/empresa/nova"
    | EscolherEmpresa(_, _) →
        IF caminho ∈ {"/empresa/escolher", "/empresa/nova"} THEN RETURN NULO END IF
        IF tipo = "app" THEN RETURN "/empresa/escolher?volta=" + codificar(caminho) END IF
        RETURN "/empresa/escolher"
    | Pronto(_, _, _) →
        IF tipo = "publica" OR tipo = "raiz" THEN RETURN destinoSeguro(volta) END IF
        RETURN NULO                          // conta e app liberadas
  END MATCH
END
```

**Preconditions:**
- `caminho` é o pathname atual, sem query.

**Postconditions:**
- Se `destino ≠ NULO`, o pathname de `destino` é diferente de `caminho` e `redirecionamento(estado, pathname(destino), volta(destino)) = NULO` (converge em um passo).
- Rotas `app` só ficam sem redirecionamento nos estados `Pronto`, `Iniciando`, `Sincronizando` ou `Erro`; nos três últimos a guarda não renderiza a tela.

**Loop Invariants:** N/A

### A6. Destino seguro após o login

```pascal
ALGORITHM destinoSeguro(volta)
INPUT: volta of type Texto | NULO
OUTPUT: caminho interno of type Texto

BEGIN
  IF volta = NULO THEN RETURN "/dashboard" END IF
  IF NOT começaCom(volta, "/") OR começaCom(volta, "//") THEN RETURN "/dashboard" END IF
  IF contém(volta, "\") OR contémEspaçoOuControle(volta) THEN RETURN "/dashboard" END IF
  IF classificarRota(pathname(volta)) ≠ "app" THEN RETURN "/dashboard" END IF
  RETURN volta
END
```

**Preconditions:** nenhuma (`volta` vem da URL e não é confiável).

**Postconditions:**
- O resultado começa com "/", não começa com "//", não contém "\" nem espaço, e é rota `app`.
- Se `volta` já é uma rota `app` interna válida, o resultado é `volta`.

**Loop Invariants:** N/A

### A7. Explicação e alerta da engenharia

```pascal
ALGORITHM explicarSemelhanca(s)
INPUT: s of type ObraSemelhante
OUTPUT: e of type ExplicacaoObra

BEGIN
  coincidentes ← [c.campo | c ∈ s.categoricos, c.igual]
  divergentes ← [c.campo | c ∈ s.categoricos, NOT c.igual]
  alertas ← alertasEngenharia(s.comparados, LIMITE_VALIDACAO_PCT)
  RETURN ExplicacaoObra(s.comparados, coincidentes, divergentes, s.ausentes, alertas)
END

ALGORITHM alertasEngenharia(comparados, limitePct)
INPUT: comparados of type Lista<Comparacao>, limitePct of type Numero ≥ 0
OUTPUT: motivos of type Lista<Texto>

BEGIN
  motivos ← []
  FOR each c IN comparados DO
    // invariante: motivos tem um texto para cada comparação anterior com |diferencaPct| > limitePct, na mesma ordem
    IF |c.diferencaPct| > limitePct THEN
      direcao ← c.diferencaPct > 0 ? "maior" : "menor"
      motivos.adicionar(c.campo + " da referência " + formatarPct(|c.diferencaPct|) + " " + direcao + " que a do pedido")
    END IF
  END FOR
  RETURN motivos
END
```

**Preconditions:**
- `s` veio de `ranquear`; `limitePct` é finito e não negativo.

**Postconditions:**
- Há um motivo para `c` se e somente se `|c.diferencaPct| > limitePct`; o motivo começa com `c.campo` e diz "maior" quando `c.diferencaPct > 0` e "menor" quando `< 0`.
- `coincidentes ∪ divergentes` = campos de `s.categoricos`, sem interseção.

**Loop Invariants:**
- `motivos` corresponde, em ordem, às comparações já percorridas acima do limite.

Alteração em `ranquear` (trecho dos campos categóricos; o resto do algoritmo atual fica igual):

```pascal
  IF chaves.fundacao ≠ NULO THEN
    pesoPedido ← pesoPedido + PESO_FUNDACAO
    IF obra.fundacao = NULO THEN
      ausentes.adicionar(ROTULOS.fundacao)
    ELSE
      pesoPresente ← pesoPresente + PESO_FUNDACAO
      igual ← (obra.fundacao = chaves.fundacao)
      soma ← soma + PESO_FUNDACAO × (igual ? 0 : 1)
      categoricos.adicionar(ComparacaoCategorica(ROTULOS.fundacao, igual))   // novo
    END IF
  END IF
  // mesmo padrão para UF, com PESO_UF e ROTULOS.uf
  // comparados.adicionar(Comparacao(ROTULOS[c], q, o, UNIDADES[c], q = 0 ? 0 : (o − q) / q × 100))
```

### A8. Validação e montagem dos itens do orçamento (S5)

```pascal
ALGORITHM validarOrcamento(nome, linhas)
INPUT: nome of type Texto, linhas of type Lista<LinhaMontador>
OUTPUT: erros of type Lista<ErroValidacao>

BEGIN
  erros ← []
  IF trim(nome) = "" THEN
    erros.adicionar(ErroValidacao("nome", NULO, "Dê um nome ao orçamento."))
  END IF
  incluidas ← [l | l ∈ linhas, l.incluir]
  IF tamanho(incluidas) = 0 THEN
    erros.adicionar(ErroValidacao("itens", NULO, "Inclua pelo menos um item."))
  END IF
  FOR each l IN incluidas DO
    // invariante: erros contém um erro de quantidade para cada linha anterior sem quantidade válida
    //             e um erro de motivo para cada linha anterior ajustada sem motivo válido
    IF l.qtd = NULO THEN
      erros.adicionar(ErroValidacao("quantidade", l.chave, "Informe a quantidade de " + l.descricao + "."))
    END IF
    IF l.ajustada AND NOT motivoValido(l.motivo) THEN
      erros.adicionar(ErroValidacao("motivo", l.chave, "Explique o ajuste de " + l.descricao + " (3 a 500 caracteres)."))
    END IF
  END FOR
  RETURN erros
END

ALGORITHM montarItens(linhas, autor, agora)
INPUT: linhas of type Lista<LinhaMontador>, autor of type Texto, agora of type DataHora
OUTPUT: itens of type Lista<ItemOrcamento>

BEGIN
  ASSERT validarOrcamento(nomeQualquerValido, linhas) = []
  itens ← []
  FOR each l IN linhas WHERE l.incluir DO
    // invariante: cada item já montado tem ajuste ≠ NULO se e somente se sua linha estava ajustada
    ajuste ← NULO
    IF l.ajustada THEN
      ajuste ← AjusteItem(trim(l.motivo), autor, iso(agora), l.qtdSugerida, l.custoSugerido)
    END IF
    itens.adicionar(ItemOrcamento(
      chave ← l.material.chave, descricao ← l.material.descricao, unidade ← l.material.unidade,
      estatisticaQuantidade ← l.estQtd, estatisticaCusto ← l.estCusto,
      quantidade ← l.qtd, custoUnitario ← l.custo,
      ajustado ← (ajuste ≠ NULO), ajuste ← ajuste,
      resumoQuantidade ← l.material.quantidade, resumoTaxaM2 ← l.material.taxaM2, resumoCusto ← l.material.custo,
      n ← l.material.quantidade.n,
      obras ← semRepetir([u.obraNome | u ∈ l.material.usos]),
      origens ← [u.origem | u ∈ l.material.usos]))
  END FOR
  RETURN itens
END
```

Onde `l.ajustada = foiAjustado(l.qtdSugerida, l.qtd, l.casas) OR foiAjustado(l.custoSugerido, l.custo, 2)`.

**Preconditions:**
- `linhas` derivadas de `agregarMateriais` sobre as obras marcadas; `autor` é `contextoAtual().autor`.

**Postconditions:**
- `validarOrcamento` devolve lista vazia se e somente se o nome não é vazio, há ao menos uma linha incluída, toda linha incluída tem quantidade e toda linha incluída ajustada tem motivo válido.
- `montarItens` devolve um item por linha incluída, na mesma ordem; `item.origens` contém todas as origens dos usos do material.

**Loop Invariants:**
- Descritos nos comentários de cada laço.

### A9. Linhas da exportação e CSV (S1)

```pascal
ALGORITHM linhaDoItem(i)
INPUT: i of type ItemOrcamento
OUTPUT: linha of type Lista<Celula>

BEGIN
  casas ← casasDaUnidade(i.unidade)
  rq ← i.resumoQuantidade
  rc ← i.resumoCusto
  custo ← (i.custoUnitario = NULO) ? Ausente : MoedaC(i.custoUnitario)
  total ← (i.custoUnitario = NULO) ? Ausente : MoedaC(i.quantidade × i.custoUnitario)
  RETURN [
    TextoC(i.descricao), TextoC(i.unidade), NumeroC(i.quantidade, casas),
    TextoC(i.ajuste ≠ NULO ? "Ajustada" : NOME_ESTATISTICA[i.estatisticaQuantidade]),
    estat(rq, "media", casas), estat(rq, "mediana", casas), estatModa(rq, casas),
    estat(rq, "min", casas), estat(rq, "max", casas), NumeroC(i.n, 0),
    custo, TextoC(NOME_ESTATISTICA[i.estatisticaCusto]),
    estatMoeda(rc, "mediana"), estatModaMoeda(rc),
    total, TextoC(i.ajuste ≠ NULO ? "Sim" : "Não"),
    (i.ajuste = NULO) ? Vazia : TextoC(i.ajuste.motivo),
    TextoC(juntar(i.obras, " | ")),
    TextoC(juntar([formatarFonte(f) | f ∈ i.origens], " | "))
  ]
  // estat(NULO, ...) = NaoRegistrado; estatModa com moda NULO = TextoC("sem moda")
END

ALGORITHM gerarCsv(linhas)
INPUT: linhas of type Lista<Lista<Celula>>
OUTPUT: csv of type Texto

BEGIN
  saida ← []
  FOR each linha IN linhas DO
    // invariante: saida tem uma linha de texto por linha já processada
    saida.adicionar(juntar([textoCelulaCsv(c) | c ∈ linha], ";"))
  END FOR
  RETURN juntar(saida, "\r\n") + "\r\n"
END

ALGORITHM textoCelulaCsv(c)
INPUT: c of type Celula
OUTPUT: campo of type Texto

BEGIN
  MATCH c WITH
    | NumeroC(v, casas) → bruto ← fixo(v, casas) com "," decimal e sem separador de milhar
    | MoedaC(v)         → bruto ← fixo(v, 2) com "," decimal e sem separador de milhar
    | Ausente           → bruto ← "não identificado"
    | NaoRegistrado     → bruto ← "não registrado"
    | Vazia             → bruto ← ""
    | TextoC(t)         →
        bruto ← t
        IF bruto começa com um de "=", "+", "-", "@", TAB, CR THEN
          bruto ← "'" + bruto                 // impede fórmula ao abrir no Excel
        END IF
  END MATCH
  IF bruto contém ";" OR "\"" OR "\n" OR "\r" THEN
    RETURN "\"" + substituir(bruto, "\"", "\"\"") + "\""
  END IF
  RETURN bruto
END
```

**Preconditions:**
- Números finitos; `casas` entre 0 e 3.

**Postconditions:**
- Custo ou total ausente nunca vira 0 nem vazio: vira "não identificado".
- Todo campo de texto, depois de tirar as aspas, não começa com `=`, `+`, `-` ou `@`.
- `lerCsv(gerarCsv(M)) = M` para matrizes de `TextoC` sem prefixo de fórmula (`lerCsv` existe só nos testes).
- O Blob do CSV começa com o BOM UTF-8 (`\uFEFF`) para o Excel abrir os acentos certo.

**Loop Invariants:**
- Descritos nos comentários.

### A10. Dados assíncronos com descarte de respostas antigas

```pascal
ALGORITHM useDados(carregar, dependencias)
INPUT: carregar of type () → Promessa<T>, dependencias of type Lista
OUTPUT: estado of type EstadoDados<T>

BEGIN
  ON mudança de dependencias DO
    geracao ← geracao + 1
    minha ← geracao
    estado ← Carregando
    TRY
      valor ← AWAIT carregar()
      IF minha = geracao THEN estado ← Pronto(valor) END IF
    CATCH erro
      IF minha = geracao THEN estado ← Erro(comoErroApi(erro)) END IF
    END TRY
  END ON
  ON desmontar DO geracao ← geracao + 1 END ON
END
```

**Preconditions:**
- `carregar` é uma função da fachada.

**Postconditions:**
- O estado final reflete só a última chamada iniciada, em qualquer ordem de resolução das promessas.
- Nenhuma atualização de estado acontece depois de desmontar.

**Loop Invariants:** N/A

## Key Functions with Formal Specifications

### mensagemErroAuth()

```pascal
FUNCTION mensagemErroAuth(codigo: Texto): Texto | NULO
```

**Preconditions:** nenhuma.

**Postconditions:**
- Devolve `NULO` se e somente se `codigo ∈ {"auth/popup-closed-by-user", "auth/cancelled-popup-request"}`.
- Para os demais, devolve texto não vazio em português. Mapeamento: `auth/invalid-credential`, `auth/wrong-password`, `auth/user-not-found` → "E-mail ou senha incorretos."; `auth/invalid-email` → "Informe um e-mail válido."; `auth/too-many-requests` → "Muitas tentativas. Espere alguns minutos ou redefina a senha."; `auth/user-disabled` → "Conta desativada. Fale com o administrador da empresa."; `auth/email-already-in-use` → "Já existe conta com este e-mail. Entre ou redefina a senha."; `auth/weak-password` e `auth/password-does-not-meet-requirements` → "A senha não atende à política de senha."; `auth/popup-blocked` → "O navegador bloqueou a janela de login. Permita pop-ups para este site."; `auth/account-exists-with-different-credential` → "Este e-mail já entra por outro método. Use o método do primeiro acesso."; `auth/network-request-failed` → "Sem conexão com o serviço de login."; `auth/operation-not-allowed` → "Este método de login não está ativo."; `auth/unauthorized-domain` → "Este endereço não está autorizado no Firebase."; qualquer outro → "Não foi possível entrar. Tente de novo."

**Loop Invariants:** N/A

### montarCabecalhos()

```pascal
FUNCTION montarCabecalhos(token: Texto | NULO, rota: DefinicaoRota, empresaId: UUID | NULO, temCorpo: Booleano): Mapa<Texto, Texto>
```

**Preconditions:**
- `rota.protegida ⇒ token ≠ NULO`; `rota.comEmpresa ⇒ empresaId ≠ NULO`.

**Postconditions:**
- `Authorization = "Bearer " + token` se e somente se `rota.protegida`.
- `X-Empresa-Id = empresaId` se e somente se `rota.comEmpresa`.
- `Content-Type = "application/json"` se e somente se `temCorpo`.
- `Accept = "application/json"` sempre; nenhum outro cabeçalho.

**Loop Invariants:** N/A

### temPermissao()

```pascal
FUNCTION temPermissao(estado: EstadoSessao, codigo: Texto): Booleano
```

**Preconditions:** `codigo` no formato `recurso:acao`.

**Postconditions:**
- Verdadeiro se e somente se `estado = Pronto(_, _, empresa)` e `codigo ∈ empresa.permissoes`. Nunca compara o nome do grupo.

**Loop Invariants:** N/A

### ocultarPrecos()

```pascal
FUNCTION ocultarPrecos(obra: Obra): Obra
FUNCTION ocultarPrecosOrcamento(o: Orcamento): Orcamento
```

**Preconditions:** nenhuma.

**Postconditions:**
- Devolve cópia em que todo `custoUnitario` (e `resumoCusto`, `ajuste.custoSugerido` no orçamento) é `NULO`, e `precosOcultos = verdadeiro` no orçamento; todos os outros campos são iguais.
- Idempotente: `ocultarPrecos(ocultarPrecos(x)) = ocultarPrecos(x)`. Não altera o argumento.

**Loop Invariants:**
- Ao percorrer os itens, os itens já copiados têm custo `NULO` e os demais campos iguais aos originais.

### foiAjustado(), lerDecimal(), paraTexto(), motivoValido()

```pascal
FUNCTION foiAjustado(sugerido: Numero | NULO, informado: Numero | NULO, casas: Inteiro): Booleano
FUNCTION lerDecimal(texto: Texto): Numero | NULO
FUNCTION paraTexto(valor: Numero, casas: Inteiro): Texto
FUNCTION motivoValido(motivo: Texto | NULO): Booleano
```

**Preconditions:**
- `casas` entre 0 e 3; `valor` finito e ≥ 0.

**Postconditions:**
- `foiAjustado` é falso se ambos são `NULO`; verdadeiro se só um é `NULO`; senão, verdadeiro se e somente se `arredondar(sugerido, casas) ≠ arredondar(informado, casas)`.
- `lerDecimal` aceita "1.234,5", "1234,5" e "1234.5"; devolve `NULO` para texto vazio, não numérico ou negativo.
- `lerDecimal(paraTexto(x, casas)) = arredondar(x, casas)`.
- `motivoValido(m)` é verdadeiro se e somente se `m ≠ NULO` e `3 ≤ tamanho(trim(m)) ≤ 500`.

**Loop Invariants:** N/A

### normalizarCnpj()

```pascal
FUNCTION normalizarCnpj(texto: Texto): { ok: Texto | NULO } | { erro: Texto }
```

**Preconditions:** nenhuma.

**Postconditions:**
- Texto vazio após trim → `{ ok: NULO }` (CNPJ é opcional).
- Remove ".", "/", "-" e espaços; se sobrarem exatamente 14 dígitos → `{ ok: dígitos }`; senão → `{ erro: "CNPJ precisa ter 14 dígitos." }`. Mesma regra do backend (`^[0-9]{14}$`); dígito verificador não é checado.

**Loop Invariants:** N/A

### nomeArquivo()

```pascal
FUNCTION nomeArquivo(base: Texto, data: Data, extensao: "xlsx" | "csv"): Texto
```

**Preconditions:** `data` válida.

**Postconditions:**
- Resultado casa com `^[a-z0-9]+(-[a-z0-9]+)*-\d{4}-\d{2}-\d{2}\.(xlsx|csv)$` e tem no máximo 80 caracteres.
- A parte base é `base` sem acentos, em minúsculas, com qualquer outro caractere trocado por "-", sem "-" repetido nas pontas e cortada em 60 caracteres; vazia vira "orcamento".

**Loop Invariants:** N/A

### normalizarOrcamento()

```pascal
FUNCTION normalizarOrcamento(bruto: Json): Orcamento | NULO
```

**Preconditions:** `bruto` lido do `localStorage` (não confiável).

**Postconditions:**
- `NULO` se faltar `id`, `nome` ou `itens` como lista.
- Campos novos ausentes recebem `ajuste = NULO`, `resumo* = NULO`, `alertas = []`, `precosOcultos = falso`; `ajustado` antigo é preservado.
- `normalizarOrcamento(o) = o` para todo `Orcamento` completo (idempotente).

**Loop Invariants:** N/A

## Example Usage

```pascal
// 1. Login com Google e chegada ao dashboard
SEQUENCE
  TRY
    entrarComGoogle()
  CATCH ErroAuth e
    IF e.mensagem ≠ NULO THEN MOSTRAR Alerta("danger", "Não foi possível entrar", e.mensagem) END IF
  END TRY
  // observarUsuario dispara sincronizarSessao; com uma empresa, estado = Pronto
  // GuardaSessao: redirecionamento(Pronto, "/login", volta = "/projetar") = "/projetar"
END SEQUENCE

// 2. Tela de membros
SEQUENCE
  IF NOT sessao.temPermissao("membro:gerenciar") THEN
    RENDER ExigePermissao
  ELSE
    dados ← useDados(rotas.listarMembros, [empresa.id])
    MATCH dados WITH
      | Carregando → RENDER "Carregando…"
      | Erro(e)    → RENDER Alerta("danger", "Não foi possível carregar os membros", e.mensagem)
      | Pronto(m)  → RENDER tabela(m)   // nome ausente aparece como "não informado"
  END IF
END SEQUENCE

// 3. Criar empresa
SEQUENCE
  r ← normalizarCnpj(campoCnpj)
  IF r.erro THEN MOSTRAR erro no campo CNPJ; PARAR END IF
  TRY
    nova ← rotas.criarEmpresa({ nome: trim(campoNome), cnpj: r.ok })
    AWAIT sessao.recarregar()
    sessao.trocarEmpresa(nova.id)
    NAVEGAR "/dashboard"
  CATCH ErroApi e
    IF e.status = 422 THEN MOSTRAR e.campos["nome"], e.campos["cnpj"] nos campos
    ELSE IF e.mensagem = "CNPJ já cadastrado" THEN MOSTRAR no campo CNPJ
    ELSE MOSTRAR Alerta("danger", "Não foi possível criar a empresa", e.mensagem)
    END IF
  END TRY
END SEQUENCE

// 4. Explicação na lista de resultados
SEQUENCE
  FOR each s IN resultado.semelhantes DO
    e ← explicarSemelhanca(s)
    RENDER nome da obra, resumoExplicacao(e)
    IF tamanho(e.alertas) > 0 THEN
      RENDER texto warning "Requer validação da engenharia: " + juntar(e.alertas, "; ")
    END IF
  END FOR
END SEQUENCE

// 5. Exportar CSV
SEQUENCE
  tabela ← tabelaCsvDoOrcamento(orcamento, sessao.empresa.nome, agora())
  blob ← Blob("\uFEFF" + gerarCsv(tabela), tipo = "text/csv;charset=utf-8")
  baixarArquivo(blob, nomeArquivo(orcamento.nome, hoje(), "csv"))
END SEQUENCE

// 6. Trocar uma função da fachada para a API real (futuro, sem mexer nas telas)
SEQUENCE
  IMPLEMENTACAO["obterObra"] ← "api"
  // lib/servico-api.ts: obterObra(id) = requisitar(GET "/obras/" + id, comEmpresa = verdadeiro); 404 → NULO
END SEQUENCE
```

## Correctness Properties

Cada propriedade vale para todas as entradas geradas e vira um teste de propriedade com fast-check (mínimo de 100 execuções). A linha "Cobre" indica os itens do MoSCoW (`docs/moscow/projeto.md`) atendidos.

### Property 1: Empresa ativa resolvida sem ambiguidade

*Para toda* lista de empresas `E` com ids distintos e todo `idSalvo`, `resolverEmpresaAtiva(E, idSalvo)` é `SemEmpresa` se e somente se `E` é vazia; é `Escolhida(E[0])` quando `|E| = 1`; é `Escolhida(e)` com `e.id = idSalvo` quando `idSalvo ∈ ids(E)`; e é `PrecisaEscolher` se e somente se `|E| > 1` e `idSalvo ∉ ids(E)`.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

Cobre: M2.

### Property 2: Redirecionamento sem laço

*Para todo* estado de sessão, caminho e `volta`, se `r = redirecionamento(estado, caminho, volta) ≠ NULO`, então `pathname(r) ≠ caminho` e `redirecionamento(estado, pathname(r), volta(r)) = NULO`.

**Validates: Requirements 3.4**

Cobre: M1, M2.

### Property 3: Tela de app só com sessão pronta

*Para todo* estado e toda rota `app`, `podeRenderizar(estado, rota)` implica `estado = Pronto`. *Para toda* rota `conta`, `podeRenderizar` implica que o estado tem usuário (`SemEmpresa`, `EscolherEmpresa` ou `Pronto`).

**Validates: Requirements 3.2, 3.3**

Cobre: M1, M2.

### Property 4: Destino seguro após o login

*Para todo* texto `t`, `destinoSeguro(t)` começa com "/", não começa com "//", não contém "\" nem espaço e é rota `app`. Se `t` já é rota `app` interna válida, `destinoSeguro(t) = t`.

**Validates: Requirements 3.5, 3.6**

Cobre: M1.

### Property 5: Permissão checada pelo código

*Para todo* estado e todo código de permissão, `temPermissao` é verdadeiro se e somente se o estado é `Pronto` e o código está nas permissões da empresa ativa.

**Validates: Requirements 6.1**

Cobre: M2, S8 (parte de leitura).

### Property 6: Cabeçalhos da requisição

*Para toda* rota, token e empresa, `Authorization` existe se e somente se a rota é protegida; `X-Empresa-Id` existe se e somente se `rota.comEmpresa`, com o valor da empresa do contexto; e o corpo enviado é igual ao corpo recebido (o cliente nunca acrescenta `empresa_id`).

**Validates: Requirements 4.1, 4.2, 4.3, 2.5**

Cobre: M1, M2.

### Property 7: Renovação de token limitada

*Para toda* sequência de status de resposta, `requisitar` chama `buscar` no máximo 2 vezes; chama 2 vezes se e somente se a primeira resposta foi 401 numa rota protegida; a segunda usa `obterToken(verdadeiro)`; e `aoSessaoExpirada` é chamado se e somente se a resposta final é 401 ou não há token.

**Validates: Requirements 4.4, 5.1**

Cobre: M1.

### Property 8: Erros da API sempre legíveis

*Para todo* status entre 400 e 599 e todo corpo JSON, `interpretarErro` não lança, preserva o status e devolve mensagem não vazia. Se `corpo.detail` é texto não vazio, a mensagem é esse texto sem espaços nas pontas.

**Validates: Requirements 5.3, 5.4, 5.5**

Cobre: M1, M2.

### Property 9: Mensagens de erro do login

*Para todo* código de erro do Firebase, `mensagemErroAuth` devolve `NULO` se e somente se o usuário cancelou o popup; nos demais casos, devolve texto não vazio.

**Validates: Requirements 1.7, 1.8**

Cobre: M1.

### Property 10: Isolamento entre empresas na fachada

*Para quaisquer* empresas `A ≠ B` e todo orçamento salvo com contexto `A`, com contexto `B` o resultado de `listarOrcamentos` não contém esse orçamento e `obterOrcamento(id)` devolve `NULO`.

**Validates: Requirements 2.7**

Cobre: M2.

### Property 11: Ida e volta do orçamento salvo

*Para todo* `NovoOrcamento` válido `d`, `o = salvarOrcamento(d)` implica `obterOrcamento(o.id) = o`, `o` presente em `listarOrcamentos` sem limite e todos os campos de `d` preservados em `o`.

**Validates: Requirements 17.1, 17.2, 7.5**

Cobre: M14, M5.

### Property 12: Permissões exigidas pela fachada

*Para todo* conjunto de permissões `P`, `salvarOrcamento` resolve se e somente se `"orcamento:criar" ∈ P` (senão lança `ErroApi` 403); `obterObra`, `listarObrasRecentes` e `planejar` resolvem se e somente se `"projeto:ver" ∈ P`; `listarOrcamentos` e `obterOrcamento` resolvem se e somente se `"orcamento:ver" ∈ P`.

**Validates: Requirements 6.3**

Cobre: M2, S8 (parte de leitura).

### Property 13: Preços ocultos sem permissão

*Para toda* obra e todo orçamento, `ocultarPrecos` troca todo custo por `NULO`, mantém os demais campos, não altera o argumento e é idempotente. *Para todo* `P` com `"preco:ver" ∉ P`, nenhum valor devolvido pela fachada tem custo diferente de `NULO`.

**Validates: Requirements 6.4**

Cobre: S8 (parte de leitura).

### Property 14: Resposta antiga descartada

*Para toda* sequência de chamadas de `useDados` com promessas resolvidas em qualquer ordem (agendador do fast-check), o estado final corresponde à última chamada iniciada.

**Validates: Requirements 7.4**

Cobre: M2, M5.

### Property 15: Lacunas exatas do pedido

*Para todo* `ChavesPedido` `c`, `lacunasDoPedido(c)` é a lista, na ordem de `ROTULOS`, dos rótulos das chaves com valor `NULO`.

**Validates: Requirements 9.1**

Cobre: S4, M7.

### Property 16: Nenhum valor inventado na extração

*Para todo* texto `t`, toda chave não `NULO` em `extrairChaves(t).chaves` tem trecho definido em `trechos`, e esse trecho é substring de `t`.

**Validates: Requirements 8.3**

Cobre: M7.

### Property 17: Ranking bem formado

*Para todo* pedido com tipologia e todo acervo, cada resultado de `ranquear` tem a tipologia do pedido e similaridade inteira entre 0 e 100; a lista está em ordem decrescente de similaridade e tem no máximo `LIMITE_RESULTADOS` itens.

**Validates: Requirements 10.1, 10.2, 10.3**

Cobre: M9.

### Property 18: Explicação completa e disjunta

*Para todo* pedido e todo resultado `s` de `ranquear`, o conjunto dos campos em `s.comparados`, `s.categoricos` e `s.ausentes` é igual ao conjunto dos rótulos das chaves comparáveis não `NULO` do pedido (área, capacidade, comprimento, largura, altura, fundação, UF), e as três listas não têm campo em comum.

**Validates: Requirements 11.1, 11.2, 11.3**

Cobre: S2.

### Property 19: Alerta da engenharia acima do limite

*Para toda* lista de comparações e todo limite `L ≥ 0`, `alertasEngenharia` tem um motivo para a comparação `c` se e somente se `|c.diferencaPct| > L`; o motivo começa com `c.campo` e contém "maior" quando `c.diferencaPct > 0` e "menor" quando `c.diferencaPct < 0`.

**Validates: Requirements 12.1, 12.2**

Cobre: S3.

### Property 20: Resumo estatístico consistente

*Para toda* lista não vazia `v` de números finitos e `casasModa ∈ {0, 1, 2}`, `resumir(v, casasModa)` tem `n = |v|`, `min ≤ mediana ≤ max` e `min ≤ media ≤ max` (com tolerância de ponto flutuante); o resultado não muda se `v` for permutada; `moda = NULO` se e somente se todos os valores arredondados são distintos; senão, o valor arredondado da moda aparece pelo menos 2 vezes e nenhum outro valor arredondado aparece mais vezes.

**Validates: Requirements 14.1, 14.2, 14.3, 14.4**

Cobre: M12.

### Property 21: Normalização de unidade preserva o custo total

*Para toda* unidade, quantidade `q ≥ 0` e custo `c ≥ 0` ou `NULO`, depois de `normalizarUnidade` vale `q' × c' = q × c` (tolerância relativa de 1e-9) quando há custo, e `c' = NULO` se e somente se `c = NULO`.

**Validates: Requirements 13.3**

Cobre: M11.

### Property 22: Agregação de materiais rastreável

*Para todo* conjunto de obras, a soma de `|m.usos|` em todos os materiais de `agregarMateriais` é igual ao número total de itens das obras; cada item corresponde a exatamente um uso com a mesma origem; e todos os usos de um material têm a unidade do material.

**Validates: Requirements 13.1, 13.2**

Cobre: M11, M10.

### Property 23: Ida e volta do valor digitado

*Para todo* `x` finito com `0 ≤ x ≤ 10^12` e `casas ∈ {0, 1, 2, 3}`, `lerDecimal(paraTexto(x, casas)) = arredondar(x, casas)` e `foiAjustado(x, lerDecimal(paraTexto(x, casas)), casas) = falso`.

**Validates: Requirements 15.3**

Cobre: M13, S5.

### Property 24: Validação do orçamento

*Para todo* nome e toda lista de linhas do montador, `validarOrcamento` devolve lista vazia se e somente se o nome não é vazio após trim, há pelo menos uma linha incluída, toda linha incluída tem quantidade e toda linha incluída ajustada tem `motivoValido`.

**Validates: Requirements 16.2, 16.4**

Cobre: M13, S5.

### Property 25: Ajuste registrado com motivo e autor

*Para toda* lista de linhas válida, `montarItens` devolve um item por linha incluída, na mesma ordem; `item.ajuste ≠ NULO` se e somente se a linha estava ajustada; nesse caso o motivo é o texto da linha sem espaços nas pontas, o autor é o autor do contexto e `quantidadeSugerida` é o valor da estatística escolhida.

**Validates: Requirements 16.3**

Cobre: S5, M14.

### Property 26: Rastreabilidade da exportação

*Para todo* orçamento `o`, a aba Origens tem exatamente `Σ |i.origens|` linhas de dados; para todo item `i` e toda origem `f ∈ i.origens` existe a linha `(i.descricao, f.obra, f.arquivo, f.aba, f.linha)`; e a coluna Origens do item no CSV contém `formatarFonte(f)` para toda `f`.

**Validates: Requirements 19.2**

Cobre: S1, M15.

### Property 27: Ausência explícita na exportação

*Para todo* item com `custoUnitario = NULO`, as células de custo e de total são "não identificado" no CSV e no XLSX, nunca 0 nem vazias. O total geral soma só os itens com custo, e a linha de total informa quantos itens ficaram de fora.

**Validates: Requirements 19.3**

Cobre: S1, M15.

### Property 28: Aviso de referência histórica nas exportações

*Para todo* orçamento, o CSV e a aba Orçamento do XLSX contêm `AVISO_HISTORICO` antes do cabeçalho da tabela.

**Validates: Requirements 20.2**

Cobre: M16.

### Property 29: CSV seguro e reversível

*Para toda* matriz `M` de textos sem prefixo de fórmula, `lerCsv(gerarCsv(M)) = M`. *Para todo* texto `t`, o campo gerado para `TextoC(t)`, sem as aspas externas, não começa com `=`, `+`, `-` nem `@`.

**Validates: Requirements 19.4**

Cobre: S1.

### Property 30: Nome de arquivo exportado

*Para todo* texto base, data válida e extensão, `nomeArquivo` casa com `^[a-z0-9]+(-[a-z0-9]+)*-\d{4}-\d{2}-\d{2}\.(xlsx|csv)$` e tem no máximo 80 caracteres.

**Validates: Requirements 19.5**

Cobre: S1.

## Error Handling

### Cenário 1: Firebase não configurado

**Condição**: falta alguma variável `NEXT_PUBLIC_FIREBASE_*` obrigatória.
**Resposta**: estado `NaoConfigurado`; a tela de login mostra Alerta danger "Login não configurado neste ambiente." e desabilita os botões. Em desenvolvimento, o console lista as variáveis ausentes (sem valores).
**Recuperação**: configurar as variáveis (`.env.local` ou Vercel) e recarregar.

### Cenário 2: Falha no login

**Condição**: o SDK do Firebase rejeita a credencial, o popup é bloqueado ou o e-mail já usa outro método.
**Resposta**: mensagem de `mensagemErroAuth` em `role="alert"` abaixo do formulário; popup fechado pelo usuário não mostra erro.
**Recuperação**: o usuário tenta de novo, troca o método ou usa "Esqueci a senha".

### Cenário 3: Sessão expirada ou revogada (401)

**Condição**: o token não é aceito mesmo depois de renovado, ou o SDK não tem usuário.
**Resposta**: `aoSessaoExpirada` chama `sair()` e leva para `/login?motivo=sessao&volta=<rota atual>`; o login mostra "Sua sessão expirou. Entre de novo." ou o `detail` da API (por exemplo, "A conta precisa ter um e-mail").
**Recuperação**: após entrar, `destinoSeguro(volta)` devolve o usuário à tela em que estava.

### Cenário 4: Sem permissão ou sem vínculo (403)

**Condição**: a API nega a ação ou o vínculo com a empresa foi removido.
**Resposta**: a tela mostra o `detail` em Alerta danger; o provider ressincroniza `GET /auth/me` (no máximo a cada 10 s). Se a empresa ativa saiu da lista, o estado vai para `EscolherEmpresa` ou `SemEmpresa`.
**Recuperação**: o usuário escolhe outra empresa ou pede acesso ao administrador.

### Cenário 5: API fora do ar, tempo esgotado ou 5xx

**Condição**: erro de rede, mais de 20 s sem resposta ou status ≥ 500.
**Resposta**: `ErroApi` status 0 ou 5xx com mensagem em português. Em `GET /auth/me`, o estado vira `Erro` e a guarda mostra "Tentar de novo". Nas telas, o bloco afetado mostra o erro e o resto continua visível.
**Recuperação**: "Tentar de novo" chama `recarregar()` ou repete a carga do bloco.

### Cenário 6: Erro de validação ao criar empresa (400, 422)

**Condição**: nome fora de 2 a 200 caracteres, CNPJ fora do formato ou CNPJ já cadastrado.
**Resposta**: a validação local barra antes de enviar; erros da API aparecem no campo certo (`campos["nome"]`, `campos["cnpj"]`, ou "CNPJ já cadastrado" no CNPJ).
**Recuperação**: o usuário corrige o campo e reenvia.

### Cenário 7: Pedido sem dados para buscar

**Condição**: a fachada lança `ErroPedido` (sem tipologia ou sem chave comparável).
**Resposta**: comportamento atual mantido: Alerta danger com a mensagem e a lista "Faltam no pedido: …".
**Recuperação**: o usuário completa o pedido e reenvia.

### Cenário 8: Ajuste sem motivo ou quantidade inválida

**Condição**: `validarOrcamento` devolve erros.
**Resposta**: borda `danger` e mensagem abaixo de cada campo com `aria-describedby`; resumo em `role="alert"` perto do botão Salvar; foco vai para o primeiro campo com erro.
**Recuperação**: o usuário preenche o motivo, volta ao valor sugerido ("Voltar à mediana") ou desmarca o item.

### Cenário 9: Falha na exportação

**Condição**: falha ao carregar `write-excel-file` (rede) ou ao gerar o Blob.
**Resposta**: Alerta danger "Não foi possível gerar o arquivo. Tente de novo." abaixo dos botões; o botão volta ao estado normal.
**Recuperação**: nova tentativa; o CSV não depende de biblioteca externa e continua disponível.

### Cenário 10: Orçamento ou obra não encontrado

**Condição**: a fachada devolve `NULO` (não existe, é de outra empresa ou foi salvo em outro navegador no modo demonstração).
**Resposta**: card "Orçamento não encontrado" ou "Obra não encontrada" com link para o dashboard (como hoje).
**Recuperação**: voltar ao dashboard.

## Testing Strategy

### Unit Testing Approach

- Vitest em ambiente `node` para as funções puras de `lib/` e `jsdom` para componentes (`// @vitest-environment jsdom` no arquivo).
- Casos de exemplo: mapeamento de cada código do Firebase; `interpretarErro` com 401, 403, 404, 409, 422 (com `loc`) e 503 do contrato; `normalizarCnpj` com máscara, vazio, 13 e 15 dígitos; `normalizarOrcamento` com um orçamento no formato antigo; `explicarSemelhanca` com o pedido do Exemplo 1 da página Projetar; `linhaDoItem` com item ajustado, sem custo e de orçamento antigo.
- Componentes com Testing Library: `GuardaSessao` em cada estado; `MontadorOrcamento` mostrando o campo de motivo ao alterar a quantidade e bloqueando o salvar sem motivo; `BotoesExportacao` ausente sem `orcamento:exportar`; `AppShell` sem o link Membros sem `membro:gerenciar`; colunas de custo com "preço restrito" sem `preco:ver`.
- O Firebase é substituído por um gateway falso (`vi.mock("@/lib/auth")`); o cliente da API recebe `buscar` falso por injeção.

### Property-Based Testing Approach

**Property Test Library**: fast-check, com `fc.assert(fc.property(...))` dentro de testes do Vitest e no mínimo 100 execuções por propriedade.

- Um arquivo de teste por módulo (`lib/__tests__/<modulo>.test.ts`), com o número da propriedade no nome do teste (ex.: "Property 18: explicação completa e disjunta").
- Geradores próprios: `arbEmpresaResumo`, `arbEstadoSessao`, `arbCaminho` (rotas públicas, de conta, de app e textos maliciosos como `//evil.com`, `/\evil`, `javascript:`), `arbChavesPedido`, `arbObra` (com campos `NULO` e itens com origem), `arbOrcamento`, `arbComparacao`, `arbTextoCsv` (com `;`, aspas, quebras de linha e prefixos `= + - @`).
- A Property 14 usa `fc.scheduler()` para resolver as promessas fora de ordem.
- As Properties 10, 11 e 12 rodam a implementação demo com um `localStorage` em memória e contextos gerados.
- `lerCsv` (parser RFC 4180 com `;`) existe só em `lib/__tests__/apoio/csv.ts`, para a Property 29.

### Integration Testing Approach

- Manual, com o roteiro: `docker compose up` do backend com `FIREBASE_AUTH_EMULATOR_HOST`, emulador do Firebase Auth e `npm run dev` apontando para ambos. Verificar: criar conta, criar empresa, entrar com dois usuários em empresas diferentes e confirmar que um não vê os orçamentos do outro, trocar de empresa, abrir Membros como admin e como comercial (403), expirar o token (revogar no emulador) e conferir a volta ao login.
- Antes do PR: `npm run lint`, `npm run typecheck`, `npm run test` e `npm run build` sem erro, e o checklist da seção 10 do `DESIGN.md` em `/login`, `/empresa/nova`, `/empresa/escolher` e `/membros`, em 375 px e no modo escuro.
- O job `frontend` do CI ganha o passo `npm run test` entre TypeScript e Build.

## Performance Considerations

- `write-excel-file` entra por `import()` só no clique de exportar e não pesa no carregamento inicial.
- Só os módulos usados do Firebase são importados (`firebase/app`, `firebase/auth`), e só no cliente.
- `getIdToken()` usa o token em cache e só renova perto de expirar. `GET /auth/me` roda uma vez por login (mudança de `uid`), em `recarregar()` e, no máximo a cada 10 s, depois de um 403.
- Os cálculos atuais (`ranquear`, `agregarMateriais`) continuam em `useMemo`; a fachada demo mantém a latência simulada de 450 ms só em `planejar`.

## Security Considerations

- **Token**: fica só na persistência do Firebase SDK; o Traço não o copia para `localStorage`, cookie ou log. Ele vai só no cabeçalho `Authorization` para `NEXT_PUBLIC_API_URL`.
- **Segredos**: só variáveis `NEXT_PUBLIC_*` no navegador. A configuração web do Firebase é pública por natureza; a service account fica só no backend. `frontend/.env.example` lista as variáveis com valores vazios (o CI bloqueia `.env` versionado).
- **Empresa ativa**: o `X-Empresa-Id` vem só da lista de `GET /auth/me`; a empresa nunca vai no corpo nem na URL. A API continua sendo quem garante o isolamento; a guarda do front é só experiência.
- **Redirecionamento aberto**: `volta` passa por `destinoSeguro` (Property 4).
- **Enumeração de contas**: a recuperação de senha mostra sempre a mesma mensagem.
- **Injeção de fórmula no CSV**: textos vindos das planilhas recebem `'` na frente quando começam com `=`, `+`, `-`, `@`, TAB ou CR (Property 29). No XLSX, textos são gravados como célula de texto, nunca como fórmula.
- **Preços**: sem `preco:ver`, a fachada demo devolve custos `NULO` (Property 13), igual à API; o front não esconde preço só com CSS.
- **Dados locais**: o `localStorage` guarda só o UUID da última empresa por usuário e, no modo demonstração, orçamentos fictícios separados por empresa. Ao sair, o contexto em memória é apagado.
- **Popups do Firebase**: não definir `Cross-Origin-Opener-Policy: same-origin` no Next/Vercel, porque o login por popup depende de `window.opener`. O domínio da Vercel precisa estar em "Domínios autorizados" no Firebase, e o backend precisa ter o domínio em `CORS_ORIGINS` (já aceita `Authorization`, `Content-Type` e `X-Empresa-Id`).
- **Documentos da BDR**: nada muda; o front não recebe nem guarda documentos.

## Dependencies

**Novas dependências de produção**

| Pacote | Uso |
|---|---|
| `firebase` (12.x, API modular) | `firebase/app` e `firebase/auth` no gateway de autenticação |
| `write-excel-file` (4.x, import `write-excel-file/browser`) | Geração do XLSX no navegador. A API mudou entre as versões 3 e 4 (resultado com `toFile()`/`toBlob()`; várias abas como lista de `{ data, sheet, columns }`); conferir o README da versão instalada |

**Novas dependências de desenvolvimento**

| Pacote | Uso |
|---|---|
| `vitest` | Testes unitários e de propriedade (`npm run test` = `vitest run`) |
| `fast-check` | Testes de propriedade |
| `@testing-library/react`, `@testing-library/dom`, `jsdom` | Testes de componentes |
| `@vitejs/plugin-react` | JSX nos testes do Vitest |
| `openapi-typescript` | `npm run api:tipos` gera `lib/api/schema.d.ts` a partir de `../docs/api/openapi.json` |

Não usar o pacote `xlsx` do registro npm: a última versão publicada lá (0.18.x) está desatualizada; a SheetJS só publica versões novas no próprio CDN ([documentação da SheetJS](https://docs.sheetjs.com/docs/getting-started/installation/nodejs)).

**Arquivos de configuração novos**

- `frontend/vitest.config.mts`: alias `@` para a raiz do front, plugin React, ambiente `node` por padrão.
- `frontend/.env.example`: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` (opcional).
- Scripts em `frontend/package.json`: `test` e `api:tipos`.
- `.github/workflows/ci.yml`: passo `npm run test` no job `frontend`.

**Serviços externos**

- Firebase Authentication (projeto configurado conforme `docs/autenticacao-firebase.md`; emulador local para desenvolvimento).
- API FastAPI do Traço (`GET /auth/me`, `POST /empresas`, `GET /membros`).

**Notas para a implementação no Next 16**

- O `node_modules` não estava instalado quando este design foi escrito, então a documentação local do Next (`node_modules/next/dist/docs/`) não foi lida. Antes de implementar, rodar `npm ci` e conferir nessa documentação: `useSearchParams` e `useParams` dentro de `Suspense` com `cacheComponents`, navegação com `useRouter` em componentes cliente e os tipos globais `LayoutProps`/`PageProps` gerados por `next typegen`.
- O `SessaoProvider` é componente cliente e entra no `app/layout.tsx`; as páginas continuam como hoje (componente cliente dentro de `Suspense` quando lê parâmetros da URL).
