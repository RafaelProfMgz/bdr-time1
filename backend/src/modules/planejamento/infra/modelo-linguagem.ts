import { BedrockRuntimeClient, ConverseCommand, type ConverseCommandInput } from "@aws-sdk/client-bedrock-runtime";
import type { Config } from "../../../infra/config/config";
import { logger } from "../../../infra/logging/log";
import type { ConversaOpcoes, ModeloLinguagem } from "../application/portas";
import type { Ferramenta, Mensagem } from "../domain/assistente";
import { IaErro } from "../domain/planejamento";

export const TEMPERATURA = 0.2;
export const TEMPO_MAXIMO_MS = 60_000;
export const TENTATIVAS = 2;

export type ConfigBedrock = Pick<Config,
  "bedrockModelo" | "bedrockRegion" | "bedrockAccessKeyId" | "bedrockSecretAccessKey" | "bedrockApiKey">;

/** Parte do cliente do SDK que o adaptador usa; os testes entregam um cliente falso. */
export interface ClienteConverse {
  send(comando: ConverseCommand, opcoes: { abortSignal: AbortSignal }): Promise<{
    output?: { message?: unknown };
    stopReason?: string;
    usage?: { inputTokens?: number; outputTokens?: number };
  }>;
}

/** Corpo da chamada `Converse` do Bedrock, igual ao do backend legado. */
export function pedidoConverse(
  modelo: string, sistema: string, mensagens: Mensagem[], ferramentas: Ferramenta[] | undefined, opcoes: ConversaOpcoes,
) {
  const pedido: Record<string, unknown> = {
    modelId: modelo,
    system: [{ text: sistema }],
    messages: mensagens,
    inferenceConfig: { maxTokens: opcoes.maxTokens, temperature: TEMPERATURA },
  };
  if (ferramentas?.length) {
    pedido.toolConfig = {
      tools: ferramentas.map((toolSpec) => ({ toolSpec })),
      ...(opcoes.forcar ? { toolChoice: { tool: { name: opcoes.forcar } } } : {}),
    };
  }
  return pedido;
}

/** Credencial IAM própria do Bedrock tem precedência; sem ela, a Bedrock API key (bearer). As chaves do S3 nunca entram. */
export function credencialBedrock(config: ConfigBedrock): "iam" | "token" | undefined {
  if (config.bedrockAccessKeyId && config.bedrockSecretAccessKey) return "iam";
  return config.bedrockApiKey ? "token" : undefined;
}

/** Cliente do SDK com a credencial escolhida; nada é lido do ambiente da AWS, e o bearer do ambiente não passa na frente do SigV4. */
export function criarClienteBedrock(config: ConfigBedrock): ClienteConverse | undefined {
  const credencial = credencialBedrock(config);
  if (!credencial) return undefined;
  const comum = { region: config.bedrockRegion, maxAttempts: TENTATIVAS };
  if (credencial === "iam") {
    return new BedrockRuntimeClient({
      ...comum,
      credentials: {
        accessKeyId: (config.bedrockAccessKeyId as NonNullable<typeof config.bedrockAccessKeyId>).revelar(),
        secretAccessKey: (config.bedrockSecretAccessKey as NonNullable<typeof config.bedrockSecretAccessKey>).revelar(),
      },
      authSchemePreference: ["aws.auth#sigv4"],
    }) as unknown as ClienteConverse;
  }
  return new BedrockRuntimeClient({
    ...comum,
    token: { token: (config.bedrockApiKey as NonNullable<typeof config.bedrockApiKey>).revelar() },
    authSchemePreference: ["smithy.api#httpBearerAuth"],
  }) as unknown as ClienteConverse;
}

const ehMensagem = (valor: unknown): valor is Mensagem => typeof valor === "object" && valor !== null
  && typeof (valor as Mensagem).role === "string" && Array.isArray((valor as Mensagem).content);

/** Modelo no Amazon Bedrock (API Converse). Sem credencial ou com falha do SDK a chamada lança `IaErro`; o conteúdo das mensagens não é logado. */
export class ModeloBedrock implements ModeloLinguagem {
  private readonly cliente: ClienteConverse | undefined;

  constructor(
    private readonly config: ConfigBedrock,
    cliente: ClienteConverse | undefined = criarClienteBedrock(config),
  ) {
    this.cliente = cliente;
  }

  async conversar(sistema: string, mensagens: Mensagem[], ferramentas: Ferramenta[] | undefined, opcoes: ConversaOpcoes) {
    if (!this.cliente) {
      logger.warn({ message: "Bedrock indisponível", motivo: "falta credencial" }, "ModeloLinguagem");
      throw new IaErro("Assistente desligado: falta credencial do Bedrock");
    }
    const pedido = pedidoConverse(this.config.bedrockModelo, sistema, mensagens, ferramentas, opcoes);
    const inicio = performance.now();
    let resposta;
    try {
      resposta = await this.cliente.send(new ConverseCommand(pedido as unknown as ConverseCommandInput), {
        abortSignal: AbortSignal.timeout(TEMPO_MAXIMO_MS),
      });
    } catch (erro) {
      logger.warn({ message: "Bedrock falhou", erro: erro instanceof Error ? erro.name : "desconhecido" }, "ModeloLinguagem");
      throw new IaErro("Bedrock indisponível");
    }
    const mensagem = resposta.output?.message;
    if (!ehMensagem(mensagem)) {
      logger.warn({ message: "Bedrock falhou", erro: "resposta sem mensagem" }, "ModeloLinguagem");
      throw new IaErro("Bedrock indisponível");
    }
    logger.log({
      message: "Bedrock ok",
      modelo: this.config.bedrockModelo,
      tokens_entrada: resposta.usage?.inputTokens,
      tokens_saida: resposta.usage?.outputTokens,
      ms: Math.round(performance.now() - inicio),
    }, "ModeloLinguagem");
    return { mensagem, parada: resposta.stopReason };
  }
}
