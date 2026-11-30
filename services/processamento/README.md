# Serviço de processamento do pedido

Serviço privado e temporário (fase 5, etapa 5.2 do plano de migração). Porte de
`backend/app/services/pedido.py`: lê o arquivo anexado ao pedido (PDF com pdfplumber, XLSX com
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
cd services/processamento
uv run ruff check
uv run pytest                          # inclui paridade com o código legado
docker build -t traco-processamento .  # sobe em :8002
```

`tests/legado/pedido_legado.py` é cópia congelada de `backend/app/services/pedido.py`, usada como
oráculo. Enquanto o arquivo original existir, um teste exige que as duas sejam idênticas. Os testes
geram PDF, XLSX, CSV e TXT fictícios e não baixam o modelo Whisper (o modelo é substituído por um
dublê).
