import { expect, test } from "@playwright/test";
import { EMPRESA, entrar, simularApi, type Rota } from "./api-simulada";

/** Fornecedores fictícios; CNPJs sintéticos com dígitos verificadores válidos. */
const CAMPOS = ["razao_social", "nome_fantasia", "cnpj", "contato", "email", "telefone", "cidade", "uf", "ativo"] as const;
const vazio = Object.fromEntries(CAMPOS.map((c) => [c, null]));
const LOTE_ID = "0a1b2c3d-0000-4000-8000-0000000000c1";

const LEITURA = {
  formato: "csv", abas: [], aba: null, separador: ";", linha_cabecalho: 1,
  cabecalhos: [{ coluna: 0, nome: "Nome da empresa" }, { coluna: 1, nome: "CNPJ" }, { coluna: 2, nome: "Município" }],
  amostra: [{ numero: 2, celulas: ["Fictícia Materiais Ltda", "00.990.022/0001-46", "Cidade Fictícia"] }],
  total_linhas: 3,
  mapeamento: { ...vazio, razao_social: 0, cnpj: 1 },
  campos: CAMPOS.map((campo) => ({ campo, rotulo: campo === "razao_social" ? "Razão social" : campo === "cidade" ? "Cidade" : campo, obrigatorio: campo === "razao_social" })),
  alertas: [],
};

type Linha = Record<string, unknown> & { numero: number; status: string; pendente: boolean; valores: Record<string, unknown> };

function linha(numero: number, status: string, valores: Record<string, unknown>, extra: Partial<Linha> = {}): Linha {
  return {
    numero, status, pendente: status === "erro", excluida: false, acao: null, original: { ...vazio, ...valores },
    valores: { ...vazio, ...valores }, editados: [], mensagens: [], existente: null, alteracoes: [], resultado: null, fornecedor_id: null, ...extra,
  };
}

function loteInicial() {
  return {
    id: LOTE_ID, tipo: "fornecedor", estado: "em_revisao", nome_arquivo: "fornecedores-ficticios.csv", formato: "csv", sha256: "0".repeat(64),
    aba: null, linha_cabecalho: 1, separador: ";", cabecalhos: ["Nome da empresa", "CNPJ", "Município"],
    mapeamento: { ...vazio, razao_social: 0, cnpj: 1, cidade: 2 }, alertas: [], total_linhas: 3, resultado: null,
    criado_em: "2026-12-01T12:00:00Z", confirmado_em: null,
    contagens: { total: 3, novos: 1, duplicados: 1, erros: 1, alertas: 0, excluidas: 0, pendentes: 2 },
    linhas: [
      linha(2, "novo", { razao_social: "Fictícia Materiais Ltda", cnpj: "00990022000146", cidade: "Cidade Fictícia" }),
      linha(3, "duplicado", { razao_social: "Fictícia Já Cadastrada", cnpj: "00990011000166" }, {
        pendente: true,
        mensagens: [{ nivel: "alerta", campo: "cnpj", mensagem: "Linha 3: o CNPJ já está cadastrado em \"Fictícia Antiga\": escolha ignorar a linha ou atualizar o cadastro." }],
        existente: { ...vazio, id: "0a1b2c3d-0000-4000-8000-0000000000f1", razao_social: "Fictícia Antiga", cnpj: "00990011000166", ativo: true },
        alteracoes: ["razao_social"],
      }),
      linha(4, "erro", { cidade: "Sem Nome" }, {
        mensagens: [{ nivel: "erro", campo: "razao_social", mensagem: "Linha 4: razão social não informada." }],
      }),
    ],
  };
}

function apiDeImportacao() {
  const lote = loteInicial();
  let confirmacoes = 0;
  const recontar = () => {
    const de = (s: string) => lote.linhas.filter((l) => l.status === s).length;
    lote.contagens = {
      total: lote.linhas.length, novos: de("novo"), duplicados: de("duplicado"), erros: de("erro"), alertas: de("alerta"),
      excluidas: de("excluida"), pendentes: lote.linhas.filter((l) => l.pendente).length,
    };
  };
  const rotas: Rota[] = [
    (r, u) => (u.pathname === "/fornecedores" && r.method() === "GET" ? { json: [] } : undefined),
    (_, u) => (u.pathname === "/fornecedores/importacoes/modelo"
      ? { corpo: "\ufeffRazão social;Nome fantasia;CNPJ;Contato;E-mail;Telefone;Cidade;UF;Ativo\r\n", tipo: "text/csv; charset=utf-8" }
      : undefined),
    (_, u) => (u.pathname === "/fornecedores/importacoes/leitura" ? { json: LEITURA } : undefined),
    (r, u) => (u.pathname === "/fornecedores/importacoes" && r.method() === "POST" ? { status: 201, json: lote } : undefined),
    (r, u) => {
      const numero = Number(/\/linhas\/(\d+)$/.exec(u.pathname)?.[1]);
      if (!numero || r.method() !== "PATCH") return undefined;
      const edicao = JSON.parse(r.postData() ?? "{}") as { acao?: string; valores?: Record<string, string>; excluida?: boolean };
      const alvo = lote.linhas.find((l) => l.numero === numero)!;
      if (edicao.acao) Object.assign(alvo, { acao: edicao.acao, pendente: false });
      if (edicao.valores) {
        Object.assign(alvo, { valores: { ...alvo.valores, ...edicao.valores }, editados: Object.keys(edicao.valores), status: "novo", pendente: false, mensagens: [] });
      }
      recontar();
      return { json: lote };
    },
    (r, u) => {
      if (!u.pathname.endsWith("/confirmar")) return undefined;
      confirmacoes += 1;
      if (confirmacoes === 1) {
        return { status: 409, json: { detail: [{ type: "revisar_linha", loc: ["linhas", 2, "cnpj"], msg: "Linha 2: o CNPJ foi cadastrado por outra pessoa durante a confirmação; revise a linha.", input: null }] } };
      }
      Object.assign(lote, { estado: "confirmado", confirmado_em: "2026-12-01T12:05:00Z", resultado: { criados: 2, atualizados: 0, ignorados: 1, excluidas: 0 } });
      lote.linhas[0] = { ...lote.linhas[0], resultado: "criado", fornecedor_id: "0a1b2c3d-0000-4000-8000-0000000000f2" };
      lote.linhas[1] = { ...lote.linhas[1], resultado: "ignorado", fornecedor_id: "0a1b2c3d-0000-4000-8000-0000000000f1" };
      lote.linhas[2] = { ...lote.linhas[2], resultado: "criado", fornecedor_id: "0a1b2c3d-0000-4000-8000-0000000000f3" };
      return { json: lote };
    },
  ];
  return rotas;
}

test("importar fornecedores: da lista vazia ao modelo, mapeamento, revisão das linhas e confirmação", async ({ page }) => {
  const chamadas = await simularApi(page, apiDeImportacao());
  await entrar(page);
  await page.goto("/fornecedores");

  await expect(page.getByText("Nenhum fornecedor cadastrado nesta empresa.", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Importar planilha" }).last().click();
  await expect(page).toHaveURL(/\/fornecedores\?importar=1$/);
  await expect(page.getByRole("dialog", { name: "Importar fornecedores" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar modelo" }).click();
  expect((await download).suggestedFilename()).toBe("modelo-fornecedores.csv");

  await page.getByLabel("Planilha de fornecedores").setInputFiles({
    name: "fornecedores-ficticios.csv", mimeType: "text/csv",
    buffer: Buffer.from("Nome da empresa;CNPJ;Município\nFictícia Materiais Ltda;00.990.022/0001-46;Cidade Fictícia\n"),
  });
  await expect(page.getByRole("heading", { name: "2. Leitura e colunas" })).toBeVisible();
  const leitura = chamadas.find((c) => c.caminho === "/fornecedores/importacoes/leitura");
  expect(leitura?.empresa).toBe(EMPRESA.id);
  expect(leitura?.tipo).toMatch(/^multipart\/form-data/);
  expect(leitura?.corpo).toContain('filename="fornecedores-ficticios.csv"');

  await page.getByLabel("Separador").selectOption(",");
  await expect.poll(() => chamadas.filter((c) => c.caminho === "/fornecedores/importacoes/leitura").length).toBe(2);
  expect(chamadas.filter((c) => c.caminho === "/fornecedores/importacoes/leitura")[1].corpo).toMatch(/name="separador"\r\n\r\n,/);

  await expect(page.getByLabel("Coluna para Razão social")).toHaveValue("0");
  await page.getByLabel("Coluna para Cidade").selectOption("2");
  await page.getByRole("button", { name: "Ver prévia" }).click();
  const criacao = chamadas.find((c) => c.caminho === "/fornecedores/importacoes" && c.metodo === "POST");
  expect(criacao?.corpo).toContain('"cidade":2');
  expect(criacao?.corpo).toContain('"razao_social":0');

  const previa = page.getByRole("region", { name: "3. Prévia e revisão" });
  await expect(previa.getByText("Linha 4: razão social não informada.")).toBeVisible();
  const confirmar = previa.getByRole("button", { name: "Confirmar importação" });
  await expect(confirmar).toBeDisabled();
  await expect(previa).toContainText("2 linhas precisam de correção, exclusão ou escolha antes de confirmar.");

  await previa.getByLabel("Ignorar a linha").click();
  await expect(previa.getByLabel("Ignorar a linha")).toBeChecked();
  await previa.getByRole("button", { name: "Corrigir linha 4" }).click();
  await previa.getByRole("form", { name: "Corrigir linha 4" }).getByLabel("Razão social").fill("Fictícia Corrigida");
  await previa.getByRole("button", { name: "Salvar correção" }).click();
  await expect(previa.getByText("Fictícia Corrigida")).toBeVisible();
  const edicoes = chamadas.filter((c) => c.metodo === "PATCH").map((c) => JSON.parse(c.corpo ?? "{}"));
  expect(edicoes).toEqual([{ acao: "ignorar" }, { valores: { razao_social: "Fictícia Corrigida" } }]);

  await expect(confirmar).toBeEnabled();
  await confirmar.click();
  await expect(previa.getByRole("alert").filter({ hasText: "Revise antes de confirmar" })).toContainText("Linha 2: o CNPJ foi cadastrado por outra pessoa");
  await confirmar.click();
  await expect(page.getByRole("status").filter({ hasText: "fornecedores criados" })).toHaveText(
    "2 fornecedores criados, 0 atualizados, 1 ignorado e 0 linhas excluídas.");
  await expect(page.getByRole("list", { name: "Fornecedores gravados" }).getByRole("link")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Ver fornecedores" })).toHaveAttribute("href", "/fornecedores");
  await page.getByRole("link", { name: "Ver fornecedores" }).click();
  await expect(page).toHaveURL(/\/fornecedores$/);
  await expect(page.getByRole("dialog", { name: "Importar fornecedores" })).toHaveCount(0);
});

test("importar fornecedores: arrastar e soltar a planilha na zona de arquivo", async ({ page }) => {
  const chamadas = await simularApi(page, apiDeImportacao());
  await entrar(page);
  await page.goto("/fornecedores?importar=1");
  const dados = await page.evaluateHandle(() => {
    const t = new DataTransfer();
    t.items.add(new File(["Nome da empresa;CNPJ;Município\nFictícia Materiais Ltda;00.990.022/0001-46;Cidade Fictícia\n"], "arrastada.csv", { type: "text/csv" }));
    return t;
  });
  await page.getByText("Arraste o arquivo para cá").dispatchEvent("drop", { dataTransfer: dados });
  await expect(page.getByRole("heading", { name: "2. Leitura e colunas" })).toBeVisible();
  expect(chamadas.find((c) => c.caminho === "/fornecedores/importacoes/leitura")?.corpo).toContain('filename="arrastada.csv"');
});

test("importar fornecedores: arquivo recusado pela API mostra a orientação e não segue", async ({ page }) => {
  await simularApi(page, [(_, u) => (u.pathname === "/fornecedores/importacoes/leitura"
    ? { status: 422, json: { detail: "O CSV não está em UTF-8. No Excel, use \"Salvar como\" > \"CSV UTF-8 (delimitado por vírgulas)\"." } }
    : undefined)]);
  await entrar(page);
  await page.goto("/fornecedores?importar=1");
  await page.getByLabel("Planilha de fornecedores").setInputFiles({ name: "latin1.csv", mimeType: "text/csv", buffer: Buffer.from("Raz\xe3o", "latin1") });
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível continuar" })).toContainText("O CSV não está em UTF-8.");
  await expect(page.getByRole("heading", { name: "2. Leitura e colunas" })).toHaveCount(0);
});
