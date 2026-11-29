# Requirements Document

## Introduction

Esta feature liga o front do Traço (Next.js 16, em `traco-time-main/frontend/`) ao Firebase Authentication e à API FastAPI real, e completa as funcionalidades do MVP que ainda faltam sobre o acervo de demonstração. O front deixa de usar o login fictício: passa a autenticar pelo Firebase (e-mail e senha, Google e Microsoft), a enviar o ID token e a empresa ativa em cada requisição, a proteger as rotas pelo estado da sessão e a tratar 401 e 403. As telas cujas rotas ainda não existem no backend (planejamentos, obras e orçamentos) continuam em modo de demonstração atrás da fachada `lib/servico.ts`, que passa a ser assíncrona, recebe o contexto da sessão e imita o contrato da API.

Sobre os dados de demonstração, a feature entrega o que falta do MVP: exportação em PDF (M15), em XLSX e CSV (S1), explicação completa do ranking (S2), alerta de validação da engenharia (S3), lacunas do pedido no orçamento salvo (S4), motivo obrigatório ao ajustar quantidade ou custo sugerido (S5) e o aviso fixo de referência histórica (M16) também nas exportações.

As prioridades (M*, S*) referenciadas vêm de `docs/moscow/projeto.md`. Estão fora do escopo: criação de rotas novas no backend, convite de usuários (C6), orçamento salvo voltando ao índice (S6), fila assíncrona (S7), edição de perfis (S8), valores fora da curva (S9) e testes ponta a ponta automatizados.

## Glossary

- **Traço_Frontend**: aplicação web Next.js do Traço em `traco-time-main/frontend/`.
- **Gateway_Auth**: módulo que isola o Firebase Web SDK (`lib/auth.ts`, `lib/firebase.ts`, `lib/erros-auth.ts`).
- **Cliente_API**: cliente HTTP único de saída para a API FastAPI (`lib/api/cliente.ts`).
- **Provedor_Sessao**: componente e máquina de estados que resolve a sessão e a empresa ativa (`lib/sessao/SessaoProvider.tsx`, `lib/sessao/estado.ts`).
- **Guarda_Sessao**: componente que decide, por rota, o que renderizar a partir do estado da sessão (`components/GuardaSessao.tsx`).
- **AppShell**: casca autenticada das telas de app, com navegação, seletor de empresa e controle de permissões (`components/AppShell.tsx`).
- **Fachada_Dados**: fachada de dados com a assinatura das rotas futuras da API, hoje em implementação de demonstração (`lib/servico.ts`, `lib/servico-demo.ts`).
- **Tela_Dashboard**: tela inicial da empresa com os últimos projetos e orçamentos (`/dashboard`).
- **Modulo_Extracao**: conversor do pedido em chaves de busca por regras e sinônimos (`lib/extracao.ts`).
- **Modulo_Ranking**: ordenação dos candidatos por similaridade (`lib/ranking.ts`).
- **Modulo_Explicacao**: explicação do ranking e alertas da engenharia (`lib/explicacao.ts`).
- **Modulo_Agregacao**: agrupamento dos itens de planilha por material (`agregarMateriais`).
- **Modulo_Estatistica**: cálculo de média, mediana, moda, mínimo, máximo e n (`lib/estatistica.ts`).
- **Montador_Orcamento**: montagem, validação e ajuste dos itens do orçamento (`components/MontadorOrcamento.tsx`, `lib/ajuste.ts`).
- **Modulo_Exportacao**: geração de XLSX e CSV e nome do arquivo (`lib/exportacao.ts`).
- **Tela_Login**: tela de login, criação de conta e recuperação de senha (`/login`).
- **Tela_NovaEmpresa**: tela de criação de empresa (`/empresa/nova`).
- **Tela_Membros**: tela de membros da empresa (`/membros`).
- **Empresa ativa**: empresa escolhida da lista devolvida por `GET /auth/me`, cujo id vai no cabeçalho `X-Empresa-Id`.
- **Contexto da sessão**: empresa ativa, permissões e autor guardados fora do React (`lib/contexto.ts`).
- **Permissão**: código no formato `recurso:acao` (por exemplo, `orcamento:criar`, `preco:ver`, `membro:gerenciar`).
- **AVISO_HISTORICO**: texto fixo "Referência histórica. Não confirma aplicabilidade à nova obra; a validação é do profissional habilitado." (M16).
- **LIMITE_VALIDACAO_PCT**: limite percentual de diferença que dispara o alerta da engenharia (`lib/config.ts`, S3).
- **LIMITE_RESULTADOS**: número máximo de obras devolvidas pelo ranking (`lib/ranking.ts`).

## Requirements

### Requirement 1: Autenticação com Firebase

**User Story:** Como orçamentista, quero entrar com e-mail e senha, Google ou Microsoft, para acessar o Traço com a conta da minha empresa.

#### Acceptance Criteria

1. WHEN o usuário envia e-mail e senha válidos, THE Gateway_Auth SHALL autenticar a conta pelo Firebase Authentication.
2. WHERE o usuário escolhe o login com Google, THE Gateway_Auth SHALL abrir o popup do provedor Google com `prompt=select_account`.
3. WHERE o usuário escolhe o login com Microsoft, THE Gateway_Auth SHALL abrir o popup do provedor `microsoft.com` com `prompt=select_account`.
4. WHEN o usuário cria uma conta com e-mail, senha e nome, THE Gateway_Auth SHALL criar a conta, gravar o `displayName` e renovar o token para que `GET /auth/me` receba a claim de nome.
5. WHEN o usuário solicita recuperação de senha, THE Tela_Login SHALL exibir a mensagem "Se houver conta com este e-mail, enviamos o link." para qualquer e-mail informado.
6. WHEN o usuário aciona Sair, THE Gateway_Auth SHALL encerrar a sessão pelo SDK e THE Provedor_Sessao SHALL apagar o contexto da sessão.
7. IF o Firebase rejeita a credencial, THEN THE Tela_Login SHALL exibir a mensagem retornada por `mensagemErroAuth` em um elemento `role="alert"`.
8. WHEN o usuário fecha o popup de login antes de concluir, THE Tela_Login SHALL manter o formulário sem exibir mensagem de erro.
9. IF a configuração do Firebase está ausente, THEN THE Tela_Login SHALL exibir "Login não configurado neste ambiente." e desabilitar os botões de login.

### Requirement 2: Empresa ativa e isolamento multiempresa

**User Story:** Como usuário de uma ou mais empresas, quero que o sistema use a empresa certa em cada acesso, para que eu nunca veja dados de outra empresa.

#### Acceptance Criteria

1. WHEN `GET /auth/me` retorna exatamente uma empresa, THE Provedor_Sessao SHALL definir essa empresa como empresa ativa.
2. WHEN `GET /auth/me` retorna mais de uma empresa e não há empresa salva correspondente, THE Provedor_Sessao SHALL direcionar o usuário para a escolha de empresa.
3. WHEN existe uma empresa salva cujo id está na lista de `GET /auth/me`, THE Provedor_Sessao SHALL resolver a empresa ativa para essa empresa salva.
4. WHEN `GET /auth/me` retorna nenhuma empresa, THE Provedor_Sessao SHALL direcionar o usuário para a criação de empresa.
5. WHILE existe empresa ativa, THE Cliente_API SHALL enviar o cabeçalho `X-Empresa-Id` com o id da empresa ativa nas rotas que exigem empresa.
6. WHEN o usuário troca de empresa, THE AppShell SHALL remontar o conteúdo com a chave da nova empresa e navegar para `/dashboard`.
7. IF um orçamento foi salvo no contexto de uma empresa, THEN THE Fachada_Dados SHALL excluí-lo do resultado de `listarOrcamentos` e devolver `NULO` em `obterOrcamento` em qualquer outra empresa.

### Requirement 3: Guarda de rotas e redirecionamento

**User Story:** Como usuário, quero que o sistema me leve sempre à tela correta para o meu estado de sessão, para não cair em telas sem acesso nem em laços de redirecionamento.

#### Acceptance Criteria

1. IF o usuário não está autenticado e acessa uma rota do grupo de app, THEN THE Guarda_Sessao SHALL redirecionar para `/login` preservando a rota atual como destino de retorno.
2. WHILE a sessão está no estado pronto, THE Guarda_Sessao SHALL renderizar as telas do grupo de app.
3. WHILE a sessão está em carregamento, erro ou transição, THE Guarda_Sessao SHALL exibir indicador de carregamento ou mensagem de erro no lugar da tela de app.
4. WHEN o Guarda_Sessao devolve um destino de redirecionamento, THE Guarda_Sessao SHALL garantir que o destino difere do caminho atual e que o próximo passo não gera novo redirecionamento.
5. WHEN o login conclui, THE Guarda_Sessao SHALL direcionar o usuário para a rota de retorno segura ou para `/dashboard`.
6. IF a rota de retorno é externa, malformada ou fora do grupo de app, THEN THE Guarda_Sessao SHALL direcionar o usuário para `/dashboard`.

### Requirement 4: Requisições à API com token e empresa

**User Story:** Como usuário autenticado, quero que toda requisição leve meu token e minha empresa, para acessar os dados certos sem expor a empresa no corpo ou na URL.

#### Acceptance Criteria

1. WHERE a rota é protegida, THE Cliente_API SHALL incluir o cabeçalho `Authorization` com `Bearer` e o token da sessão.
2. WHERE a rota exige empresa, THE Cliente_API SHALL incluir o cabeçalho `X-Empresa-Id` com o id da empresa ativa.
3. THE Cliente_API SHALL transmitir o corpo da requisição idêntico ao corpo recebido da tela.
4. IF uma rota protegida recebe 401 na primeira tentativa, THEN THE Cliente_API SHALL renovar o token e repetir a requisição uma única vez.
5. IF não há URL da API configurada, THEN THE Cliente_API SHALL lançar `ErroApi` com status 0 sem chamar a rede.
6. IF a requisição excede o tempo limite configurado, THEN THE Cliente_API SHALL abortar a chamada e devolver `ErroApi` com mensagem em português.

### Requirement 5: Tratamento de sessão expirada, acesso negado e erros da API

**User Story:** Como usuário, quero mensagens claras quando a sessão expira, o acesso é negado ou a API falha, para entender o que aconteceu e como seguir.

#### Acceptance Criteria

1. IF as duas tentativas de uma rota protegida recebem 401 ou não há token, THEN THE Cliente_API SHALL acionar o tratamento de sessão expirada e THE Provedor_Sessao SHALL levar o usuário para `/login?motivo=sessao`.
2. IF uma resposta é 403, THEN THE Cliente_API SHALL acionar o tratamento de acesso negado e THE Provedor_Sessao SHALL ressincronizar `GET /auth/me` no máximo uma vez a cada 10 segundos.
3. WHEN a API retorna status entre 400 e 599, THE Cliente_API SHALL converter a resposta em `ErroApi` com o mesmo status e mensagem não vazia em português.
4. WHEN o corpo do erro traz `detail` como texto não vazio, THE Cliente_API SHALL usar esse `detail`, sem espaços nas pontas, como mensagem do erro.
5. WHEN o erro é 422 com `detail` em lista, THE Cliente_API SHALL mapear cada item em um par campo-mensagem usando o último elemento de `loc`.

### Requirement 6: Permissões e preços restritos

**User Story:** Como administrador da empresa, quero que cada ação respeite as permissões do usuário, para que só quem pode ver preços e gerenciar membros tenha acesso a isso.

#### Acceptance Criteria

1. THE Provedor_Sessao SHALL conceder uma permissão somente quando o estado é pronto e o código está nas permissões da empresa ativa.
2. WHERE o usuário não tem a permissão de uma ação, THE AppShell SHALL ocultar ou desabilitar essa ação.
3. WHEN uma função da Fachada_Dados exige uma permissão ausente no contexto, THE Fachada_Dados SHALL lançar `ErroApi` com status 403.
4. WHERE o usuário não tem a permissão `preco:ver`, THE Fachada_Dados SHALL devolver todo custo como `NULO` e marcar o resultado com `precosOcultos`.

### Requirement 7: Dashboard e fachada de dados assíncrona

**User Story:** Como orçamentista, quero ver os últimos projetos e orçamentos da minha empresa ao entrar, com estados claros de carregando, erro e vazio, para começar o trabalho sem confusão.

#### Acceptance Criteria

1. WHEN a Tela_Dashboard carrega, THE Tela_Dashboard SHALL exibir os últimos projetos e orçamentos da empresa ativa.
2. WHILE uma carga de dados está em andamento, THE Tela_Dashboard SHALL exibir o estado de carregamento.
3. IF uma carga de dados falha, THEN THE Tela_Dashboard SHALL exibir o erro no bloco afetado e manter o restante da tela visível.
4. WHEN as dependências de uma carga mudam, THE `useDados` SHALL refletir apenas o resultado da última chamada iniciada.
5. WHEN um orçamento é salvo, THE Tela_Dashboard SHALL exibi-lo na lista de orçamentos recentes.

### Requirement 8: Conversão do pedido em chaves de busca

**User Story:** Como orçamentista, quero que o sistema extraia as chaves do meu pedido sem inventar valores, para confiar que cada chave veio do texto que escrevi.

#### Acceptance Criteria

1. WHEN um pedido em texto é enviado, THE Modulo_Extracao SHALL extrair as chaves de busca por regras e sinônimos.
2. IF uma chave não é encontrada no pedido, THEN THE Modulo_Extracao SHALL marcá-la como `NULO`, exibida como "não identificado".
3. THE Modulo_Extracao SHALL garantir que toda chave preenchida tem um trecho de origem registrado que é substring do texto do pedido.

### Requirement 9: Lacunas do pedido

**User Story:** Como orçamentista, quero ver o que faltou no meu pedido, para completar e refazer a busca com mais precisão.

#### Acceptance Criteria

1. THE Modulo_Extracao SHALL listar as lacunas do pedido como os rótulos das chaves com valor `NULO`, na ordem de `ROTULOS`.
2. WHEN um orçamento é salvo, THE Fachada_Dados SHALL registrar as chaves do pedido no orçamento, incluindo as não identificadas.

### Requirement 10: Ranking por similaridade

**User Story:** Como orçamentista, quero uma lista das obras mais parecidas com o meu pedido, para escolher boas referências rapidamente.

#### Acceptance Criteria

1. WHEN um pedido com tipologia é planejado, THE Modulo_Ranking SHALL devolver apenas obras da mesma tipologia do pedido.
2. THE Modulo_Ranking SHALL atribuir a cada resultado uma similaridade inteira entre 0 e 100.
3. THE Modulo_Ranking SHALL ordenar os resultados em ordem decrescente de similaridade, com no máximo `LIMITE_RESULTADOS` itens.

### Requirement 11: Explicação do ranking

**User Story:** Como orçamentista, quero entender por que cada obra apareceu, para julgar se a referência faz sentido.

#### Acceptance Criteria

1. THE Modulo_Explicacao SHALL classificar cada campo comparável não `NULO` do pedido em exatamente uma das listas comparados, categóricos ou ausentes, sem interseção entre elas.
2. THE Modulo_Explicacao SHALL informar, para cada campo numérico, a diferença percentual da obra em relação ao pedido.
3. THE Modulo_Explicacao SHALL indicar os campos categóricos (tipo de fundação e UF) como iguais ou diferentes em relação ao pedido.
4. THE Tela_Dashboard e a lista de resultados SHALL exibir um resumo da explicação na linha de cada obra.

### Requirement 12: Alerta de validação da engenharia

**User Story:** Como orçamentista, quero um alerta quando a obra de referência é muito diferente do pedido, para pedir a validação da engenharia antes de usar o valor.

#### Acceptance Criteria

1. IF a diferença percentual absoluta de um campo numérico excede `LIMITE_VALIDACAO_PCT`, THEN THE Modulo_Explicacao SHALL gerar um motivo de alerta para esse campo.
2. THE Modulo_Explicacao SHALL iniciar cada motivo com o nome do campo e indicar "maior" quando a diferença é positiva e "menor" quando é negativa.
3. WHEN um orçamento é salvo, THE Fachada_Dados SHALL gravar os alertas das obras de referência no momento do salvamento.

### Requirement 13: Histórico de materiais dos semelhantes

**User Story:** Como orçamentista, quero ver quanto de cada material foi usado nas obras parecidas, com a origem de cada valor, para montar o orçamento com base no histórico.

#### Acceptance Criteria

1. THE Modulo_Agregacao SHALL agrupar os itens por material (descrição normalizada e unidade), reunindo apenas itens com a mesma unidade após a normalização.
2. THE Modulo_Agregacao SHALL preservar a origem de cada uso (obra, arquivo, aba e linha) e atribuir a cada material a unidade comum dos seus usos.
3. WHEN a unidade é normalizada, THE Modulo_Agregacao SHALL preservar o custo total do item, mantendo o produto quantidade × custo.
4. THE quadro de materiais e o dialog da obra SHALL exibir a origem de cada valor apresentado.

### Requirement 14: Estatísticas por material

**User Story:** Como orçamentista, quero média, mediana e moda de quantidade, taxa por m² e custo de cada material, para escolher a estatística mais adequada.

#### Acceptance Criteria

1. THE Modulo_Estatistica SHALL calcular, para cada material, a média, a mediana, a moda, o número de obras (n), o mínimo e o máximo.
2. THE Modulo_Estatistica SHALL produzir mínimo ≤ mediana ≤ máximo e mínimo ≤ média ≤ máximo.
3. THE Modulo_Estatistica SHALL produzir o mesmo resultado para qualquer permutação da lista de valores.
4. THE Modulo_Estatistica SHALL devolver moda `NULO` quando todos os valores arredondados são distintos e, caso contrário, o valor arredondado mais frequente.

### Requirement 15: Sugestão e montagem do orçamento

**User Story:** Como orçamentista, quero uma sugestão de materiais já preenchida que eu possa ajustar, para montar o orçamento com validação humana.

#### Acceptance Criteria

1. THE Montador_Orcamento SHALL sugerir os materiais das obras semelhantes preenchidos com a mediana por padrão.
2. WHERE o usuário escolhe outra estatística, THE Montador_Orcamento SHALL permitir trocar entre média, mediana e moda por item.
3. THE Montador_Orcamento SHALL fazer a ida e volta do valor digitado, de modo que `lerDecimal(paraTexto(x, casas))` seja igual a `x` arredondado às casas.
4. WHERE o usuário edita a sugestão, THE Montador_Orcamento SHALL permitir incluir, remover e ajustar itens antes de salvar.

### Requirement 16: Justificativa obrigatória no ajuste

**User Story:** Como administrador da empresa, quero que todo ajuste de quantidade ou custo sugerido tenha motivo e autor, para auditar as mudanças.

#### Acceptance Criteria

1. WHEN o valor informado difere do valor sugerido, THE Montador_Orcamento SHALL exibir o campo "Motivo do ajuste" na linha do item.
2. IF uma linha incluída e ajustada não tem motivo com 3 a 500 caracteres após `trim`, THEN THE Montador_Orcamento SHALL rejeitar o salvamento e apontar o campo com erro.
3. WHEN os itens são montados, THE Montador_Orcamento SHALL gravar, em cada item ajustado, o motivo sem espaços nas pontas, o autor do contexto, a data e os valores sugeridos.
4. THE Montador_Orcamento SHALL aceitar o salvamento somente quando o nome não é vazio após `trim`, há pelo menos um item incluído e toda linha incluída tem quantidade.

### Requirement 17: Salvar orçamento

**User Story:** Como orçamentista, quero salvar o orçamento montado e reabri-lo igual, para retomar o trabalho e exportar depois.

#### Acceptance Criteria

1. WHEN um `NovoOrcamento` válido é salvo, THE Fachada_Dados SHALL preencher `id`, `autor` e `criadoEm` e exigir a permissão `orcamento:criar`.
2. WHEN um orçamento é salvo, THE Fachada_Dados SHALL permitir reabri-lo com os mesmos itens e listá-lo em `listarOrcamentos`, preservando todos os campos enviados.
3. THE Fachada_Dados SHALL gravar os orçamentos de demonstração por empresa, na chave `traco:orcamentos:{empresaId}`.

### Requirement 18: Exportar PDF

**User Story:** Como orçamentista, quero exportar o projeto e o orçamento em PDF, para compartilhar as referências com a origem de cada valor.

#### Acceptance Criteria

1. WHEN o usuário aciona Exportar PDF, THE Traço_Frontend SHALL abrir a impressão do navegador usando o CSS de impressão.
2. WHEN o dialog da obra abre com `?imprimir=1`, THE Traço_Frontend SHALL acionar a impressão automaticamente uma vez, quando os dados terminam de carregar.
3. THE Traço_Frontend SHALL incluir no PDF do orçamento as estatísticas, os alertas, os ajustes e as chaves do pedido com a origem de cada valor.

### Requirement 19: Exportar XLSX e CSV

**User Story:** Como orçamentista, quero exportar o orçamento em XLSX e CSV com rastreabilidade, para aproveitar os dados na planilha e em outras ferramentas.

#### Acceptance Criteria

1. WHEN o usuário aciona Exportar XLSX, THE Modulo_Exportacao SHALL gerar as abas Orçamento, Origens e Pedido.
2. THE Modulo_Exportacao SHALL incluir na aba Origens uma linha por origem de cada item, com material, obra, arquivo, aba e linha.
3. IF um item não tem custo, THEN THE Modulo_Exportacao SHALL exibir "não identificado" nas células de custo e de total, nunca 0 nem vazio.
4. THE Modulo_Exportacao SHALL gerar o CSV de forma reversível, de modo que `lerCsv(gerarCsv(M))` seja igual a `M`, e proteger cada campo de texto contra injeção de fórmula.
5. THE Modulo_Exportacao SHALL nomear o arquivo exportado em kebab-case com a data e a extensão, com no máximo 80 caracteres.
6. WHERE o usuário não tem a permissão `orcamento:exportar`, THE Traço_Frontend SHALL ocultar os botões de exportação.

### Requirement 20: Aviso de referência histórica

**User Story:** Como responsável pela empresa, quero o aviso de referência histórica em todas as saídas, para deixar claro que os valores exigem validação profissional.

#### Acceptance Criteria

1. THE Traço_Frontend SHALL exibir o `AVISO_HISTORICO` na lista de resultados, no quadro de materiais, no dialog da obra e no orçamento.
2. THE Modulo_Exportacao SHALL incluir o `AVISO_HISTORICO` no CSV e na aba Orçamento do XLSX, antes do cabeçalho da tabela.
3. THE Traço_Frontend SHALL incluir o `AVISO_HISTORICO` no cabeçalho impresso do PDF.

### Requirement 21: Criar empresa e ver membros

**User Story:** Como usuário sem empresa ou como administrador, quero criar uma empresa e ver seus membros, para começar a usar o Traço e acompanhar quem tem acesso.

#### Acceptance Criteria

1. WHEN o usuário envia um nome de empresa com 2 a 200 caracteres e um CNPJ opcional, THE Tela_NovaEmpresa SHALL chamar `POST /empresas`, recarregar a sessão e ativar a nova empresa.
2. IF o CNPJ informado não tem 14 dígitos após a remoção de máscara, THEN THE Tela_NovaEmpresa SHALL exibir "CNPJ precisa ter 14 dígitos." no campo CNPJ antes de enviar.
3. WHERE o usuário tem a permissão `membro:gerenciar`, THE Tela_Membros SHALL listar nome, e-mail, grupo e situação de cada membro.
4. WHERE o usuário não tem a permissão `membro:gerenciar`, THE Tela_Membros SHALL exibir a mensagem de sem permissão para ver a tela.
