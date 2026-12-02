import { TAMANHO_MAXIMO_ARQUIVO } from "@/lib/historico";

/** Arquivos do OneDrive/SharePoint escolhidos pelo seletor da Microsoft e baixados no navegador. */

export const oneDriveConfigurado = Boolean(process.env.NEXT_PUBLIC_MICROSOFT_CLIENT_ID);

export type ItemOneDrive = {
  id: string;
  name: string;
  size: number;
  driveId: string;
  file?: { mimeType?: string };
};

const GRAPH = "https://graph.microsoft.com/v1.0";

function extensao(nome: string) {
  const ponto = nome.lastIndexOf(".");
  return ponto > 0 ? nome.slice(ponto).toLowerCase() : "";
}

/** Mensagem de recusa do item, ou `null` se ele pode ser baixado. Confere antes de baixar. */
export function validarItem(item: ItemOneDrive, aceitos?: string): string | null {
  if (item.size === 0) return `${item.name}: arquivo vazio.`;
  if (item.size > TAMANHO_MAXIMO_ARQUIVO) return `${item.name}: acima de 500 MB.`;
  if (aceitos) {
    const permitidas = aceitos.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);
    if (!permitidas.includes(extensao(item.name))) return `${item.name}: formato não aceito aqui.`;
  }
  return null;
}

/**
 * Baixa o item pela URL pré-autenticada da Graph. `/content` não serve no navegador (responde 302
 * sem CORS); o token vai só à Graph, nunca à URL de download.
 */
export async function baixarItem(item: ItemOneDrive, tokenGraph: string, buscar: typeof fetch = fetch): Promise<File> {
  const falha = new Error(`${item.name}: não foi possível baixar do OneDrive.`);
  try {
    const caminho = `${GRAPH}/drives/${encodeURIComponent(item.driveId)}/items/${encodeURIComponent(item.id)}`
      + "?$select=id,name,size,file,@microsoft.graph.downloadUrl";
    const meta = await buscar(caminho, { headers: { Authorization: `Bearer ${tokenGraph}` } });
    if (!meta.ok) throw falha;
    const url = ((await meta.json()) as { "@microsoft.graph.downloadUrl"?: string })["@microsoft.graph.downloadUrl"];
    if (!url) throw falha;
    const conteudo = await buscar(url);
    if (!conteudo.ok) throw falha;
    return new File([await conteudo.blob()], item.name, { type: item.file?.mimeType ?? "" });
  } catch {
    throw falha;
  }
}

/** Erro do MSAL ou da Graph em texto para a pessoa; `null` quando ela mesma cancelou. */
export function mensagemDeErroMicrosoft(erro: unknown): string | null {
  const { errorCode = "", errorMessage = "" } = (erro ?? {}) as { errorCode?: string; errorMessage?: string };
  if (errorCode === "user_cancelled") return null;
  if (errorCode === "popup_window_error") return "O navegador bloqueou a janela da Microsoft. Permita pop-ups e tente de novo.";
  if (errorCode === "consent_required" || errorMessage.includes("AADSTS65001")) {
    return "O acesso ao OneDrive precisa ser aprovado pelo administrador da Microsoft 365 da empresa.";
  }
  return "Não foi possível acessar o OneDrive. Tente novamente.";
}
