# Prioridade de Funcionalidades (MoSCoW): Traço

> Base: [Caderno de Desafios](../HackaLucas-BDR.md) e [Planejamento do MVP](../PLANEJAMENTO-MVP.md).
> Prazo: 48 horas. Slogan: *O histórico da obra a serviço do próximo orçamento.*

## Visão do MVP

O Traço é um SaaS multiempresa que acelera a busca nas planilhas Excel de obras anteriores para montar um novo orçamento. O orçamentista descreve o pedido (texto ou arquivo), recebe uma lista de projetos parecidos já executados e vê quanto de cada material foi usado neles. Para cada material, o sistema mostra média, mediana e moda das quantidades e dos custos desses projetos e sugere os itens do novo orçamento. O orçamentista ajusta e salva.

**Dor principal do cliente:** abrir pasta por pasta e planilha por planilha para achar referências. O MVP resolve essa busca. Todo o resto é secundário.

### Fluxo principal

```text
Login (Firebase: e-mail/senha, Google, Microsoft/Outlook)
  └─> Dashboard (últimos projetos e orçamentos da empresa)
        └─> botão "Planejar" ─> página Projetar
              input estilo chat + upload de PDF, MD ou TXT
                └─> Backend (FastAPI na AWS)
                      1. lê o arquivo e converte para MD com chaves de busca
                      2. Meilisearch (AWS, base já indexada): pré-filtro contextual
                      3. scikit-learn: ranking dos candidatos por similaridade
                      4. agrega os materiais dos semelhantes: quantidade usada,
                         média, mediana e moda de quantidade e custo
                └─> Lista de projetos semelhantes + quadro de materiais
                      └─> clique no item: dialog com detalhes
                            ├─> exportar PDF do projeto
                            └─> montar sugestão de orçamento ─> salvar novo orçamento
```

---

## 1. Funcionalidades Must Have

Sem estes itens não há demonstração. Todos entram nas 48 horas.

| ID | Funcionalidade | Descrição | Pronto quando |
|---|---|---|---|
| M1 | Autenticação com Firebase | Login com e-mail e senha, Google e Microsoft (Outlook). O backend valida o ID token do Firebase com o Admin SDK em toda requisição. | Os 3 métodos entram no sistema; requisição sem token válido recebe 401. |
| M2 | Isolamento multiempresa | Toda tabela e todo documento do índice têm `empresa_id`. O backend tira a empresa do token (custom claim) e aplica o filtro no Postgres e no Meilisearch; o front nunca envia `empresa_id`. | Usuário da empresa B não vê nenhum projeto, item ou orçamento da empresa A (teste automatizado). |
| M3 | Ingestão das planilhas históricas | Script que lê as planilhas Excel da amostra, grava cada linha (obra, aba, linha, descrição, unidade, quantidade, custo) no Postgres e mantém a origem. | Amostra da BDR carregada no banco, com arquivo, aba e linha de origem em cada item. |
| M4 | Indexação no Meilisearch | Meilisearch hospedado na AWS, com índice de projetos e itens, atributos filtráveis (`empresa_id`, tipologia, UF, ano) e sinônimos básicos ("conc." = "concreto"). | Busca por texto e por filtro responde em menos de 1 s na amostra. |
| M5 | Dashboard | Tela inicial com os últimos projetos e orçamentos da empresa e o botão **Planejar**. | Lista carrega após o login e o orçamento recém-salvo aparece nela. |
| M6 | Página Projetar | Campo de entrada estilo chat que aceita texto livre e upload de PDF (com texto selecionável), MD e TXT. | Envio de texto e dos 3 formatos chega ao backend; formato inválido mostra erro claro. |
| M7 | Conversão do pedido em MD com chaves de busca | O backend extrai o texto e gera um MD padronizado com as chaves encontradas (tipologia, dimensões, área, capacidade, localização, tipo de fundação). Chave não encontrada fica como "não identificado", nunca com valor presumido. | O MD gerado lista as chaves encontradas e as ausentes para os pedidos de teste. |
| M8 | Pré-filtro contextual (Meilisearch) | As chaves do MD viram consulta e filtros no Meilisearch, que devolve os candidatos da empresa. | Para cada pedido de teste, o pré-filtro devolve até 50 candidatos da tipologia certa. |
| M9 | Ranking por similaridade (scikit-learn) | Ordena os candidatos com `StandardScaler`, pesos por campo e `nan_euclidean_distances`, sem imputer (campos vazios não viram valor inventado). | Retorna os 5 a 10 mais parecidos com o grau de similaridade. |
| M10 | Lista de resultados e dialog de detalhes | Lista com nome da obra, tipologia, principais medidas e similaridade. O clique abre um dialog com os dados do projeto, os itens de planilha e a origem de cada valor (obra, arquivo, aba, linha). | Todo valor exibido no dialog mostra sua origem. |
| M11 | Histórico de materiais dos semelhantes | Para os projetos do ranking, o backend agrupa os itens de planilha por material (descrição normalizada + unidade) e mostra quanto foi usado em cada obra. Só agrupa itens com a mesma unidade, depois da normalização (t e kg viram kg, por exemplo). Quando a obra tem área identificada, mostra também a taxa por m² (ex.: kg de aço/m²), que permite comparar obras de tamanhos diferentes. | Para um pedido de teste, o quadro lista cada material com a quantidade de cada obra e a origem (obra, arquivo, aba, linha). |
| M12 | Estatísticas por material | Para cada material: média, mediana e moda da quantidade, da taxa por m² e do custo unitário, junto com n (número de obras), mínimo e máximo. A moda é calculada sobre valores arredondados (ex.: custo ao centavo, quantidade a 2 casas); se nenhum valor se repete, aparece "sem moda". Com n = 1, o sistema mostra só o valor e avisa que não há base estatística. | Os valores batem com o cálculo feito à mão numa planilha para 3 materiais de teste (teste automatizado). |
| M13 | Sugestão de orçamento | O sistema propõe os materiais que aparecem nos projetos semelhantes, já preenchidos com a mediana (padrão, menos sensível a valores extremos). O usuário troca para média ou moda, inclui, remove e ajusta os itens antes de salvar (validação humana). | O usuário monta um orçamento com materiais de mais de uma obra e escolhe a estatística de cada item. |
| M14 | Salvar novo orçamento | Grava o orçamento com os itens, a estatística escolhida em cada um, as obras de referência, o autor e a data. | O orçamento salvo reabre com os mesmos itens e aparece no dashboard. |
| M15 | Exportar PDF | Gera o PDF do projeto (a partir do dialog) e do orçamento salvo, com as estatísticas e a origem de cada item. | O PDF abre sem erro e cada linha identifica a fonte. |
| M16 | Aviso de referência histórica | Texto fixo nos resultados, no quadro de materiais e no PDF: "Referência histórica. Não confirma aplicabilidade à nova obra." | O aviso aparece na lista, no quadro de materiais, no dialog e no PDF. |

---

## 2. Funcionalidades Should, Could e Won't

### Should Have

Importantes e esperadas pela BDR. Entram se os Must estiverem prontos até a hora 36.

| ID | Funcionalidade | Motivo |
|---|---|---|
| S1 | Exportar o orçamento em XLSX (e CSV) | O caderno pede resultado aproveitável na planilha Excel da BDR (seção 13). O PDF atende a demonstração; o XLSX atende o fluxo real. Primeiro item a subir para Must se sobrar tempo. |
| S2 | Explicação do ranking | Mostrar campos coincidentes, diferença percentual e campos ausentes ("por que esta obra?"). O caderno pede que a recomendação seja explicada. |
| S3 | Alerta de validação da engenharia | Diferença acima de um limite (ex.: área > 30%) exibe "requer validação da engenharia". |
| S4 | Lacunas do pedido | Mostrar ao usuário o que faltou no pedido ("faltam: capacidade, tipo de solo") para ele completar e refazer a busca. |
| S5 | Justificativa nos ajustes | Ao alterar quantidade ou custo de um item sugerido, registrar o motivo e o autor. |
| S6 | Orçamento salvo volta ao índice | Orçamentos salvos são indexados no Meilisearch e passam a aparecer em buscas futuras (ciclo de aprendizagem). |
| S7 | Processamento assíncrono com status | Arquivos grandes vão para a fila SQS; o front mostra "na fila", "processando", "concluído" ou "erro". |
| S8 | Perfis por empresa | Administrador (gerencia usuários e base) e Orçamentista (busca e orça). Preços e cliente visíveis só para perfis autorizados. |
| S9 | Destaque de valores fora da curva | Marcar valores fora de 1,5 × o intervalo interquartil e permitir excluí-los do cálculo, com o motivo registrado. Mostrar também o desvio padrão. |

### Could Have

Melhoram a experiência, mas a demonstração funciona sem eles.

| ID | Funcionalidade | Observação |
|---|---|---|
| C1 | LLM para extrair chaves e conversar | Só com plataforma aprovada pela BDR, pois os arquivos são confidenciais. Sem aprovação, a extração fica com regras e sinônimos (M7). |
| C2 | Comparação lado a lado | 2 a 4 projetos na mesma tela, com diferenças destacadas. |
| C3 | Upload de XLSX e DOCX no input | Amplia os formatos aceitos no pedido. |
| C4 | Abrir o documento original | Link para o arquivo no S3 por URL assinada de curta duração. |
| C5 | Histórico de planejamentos | Reabrir buscas anteriores com o pedido e os resultados. |
| C6 | Convite de usuários para a empresa | Administrador convida por e-mail. Na demo, os usuários são criados por script. |
| C7 | Painel de métricas | Tempo de busca, buscas por dia e orçamentos salvos. Na demo, as métricas são medidas manualmente (seção 3). |
| C8 | Filtros manuais na lista | Refinar por UF, ano e faixa de área sem refazer o pedido. |
| C9 | Correção monetária dos custos | Atualizar custos de obras antigas por índice (ex.: INCC) antes de calcular as estatísticas. Sem isso, o MVP mostra o ano de cada custo ao lado do valor. |
| C10 | Média ponderada pela similaridade | Obras mais parecidas pesam mais no cálculo. |

### Won't Have (fora do escopo destas 48 horas)

| ID | Funcionalidade | Motivo |
|---|---|---|
| W1 | OCR de PDF digitalizado | Custo alto e baixa precisão no prazo. PDF sem texto é recusado com aviso. |
| W2 | Leitura de DWG e IFC | Exige interpretação de desenho; o caderno coloca como evolução futura. |
| W3 | Conexão automática com servidor de arquivos e SharePoint | A amostra é importada por script (M3). |
| W4 | Integração com macros VBA ou escrita na planilha original | Risco de quebrar a planilha da BDR. A integração é por exportação (S1). |
| W5 | Dimensionamento ou cálculo de engenharia | O caderno proíbe: a ferramenta só apresenta referências históricas. |
| W6 | Cobrança, planos e assinatura do SaaS | Não afeta a dor do cliente nem a avaliação. |
| W7 | SSO corporativo (SAML, Entra ID dedicado) | O login Microsoft pelo Firebase cobre a demo. |
| W8 | Aplicativo mobile | O orçamentista trabalha no computador. |
| W9 | Controle de versões de projetos | Dor relacionada citada pela BDR, mas em segundo plano. |

---

## 3. Critério de sucesso do MVP

O MVP está pronto quando um orçamentista, logado, vai do pedido ao orçamento salvo sem abrir nenhuma pasta ou planilha manualmente.

| Critério | Meta | Como medir |
|---|---|---|
| Fluxo completo | Login → Planejar → resultados → dialog → sugestão → salvar → PDF, sem erro | Roteiro da demo executado 3 vezes seguidas no ambiente publicado |
| Tempo até a referência | Redução de pelo menos 70% em relação ao processo atual | Cronometrar a busca de 3 referências na pasta tradicional (baseline) e no Traço |
| Tempo de resposta da busca | Abaixo de 3 s do envio do pedido até a lista (PDF de até 10 páginas) | Log de tempo no backend |
| Qualidade do ranking | A obra esperada aparece no top 5 em pelo menos 4 de 5 pedidos de teste | Pedidos de teste com resposta conhecida, definidos com a BDR |
| Rastreabilidade | 100% dos valores na lista, no dialog e no PDF mostram obra, arquivo, aba e linha | Conferência manual de 20 itens sorteados |
| Estatísticas corretas | Média, mediana e moda iguais ao cálculo manual em 100% dos materiais de teste | Teste automatizado com dados conhecidos (M12) |
| Sem valores inventados | 0 campos preenchidos sem fonte; ausências aparecem como "não identificado" | Teste automatizado do conversor (M7) e do ranking (M9) |
| Isolamento entre empresas | 0 vazamentos entre empresas | Teste automatizado com 2 empresas e dados distintos |
| Autenticação | Os 3 métodos de login funcionando no ambiente publicado | Teste manual na demo |

---

## 4. Roadmap da solução

### 4.1 Durante as 48 horas

As trilhas andam em paralelo. Cada bloco termina com algo integrado na `main`.

| Bloco | Frontend (Next.js) | Backend (FastAPI) | Dados e busca | Infra |
|---|---|---|---|---|
| **H0–H6** Base | Projeto Next, layout, Firebase Auth (3 métodos), rotas protegidas | Validação do token Firebase, `empresa_id` nas tabelas, migrações | Receber a amostra, definir chaves de busca e sinônimos | Postgres, S3 e Meilisearch na AWS; Vercel ligada ao repositório |
| **H6–H18** Dados no ar | Dashboard (M5) com dados de exemplo | Rotas de projetos e orçamentos | Script de ingestão das planilhas (M3) e indexação no Meilisearch (M4) | Deploy da API; CORS só para o domínio da Vercel |
| **H18–H30** Busca | Página Projetar com input e upload (M6), lista de resultados (M10) | Conversão do pedido para MD com chaves (M7) | Pré-filtro Meilisearch (M8) e ranking scikit-learn (M9) | Logs e tempo de resposta |
| **H30–H40** Orçamento | Dialog de detalhes, quadro de materiais com estatísticas, montagem da sugestão e salvar (M10–M14) | Sugestão de orçamento, salvar, PDF (M13–M15) | Agrupamento de materiais e estatísticas (M11, M12); testes de ranking e de estatísticas | Teste de isolamento entre empresas (M2) |
| **H40–H44** Should | XLSX (S1), explicação do ranking (S2), lacunas (S4) | Alerta de engenharia (S3) | Orçamento salvo volta ao índice (S6) | Ajuste de desempenho; valores fora da curva (S9) |
| **H44–H48** Demo | Polimento visual e aviso fixo (M16) | Correções | Medição antes e depois (seção 3) | Congelar a `main`, ensaiar o roteiro |

**Ponto de corte na hora 36:** se algum Must não estiver integrado, a equipe para os Should e fecha os Must.

### 4.2 Depois do hackathon

| Fase | Prazo estimado | Entregas |
|---|---|---|
| v1.1 Uso real na BDR | 1 a 2 meses | Itens Should restantes, perfis completos, auditoria de alterações, importação de novas planilhas pela interface, comparação lado a lado (C2), acesso ao documento original (C4) |
| v1.2 Mais acervo | 2 a 4 meses | Outras tipologias (silos, barracões, usinas), OCR (W1), mapeamento de layouts de planilha por empresa, LLM em plataforma aprovada (C1) |
| v2 Integração | 4 a 8 meses | Sincronização com servidor de arquivos e SharePoint (W3), área de importação lida pela macro VBA (W4), biblioteca hierárquica de composições, painel de gestão (C7) |
| v3 Produto SaaS | 8 meses ou mais | Onboarding de novas empresas, planos e cobrança (W6), SSO corporativo (W7), leitura de DWG e IFC (W2), controle de versões de projetos (W9) |

---

## Decisões a alinhar com a equipe e a BDR

1. **Firebase substitui o JWT próprio** previsto no [Planejamento do MVP](../PLANEJAMENTO-MVP.md) (seção 1.4 e etapa 1.6). O plano precisa ser atualizado.
2. **Meilisearch na AWS:** rodar no ECS com volume persistente (EFS) ou numa instância EC2 pequena, sempre em rede privada e com master key no Secrets Manager.
3. **Uso de IA externa:** a página Projetar tem visual de chat, mas a extração das chaves funciona por regras. Um LLM só entra com plataforma aprovada pela BDR (C1).
4. **Amostra e pedidos de teste:** a BDR precisa liberar as planilhas e 5 pedidos com resposta conhecida para medir a qualidade do ranking.
