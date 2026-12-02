import { expect, test, type Page } from "@playwright/test";
import { entrar, OBRAS, simularApi, type Chamada, type Rota } from "./api-simulada";

const PEDIDO = "Armazém graneleiro de 5.000 m² em Mato Grosso, fundação em sapata";

const semelhante = (obra: (typeof OBRAS)[number], similaridade: number, comparados: { campo: string; diferenca_pct: number }[], ausentes: string[] = []) => ({
  obra, similaridade, comparados, ausentes,
});

/** Assistente de IA fora do ar: o front cai na busca por /planejamento/semelhantes (ranking do backend). */
const assistenteFora: Rota = (_, u) =>
  u.pathname === "/planejamento/assistente" ? { status: 503, json: { detail: "IA indisponível" } } : undefined;

const ranking = (corpo: unknown, status = 200): Rota => (r, u) =>
  u.pathname === "/planejamento/semelhantes" && r.method() === "POST"
    ? { status, json: corpo }
    : undefined;

async function pedir(page: Page, pedido = PEDIDO) {
  await page.goto("/projetar");
  await page.locator("#pedido").fill(pedido);
  await page.getByRole("button", { name: /Buscar obras/ }).click();
}

const painelDoProjeto = (page: Page) => page.getByRole("dialog").or(page.getByRole("region", { name: "Dados do projeto" }));

function chamadasA(chamadas: Chamada[], caminho: string) {
  return chamadas.filter((c) => c.caminho === caminho);
}

test.describe("busca relacional no Planejar", () => {
  test("filtros do pedido vão ao ranking e a lista volta na ordem do backend", async ({ page }) => {
    // O backend devolve a obra Sul na frente: a tela não pode reordenar por nome ou id.
    const chamadas = await simularApi(page, [
      assistenteFora,
      ranking({
        semelhantes: [
          semelhante(OBRAS[1], 95, [{ campo: "Área construída", diferenca_pct: 4 }]),
          semelhante(OBRAS[0], 80, [{ campo: "Área construída", diferenca_pct: 35 }], ["Capacidade"]),
        ],
        fator_faixa: "0.3",
      }),
    ]);
    await entrar(page);
    await pedir(page);

    await expect(page.getByRole("log", { name: "Conversa com o TRAÇO", includeHidden: true })).toContainText("Encontrei 2 obras semelhantes no acervo.");

    const busca = chamadasA(chamadas, "/planejamento/semelhantes");
    expect(busca).toHaveLength(1);
    expect(busca[0].metodo).toBe("POST");
    expect(JSON.parse(busca[0].corpo ?? "{}")).toMatchObject({ tipologia: "Armazém graneleiro", area: 5000, fundacao: "Sapata isolada", uf: "MT" });
    // O ranking é feito no backend: o front não baixa o acervo inteiro para ordenar.
    expect(chamadasA(chamadas, "/referencias").filter((c) => c.metodo === "GET")).toHaveLength(0);

    await page.getByRole("button", { name: "Revisar obras e montar orçamento" }).click();
    const painel = painelDoProjeto(page);
    await painel.getByRole("tab", { name: "Ranking" }).click();
    const itens = painel.getByRole("listitem").filter({ has: page.getByRole("button", { name: /Armazém Fictício/ }) });
    await expect(itens).toHaveCount(2);
    await expect(itens.nth(0)).toContainText("Armazém Fictício Sul");
    await expect(itens.nth(0)).toContainText("95%");
    await expect(itens.nth(0)).toContainText("similaridade alta");
    await expect(itens.nth(1)).toContainText("Armazém Fictício Norte");
    await expect(itens.nth(1)).toContainText("80%");
  });

  test("nota de similaridade e aviso de diferença grande aparecem por obra", async ({ page }) => {
    await simularApi(page, [
      assistenteFora,
      ranking({
        semelhantes: [
          semelhante(OBRAS[0], 62, [{ campo: "Área construída", diferenca_pct: 35 }]),
          semelhante(OBRAS[1], 30, [{ campo: "Área construída", diferenca_pct: 5 }], ["Capacidade"]),
        ],
        fator_faixa: "0.3",
      }),
    ]);
    await entrar(page);
    await pedir(page);
    await page.getByRole("button", { name: "Revisar obras e montar orçamento" }).click();

    const painel = painelDoProjeto(page);
    await painel.getByRole("tab", { name: "Ranking" }).click();
    const primeira = painel.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Armazém Fictício Norte" }) });
    const segunda = painel.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Armazém Fictício Sul" }) });
    await expect(primeira).toContainText("62%");
    await expect(primeira).toContainText("similaridade média");
    await expect(primeira.getByText("Requer validação da engenharia")).toBeVisible();
    await expect(primeira).toContainText("Área construída +35");
    await expect(segunda).toContainText("30%");
    await expect(segunda).toContainText("similaridade baixa");
    await expect(segunda.getByText("Requer validação da engenharia")).toHaveCount(0);
    // Campo ausente continua ausente: a capacidade da obra Sul não vira número.
    await expect(segunda).toContainText("Capacidade");
    await expect(segunda.getByText(/^0\s*t$/)).toHaveCount(0);
  });

  test("resultado vazio mostra a mensagem e não abre o ranking com obras", async ({ page }) => {
    await simularApi(page, [assistenteFora, ranking({ semelhantes: [], fator_faixa: "0.3" })]);
    await entrar(page);
    await pedir(page);

    const conversa = page.getByRole("log", { name: "Conversa com o TRAÇO", includeHidden: true });
    await expect(conversa).toContainText("Não encontrei obras semelhantes a este pedido.");
    await expect(conversa).toContainText("O acervo não tem obras semelhantes a este pedido.");
    await expect(conversa.getByRole("link", { name: "Importe obras anteriores" })).toHaveAttribute("href", "/obras");
    await page.getByRole("button", { name: "Revisar obras e montar orçamento" }).click();
    await expect(painelDoProjeto(page).getByText("Nenhuma obra do acervo correspondeu a este pedido.")).toBeVisible();
  });

  test("ranking com 503 mostra o erro, devolve o pedido ao campo e a tela segue usável", async ({ page }) => {
    let tentativas = 0;
    const instavel: Rota = (r, u) => {
      if (u.pathname !== "/planejamento/semelhantes") return undefined;
      tentativas += 1;
      return tentativas === 1
        ? { status: 503, json: { detail: "Busca indisponível" } }
        : { json: { semelhantes: [semelhante(OBRAS[0], 90, [{ campo: "Área construída", diferenca_pct: 4 }])], fator_faixa: "0.3" } };
    };
    await simularApi(page, [assistenteFora, instavel]);
    await entrar(page);
    await pedir(page);

    const conversa = page.getByRole("log", { name: "Conversa com o TRAÇO", includeHidden: true });
    await expect(conversa.getByText("Não consegui processar o pedido")).toBeVisible();
    await expect(conversa).toContainText("Busca indisponível");
    await expect(page.locator("#pedido")).toHaveValue(PEDIDO);
    await expect(page.getByRole("heading", { name: "Não consegui ler esse pedido.", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: /Buscar obras/ }).click();
    await expect(conversa).toContainText("Encontrei 1 obras semelhantes no acervo.");
    expect(tentativas).toBe(2);
  });

  test("pedido sem medidas não chama o ranking e explica o que falta", async ({ page }) => {
    const chamadas = await simularApi(page, [assistenteFora]);
    await entrar(page);
    await pedir(page, "Armazém graneleiro");

    await expect(page.getByRole("log", { name: "Conversa com o TRAÇO", includeHidden: true })).toContainText("O pedido não traz medidas para comparar.");
    expect(chamadasA(chamadas, "/planejamento/semelhantes")).toHaveLength(0);
  });
});
