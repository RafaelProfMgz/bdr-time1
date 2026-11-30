# Serviço de similaridade

Serviço privado que ranqueia obras candidatas contra as chaves de um pedido (scikit-learn). Porte
do núcleo de `semelhanca.py`, do backend Python (removido no corte para o NestJS): padronização numérica, distância para lacunas,
pesos, cobertura, arredondamento, desempate (ordem de entrada) e limite de oito resultados.

Não tem credencial nem cliente de PostgreSQL, Firebase ou S3, não autentica chamadas e não
publica documentação. Só deve ser alcançável pela rede privada, pelo NestJS.

## Contrato

`GET /health` devolve `{"status": "ok", "versao_algoritmo": "..."}`.

`POST /v1/ranquear`:

```json
{
  "chaves": {"tipologia": "Barracão industrial", "area": 4800, "capacidade": null,
             "comprimento": null, "largura": null, "altura": null,
             "fundacao": "Hélice Contínua", "uf": "SP"},
  "candidatos": [{"id": "opaco-1", "tipologia": "Barracão de máquinas", "area": 5000,
                  "capacidade": null, "comprimento": null, "largura": null, "altura": null,
                  "fundacao": null, "uf": "SP"}]
}
```

Resposta (até 8 resultados, do mais para o menos semelhante; empate mantém a ordem de entrada):

```json
{
  "versao_algoritmo": "semelhanca-1",
  "resultados": [
    {"id": "opaco-1", "similaridade": 71,
     "comparados": [{"campo": "Área construída", "diferenca_pct": 4.1666666666666}],
     "ausentes": ["Tipo de fundação"]}
  ]
}
```

- Ausência é `null` (ou campo omitido). Nada é preenchido: campo ausente fica em `ausentes` e
  reduz a nota.
- `candidatos` é o conjunto inteiro: a escala é ajustada nele, então não fatie nem pagine.
- `id` é opaco, único no pedido e devolvido sem alteração.
- Entrada inválida: 422 com lista de erros (`type`, `loc`, `msg`, sem `input`). Também é 422
  a entrada finita cujo cálculo gera número não finito (por exemplo `area` 1e-310 no pedido e 1,0
  no candidato): o serviço nunca devolve `null` no lugar de um valor calculado. Corpo acima do
  limite: 413. Candidatos acima do limite: 422. Sem vaga de cálculo: 503 com `Retry-After`.
- Lista vazia de candidatos devolve `resultados: []` com 200.

## Configuração

| Variável | Padrão | O quê |
| --- | --- | --- |
| `SIMILARIDADE_MAX_CANDIDATOS` | `1000` | Candidatos por chamada (o pré-filtro do legado aceita até mil) |
| `SIMILARIDADE_MAX_CORPO_BYTES` | `1048576` | Tamanho do corpo |
| `SIMILARIDADE_MAX_CONCORRENCIA` | `4` | Cálculos simultâneos por processo |
| `SIMILARIDADE_ESPERA_VAGA_SEGUNDOS` | `2.0` | Espera por uma vaga antes do 503 |

## Comandos

```bash
cd workers/similaridade
uv run pytest                          # testes, inclusive paridade com o algoritmo legado
uv run python -m tests.medir_latencia  # latência de cálculo e serialização
docker build -t traco-similaridade .   # sobe em :8001
```

`tests/legado/semelhanca_legado.py` é cópia congelada do algoritmo do backend Python (removido),
usada como oráculo dos testes de paridade e por `docs/api/fixtures/gerar_casos_ranking.py`.
`test_fonte_legada.py` comparava a cópia com o original e fica ignorado sem ele.
