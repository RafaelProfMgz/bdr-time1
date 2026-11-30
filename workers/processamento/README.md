# Serviço de processamento do pedido

Serviço privado e temporário (fase 5, etapa 5.2 do plano de migração). Porte da leitura de pedido do backend Python (removido no corte para o NestJS): lê o arquivo anexado ao pedido (PDF com pdfplumber, XLSX com
openpyxl, CSV, TXT, MD) e transcreve áudio com `faster-whisper` rodando aqui, em CPU. O áudio nunca
vai a um provedor externo. Só os pesos do modelo são baixados na primeira transcrição.

Não tem credencial nem cliente de PostgreSQL, Firebase ou S3, não guarda o que recebe, não
autentica chamadas e não publica documentação. Só deve ser alcançável pela rede privada, pelo
NestJS (`PROCESSAMENTO_URL`). Quando o runtime definitivo da transcrição for escolhido, o serviço
sai.

## Contrato

`GET /health` devolve `{"status": "ok"}`.

`POST /v1/texto` (multipart, campo `arquivo`) e `POST /v1/transcricao` (multipart, campo `audio`)
devolvem `{"texto": "..."}`.

- Formatos, limites (10 MB o arquivo, 25 MB o áudio, 20.000 caracteres, 500 linhas por planilha,
  50 páginas de PDF), codificação (UTF-8 com BOM, depois cp1252) e mensagens são os do legado.
- Entrada recusada: 422 com `{"detail": "<mensagem em português>"}`, igual ao legado.
- Campo ausente: 422 com lista de erros (`type`, `loc`, `msg`, sem `input`).
- Corpo acima do limite: 413. Sem vaga de transcrição: 503 com `Retry-After`.

`POST /v1/documento` (multipart, campo `arquivo`) devolve as partes do arquivo com a origem de cada
trecho. Mesmos formatos, limites e mensagens de erro do `/v1/texto`, que não mudou, exceto as páginas
do PDF: 500 aqui (como o legado) e 50 no `/v1/texto`. Porte da
extração do legado (`extrair_textos.py`): texto por página do PDF com pypdfium2, tabelas
de itens com pdfplumber, blocos de 4.000 caracteres em TXT e MD, aba e linha em XLSX e CSV.

```json
{
  "metodo": "pdf",
  "paginas": 4,
  "metadados": {"title": "...", "author": "..."},
  "partes": [
    {"parte": 1, "pagina": 1, "aba": null, "linha": null, "texto": "..."}
  ],
  "tabelas": [
    {
      "pagina": 2,
      "indice": 1,
      "rotulo": "pág 2 · tabela 1",
      "linhas": [{"linha": 1, "celulas": ["Descrição", "Unid.", null]}]
    }
  ],
  "truncado": false
}
```

- `metodo`: extensão sem ponto (`pdf`, `xlsx`, `csv`, `txt`, `md`).
- `paginas`: total de páginas do PDF (pode passar de 500); `null` nos demais formatos.
- `metadados`: metadados do PDF com chaves em minúsculas, valores de até 300 caracteres e sem os
  vazios; `{}` nos demais.
- `partes`: `parte` é a ordem (1, 2, ...). PDF: `pagina` (1-based) e só as páginas com texto.
  XLSX e CSV: uma parte por linha com conteúdo, com `aba` (no CSV, o nome do arquivo sem extensão)
  e `linha` (número da linha na aba, as vazias contam). TXT e MD: blocos sem `pagina`, `aba` ou
  `linha`. O que não se aplica ao formato é `null`.
- `tabelas`: só PDF. Páginas com cabeçalho de itens (descrição e unidade ou quantidade), em PDF de
  até 30 páginas, como no legado. `linha` é a posição na tabela (as vazias contam, não saem);
  `celulas` é o texto da célula sem espaços nas pontas, `null` se vazia. Números ficam como texto.
- `truncado`: `true` se algo ficou de fora por limite (mais de 500 páginas, mais de 500 linhas com
  conteúdo por aba, ou mais de 20.000 caracteres somando as partes).
- Arquivo sem texto (PDF digitalizado, TXT vazio): 200 com `partes` vazio. Quem importa decide.
  PDF ilegível: 422 como no `/v1/texto`.

## Configuração

| Variável | Padrão | O quê |
| --- | --- | --- |
| `PROCESSAMENTO_WHISPER_MODEL` | `base` | Modelo: `tiny`, `base`, `small`, `medium` (era `WHISPER_MODEL` no legado) |
| `PROCESSAMENTO_WHISPER_DIR` | vazio | Pasta dos pesos; vazio usa o cache do Hugging Face (era `WHISPER_DIR`) |
| `PROCESSAMENTO_MAX_CORPO_BYTES` | `27262976` | Tamanho do corpo (25 MB de áudio mais o envelope multipart) |
| `PROCESSAMENTO_MAX_TRANSCRICOES` | `2` | Transcrições simultâneas por processo |
| `PROCESSAMENTO_ESPERA_VAGA_SEGUNDOS` | `2.0` | Espera por uma vaga antes do 503 |

A imagem define `HF_HOME=/var/cache/whisper/huggingface`, gravável pelo usuário sem root. Monte um
volume ali para não baixar os pesos a cada subida.

## Comandos

```bash
cd workers/processamento
uv run ruff check
uv run pytest                          # inclui paridade com o código legado
docker build -t traco-processamento .  # sobe em :8002
```

`tests/legado/pedido_legado.py` é cópia congelada de `pedido.py`, e
`tests/legado/extracao_legada.py` das definições de `extrair_textos.py` e `importar_obra.py` que o
`/v1/documento` porta, todos do backend Python removido. Servem de oráculo. Os testes
`test_fonte_legada.py` comparavam as cópias com os originais e ficam ignorados sem eles. Os testes
geram PDF, XLSX, CSV e TXT fictícios e não baixam o modelo Whisper (o modelo é substituído por um
dublê).
