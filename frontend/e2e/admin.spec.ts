import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { entrar, simularApi, type Rota } from "./api-simulada";

/** Valores fictícios: nenhum custo, conta ou recurso real. */
const dias = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 5 + i));
  return { data: d.toISOString().slice(0, 10), total: (1.2 + ((i * 7) % 5) * 0.35).toFixed(2), estimado: i >= 28 };
});

const CUSTOS = {
  disponivel: true, motivo: null, atualizado_em: "2026-12-04T12:00:00.000Z", proxima_atualizacao: "2026-12-04T18:00:00.000Z",
  moeda: "USD", aviso: "Custo de uso bruto, antes dos créditos da AWS, filtrado pelos serviços que o Traço usa. A conta AWS é compartilhada: outro projeto que use os mesmos serviços entra na soma.",
  servicos_filtrados: ["Amazon Elastic Compute Cloud - Compute", "Amazon Simple Storage Service", "Amazon Bedrock"],
  mes: { inicio: "2026-12-01", ate: "2026-12-04", total: "7.85", previsao_fim_do_mes: "58.40", orcamento: "50.00", percentual_orcamento: "15.7", percentual_previsao: "116.8" },
  por_servico: [
    { servico: "Amazon Elastic Compute Cloud - Compute", total: "4.10" },
    { servico: "Amazon Bedrock", total: "2.95" },
    { servico: "Amazon Simple Storage Service", total: "0.80" },
  ],
  diario: dias,
};

const serie = (n: number, base: number) => Array.from({ length: n }, (_, i) => ({
  instante: new Date(Date.UTC(2026, 11, 3, 12 + i)).toISOString(), valor: String(base + ((i * 13) % 7)),
}));

const USO = {
  disponivel: true, motivo: null, atualizado_em: "2026-12-04T12:00:00.000Z",
  metricas: [
    { chave: "ec2_cpu", nome: "CPU do servidor", unidade: "%", janela_horas: 24, resumo_tipo: "ultimo", resumo: "23.5", serie: serie(24, 18) },
    { chave: "fila_enviadas", nome: "Documentos enfileirados", unidade: "mensagens", janela_horas: 24, resumo_tipo: "soma", resumo: "42", serie: serie(24, 0) },
    { chave: "bedrock_chamadas", nome: "Chamadas ao modelo de IA", unidade: "chamadas", janela_horas: 24, resumo_tipo: "soma", resumo: "118", serie: serie(24, 2) },
    { chave: "s3_tamanho", nome: "Documentos armazenados", unidade: "GiB", janela_horas: 168, resumo_tipo: "ultimo", resumo: null, serie: [] },
  ],
};

const SAUDE = {
  verificado_em: "2026-12-04T12:00:00.000Z",
  componentes: [
    { chave: "banco", nome: "Banco de dados", status: "ok", latencia_ms: 4, detalhe: null },
    { chave: "busca", nome: "Busca (Meilisearch)", status: "ok", latencia_ms: 12, detalhe: null },
    { chave: "processamento", nome: "Processamento de documentos", status: "falha", latencia_ms: null, detalhe: "Sem resposta em 1500 ms." },
    { chave: "similaridade", nome: "Similaridade", status: "nao_configurado", latencia_ms: null, detalhe: "Não configurado neste ambiente." },
  ],
  fila: { pendentes: 3, em_processamento: 1, atrasadas: 0, falhas_dlq: 2 },
};

const admin: Rota = (_r, u) => ({ "/admin/custos": { json: CUSTOS }, "/admin/uso": { json: USO }, "/admin/saude": { json: SAUDE } })[u.pathname];
const negado: Rota = (_r, u) => (u.pathname.startsWith("/admin/")
  ? { status: 403, json: { detail: "A central administrativa é restrita à equipe da plataforma" } } : undefined);

test("equipe da plataforma vê saúde, custo e uso, e o item aparece no menu", async ({ page }) => {
  await simularApi(page, [admin]);
  await entrar(page);
  await page.getByRole("link", { name: "Central administrativa" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Central administrativa", level: 1 })).toBeVisible();
  await expect(page.getByText("1 componente com falha.", { exact: false })).toBeVisible();
  await expect(page.getByText("US$ 7,85")).toBeVisible();
  await expect(page.getByText("acima do orçamento")).toBeVisible();
  await expect(page.getByText("Previsão da AWS, não valor fechado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Conta AWS compartilhada" }).or(page.getByText("Conta AWS compartilhada"))).toBeVisible();
  await expect(page.getByText("Documentos armazenados").locator("..").getByText("sem dados")).toBeVisible();
  await page.getByRole("button", { name: "Ver tabela" }).click();
  await expect(page.getByRole("table", { name: "Custo por dia" })).toBeVisible();
});

test("quem não é da equipe não vê o item e recebe aviso ao abrir o endereço", async ({ page }) => {
  await simularApi(page, [negado]);
  await entrar(page);
  await expect(page.getByRole("link", { name: "Central administrativa" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByText("Sem acesso")).toBeVisible();
  await expect(page.getByText("ADMIN_PLATAFORMA_UIDS")).toBeVisible();
});

for (const tema of ["light", "dark"] as const) {
  for (const v of [{ n: "desktop", width: 1440, height: 900 }, { n: "celular", width: 390, height: 844 }]) {
    test(`acessibilidade ${v.n} ${tema}`, async ({ page }) => {
      await page.setViewportSize({ width: v.width, height: v.height });
      await page.emulateMedia({ colorScheme: tema });
      await simularApi(page, [admin]);
      await entrar(page);
      await page.goto("/admin");
      await expect(page.getByText("US$ 7,85")).toBeVisible();
      await page.waitForTimeout(700);
      if (process.env.CAPTURAS_ADMIN) await page.screenshot({ path: `${process.env.CAPTURAS_ADMIN}/admin-${v.n}-${tema}.png`, fullPage: true });
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      const graves = violations.filter((x) => x.impact === "serious" || x.impact === "critical")
        .map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      expect(graves).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}
