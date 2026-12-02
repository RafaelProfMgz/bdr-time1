import { expect, test } from "@playwright/test";
import { rotasExtras } from "../capturas/dados-capturas";
import { entrar, simularApi } from "./api-simulada";

test.beforeEach(async ({ page }) => {
  await simularApi(page, rotasExtras);
  await entrar(page);
});

test("lista de orçamentos filtra por busca e abre o detalhe", async ({ page }) => {
  await page.goto("/historicos");
  await expect(page.getByRole("heading", { name: "Orçamentos", level: 1 })).toBeVisible();
  const lista = page.getByRole("list", { name: "Orçamentos da empresa" });
  const itens = lista.getByRole("listitem");
  const total = await itens.count();
  expect(total).toBeGreaterThan(0);

  await page.getByRole("searchbox", { name: "Buscar" }).fill("zzz-inexistente");
  await expect(page.getByText("Nenhum orçamento com esses filtros")).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).first().click();
  await expect(itens).toHaveCount(total);

  await itens.first().getByRole("link").click();
  await expect(page).toHaveURL(/\/historicos\/.+/);
  await expect(page.getByRole("button", { name: "Exportar PDF" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copiar resumo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar por e-mail" })).toBeVisible();
  await expect(page.getByText("Custo total").first()).toBeVisible();
});
