import { logger } from "../../../infra/logging/log";
import type { ConversaOpcoes, ModeloLinguagem } from "../application/portas";
import type { Ferramenta, Mensagem } from "../domain/assistente";
import { IaErro } from "../domain/planejamento";
import type { ConfigBedrock } from "./config-planejamento";

export const TEMPERATURA = 0.2;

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
  if (config.chaveId && config.segredo) return "iam";
  return config.token ? "token" : undefined;
}

/**
 * Modelo enquanto `@aws-sdk/client-bedrock-runtime` não estiver nas dependências: toda chamada lança `IaErro`,
 * e a rota responde 503 explícito em vez de inventar uma resposta.
 */
export class ModeloSemCliente implements ModeloLinguagem {
  constructor(private readonly config: ConfigBedrock) {}

  async conversar(): Promise<never> {
    const motivo = credencialBedrock(this.config)
      ? "cliente do Bedrock ausente nas dependências"
      : "Assistente desligado: falta credencial do Bedrock";
    logger.warn({ message: "Bedrock indisponível", motivo }, "ModeloLinguagem");
    throw new IaErro(motivo);
  }
}
