import { expect, test } from "@playwright/test";
import { entrar, simularApi } from "./api-simulada";

// O build do e2e não define NEXT_PUBLIC_MICROSOFT_CLIENT_ID: o OneDrive fica desligado.
test("sem configuração da Microsoft, nenhum botão do OneDrive e o envio do computador continua", async ({ page }) => {
  const chamadas = await simularApi(page);
  await entrar(page);
  await page.goto("/precos?importar=1");

  const dialogo = page.getByRole("dialog", { name: "Importar tabela de preços" });
  await expect(dialogo).toBeVisible();
  await expect(page.getByRole("button", { name: "Do OneDrive" })).toHaveCount(0);

  await page.getByLabel(/Preços de fornecedor/).check();
  await page.getByLabel("Tabela de preços", { exact: true }).setInputFiles({
    name: "tabela-ficticia.csv", mimeType: "text/csv", buffer: Buffer.from("Código;Unidade;Valor unitário\n0042;saco;0,00\n"),
  });
  await expect.poll(() => chamadas.some((c) => c.caminho === "/precos/importacoes/leitura")).toBe(true);
  expect(page.url()).not.toContain("microsoft");
});
