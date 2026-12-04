# Matriz de paridade da API

Referência de 44 operações em 38 caminhos do [OpenAPI versionado](openapi.json), no commit legado `4e1f5a1`. A coluna de status segue o spec e acrescenta casos identificados nos handlers. Um traço na coluna do cliente indica que a chamada direta não foi localizada no frontend.

| Método | Caminho | Acesso | Status | Erro | Paginação | Cliente |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/custos` | bearer + UID em `ADMIN_PLATAFORMA_UIDS` | 200, 401, 403, 503 | `detail` | — | app/admin |
| GET | `/admin/saude` | bearer + UID em `ADMIN_PLATAFORMA_UIDS` | 200, 401, 403, 503 | `detail` | — | app/admin |
| GET | `/admin/uso` | bearer + UID em `ADMIN_PLATAFORMA_UIDS` | 200, 401, 403, 503 | `detail` | — | app/admin |
| GET | `/armazens` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 422, 503 | `detail` | — | app/armazens |
| GET | `/armazens/{armazem_id}` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | FichaArmazem |
| GET | `/arquivos` | bearer + empresa + `projeto:ver` | 200, 400, 401, 403, 422, 503 (+ 404 em execução) | `detail` | — | Arquivos / lib/historico |
| POST | `/arquivos` | bearer + empresa + `projeto:importar` | 201, 400, 401, 403, 422, 503 (+ 404 em execução) | `detail` | — | Arquivos / lib/historico |
| POST | `/arquivos/{documento_id}/confirmar` | bearer + empresa + `projeto:importar` | 200, 400, 401, 403, 404, 422, 503 (+ 409 em execução) | `detail` | — | lib/historico |
| GET | `/arquivos/{documento_id}/url` | bearer + empresa + `projeto:ver` | 200, 400, 401, 403, 404, 422, 503 (+ 409 em execução) | `detail` | — | Arquivos |
| GET | `/auth/me` | bearer | 200, 401, 503 | `detail` | — | lib/api · sessão |
| GET | `/busca/historico` | bearer + empresa + `projeto:ver` | 200, 400, 401, 403, 422, 503 | `detail` | limite, offset | — |
| GET | `/busca/itens` | bearer + empresa + `projeto:ver` | 200, 400, 401, 403, 422, 503 | `detail` | limite, offset | lib/api · buscarItens |
| GET | `/busca/orcamentos` | bearer + empresa + `orcamento:ver` | 200, 400, 401, 403, 422, 503 | `detail` | limite | — |
| GET | `/busca/textos` | bearer + empresa + `projeto:ver` | 200, 400, 401, 403, 422, 503 | `detail` | limite, offset | — |
| POST | `/empresas` | bearer | 201, 401, 422, 503 | `detail` | — | lib/api · criarEmpresa |
| GET | `/empresas/ativa` | bearer + empresa | 200, 400, 401, 403, 422, 503 | `detail` | — | PainelConta / app/empresa |
| GET | `/fornecedores` | bearer + empresa + `fornecedor:ver` | 200, 400, 401, 403, 422, 503 | `detail` | — | app/fornecedores / lib/historico |
| POST | `/fornecedores` | bearer + empresa + `fornecedor:gerenciar` | 201, 400, 401, 403, 422, 503 (+ 409 em execução) | `detail` | — | app/fornecedores / lib/historico |
| GET | `/fornecedores/{fornecedor_id}` | bearer + empresa + `fornecedor:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | FichaFornecedor |
| GET | `/health` | público | 200 | — | — | Docker / ALB |
| GET | `/health/ready` | público | 200 (+ 503 em execução) | `detail` | — | sonda de banco |
| GET | `/membros` | bearer + empresa + `membro:gerenciar` | 200, 400, 401, 403, 422, 503 | `detail` | — | app/empresa |
| POST | `/membros` | bearer + empresa + `membro:gerenciar` | 201, 400, 401, 403, 422, 503 | `detail` | — | app/empresa |
| GET | `/obras` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 422, 503 | `detail` | — | — |
| GET | `/obras/{obra_id}` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | offset | — |
| GET | `/obras/{obra_id}/historico` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | HistoricoDaObra |
| GET | `/obras/{obra_id}/orcamento` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | limite, deslocamento | AbasDaObra |
| GET | `/obras/{obra_id}/propostas` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | AbasDaObra |
| GET | `/obras/{obra_id}/quantitativos` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | limite, deslocamento | HistoricoDaObra |
| GET | `/orcamentos` | bearer + empresa + `orcamento:ver` | 200, 400, 401, 403, 422, 503 | `detail` | limite | app/historicos / lib/servico |
| POST | `/orcamentos` | bearer + empresa + `orcamento:criar` | 201, 400, 401, 403, 422, 503 | `detail` | — | app/historicos / lib/servico |
| GET | `/orcamentos/{orcamento_id}` | bearer + empresa + `orcamento:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | DetalheOrcamento / lib/acervo |
| PATCH | `/orcamentos/{orcamento_id}` | bearer + empresa + `orcamento:criar` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | DetalheOrcamento / lib/acervo |
| POST | `/orcamentos/{orcamento_id}/itens` | bearer + empresa + `orcamento:criar` | 201, 400, 401, 403, 404, 422, 503 | `detail` | — | lib/acervo |
| DELETE | `/orcamentos/{orcamento_id}/itens/{item_id}` | bearer + empresa + `orcamento:criar` | 204, 400, 401, 403, 404, 422, 503 | `detail` | — | lib/acervo |
| PATCH | `/orcamentos/{orcamento_id}/itens/{item_id}` | bearer + empresa + `orcamento:criar` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | lib/acervo |
| POST | `/pedidos/arquivo` | bearer + empresa + `orcamento:criar` | 200, 400, 401, 403, 422, 503 | `detail` | — | lib/servico · lerArquivoDoPedido |
| POST | `/pedidos/transcricao` | bearer + empresa + `orcamento:criar` | 200, 400, 401, 403, 422, 503 | `detail` | — | lib/servico · transcreverAudio |
| POST | `/planejamento/assistente` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 422, 503 | `detail` | — | lib/servico · planejar |
| POST | `/planejamento/semelhantes` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 422, 503 | `detail` | — | lib/servico · planejar |
| GET | `/planos` | público | 200 | — | — | lib/api · listarPlanos |
| GET | `/precos` | bearer + empresa + `preco:ver` | 200, 400, 401, 403, 422, 503 | `detail` | limite, deslocamento | app/precos |
| GET | `/precos/{preco_id}` | bearer + empresa + `preco:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | PainelPreco |
| POST | `/precos/{preco_id}/revisao` | bearer + empresa + `insumo:gerenciar` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | lib/historico |
| GET | `/propostas` | bearer + empresa + `orcamento:ver` | 200, 400, 401, 403, 422, 503 | `detail` | — | PainelComercial |
| GET | `/referencias` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 422, 503 | `detail` | — | app/obras / app/historicos |
| GET | `/referencias/{obra_id}` | bearer + empresa + `obra:ver` | 200, 400, 401, 403, 404, 422, 503 | `detail` | — | lib/servico · detalhes da referência |

## Fronteiras HTTP

- Em produção, o Next.js encaminha `/api-traco/:caminho*` para `API_ORIGIN/:caminho*`. O cliente envia o ID token como bearer e seleciona a empresa com `X-Empresa-Id`. Em desenvolvimento, a URL pública aponta para a API local e o Firebase usa `demo-traco`.
- `detail` é texto em erros de negócio e pode ser uma lista em erros 422 de validação. A lista usa campos como `type`, `loc`, `msg`, `input` e, quando aplicável, `ctx`. O cliente de orçamento lê `loc` e `ctx.max_length`. O 401 inclui `WWW-Authenticate: Bearer`. O DELETE de item retorna 204 com corpo vazio.
- O OpenAPI descreve separadamente números de entrada e decimais de saída. Preserve a escala das strings decimais conforme cada campo, inclusive quantidade e custo unitário em quatro casas e totais monetários em duas. Campos sem medida ou preço preservam `null`. Datas civis usam `YYYY-MM-DD` e instantes usam ISO 8601 com fuso.
- Os dois endpoints de pedidos recebem `multipart/form-data`; o navegador gera o boundary. O fluxo de anexos registra metadados em JSON, envia os bytes por PUT em URL assinada e só então confirma. O download usa uma URL GET assinada e retorna `expira_em_segundos`; o proxy da API não transporta esses bytes.
- `/docs` e `/openapi.json` são expostos pelo legado. `/redoc` também está disponível no legado, sem consumo identificado no frontend ou nas sondas.
- Busca de itens, textos e histórico usa `offset` e sinaliza continuidade com `proximo_offset`. Subrecursos de quantitativos e orçamento e a tabela de preços usam `deslocamento`. A lista de orçamentos e sua busca aceitam só `limite`.
