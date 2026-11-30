export type Payload = Record<string, unknown>;
export type Handler = (payload: Payload) => void | Promise<void>;
export type Registro = (mensagem: string) => void;

function texto(valor: unknown) {
  if (valor === undefined || valor === null) return "None";
  return typeof valor === "string" ? valor : JSON.stringify(valor);
}

export class ErroMensagem extends Error {
  constructor(readonly codigo: "mensagem_invalida" | "tipo_desconhecido") {
    super(codigo);
    this.name = "ErroMensagem";
  }
}

function objeto(valor: unknown): Payload {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    throw new ErroMensagem("mensagem_invalida");
  }
  return valor as Payload;
}

function lerJson(corpo: string): unknown {
  try {
    return JSON.parse(corpo);
  } catch {
    throw new ErroMensagem("mensagem_invalida");
  }
}

export function criarHandlers(registrar: Registro): Record<string, Handler> {
  return {
    processar_documento: (payload) => {
      registrar(`Documento recebido para extração: ${texto(payload.documento_id)}`);
    },
  };
}

export async function processarMensagem(corpo: string, handlers: Record<string, Handler>) {
  const mensagem = objeto(lerJson(corpo));
  const tipo = mensagem.tipo;
  if (typeof tipo !== "string" || !Object.hasOwn(handlers, tipo)) {
    throw new ErroMensagem("tipo_desconhecido");
  }
  const payload = "payload" in mensagem ? objeto(mensagem.payload) : {};
  await handlers[tipo](payload);
}
