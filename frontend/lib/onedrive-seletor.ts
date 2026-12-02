import type { IPublicClientApplication } from "@azure/msal-browser";
import { appInstalado } from "@/lib/instalacao";
import type { ReferenciaOneDrive } from "@/lib/onedrive";

/**
 * Login Microsoft (MSAL) só para ler arquivos do OneDrive e o File Picker v8 embutido num iframe.
 * Os tokens ficam no cache do MSAL em sessionStorage; nunca vão para a API do Traço.
 * Protocolo: https://learn.microsoft.com/onedrive/developer/controls/file-pickers/
 */

const ESCOPOS_GRAPH = ["Files.Read.All"];
/** Página que devolve ao app a resposta do login (popup, iframe silencioso e redirecionamento). */
export const CAMINHO_RETORNO = "/microsoft-retorno";

let cliente: Promise<IPublicClientApplication> | null = null;
let redirecionamentoConcluido: Promise<void> | null = null;

function obterCliente(): Promise<IPublicClientApplication> {
  cliente ??= import("@azure/msal-browser").then(({ createStandardPublicClientApplication }) =>
    createStandardPublicClientApplication({
      auth: {
        clientId: process.env.NEXT_PUBLIC_MICROSOFT_CLIENT_ID ?? "",
        authority: "https://login.microsoftonline.com/organizations",
        redirectUri: `${window.location.origin}${CAMINHO_RETORNO}`,
      },
      cache: { cacheLocation: "sessionStorage" },
    }),
  );
  return cliente;
}

/** Na volta do login por redirecionamento (app instalado), guarda a conta. Seguro chamar várias vezes. */
export function concluirRedirecionamentoMicrosoft(): Promise<void> {
  redirecionamentoConcluido ??= obterCliente().then(async (msal) => {
    const resultado = await msal.handleRedirectPromise();
    if (resultado?.account) msal.setActiveAccount(resultado.account);
  });
  return redirecionamentoConcluido;
}

/**
 * Token para `escopos`: silencioso se der; senão popup numa aba, redirecionamento no app instalado.
 * `null` quando a página saiu para a Microsoft (o resultado volta por `concluirRedirecionamentoMicrosoft`).
 */
async function obterToken(escopos: string[]): Promise<string | null> {
  await concluirRedirecionamentoMicrosoft();
  const msal = await obterCliente();
  const { InteractionRequiredAuthError } = await import("@azure/msal-browser");
  const conta = msal.getActiveAccount() ?? msal.getAllAccounts()[0] ?? null;
  if (conta) {
    try {
      return (await msal.acquireTokenSilent({ scopes: escopos, account: conta })).accessToken;
    } catch (erro) {
      if (!(erro instanceof InteractionRequiredAuthError)) throw erro;
    }
  }
  if (appInstalado()) {
    await msal.acquireTokenRedirect({ scopes: escopos, redirectStartPage: window.location.href });
    return null;
  }
  const resultado = await msal.acquireTokenPopup({ scopes: escopos, ...(conta ? { account: conta } : {}) });
  msal.setActiveAccount(resultado.account);
  return resultado.accessToken;
}

/** Token da Graph com `Files.Read.All`; `null` se a página saiu para o login por redirecionamento. */
export function tokenGraph(): Promise<string | null> {
  return obterToken(ESCOPOS_GRAPH);
}

/** Origem do OneDrive da pessoa (ex.: https://empresa-my.sharepoint.com), pelo `webUrl` do drive. */
async function origemDoOneDrive(token: string): Promise<string> {
  const resposta = await fetch("https://graph.microsoft.com/v1.0/me/drive?$select=webUrl", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resposta.ok) throw new Error("Não foi possível abrir o OneDrive desta conta.");
  const { webUrl } = (await resposta.json()) as { webUrl: string };
  return new URL(webUrl).origin;
}

type Comando = { command: string; resource?: string; items?: { id: string; parentReference?: { driveId?: string } }[] };

/**
 * Carrega o seletor no iframe e conversa com ele pela MessagePort. `escolhidos` resolve com as
 * referências escolhidas, ou `[]` quando a pessoa fecha o seletor.
 */
export function abrirSeletor(
  iframe: HTMLIFrameElement,
  tokenDaGraph: string,
  opcoes: { multiplo: boolean; aceitos?: string },
): { escolhidos: Promise<ReferenciaOneDrive[]>; fechar: () => void } {
  const channelId = crypto.randomUUID();
  let porta: MessagePort | null = null;
  let encerrar: (refs: ReferenciaOneDrive[]) => void = () => {};
  let falhar: (erro: unknown) => void = () => {};

  const aoReceberDaJanela = (evento: MessageEvent) => {
    if (evento.source !== iframe.contentWindow) return;
    const dados = evento.data as { type?: string; channelId?: string };
    if (dados?.type !== "initialize" || dados.channelId !== channelId || !evento.ports[0]) return;
    porta = evento.ports[0];
    porta.addEventListener("message", (mensagem) => void aoReceberDaPorta(mensagem));
    porta.start();
    porta.postMessage({ type: "activate" });
  };

  async function aoReceberDaPorta(mensagem: MessageEvent) {
    const envelope = mensagem.data as { type?: string; id?: string; data?: Comando };
    if (envelope?.type !== "command" || !envelope.data || !porta) return;
    const { id, data: comando } = envelope;
    porta.postMessage({ type: "acknowledge", id });
    switch (comando.command) {
      case "authenticate":
        try {
          const token = comando.resource ? await obterToken([`${comando.resource.replace(/\/$/, "")}/.default`]) : null;
          if (!token) throw new Error("sem token");
          porta.postMessage({ type: "result", id, data: { result: "token", token } });
        } catch (erro) {
          porta.postMessage({ type: "result", id, data: { result: "error", error: { code: "unableToObtainToken", message: "sem token" } } });
          falhar(erro);
        }
        return;
      case "pick": {
        const refs = (comando.items ?? []).flatMap((item) =>
          item.parentReference?.driveId ? [{ id: item.id, driveId: item.parentReference.driveId }] : []);
        porta.postMessage({ type: "result", id, data: { result: "success" } });
        encerrar(refs);
        return;
      }
      case "close":
        encerrar([]);
        return;
      default:
        porta.postMessage({ type: "result", id, data: { result: "error", error: { code: "unsupportedCommand", message: comando.command } } });
    }
  }

  const escolhidos = new Promise<ReferenciaOneDrive[]>((resolver, rejeitar) => {
    encerrar = resolver;
    falhar = rejeitar;
  }).finally(() => {
    window.removeEventListener("message", aoReceberDaJanela);
    porta?.close();
  });
  window.addEventListener("message", aoReceberDaJanela);

  void (async () => {
    const origem = await origemDoOneDrive(tokenDaGraph);
    const tokenSharePoint = await obterToken([`${origem}/.default`]);
    if (!tokenSharePoint) return; // saiu para o login; o seletor reabre quando a pessoa voltar
    const filtros = opcoes.aceitos?.split(",").map((a) => a.trim()).filter(Boolean);
    const configuracao = {
      sdk: "8.0",
      entry: { oneDrive: { files: {} } },
      authentication: {},
      messaging: { origin: window.location.origin, channelId },
      selection: { mode: opcoes.multiplo ? "multiple" : "single" },
      typesAndSources: { mode: "files", ...(filtros?.length ? { filters: filtros } : {}) },
    };
    const formulario = document.createElement("form");
    formulario.method = "POST";
    formulario.target = iframe.name;
    formulario.action = `${origem}/_layouts/15/FilePicker.aspx?${new URLSearchParams({
      filePicker: JSON.stringify(configuracao),
      locale: "pt-br",
    })}`;
    const campo = document.createElement("input");
    campo.type = "hidden";
    campo.name = "access_token";
    campo.value = tokenSharePoint;
    formulario.append(campo);
    document.body.append(formulario);
    formulario.submit();
    formulario.remove();
  })().catch((erro: unknown) => falhar(erro));

  return { escolhidos, fechar: () => encerrar([]) };
}
