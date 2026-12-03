import { expect, test } from "@playwright/test";
import { baixarItem, detalharItem, mensagemDeErroMicrosoft, validarItem, type ItemOneDrive } from "../lib/onedrive";

const item: ItemOneDrive = {
  id: "i1",
  name: "obra-ficticia.xlsx",
  size: 2048,
  driveId: "d1",
  file: { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
};

test("aceita item dentro do limite e da extensão", () => {
  expect(validarItem(item, ".xlsx,.csv")).toBeNull();
  expect(validarItem({ ...item, name: "OBRA.XLSX" }, ".xlsx,.csv")).toBeNull();
  expect(validarItem(item)).toBeNull();
});

test("recusa acima de 500 MB antes de baixar", () => {
  expect(validarItem({ ...item, size: 500 * 1024 * 1024 + 1 })).toBe("obra-ficticia.xlsx: acima de 500 MB.");
});

test("recusa extensão fora do aceito", () => {
  expect(validarItem({ ...item, name: "planta.dwg" }, ".xlsx,.csv")).toBe("planta.dwg: formato não aceito aqui.");
});

test("recusa arquivo vazio", () => {
  expect(validarItem({ ...item, size: 0 })).toBe("obra-ficticia.xlsx: arquivo vazio.");
});

test("baixa pelo downloadUrl sem mandar o token a ele", async () => {
  const chamadas: { url: string; auth: string | null }[] = [];
  const buscar = (async (url: string, init?: RequestInit) => {
    chamadas.push({ url, auth: new Headers(init?.headers).get("Authorization") });
    if (url.startsWith("https://graph.microsoft.com/")) {
      return Response.json({ ...item, "@microsoft.graph.downloadUrl": "https://exemplo.sharepoint.com/download?t=x" });
    }
    return new Response("conteudo");
  }) as typeof fetch;
  const arquivo = await baixarItem(item, "token-ficticio", buscar);
  expect(arquivo.name).toBe("obra-ficticia.xlsx");
  expect(await arquivo.text()).toBe("conteudo");
  expect(chamadas[0]).toEqual({ url: expect.stringContaining("/v1.0/drives/d1/items/i1"), auth: "Bearer token-ficticio" });
  expect(chamadas[1]).toEqual({ url: "https://exemplo.sharepoint.com/download?t=x", auth: null });
});

test("falha no download vira mensagem com o nome", async () => {
  const buscar = (async () => new Response("", { status: 403 })) as typeof fetch;
  await expect(baixarItem(item, "t", buscar)).rejects.toThrow("obra-ficticia.xlsx: não foi possível baixar do OneDrive.");
});

test("mensagens de erro da Microsoft", () => {
  const consentimento = "O acesso ao OneDrive precisa ser aprovado pelo administrador da Microsoft 365 da empresa.";
  expect(mensagemDeErroMicrosoft({ errorCode: "user_cancelled" })).toBeNull();
  expect(mensagemDeErroMicrosoft({ errorCode: "popup_window_error" })).toBe(
    "O navegador bloqueou a janela da Microsoft. Permita pop-ups e tente de novo.",
  );
  expect(mensagemDeErroMicrosoft({ errorCode: "consent_required" })).toBe(consentimento);
  expect(mensagemDeErroMicrosoft({ errorMessage: "AADSTS65001: ..." })).toBe(consentimento);
  expect(mensagemDeErroMicrosoft(new Error("x"))).toBe("Não foi possível acessar o OneDrive. Tente novamente.");
});

test("detalha o item escolhido pela Graph (o seletor não garante nome e tamanho)", async () => {
  const chamadas: string[] = [];
  const buscar = (async (url: string) => {
    chamadas.push(url);
    return Response.json({ id: "i1", name: "obra-ficticia.xlsx", size: 2048, file: { mimeType: "text/csv" } });
  }) as typeof fetch;
  const detalhado = await detalharItem({ id: "i1", driveId: "d 1" }, "t", buscar);
  expect(detalhado).toEqual({ id: "i1", driveId: "d 1", name: "obra-ficticia.xlsx", size: 2048, file: { mimeType: "text/csv" } });
  expect(chamadas[0]).toContain("/v1.0/drives/d%201/items/i1?$select=id,name,size,file");
});

test("item que a Graph não devolve vira erro de acesso", async () => {
  const buscar = (async () => new Response("", { status: 404 })) as typeof fetch;
  await expect(detalharItem({ id: "i1", driveId: "d1" }, "t", buscar)).rejects.toThrow(
    "Não foi possível ler um dos arquivos escolhidos no OneDrive.",
  );
});
