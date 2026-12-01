import { expect, test } from "@playwright/test";
import { EMPRESA, entrar, simularApi, type Rota } from "./api-simulada";

/** Preços e fornecedor fictícios. */
const LOTE_ID = "0a1b2c3d-0000-4000-8000-0000000000d1";
const FORNECEDOR = { id: "0a1b2c3d-0000-4000-8000-0000000000f1", razao_social: "Fictícia Materiais Ltda", cnpj: "00990022000146" };
const CAMPOS = ["codigo_insumo", "descricao", "unidade", "preco_unitario", "categoria", "fornecedor", "codigo_no_fornecedor", "vigente_desde", "moeda"] as const;
const vazio = Object.fromEntries(CAMPOS.map((c) => [c, null]));

const LEITURA = {
  modo: "fornecedor", formato: "csv", abas: [], aba: null, separador: ";", linha_cabecalho: 1,
  cabecalhos: [{ coluna: 0, nome: "Código" }, { coluna: 1, nome: "Unidade" }, { coluna: 2, nome: "Valor unitário" }, { coluna: 3, nome: "Vigência" }],
  amostra: [{ numero: 2, celulas: ["0042", "saco", "0,00", "01/11/2026"] }],
  total_linhas: 3,
  mapeamento: { ...vazio, codigo_insumo: 0, unidade: 1, preco_unitario: 2, vigente_desde: null },
  campos: CAMPOS.map((campo) => ({ campo, rotulo: { codigo_insumo: "Código do insumo", unidade: "Unidade", preco_unitario: "Preço unitário", vigente_desde: "Vigente desde" }[campo as string] ?? campo, obrigatorio: campo === "unidade" || campo === "preco_unitario" })),
  alertas: [],
};

type Linha = Record<string, unknown> & { numero: number; status: string; pendente: boolean };

function linha(numero: number, status: string, valores: Record<string, unknown>, extra: Partial<Linha> = {}): Linha {
  return {
    numero, status, pendente: status === "erro", excluida: false, conferir: false, conferido: false, acao: null, justificativa: null,
    original: { ...vazio, ...valores }, valores: { ...vazio, categoria_planilha: null, ...valores }, editados: [], mensagens: [],
    insumo: { id: "i1", codigo: "0042", descricao: "Cimento", unidade: "saco", novo: false }, insumo_escolhido: null,
    fornecedor: { id: FORNECEDOR.id, razao_social: FORNECEDOR.razao_social }, fornecedor_escolhido: null, existente: null, conflito: false,
    resultado: null, preco_id: null, ...extra,
  };
}

function loteInicial() {
  return {
    id: LOTE_ID, tipo: "preco_fornecedor", modo: "fornecedor", estado: "em_revisao", nome_arquivo: "tabela-ficticia.csv", aba: null,
    linha_cabecalho: 1, total_linhas: 3, alertas: [], resultado: null,
    parametros: { convencao_decimal: null, moeda: null, fornecedor_id: null, vigente_desde: null, categorias: {} },
    pendencias_do_lote: [{ campo: "moeda", mensagem: "Confirme que os valores da tabela estão em reais (BRL)." }],
    categorias_destino: ["material", "equipamento", "servico"], categorias: [], fornecedores: [FORNECEDOR],
    contagens: { total: 3, novos: 0, duplicados: 1, erros: 1, alertas: 1, excluidas: 0, pendentes: 3 },
    linhas: [
      linha(2, "alerta", { descricao: "Cimento", unidade: "saco", preco_unitario: "0", vigente_desde: "2026-11-01" }, {
        pendente: true, conferir: true,
        mensagens: [{ nivel: "alerta", campo: "preco_unitario", mensagem: "Linha 2: preço zero: confira se é mesmo zero antes de aprovar." }],
      }),
      linha(3, "duplicado", { descricao: "Cimento", unidade: "saco", preco_unitario: "1234.56", vigente_desde: "2026-11-01" }, {
        pendente: true, conflito: true, existente: { id: "e1", preco: "30.0000", vigente_desde: "2026-11-01" },
        original: { ...vazio, preco_unitario: "1.234,56" },
        mensagens: [{ nivel: "alerta", campo: null, mensagem: "Linha 3: já existe o preço 30.0000 para a mesma vigência: mantenha o atual ou substitua com justificativa." }],
      }),
      linha(4, "erro", { descricao: null, unidade: "m3", preco_unitario: "80", vigente_desde: "2026-11-01", codigo_insumo: "0777" }, {
        insumo: null,
        mensagens: [{ nivel: "erro", campo: "codigo_insumo", mensagem: "Linha 4: o código \"0777\" não está no catálogo: corrija o código, associe um insumo ou aprove um insumo novo." }],
      }),
    ],
  };
}

function apiDeImportacao() {
  const lote = loteInicial();
  const recontar = () => {
    const de = (s: string) => lote.linhas.filter((l) => l.status === s).length;
    lote.contagens = {
      total: lote.linhas.length, novos: de("novo"), duplicados: de("duplicado"), erros: de("erro"), alertas: de("alerta"),
      excluidas: de("excluida"), pendentes: lote.linhas.filter((l) => l.pendente).length,
    };
  };
  const rotas: Rota[] = [
    (r, u) => (u.pathname === "/precos" && r.method() === "GET" ? { json: { total: 0, itens: [] } } : undefined),
    (_, u) => (u.pathname === "/precos/importacoes/modelo"
      ? { corpo: "\ufeffCódigo do insumo;Descrição;Unidade;Preço unitário\r\n", tipo: "text/csv; charset=utf-8" } : undefined),
    (_, u) => (u.pathname === "/precos/importacoes/leitura" ? { json: LEITURA } : undefined),
    (r, u) => (u.pathname === "/precos/importacoes" && r.method() === "POST" ? { status: 201, json: lote } : undefined),
    (r, u) => {
      if (u.pathname !== `/precos/importacoes/${LOTE_ID}` || r.method() !== "PATCH") return undefined;
      const pedido = JSON.parse(r.postData() ?? "{}") as { moeda?: string | null; fornecedor_id?: string | null };
      Object.assign(lote.parametros, pedido);
      lote.pendencias_do_lote = lote.parametros.moeda === "BRL" ? [] : loteInicial().pendencias_do_lote;
      return { json: lote };
    },
    (r, u) => {
      const numero = Number(/\/linhas\/(\d+)$/.exec(u.pathname)?.[1]);
      if (!numero || r.method() !== "PATCH") return undefined;
      const edicao = JSON.parse(r.postData() ?? "{}") as { conferido?: boolean; insumo?: string | null; acao?: string; justificativa?: string };
      const alvo = lote.linhas.find((l) => l.numero === numero)!;
      if ((edicao as { excluida?: boolean }).excluida) Object.assign(alvo, { excluida: true, status: "excluida", pendente: false, mensagens: [] });
      if (edicao.conferido !== undefined) Object.assign(alvo, { conferido: edicao.conferido, pendente: !edicao.conferido });
      if (edicao.insumo === "novo") {
        Object.assign(alvo, {
          insumo_escolhido: "novo", insumo: { id: null, codigo: "0777", descricao: null, unidade: "m3", novo: true }, status: "erro",
          mensagens: [{ nivel: "erro", campo: "descricao", mensagem: "Linha 4: descrição não informada: ela é obrigatória para o insumo novo." }],
        });
      }
      if (edicao.acao) Object.assign(alvo, { acao: edicao.acao, pendente: edicao.acao === "substituir" && !edicao.justificativa && !alvo.justificativa });
      if (edicao.justificativa) Object.assign(alvo, { justificativa: edicao.justificativa, pendente: false });
      recontar();
      return { json: lote };
    },
    (_, u) => {
      if (!u.pathname.endsWith("/confirmar")) return undefined;
      Object.assign(lote, { estado: "confirmado", resultado: { criados: 1, atualizados: 1, ignorados: 0, excluidas: 1 } });
      lote.linhas[0] = { ...lote.linhas[0], resultado: "criado" };
      lote.linhas[1] = { ...lote.linhas[1], resultado: "atualizado" };
      return { json: lote };
    },
  ];
  return rotas;
}

test("importar tabela de preços de fornecedor: da tabela vazia à conferência, decisões e confirmação", async ({ page }) => {
  const chamadas = await simularApi(page, apiDeImportacao());
  await entrar(page);
  await page.goto("/precos");

  await expect(page.getByText("Nenhum preço importado nesta empresa.", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Importar tabela de preços" }).last().click();
  await expect(page).toHaveURL(/\/precos\?importar=1$/);
  await expect(page.getByRole("dialog", { name: "Importar tabela de preços" })).toBeVisible();

  await page.getByLabel(/Preços de fornecedor/).check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Baixar modelo/ }).click();
  expect((await download).suggestedFilename()).toBe("modelo-precos-fornecedor.csv");
  expect(chamadas.find((c) => c.caminho === "/precos/importacoes/modelo")).toBeTruthy();

  await page.getByLabel("Tabela de preços", { exact: true }).setInputFiles({
    name: "tabela-ficticia.csv", mimeType: "text/csv", buffer: Buffer.from("Código;Unidade;Valor unitário;Vigência\n0042;saco;0,00;01/11/2026\n"),
  });
  await expect(page.getByRole("heading", { name: "2. Leitura e colunas" })).toBeVisible();
  const leitura = chamadas.find((c) => c.caminho === "/precos/importacoes/leitura");
  expect(leitura?.empresa).toBe(EMPRESA.id);
  expect(leitura?.corpo).toMatch(/name="modo"\r\n\r\nfornecedor/);

  await page.getByLabel("Coluna para Vigente desde").selectOption("3");
  await page.getByRole("button", { name: "Ver prévia" }).click();
  const criacao = chamadas.find((c) => c.caminho === "/precos/importacoes" && c.metodo === "POST");
  expect(criacao?.corpo).toContain('"vigente_desde":3');

  const previa = page.getByRole("region", { name: "4. Prévia e revisão" });
  await expect(previa.getByText("R$ 1.234,56")).toBeVisible();
  await expect(previa.getByText("no arquivo: 1.234,56")).toBeVisible();
  const confirmar = previa.getByRole("button", { name: "Confirmar importação" });
  await expect(confirmar).toBeDisabled();
  await expect(previa).toContainText("Confirme que os valores da tabela estão em reais (BRL).");

  await page.getByLabel("Os valores estão em reais (BRL)").click();
  await expect(page.getByLabel("Os valores estão em reais (BRL)")).toBeChecked();
  await expect(previa).not.toContainText("Confirme que os valores da tabela estão em reais (BRL).");
  await previa.getByLabel("Conferi o valor").click();
  await expect(previa.getByLabel("Conferi o valor")).toBeChecked();
  await previa.getByLabel("Substituir pelo da planilha").click();
  await expect(previa.getByLabel("Substituir pelo da planilha")).toBeChecked();
  await previa.getByLabel("Justificativa (fica na auditoria)").fill("Tabela corrigida pelo fornecedor");
  await previa.getByLabel("Justificativa (fica na auditoria)").blur();
  await previa.getByRole("button", { name: "Aprovar como insumo novo" }).click();
  await expect(previa.getByText("Linha 4: descrição não informada")).toBeVisible();
  await previa.getByRole("button", { name: "Excluir linha 4" }).click();

  const edicoes = chamadas.filter((c) => c.metodo === "PATCH").map((c) => [c.caminho.replace(`/precos/importacoes/${LOTE_ID}`, ""), JSON.parse(c.corpo ?? "{}")]);
  expect(edicoes).toEqual([
    ["", { moeda: "BRL" }],
    ["/linhas/2", { conferido: true }],
    ["/linhas/3", { acao: "substituir" }],
    ["/linhas/3", { justificativa: "Tabela corrigida pelo fornecedor" }],
    ["/linhas/4", { insumo: "novo" }],
    ["/linhas/4", { excluida: true }],
  ]);

  await expect(confirmar).toBeEnabled();
  await confirmar.click();
  await expect(page.getByRole("status").filter({ hasText: "preço cadastrado" })).toHaveText(
    "1 preço cadastrado, 1 substituído, 0 já existentes ignorados e 1 linha excluída.");
  await expect(page.getByRole("list", { name: "Fichas dos fornecedores" }).getByRole("link", { name: FORNECEDOR.razao_social }))
    .toHaveAttribute("href", `/fornecedores?id=${FORNECEDOR.id}`);
  await expect(page.getByRole("link", { name: "Ver tabela de preços" })).toHaveAttribute("href", "/precos");
});
