export type Payload = Record<string, unknown>;
export type Handler = (payload: Payload) => void | Promise<void>;
export type Registro = (mensagem: string) => void;

function texto(valor: unknown) {
  if (valor === undefined || valor === null) return "None";
  return typeof valor === "string" ? valor : JSON.stringify(valor);
}

function objeto(valor: unknown, descricao: string): Payload {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    throw new Error(`${descricao} deve ser um objeto JSON`);
  }
  return valor as Payload;
}

export function criarHandlers(registrar: Registro): Record<string, Handler> {
  return {
    processar_documento: (payload) => {
      registrar(`Documento recebido para extração: ${texto(payload.documento_id)}`);
    },
  };
}

export async function processarMensagem(corpo: string, handlers: Record<string, Handler>) {
  const mensagem = objeto(JSON.parse(corpo), "A mensagem");
  const tipo = mensagem.tipo;
  if (typeof tipo !== "string" || !Object.hasOwn(handlers, tipo)) {
    throw new Error(`Tipo de mensagem desconhecido: ${texto(tipo ?? "")}`);
  }
  const payload = "payload" in mensagem ? objeto(mensagem.payload, "O payload") : {};
  await handlers[tipo](payload);
}
