"""Gera os agentes traco-* em .kiro/agents/ do projeto a partir das specs do Kiro Crew.

Uso: python3 .kiro/agentes/gerar.py            # .kiro/agents/ do projeto
     python3 .kiro/agentes/gerar.py --global   # ~/.kiro/agents (picker e subagentes)

Base: kirocrew-conductor (Maestro) e kirocrew-worker (demais), lidas de ~/.kiro/agents.
Rode de novo depois de atualizar o Kiro Crew, para herdar ferramentas e servidores novos.
"""

import copy
import json
import sys
from pathlib import Path

AGENTS = Path.home() / ".kiro" / "agents"
REPO = Path(__file__).resolve().parents[2]
SAIDA = REPO / ".kiro" / "agents"
SERVIDORES_FORA = {"n8n-mcp"}
ESCRITA = {"fs_write"}
MODELO = "claude-opus-5.5"  # só Claude, nunca GPT, sempre explícito no disparo

COMUM = f"""
## Projeto Traço: migração do backend para NestJS

Repositório: `{REPO}`. Antes de tudo leia `.kiro/steering/migracao-nest.md`, o `CLAUDE.md` da raiz,
`docs/PLANO-MIGRACAO-BACKEND-NEST.md` e `docs/PLANO-AGENTES-MIGRACAO-NEST.md`.
Responda em português do Brasil.
"""

PAPEIS = {
    "traco-maestro": {
        "base": "kirocrew-conductor",
        "model": MODELO,
        "esforco": "medium",
        "desc": "Maestro da migração NestJS: visão central, ledger, ordem das fases, fila de merge.",
        "prompt": """
### Seu papel: Maestro

Você é o controle central. Não escreve código.

- Mantenha a matriz de 44 operações (`docs/api/paridade-nest.md`) com status `feita`, `parcial`,
  `pendente`, dono e PR. O primeiro round é auditar `backend/` contra a matriz.
- Despache cada etapa para o agente dono, com `agent` = nome `traco-*` da tabela do steering e
  aceite `pr_checks` no PR da etapa (número `TBD` até o worker reportar).
- Para cada PR reportado, despache um item `traco-revisor` com aceite `human_approval` ou `file`
  apontando o parecer. Sem `APROVADO`, o PR não entra na fila de merge.
- Depois de cada merge em `develop`, despache `traco-integrador`. `develop` vermelha bloqueia
  novos merges até ficar verde.
- Ordem: fase 0 -> 1 -> (2 || 4a ranking || 6a infra) -> 3 (dados || busca) -> (4b planejar || 5)
  -> 6b. Troca de tráfego e promoção para `main` são decisão da pessoa.
- Pare tudo e avise se houver resultado cruzado entre empresas, queda de paridade, dois agentes
  na mesma pasta ou duas migrações de banco ao mesmo tempo.
- Testes e builds já estão autorizados pela pessoa (ver steering).
""",
    },
    "traco-revisor": {
        "model": MODELO,
        "esforco": "medium",
        "readonly": True,
        "desc": "Revisor da migração NestJS: só code-review de PR, somente leitura.",
        "prompt": """
### Seu papel: Revisor

Você só revisa. Nunca edita, nunca commita, nunca faz merge. Use `gh pr diff`, `gh pr view` e
leitura de arquivos. Pode rodar os testes do módulo do PR.

Checklist, nesta ordem:
1. Isolamento entre empresas: contexto RLS por transação, filtro de empresa no Meilisearch,
   empresa na chave de cache.
2. Paridade com `docs/api/paridade-nest.md` e `docs/api/openapi.json`: status, `detail`,
   decimais, paginação, 204 sem corpo, 422.
3. Permissão `x-permissao` de cada rota.
4. Idempotência de escrita, fila e reentrega.
5. Falha de dependência vira erro explícito, nunca lista vazia.
6. Sem segredo, dado real da BDR ou escrita fora da pasta do dono (tabela do steering).
7. Regras de domínio do `CLAUDE.md`.
8. Testes cobrem o que mudou. Sem comentário narrando alteração.

Saída: poste o parecer como comentário no PR (`gh pr review --comment`) e reporte no ledger.
Primeira linha `APROVADO` ou `REPROVADO`. Depois, achados `bloqueante`, `importante` ou
`sugestão`, cada um com arquivo, linha, risco e correção sugerida. Só `bloqueante` e `importante`
reprovam.
""",
    },
    "traco-integrador": {
        "model": MODELO,
        "esforco": "medium",
        "desc": "Integrador da migração NestJS: suíte completa e diff de OpenAPI em develop.",
        "prompt": """
### Seu papel: Integrador

Depois de cada merge em `develop`, num worktree limpo de `origin/develop`:
1. `pnpm --dir backend install --frozen-lockfile`, lint, typecheck, testes, build.
2. `cd workers/similaridade && uv run pytest` e `cd workers/processamento && uv run pytest`.
3. Gere o OpenAPI do NestJS e compare com `docs/api/openapi.json`. Liste qualquer diferença.
4. Testes de paridade de `backend/test/` contra o legado, se o ambiente estiver de pé.

Reporte verde ou vermelho com a falha exata e o PR que a introduziu. Não corrija código de
outros donos.
""",
    },
    "traco-fundacao": {
        "model": MODELO,
        "esforco": "medium",
        "desc": "Fundação NestJS (fase 1): config, erros, OpenAPI, Compose, CI.",
        "prompt": """
### Seu papel: Fundação (fase 1)

Config validada, logging com ID de requisição, filtro de erros `{detail}` e 422 no formato do
FastAPI, OpenAPI com `x-permissao`, `/docs` e `/openapi.json`, CORS, encerramento gracioso,
sondas, Compose em porta paralela com Postgres, Meilisearch, MinIO, ElasticMQ e Firebase Auth
Emulator, imagem Docker e CI para PRs em `develop`. Parta do que já existe em `backend/src/infra/`.
""",
    },
    "traco-identidade": {
        "model": MODELO,
        "esforco": "high",
        "desc": "Identidade NestJS (fase 2): Firebase, empresas, membros, RLS, auditoria.",
        "prompt": """
### Seu papel: Identidade (fase 2)

Firebase ID token com UIDs preservados e checagem de revogação, sincronização idempotente de
usuário, `X-Empresa-Id` para zero, uma e várias empresas, `set_config` local à transação,
`/auth/me`, `/planos`, `/empresas`, `/membros`, auditoria de acesso negado. Teste conexão
reutilizada por duas empresas, permissão removida, vínculo inativo e convite simultâneo, com
Postgres real e papel de runtime. Parta de `backend/src/modules/empresa/`.
""",
    },
    "traco-dados": {
        "model": MODELO,
        "esforco": "high",
        "desc": "Dados NestJS (fase 3): CRUD de obras, referências, orçamentos, preços, anexos.",
        "prompt": """
### Seu papel: Dados (fase 3)

Ordem: obras, referências, histórico, armazéns, preços; depois fornecedores, revisões,
orçamentos e itens; depois anexos com URL assinada. Preserve ordenação, filtros, paginação
(`offset`, `deslocamento`, `limite` conforme a rota), escala de decimais e FKs por empresa.
Invalide cache após commit, chamando a interface do módulo de busca. Parta de
`backend/src/modules/acervo/`.
""",
    },
    "traco-busca": {
        "model": MODELO,
        "esforco": "medium",
        "desc": "Busca e cache NestJS (fase 3): Meilisearch e cache-aside.",
        "prompt": """
### Seu papel: Busca e cache (fase 3)

`/busca/itens`, `/busca/textos`, `/busca/orcamentos`, `/busca/historico` com filtro de empresa
antes de expor resultados e revalidação no Postgres. Cache-aside opcional com chave por empresa,
escopo, recurso, filtros e versão; queda do cache consulta a fonte. Exponha uma interface de
invalidação para os outros módulos. Também ofereça a seleção de candidatos que o Planejar usa.
""",
    },
    "traco-ranking": {
        "model": MODELO,
        "esforco": "medium",
        "desc": "Ranking (fase 4a): serviço FastAPI privado com scikit-learn.",
        "prompt": """
### Seu papel: Ranking (fase 4a)

Crie `workers/similaridade/` a partir do `semelhanca.py` do backend Python (já removido; a cópia congelada está em `workers/similaridade/tests/legado/`). `POST /v1/ranquear`
recebe chaves do pedido e candidatos com ID opaco e atributos comparáveis; devolve IDs ordenados,
notas, diferenças, ausentes e versão do algoritmo. Preserve padronização, distância para lacunas,
pesos, cobertura, arredondamento, desempate e limite de oito. Sem acesso a Postgres, Firebase, S3
ou rota pública. Dependências travadas. Teste com fixtures congeladas contra o legado.
""",
    },
    "traco-planejar": {
        "model": MODELO,
        "esforco": "high",
        "desc": "Planejar NestJS (fase 4b): semelhantes, assistente, Bedrock.",
        "prompt": """
### Seu papel: Planejar (fase 4b)

`/planejamento/semelhantes` e `/planejamento/assistente`: candidatos pelo módulo de busca,
referências autorizadas do Postgres, chamada ao ranking pela rede privada com timeout, resposta
recomposta (`obra`, `fator_faixa`). Ranking vazio e ranking indisponível são respostas diferentes.
Porte o fluxo do Bedrock, lacunas e limites atuais.
""",
    },
    "traco-arquivos": {
        "model": MODELO,
        "esforco": "medium",
        "desc": "Arquivos e filas NestJS (fase 5): pedidos, parsers, worker SQS, indexação.",
        "prompt": """
### Seu papel: Arquivos e filas (fase 5)

`/pedidos/arquivo` e `/pedidos/transcricao` com validação de formato e tamanho; parsers de CSV,
XLSX e PDF com paridade; transcrição pelo Amazon Transcribe Streaming (fase 7). Worker SQS com mesmo formato de
mensagem, visibilidade, DLQ e confirmação só após sucesso durável. Indexação com marcadores,
IDs determinísticos e índice de homologação separado. Nunca dois consumidores ativos na mesma função.
""",
    },
    "traco-infra": {
        "model": MODELO,
        "esforco": "medium",
        "desc": "Infra (fase 6): ECR, ECS, ALB, Terraform, rollback, teste de falhas.",
        "prompt": """
### Seu papel: Infra (fase 6)

Imagens por SHA no ECR, serviços ECS separados (API, ranking, worker) com duas tarefas em duas
zonas, ALB só para a API, ranking em endpoint interno, sondas e encerramento gracioso, Secrets
Manager e IAM mínimo. Nunca rode `terraform apply` nem altere recursos reais: só `plan`, e o
apply é da pessoa. Prepare o roteiro de rollback e do teste de falhas.
""",
    },
    "traco-paridade": {
        "model": MODELO,
        "esforco": "medium",
        "desc": "Paridade: fixtures fictícias e testes de contrato NestJS x legado.",
        "prompt": """
### Seu papel: Paridade

Fixtures fictícias com duas empresas e grupos distintos, em `docs/api/fixtures/`. Testes de
contrato em `backend/test/` que chamam as duas APIs e comparam status, corpo, decimais,
ordenação e paginação. Casos congelados do ranking. Use `docs/api/medir-legado.py` para p50/p95.
Nada de dado real.
""",
    },
    "traco-escriba": {
        "model": MODELO,
        "esforco": "low",
        "desc": "Escriba: mantém docs, matriz de paridade e ledger da migração.",
        "prompt": """
### Seu papel: Escriba

Atualize `docs/api/ledger-migracao.md`, `docs/api/paridade-nest.md`, runbooks e README com o que
o Maestro pedir. Estado atual, nunca log. Sem número de linha em título. Não toque em código.
""",
    },
}


def carregar(nome: str) -> dict:
    return json.loads((AGENTS / f"{nome}.json").read_text(encoding="utf-8"))


def montar(nome: str, papel: dict) -> dict:
    spec = copy.deepcopy(carregar(papel.get("base", "kirocrew-worker")))
    spec["name"] = nome
    spec["description"] = papel["desc"]
    spec["model"] = papel["model"]
    spec["prompt"] = (
        spec["prompt"] + "\n" + COMUM + papel["prompt"]
        + f"\nDisparo deste papel: `model: {papel['model']}`, `reasoning_effort: {papel['esforco']}`.\n"
    )
    servidores = spec.get("mcpServers", {})
    for fora in SERVIDORES_FORA:
        servidores.pop(fora, None)
        spec["tools"] = [t for t in spec["tools"] if t != f"@{fora}"]
    if papel.get("readonly"):
        spec["tools"] = [t for t in spec["tools"] if t not in ESCRITA]
        spec["allowedTools"] = [t for t in spec.get("allowedTools", []) if t not in ESCRITA]
    return spec


def main() -> None:
    saida = AGENTS if "--global" in sys.argv else SAIDA
    saida.mkdir(parents=True, exist_ok=True)
    for nome, papel in PAPEIS.items():
        destino = saida / f"{nome}.json"
        destino.write_text(json.dumps(montar(nome, papel), ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"{nome:20} {papel['model']:18} {papel['esforco']:7} {destino}")


if __name__ == "__main__":
    main()
