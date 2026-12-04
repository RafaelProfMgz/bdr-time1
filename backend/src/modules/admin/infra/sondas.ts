import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { GetQueueAttributesCommand, SQSClient } from "@aws-sdk/client-sqs";
import type { Componente, EstadoDaFila, SondaDeSaude } from "../application/portas";

export interface ConfigDasSondas {
  timeoutMs: number;
  meiliUrl?: string;
  similaridadeUrl?: string;
  processamentoUrl?: string;
  bucket: string;
  filaUrl?: string;
  dlqUrl?: string;
}

type Sonda = { chave: string; nome: string; executar?: (sinal: AbortSignal) => Promise<unknown> };

const inteiro = (valor: string | undefined) => (valor === undefined ? null : Number.parseInt(valor, 10));

/** Sondas rápidas, todas em paralelo e com tempo limite. Nenhuma devolve texto cru do erro. */
export class SondasDeSaude implements SondaDeSaude {
  constructor(
    private readonly config: ConfigDasSondas,
    private readonly banco: { assertReady(): Promise<void> },
    private readonly s3: S3Client,
    private readonly sqs: SQSClient,
  ) {}

  private http(base: string | undefined, caminho: string) {
    if (!base) return undefined;
    return async (sinal: AbortSignal) => {
      const resposta = await fetch(new URL(caminho, base), { signal: sinal });
      await resposta.body?.cancel();
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    };
  }

  async componentes(): Promise<Componente[]> {
    const { config } = this;
    const sondas: Sonda[] = [
      { chave: "banco", nome: "Banco de dados", executar: () => this.banco.assertReady() },
      { chave: "busca", nome: "Busca (Meilisearch)", executar: this.http(config.meiliUrl, "/health") },
      { chave: "similaridade", nome: "Similaridade", executar: this.http(config.similaridadeUrl, "health") },
      { chave: "processamento", nome: "Processamento de documentos", executar: this.http(config.processamentoUrl, "health") },
      { chave: "armazenamento", nome: "Armazenamento (S3)",
        executar: (sinal) => this.s3.send(new HeadBucketCommand({ Bucket: config.bucket }), { abortSignal: sinal }) },
      { chave: "fila", nome: "Fila de extração (SQS)", executar: config.filaUrl
        ? (sinal) => this.sqs.send(new GetQueueAttributesCommand({ QueueUrl: config.filaUrl, AttributeNames: ["QueueArn"] }),
          { abortSignal: sinal })
        : undefined },
    ];
    return Promise.all(sondas.map(async ({ chave, nome, executar }): Promise<Componente> => {
      if (!executar) return { chave, nome, status: "nao_configurado", latencia_ms: null, detalhe: "Não configurado neste ambiente." };
      const inicio = performance.now();
      try {
        await executar(AbortSignal.timeout(config.timeoutMs));
        return { chave, nome, status: "ok", latencia_ms: Math.round(performance.now() - inicio), detalhe: null };
      } catch (erro) {
        const tempoEsgotado = erro instanceof Error && /Abort|Timeout/i.test(erro.name);
        return {
          chave, nome, status: "falha", latencia_ms: null,
          detalhe: tempoEsgotado ? `Sem resposta em ${config.timeoutMs} ms.` : "Não respondeu como esperado.",
        };
      }
    }));
  }

  async fila(): Promise<EstadoDaFila | null> {
    const { filaUrl, dlqUrl, timeoutMs } = this.config;
    if (!filaUrl) return null;
    const ler = (url: string, nomes: ("ApproximateNumberOfMessages" | "ApproximateNumberOfMessagesNotVisible"
      | "ApproximateNumberOfMessagesDelayed")[]) =>
      this.sqs.send(new GetQueueAttributesCommand({ QueueUrl: url, AttributeNames: nomes }),
        { abortSignal: AbortSignal.timeout(timeoutMs) }).then((r) => r.Attributes ?? {});
    const [fila, dlq] = await Promise.all([
      ler(filaUrl, ["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible", "ApproximateNumberOfMessagesDelayed"]),
      dlqUrl ? ler(dlqUrl, ["ApproximateNumberOfMessages"]).catch(() => null) : Promise.resolve(null),
    ]);
    return {
      pendentes: inteiro(fila.ApproximateNumberOfMessages),
      em_processamento: inteiro(fila.ApproximateNumberOfMessagesNotVisible),
      atrasadas: inteiro(fila.ApproximateNumberOfMessagesDelayed),
      falhas_dlq: dlq ? inteiro(dlq.ApproximateNumberOfMessages) : null,
    };
  }
}
