import { test } from "@playwright/test";
import { entrar, simularApi } from "../e2e/api-simulada";
import { rotasExtras } from "./dados-capturas";

const PUBLICAS = ["/", "/login", "/cadastro", "/instalar", "/termos", "/401"];
const APP = ["/dashboard", "/dashboard?aba=qualidade", "/dashboard?config=empresa", "/dashboard?config=conta", "/projetar", "/obras", "/obras?id=1", "/obras?comparar=1,2", "/obras?aba=armazens", "/obras?aba=armazens&id=1", "/fornecedores", "/fornecedores?id=1", "/fornecedores?importar=1", "/precos", "/precos?importar=1", "/historicos", "/historicos/1", "/revisao", "/revisao?documento=7&aba=Or%C3%A7amento"];
const OUT = process.env.OUT_DIR ?? "capturas-saida";
// SO=/obras,/obras?id=1 limita as capturas a essas rotas (vale para públicas e app); JANELA=1 captura só a janela visível.
const SO = process.env.SO?.split(/,(?=\/)/).filter(Boolean);
const filtrar = (rs: string[]) => (SO ? rs.filter((r) => SO.includes(r)) : rs);
const TEMA = process.env.TEMA === "escuro" ? "dark" : "light";
const nome = (r: string) => (r === "/" ? "inicio" : r.replace(/^\//, "").replace(/[/?=&,%]+/g, "-"));
const VIEWS = [{ n: "desktop", w: 1440, h: 900 }, { n: "mobile", w: 390, h: 844 }];

for (const v of VIEWS) {
  test.describe(v.n, () => {
    test.use({ viewport: { width: v.w, height: v.h }, colorScheme: TEMA });
    test(`publicas`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.route("http://api.traco.e2e/**", (rt) => rt.fulfill({ status: 401, json: { detail: "x" }, headers: { "access-control-allow-origin": "*" } }));
      for (const r of filtrar(PUBLICAS)) {
        await page.goto(r, { waitUntil: "load" }).catch(() => {});
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${OUT}/${v.n}/${nome(r)}.png`, fullPage: !process.env.JANELA });
      }
    });
    test(`app`, async ({ page }) => {
      test.setTimeout(240_000);
      await simularApi(page, rotasExtras);
      await entrar(page);
      for (const r of filtrar(APP)) {
        await page.goto(r, { waitUntil: "load" }).catch(() => {});
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${OUT}/${v.n}/${nome(r)}.png`, fullPage: !process.env.JANELA });
      }
      if (SO && !SO.includes("/projetar")) return;
      await page.goto("/projetar");
      await page.locator("#pedido").fill("Armazém graneleiro de 5.000 m² em Mato Grosso");
      await page.screenshot({ path: `${OUT}/${v.n}/projetar-pedido.png`, fullPage: !process.env.JANELA });
      await page.getByRole("button", { name: /Buscar obras/ }).click();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${OUT}/${v.n}/projetar-resultado.png`, fullPage: !process.env.JANELA });
    });
  });
}
