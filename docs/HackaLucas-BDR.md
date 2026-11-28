# HackaLucas · BDR: Caderno de Desafios

> Conversão do PDF `HackaLucas - BDR.pdf` (17 páginas). O texto original foi preservado; a organização em partes e seções foi adicionada para facilitar a leitura.

| Campo | Valor |
|---|---|
| Evento | HackaLucas, Jornada de Inovação Aberta |
| Empresa | BDR |
| Tema | **Orçamentos Inteligentes** |
| Desafio | Como encontrar e reaproveitar referências de obras anteriores para agilizar a elaboração de novos orçamentos? |
| Slogan | *O histórico da obra a serviço do próximo orçamento.* |

## Sumário

- [Parte I: Diagnóstico do problema](#parte-i-diagnóstico-do-problema)
  - [1. Problema](#1-problema)
  - [2. Causas do problema](#2-causas-do-problema)
  - [3. Efeitos do problema](#3-efeitos-do-problema)
  - [4. Setores/Públicos mais afetados](#4-setorespúblicos-mais-afetados)
  - [5. Problemas relacionados](#5-problemas-relacionados)
  - [6. Impacto nos resultados](#6-impacto-nos-resultados)
- [Parte II: Critérios de sucesso](#parte-ii-critérios-de-sucesso)
  - [7. Definição de problema resolvido](#7-definição-de-problema-resolvido)
- [Parte III: Situação atual e hipóteses](#parte-iii-situação-atual-e-hipóteses)
  - [8. Soluções já testadas](#8-soluções-já-testadas)
  - [9. Hipóteses de solução](#9-hipóteses-de-solução)
  - [10. Slogan do desafio](#10-slogan-do-desafio)
- [Parte IV: Restrições, usuários e requisitos](#parte-iv-restrições-usuários-e-requisitos)
  - [11. Restrições para o desenvolvimento](#11-há-alguma-restrição-que-deva-ser-considerada-para-o-desenvolvimento-do-desafio)
  - [12. Usuários da solução](#12-quem-serão-os-usuários-da-plataforma-ou-da-solução-proposta)
  - [13. Integração com sistemas existentes](#13-a-solução-deverá-integrar-com-algum-sistema-existente)
  - [14. Exigências técnicas, normativas e regulatórias](#14-há-alguma-exigência-técnica-normativa-ou-regulatória-que-a-solução-obrigatoriamente-deverá-atender)
- [Parte V: Orientações complementares para a equipe do HackaLucas](#parte-v-orientações-complementares-para-a-equipe-do-hackalucas)

---

## Parte I: Diagnóstico do problema

### 1. Problema

A BDR atua na construção civil industrial e agroindustrial, com empreendimentos que envolvem diferentes tipologias, disciplinas e níveis de complexidade, como armazéns graneleiros, silos, usinas de etanol e instalações industriais.

As solicitações comerciais chegam em diferentes estágios de desenvolvimento: algumas acompanhadas de projetos e memoriais detalhados; outras, apenas de estudos preliminares, dimensões, capacidades ou necessidades operacionais.

Nessas condições, a equipe de orçamento precisa recorrer a referências de obras anteriores para estabelecer premissas e estimar quantitativos, muitas vezes em prazos reduzidos. A diversidade de escopos e a ausência de uma consulta consolidada ao histórico técnico tornam essa pesquisa trabalhosa e dependente da experiência dos profissionais, uma vez que recebe um volume elevado de solicitações para orçar obras e estruturas. Deste modo, o tempo de resposta influencia diretamente a percepção do cliente e a possibilidade de contratação, e a demora pode levar a uma interpretação equivocada de "falta de atenção", acarretando em o cliente procurar outro fornecedor.

Hoje, a empresa utiliza uma planilha orçamentária robusta, desenvolvida internamente em Excel com recursos de VBA, fórmulas, células nomeadas e abas interligadas. A estrutura organiza o orçamento em níveis que representam a edificação, as etapas, as subetapas, as composições de serviços e os insumos. A planilha também reúne memória de cálculo, parâmetros de BDI e informações necessárias para formar o preço de venda.

**O principal gargalo:** o detalhamento do custo unitário de um serviço a partir dos insumos necessários à sua execução, como materiais, mão de obra e equipamentos, com seus respectivos coeficientes de consumo ou produtividade e custos unitários, leva os orçamentistas a levantarem quantitativos e encontrar referências técnicas em projetos executivos de obras anteriores que estão organizados em pastas no servidor, separados por empreendimento e por disciplina.

Para localizar uma referência adequada, o profissional abre diferentes projetos, compara (manualmente) dimensões e procura elementos semelhantes ao novo pedido. Cada orçamento pode exigir a combinação de referências provenientes de várias obras. Solo, localização, espaço disponível, técnica construtiva, agressividade do produto armazenado, equipamento previsto e finalidade da edificação alteram as características da estrutura. O orçamento de um novo armazém, silo, barracão ou unidade industrial pode utilizar a fundação de um projeto, a taxa de aço de outro, o piso de uma terceira obra e composições já utilizadas em situações comparáveis.

A busca exige conhecimento acumulado sobre o histórico da empresa. O orçamentista precisa lembrar quais obras possuem escopo próximo, entrar nas pastas correspondentes, abrir desenhos e memoriais, identificar dados como quantidade e diâmetro de estacas, volume de concreto, peso de aço, dimensões e capacidades, e então calcular taxas de referência para inserir no orçamento.

**Resumo do problema:** desperdício de tempo devido à dificuldade de transformar o acervo de projetos executados em uma base estruturada, pesquisável e confiável para a elaboração de novos orçamentos. A BDR precisa reduzir o tempo de localização e interpretação das referências, ampliar a cobertura das tipologias e preservar a rastreabilidade técnica de cada dado utilizado.

### 2. Causas do problema

O gargalo se formou porque a empresa acumulou conhecimento técnico em projetos, desenhos, planilhas e pastas de obra sem uma camada comum (arquivos) de classificação e consulta.

- **Acervo distribuído em pastas:** os projetos executivos estão organizados por obra e disciplina. Essa estrutura facilita o arquivamento de cada empreendimento e exige buscas sucessivas quando o objetivo é comparar elementos entre várias obras.
- **Informações pouco estruturadas:** dimensões, quantitativos, taxas e características construtivas permanecem dentro de desenhos, memoriais e planilhas. A consulta depende da abertura e leitura de cada arquivo.
- **Dependência da memória da equipe:** a identificação de obras semelhantes começa, muitas vezes, pela lembrança de quem participou do projeto ou conhece o histórico da BDR. A localização se torna mais lenta quando o profissional desconhece o acervo.
- **Variedade de tipologias e condicionantes:** armazéns, silos, barracões e unidades industriais apresentam combinações distintas de solo, capacidade, geometria, técnica construtiva, produto armazenado e equipamentos. A comparação exige vários parâmetros.
- **Solicitações incompletas:** alguns clientes enviam arquivos de referência e outros apresentam apenas uma descrição, uma dimensão ou uma necessidade por telefone. O orçamentista precisa preencher as lacunas com experiências anteriores e hipóteses técnicas.
- **Histórico consolidado limitado:** a aba existente reúne referências de armazéns graneleiros, encontra-se desatualizada e ainda deixa de fora diversas edificações presentes nas obras da empresa.
- **Leitura e cálculo manuais:** o profissional extrai quantidades dos projetos e calcula indicadores, como a relação entre peso de aço e volume de concreto, para formar taxas de referência.
- **Estrutura complexa da planilha:** a ferramenta orçamentária concentra composições, insumos, verbas, equipamentos, BDI e memórias de cálculo. A robustez sustenta o processo atual e aumenta o esforço necessário para manter e ampliar suas bases auxiliares.
- **Ausência de ciclo de aprendizagem:** os dados extraídos para um orçamento novo ainda carecem de um fluxo padronizado que os devolva ao histórico e facilite consultas futuras.

### 3. Efeitos do problema

A busca manual pelo histórico afeta a velocidade comercial, a produtividade técnica e a consistência dos orçamentos.

- **Tempo elevado de resposta:** os profissionais gastam parte relevante do prazo abrindo pastas e projetos até encontrar referências compatíveis. A demora reduz a agilidade esperada pelo cliente.
- **Risco de perda comercial:** clientes que aguardam por longos períodos podem procurar outra empresa e interpretar o prazo como baixa prioridade dada à solicitação.
- **Retrabalho técnico:** levantamentos semelhantes são repetidos em diferentes orçamentos porque os resultados anteriores permanecem difíceis de localizar e reutilizar.
- **Dependência de profissionais experientes:** o conhecimento sobre onde encontrar cada referência fica concentrado em pessoas que conhecem as obras executadas. A ausência ou sobrecarga desses profissionais reduz a capacidade de resposta.
- **Variação nos critérios de pesquisa:** cada orçamentista pode escolher projetos de referência e calcular taxas de maneira diferente, produzindo resultados com menor padronização.
- **Maior incerteza nos quantitativos:** a falta de referências adequadas amplia a margem de dúvida e pode levar a consultas adicionais à engenharia, contingências maiores ou revisões posteriores.
- **Uso parcial do conhecimento da BDR:** o acervo contém soluções já dimensionadas e executadas, porém grande parte desse valor permanece escondida em arquivos individuais.
- **Dificuldade de escalar a operação:** o crescimento da demanda aumenta o volume de pesquisas manuais e pressiona a capacidade do time comercial e de orçamento.
- **Baixa rastreabilidade:** quando uma taxa ou um quantitativo é transportado para a planilha, a origem pode ficar pouco evidente para futuras conferências e atualizações.

### 4. Setores/Públicos mais afetados

- **Comercial e orçamento:** essas equipes lidam diretamente com o prazo de resposta, a escolha de referências, o levantamento de quantitativos e a formação do preço.
- **Planejamento e projetos:** os profissionais dessas áreas podem ser acionados para esclarecer diferenças, calcular elementos específicos e validar aproximações usadas no orçamento.
- **Engenharia:** a equipe fornece conhecimento técnico e confirma a adequação das referências quando a nova obra apresenta condições diferentes das experiências anteriores.
- **Gestão da BDR:** a liderança acompanha a capacidade de atendimento, a taxa de conversão comercial, a produtividade da equipe e a confiabilidade das estimativas.
- **Suprimentos e custos:** as áreas dependem de quantitativos e composições coerentes para consultar preços, avaliar insumos e apoiar a formação do orçamento.
- **Clientes:** recebem propostas com maior ou menor rapidez e precisam compreender as premissas utilizadas quando o pedido inicial possui informações incompletas.
- **Novos profissionais:** pessoas recém-integradas enfrentam uma curva de aprendizagem maior para conhecer obras anteriores, padrões construtivos e critérios adotados pela empresa.

### 5. Problemas relacionados

- **Versionamento de projetos:** a BDR também identifica dificuldades relacionadas ao controle de versões e aos prazos de entrega de projetos. Esse tema foi apresentado como uma dor relevante e ficou em segundo plano diante da urgência comercial dos orçamentos.
- **Classificação do acervo:** a pesquisa entre obras depende de uma taxonomia comum para tipologia, capacidade, dimensões, sistema estrutural, fundação, materiais, localização e demais condicionantes.
- **Biblioteca de composições:** a planilha reúne composições extensas dentro de cada orçamento. Uma base central de serviços e insumos pode reduzir duplicações e facilitar a seleção de blocos adequados.
- **Leitura de documentos técnicos:** desenhos e memoriais contêm quadros de resumo, dimensões e quantitativos que poderiam ser extraídos e organizados para consulta.
- **Rastreabilidade das premissas:** cada referência utilizada precisa manter vínculo com a obra, o arquivo, a versão e o elemento de origem.
- **Atualização do histórico:** projetos concluídos e novos orçamentos precisam alimentar a base para evitar nova defasagem.
- **Integração entre orçamento e engenharia:** diferenças relevantes entre a referência histórica e a nova solicitação devem gerar uma etapa clara de validação técnica.
- **Padronização de unidades e indicadores:** taxas de aço, volumes, áreas, quantidades e capacidades precisam seguir critérios consistentes para permitir comparação.
- **Qualidade das solicitações comerciais:** pedidos com poucos dados elevam a dependência de hipóteses e exigem um roteiro mínimo para coleta das informações disponíveis.

### 6. Impacto nos resultados

- **Redução do prazo de orçamento:** a localização rápida de obras semelhantes e quantitativos de referência diminui o tempo empregado em buscas e leituras repetidas.
- **Maior capacidade de atendimento:** a equipe pode processar mais solicitações sem ampliar na mesma proporção o esforço dedicado ao levantamento inicial.
- **Melhoria da experiência do cliente:** respostas mais rápidas e bem fundamentadas demonstram atenção e aumentam a confiança durante a negociação.
- **Aumento do potencial de conversão:** a agilidade comercial melhora a posição da BDR em oportunidades nas quais o prazo influencia a escolha do fornecedor.
- **Maior assertividade:** referências organizadas por parâmetros técnicos ajudam a reduzir erros de quantitativo e a escolher aproximações coerentes com a nova obra.
- **Produtividade técnica:** orçamentistas e engenheiros dedicam menos tempo à localização de arquivos e mais tempo à análise das diferenças relevantes.
- **Preservação do conhecimento:** a experiência de obras anteriores deixa de depender exclusivamente da memória das pessoas e passa a integrar um patrimônio consultável da empresa.
- **Padronização:** a base comum favorece critérios consistentes para pesquisa, comparação, cálculo de taxas e registro das premissas.
- **Aprendizado contínuo:** cada projeto executado e cada orçamento validado pode ampliar a qualidade e a cobertura do histórico.

---

## Parte II: Critérios de sucesso

### 7. Definição de problema resolvido

O problema será considerado significativamente melhorado quando o MVP permitir que um orçamentista encontre referências técnicas adequadas para uma nova solicitação com menos etapas, menor tempo de pesquisa e rastreabilidade sobre a origem dos dados.

O protótipo poderá se concentrar em uma tipologia ou disciplina, desde que demonstre um caminho de expansão para o acervo da BDR. O uso de armazéns, fundações ou estruturas metálicas como recorte inicial oferece exemplos concretos para validação.

Requisitos esperados do MVP:

1. **Entrada estruturada:** o usuário deverá informar características conhecidas do pedido, como tipologia, dimensões, capacidade, localização, finalidade e documentos disponíveis.
2. **Busca de similares:** a solução deverá localizar obras ou componentes comparáveis e explicar os parâmetros que sustentam a recomendação.
3. **Referências quantitativas:** o protótipo deverá apresentar dados úteis ao orçamento, como áreas, volumes, quantidades, diâmetros, taxas e composições, conforme o recorte escolhido.
4. **Rastreabilidade:** cada valor deverá indicar a obra e o documento de origem, permitindo conferência pelo profissional responsável.
5. **Integração com o fluxo:** os resultados deverão ser exportáveis ou transferíveis para a planilha orçamentária utilizada pela BDR.
6. **Validação humana:** o orçamentista ou engenheiro deverá revisar as referências e registrar ajustes ou justificativas.
7. **Aprendizagem:** novos dados validados deverão poder alimentar o histórico para futuras consultas.
8. **Evidências de melhoria:** a equipe poderá comparar tempo de pesquisa, quantidade de arquivos abertos, número de etapas, cobertura de campos, consistência das unidades e facilidade de localizar a fonte em relação ao processo atual.

---

## Parte III: Situação atual e hipóteses

### 8. Soluções já testadas

A BDR já desenvolveu recursos internos que demonstram conhecimento do processo e fornecem uma base concreta para a evolução proposta.

- **Planilha orçamentária em Excel:** a ferramenta utiliza VBA, fórmulas, células nomeadas, memória de cálculo, BDI e uma hierarquia de níveis para organizar unidades construtivas, etapas, subetapas, composições e insumos.
- **Histórico de dimensionamento:** uma aba reúne dados consolidados de armazéns graneleiros, como capacidade, dimensões e parâmetros executivos. O recurso reduz levantamentos quando a nova demanda se aproxima de um caso já registrado.
- **Apoio da engenharia:** quando as diferenças entre a referência e o pedido geram incerteza relevante, a equipe técnica é consultada para dimensionar ou validar ajustes.
- **Pastas de projetos concluídos:** o servidor mantém o histórico das obras e seus projetos executivos, oferecendo a fonte técnica para pesquisas e comparações.

### 9. Hipóteses de solução

- **Busca manual por obras semelhantes:** os orçamentistas selecionam empreendimentos comparáveis, abrem projetos e extraem quantitativos e características relevantes.
- **Base estruturada de projetos:** um repositório pode registrar obras, tipologias, dimensões, capacidades, sistemas construtivos, componentes, quantitativos, taxas e vínculos com os documentos de origem.
- **Cálculo de taxas de referência:** dados de desenhos são convertidos em indicadores, como quilogramas de aço por metro quadrado ou relação entre aço e volume de concreto.
- **Mecanismo de busca por similaridade:** o usuário pode informar os dados conhecidos e receber projetos ou componentes ordenados pela proximidade dos parâmetros.
- **Reutilização por blocos:** etapas, grupos de serviços e composições de obras anteriores são combinados para formar o orçamento de uma nova estrutura.
- **Extração assistida de documentos:** recursos de leitura podem identificar quadros de resumo, dimensões, quantitativos e textos presentes nos arquivos técnicos, submetendo os resultados à conferência humana.
- **Biblioteca hierárquica de composições:** etapas, subetapas, serviços e insumos podem formar blocos reutilizáveis, preservando a possibilidade de seleção em diferentes níveis de detalhe.
- **Painel de desempenho:** métricas de tempo, volume de propostas, uso das referências e ajustes posteriores podem apoiar a evolução do processo.
- **Assistente de orçamento:** um roteiro pode coletar as informações disponíveis, indicar lacunas, sugerir referências e organizar as premissas utilizadas.
- **Integração com Excel:** a solução pode exportar dados em formato compatível com a planilha atual ou preencher uma área de importação preparada para o MVP.
- **Indicadores de confiança:** cada sugestão pode mostrar grau de similaridade, campos coincidentes, diferenças relevantes e necessidade de validação da engenharia.
- **Rastreabilidade documental:** links, identificadores e versões podem manter a ligação entre o dado apresentado e o arquivo executivo correspondente.

### 10. Slogan do desafio

> **O histórico da obra a serviço do próximo orçamento.**

---

## Parte IV: Restrições, usuários e requisitos

### 11. Há alguma restrição que deva ser considerada para o desenvolvimento do desafio?

O desenvolvimento deverá equilibrar velocidade, utilidade comercial, responsabilidade técnica e proteção do acervo da BDR.

- **Ciclo de atualização:** projetos concluídos, revisões e orçamentos aprovados podem alimentar a base por um processo padronizado.

### 12. Quem serão os usuários da plataforma ou da solução proposta?

| Perfil | Responsabilidades |
|---|---|
| **Administradores da base** | Gerenciarão cadastros, taxonomias, permissões, versões, importações e qualidade dos dados. |
| **Orçamentistas** | Informarão os dados do pedido, pesquisarão referências, selecionarão componentes e transferirão quantitativos e premissas para o orçamento. |
| **Equipe comercial** | Acompanhará as solicitações, os prazos de resposta, as informações recebidas do cliente e a evolução das propostas. |
| **Planejamento e projetos** | Apoiarão a classificação das obras, a estruturação dos componentes e a validação das referências técnicas. |
| **Engenheiros** | Revisarão diferenças relevantes, confirmarão hipóteses e validarão dados que ultrapassem o uso preliminar de referências históricas. |
| **Gestores** | Acompanharão produtividade, tempo de resposta, cobertura do acervo, uso das referências e resultados comerciais. |
| **Clientes** | Fornecerão informações e documentos de referência e receberão propostas elaboradas com maior agilidade e clareza de premissas. |

- **Controle de acesso:** cada usuário deverá visualizar somente os projetos, preços, clientes e funções compatíveis com sua responsabilidade.

### 13. A solução deverá integrar com algum sistema existente?

**Sim.**

A solução deverá ser compatível com a planilha orçamentária interna da BDR, desenvolvida em Microsoft Excel com fórmulas, macros VBA e abas interligadas, permitindo ao menos a exportação de referências e quantitativos consultados em formato aproveitável no processo atual.

Também deverá considerar os repositórios de documentos técnicos existentes, como pastas do servidor e, conforme disponibilidade e autorização, o ambiente Microsoft SharePoint. Para o protótipo, a integração direta e automática com esses ambientes não será obrigatória: poderá ser demonstrada por importação controlada de documentos e exportação de resultados. A leitura inicial poderá priorizar PDFs e planilhas; outros formatos técnicos, como DWG e IFC, poderão ser avaliados em etapas posteriores.

- **Lei Geral de Proteção de Dados:** eventuais dados pessoais presentes nos arquivos deverão ser tratados com finalidade definida, acesso controlado e retenção adequada.

### 14. Há alguma exigência técnica, normativa ou regulatória que a solução obrigatoriamente deverá atender?

- **Confidencialidade e propriedade intelectual:** projetos, métodos, composições, preços e dados de clientes deverão permanecer protegidos contra acesso, cópia ou compartilhamento indevido.
- **Controle de acesso:** perfis e permissões deverão limitar a consulta de obras, clientes, valores e documentos conforme a função do usuário.
- **Segurança da informação:** a arquitetura deverá considerar autenticação, proteção de credenciais, tráfego seguro, armazenamento protegido e cópias de segurança.
- **Versionamento:** documentos e dados extraídos deverão manter identificação de versão, data e situação para reduzir o risco de uso de referências superadas.
- **Rastreabilidade:** cada quantitativo, taxa ou composição deverá indicar a fonte e registrar alterações, validações e responsáveis.
- **Padronização de unidades:** grandezas, conversões e casas decimais deverão ser apresentadas de forma consistente e conferível.
- **Responsabilidade técnica:** a ferramenta deverá apoiar estimativas e orçamentos, preservando as atribuições dos profissionais habilitados e as normas aplicáveis ao projeto e à execução.
- **Supervisão humana:** extrações, classificações e recomendações automatizadas deverão permitir revisão, correção e aprovação antes do uso no orçamento.
- **Transparência:** o sistema deverá indicar dados ausentes, divergências e níveis de confiança, evitando apresentar aproximações como valores definitivos.

---

## Parte V: Orientações complementares para a equipe do HackaLucas

> Documento de apoio separado do formulário oficial. As orientações abaixo são propostas adicionais e não alteram o texto original do desafio.

### 1. Diretriz da solução

Desenvolver uma biblioteca pesquisável de referências técnicas de projetos anteriores da BDR. O objetivo é facilitar a localização e consulta de informações já documentadas, e **não** dimensionar estruturas, calcular novos quantitativos ou recomendar soluções de engenharia.

### 2. Leitura automatizada para reduzir cadastro manual

A ferramenta deverá buscar informações em arquivos históricos importados, identificando campos como tipologia, dimensões, capacidade, quantitativos e características construtivas, quando explicitamente presentes. A extração pode utilizar leitura de texto e tabelas; resultados devem ser revisáveis. Não se espera interpretação integral de desenhos complexos no MVP.

### 3. Acervo heterogêneo e dados incompletos

Projetos antigos podem seguir padrões distintos e não conter todos os dados. Permitir campos opcionais, registrar "não identificado" e nunca completar lacunas com valores presumidos. Para uma referência ser útil, priorizar identificação da obra, tipologia e vínculo com o documento de origem; demais atributos dependem da disponibilidade.

### 4. Escopo mínimo recomendado para o MVP

Demonstrar:

- importação de uma amostra autorizada de PDFs com texto selecionável e planilhas;
- extração de um conjunto pequeno de campos;
- revisão humana;
- indexação;
- filtros de consulta;
- visualização dos dados e acesso à fonte;
- exportação simples dos resultados.

Não exigir processamento de todo o acervo durante o evento.

### 5. Limites técnicos e responsabilidade

A ferramenta apresenta referências históricas, sem afirmar sua aplicabilidade a uma nova obra. Condições geotécnicas, carregamentos, normas, localização, métodos executivos e revisões podem alterar completamente os quantitativos. A avaliação e a validação permanecem com os profissionais habilitados.

### 6. Formatos e integração progressiva

Começar por PDFs e planilhas, em ambiente controlado. Leitura de DWG, IFC, interpretação geométrica, conexão automática ao servidor/SharePoint e integração profunda com macros VBA são possibilidades futuras, condicionadas a viabilidade técnica e segurança.

### 7. Rastreabilidade, segurança e qualidade

Exibir obra, nome do arquivo, revisão/data quando identificáveis e referência ao documento-fonte. Prever acesso autorizado e evitar uso de plataformas externas não aprovadas para arquivos confidenciais. Dados extraídos incorretamente devem poder ser corrigidos antes de entrar na base.

### 8. Demonstração e avaliação

Comparar o tempo para localizar uma referência na pasta tradicional versus na biblioteca; medir se os dados apresentados correspondem aos documentos, se os campos ausentes são sinalizados e se o usuário consegue abrir a fonte. Usar amostra representativa de documentos com padrões distintos.

### 9. Evoluções possíveis, fora da entrega obrigatória

Ampliação gradual do acervo; extração de dados de desenhos técnicos; geração de indicadores históricos; busca por similaridade avançada; atualização periódica da base; integração com o orçamento e mecanismos de controle de versões.

> **Observação:** estas orientações são sugestões para discussão com a equipe; o formulário oficial foi preservado fora dos quatro campos de resposta.
