import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { Pool } from "pg";

const nest = process.env.TRACO_INTEGRATION_URL;
const legado = process.env.TRACO_LEGACY_URL;
const auth = process.env.TRACO_EMULATOR_URL;
const run = randomUUID();
const banco = new Pool({
  host: process.env.TRACO_POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.TRACO_POSTGRES_PORT ?? "5432"),
  database: "traco",
  user: "traco",
  password: "traco_local",
});

after(() => banco.end());

type Cabecalhos = Record<string, string>;
type Corpo = { [chave: string]: unknown };
type Resposta = { status: number; corpo: Corpo; texto: string; tipo: string | null };

async function token(email: string) {
  const response = await fetch(`${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: `Emu-${run}`, returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  return { Authorization: `Bearer ${(await response.json()).idToken}` };
}

function lerCorpo(texto: string): Corpo {
  try {
    return JSON.parse(texto);
  } catch {
    return { texto_nao_json: texto };
  }
}

async function chamar(base: string, metodo: string, caminho: string, headers: Cabecalhos, corpo?: unknown): Promise<Resposta> {
  const bruto = typeof corpo === "string" ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo);
  const response = await fetch(`${base}${caminho}`, {
    method: metodo, headers: { ...headers, ...(bruto !== undefined && { "Content-Type": "application/json" }) },
    body: bruto, signal: AbortSignal.timeout(20000),
  });
  const texto = await response.text();
  return { status: response.status, texto, corpo: texto ? lerCorpo(texto) : {}, tipo: response.headers.get("content-type") };
}

type Lado = { nome: string; base: string };

async function empresa(lado: Lado, rotulo: string) {
  const admin = await token(`${rotulo}-${run}-${lado.nome}@example.test`);
  const criada = await chamar(lado.base, "POST", "/empresas", admin, { nome: `${rotulo} ${lado.nome} ${run}` });
  assert.equal(criada.status, 201, criada.texto);
  const { id } = criada.corpo as { id: string };
  return { id, admin: { ...admin, "X-Empresa-Id": id } };
}

async function membro(lado: Lado, empresaId: string, rotulo: string, permissoes: string[]) {
  const headers = await token(`${rotulo}-${run}-${lado.nome}@example.test`);
  assert.equal((await chamar(lado.base, "GET", "/auth/me", headers)).status, 200);
  const { rows: [usuario] } = await banco.query<{ id: string }>("SELECT id FROM usuario WHERE email = $1", [`${rotulo}-${run}-${lado.nome}@example.test`]);
  const { rows: [grupo] } = await banco.query<{ id: string }>(
    "INSERT INTO grupo (empresa_id, codigo, nome) VALUES ($1, $2, $2) RETURNING id", [empresaId, `${rotulo}-${lado.nome}-${run}`.slice(0, 40)]);
  await banco.query(`
    INSERT INTO grupo_permissao (grupo_id, permissao_id) SELECT $1, id FROM permissao WHERE codigo = ANY($2::text[])
  `, [grupo.id, permissoes]);
  await banco.query("INSERT INTO membro (empresa_id, usuario_id, grupo_id) VALUES ($1, $2, $3)", [empresaId, usuario.id, grupo.id]);
  return { ...headers, "X-Empresa-Id": empresaId };
}

async function semear(empresaId: string) {
  const obra = (await banco.query<{ id: number }>(
    "INSERT INTO obra (empresa_id, nome, tipologia) VALUES ($1, 'Obra Ref', 'galpão') RETURNING id", [empresaId])).rows[0].id;
  const documento = (await banco.query<{ id: number }>(`
    INSERT INTO documento (empresa_id, obra_id, nome_arquivo, s3_key, sha256, status)
    VALUES ($1, $2, 'planilha.xlsx', $3, $4, 'concluido') RETURNING id
  `, [empresaId, obra, `fixture/${run}/${empresaId}`, empresaId.replaceAll("-", "").padEnd(64, "0")])).rows[0].id;
  const linhas: Record<string, number> = {};
  for (const [nome, status] of [["a", "aprovado"], ["b", "corrigido"], ["pendente", "pendente"]]) {
    linhas[nome] = Number((await banco.query<{ id: string }>(`
      INSERT INTO item_planilha (empresa_id, obra_id, documento_id, aba, linha, descricao, status)
      VALUES ($1, $2, $3, 'Orçamento', $4, $5, $6) RETURNING id::text AS id
    `, [empresaId, obra, documento, Object.keys(linhas).length + 1, `Item ${nome}`, status])).rows[0].id);
  }
  return { obra, a: linhas.a, b: linhas.b, pendente: linhas.pendente };
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

function normalizador(lado: Lado, trocas: [string, string][]) {
  const ids = new Map<string, string>();
  return (valor: unknown) => JSON.parse(trocas.reduce((texto, [de, para]) => texto.replaceAll(de, para), JSON.stringify(valor ?? null))
    .replaceAll(`-${run}-${lado.nome}@`, "-<run>@")
    .replaceAll(` ${lado.nome} ${run}`, " <run>")
    .replace(UUID, (id) => ids.get(id) ?? (ids.set(id, `<uuid${ids.size + 1}>`), ids.get(id) as string))
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)/g, "<instante>")
    .replace(/fixture\/[^"]+/g, "<fixture>"));
}

const item = (campos: object = {}) => ({
  descricao: "Concreto fck 30", unidade: "m³", quantidade: "12.5", custo_unitario: "420.1234",
  estatistica_quantidade: "mediana", estatistica_custo: "media", n_obras: 2, ...campos,
});

async function instantaneo(empresaId: string, normalizar: (valor: unknown) => unknown) {
  const consulta = async (sql: string) => (await banco.query(sql, [empresaId])).rows;
  return normalizar({
    orcamentos: await consulta(`
      SELECT codigo, titulo, pedido_texto, pedido_md, status, total::text AS total, observacao, validado_por IS NOT NULL AS validado,
             validado_em IS NOT NULL AS tem_validado_em, criado_por IS NOT NULL AS tem_autor, atualizado_em > criado_em AS atualizado
      FROM orcamento WHERE empresa_id = $1 ORDER BY codigo`),
    itens: await consulta(`
      SELECT o.codigo, i.ordem, i.tipo, i.descricao, i.unidade, i.quantidade::text AS quantidade, i.custo_unitario::text AS custo_unitario,
             i.estatistica, i.estatistica_custo, i.ajustado, i.n_obras, i.justificativa_ajuste, i.atualizado_em > i.criado_em AS atualizado
      FROM orcamento_item i JOIN orcamento o ON o.id = i.orcamento_id WHERE i.empresa_id = $1 ORDER BY o.codigo, i.ordem`),
    origens: await consulta(`
      SELECT o.codigo, i.ordem, og.item_planilha_id IS NOT NULL AS tem_origem
      FROM orcamento_item_origem og JOIN orcamento_item i ON i.id = og.orcamento_item_id JOIN orcamento o ON o.id = i.orcamento_id
      WHERE og.empresa_id = $1 ORDER BY o.codigo, i.ordem, og.item_planilha_id`),
    referencias: await consulta(`
      SELECT o.codigo, r.similaridade::text AS similaridade FROM orcamento_referencia r JOIN orcamento o ON o.id = r.orcamento_id
      WHERE r.empresa_id = $1 ORDER BY o.codigo, r.obra_id`),
  });
}

type Passo = [string, number, unknown];

/** Roda o mesmo roteiro numa API e devolve o que um cliente veria, com ids e instantes normalizados. */
async function roteiro(lado: Lado) {
  const trocas: [string, string][] = [];
  const normalizar = normalizador(lado, trocas);
  const passos: Passo[] = [];
  const registrar = (nome: string, resposta: Resposta, mostrar = true) => {
    passos.push([nome, resposta.status, mostrar ? normalizar(resposta.corpo) : null]);
    return resposta;
  };
  const a = await empresa(lado, "orc-a");
  const b = await empresa(lado, "orc-b");
  const engenheiro = await membro(lado, a.id, "eng", ["orcamento:ver", "obra:ver"]);
  const semPreco = await membro(lado, a.id, "sempreco", ["orcamento:criar", "orcamento:ver", "projeto:ver"]);
  const semProjeto = await membro(lado, a.id, "semprojeto", ["orcamento:criar", "orcamento:ver", "preco:ver"]);
  const obras = await semear(a.id);
  const obrasB = await semear(b.id);
  trocas.push(
    [`"obra_id":${obras.obra}`, '"obra_id":"<obra>"'], [`"obra_id":${obrasB.obra}`, '"obra_id":"<obra-b>"'],
    [`"${obras.a}"`, '"<planilha-a>"'], [`"${obras.b}"`, '"<planilha-b>"'],
  );
  const h = a.admin;

  const criado = registrar("criar", await chamar(lado.base, "POST", "/orcamentos", h, {
    titulo: "  Galpão industrial  ", pedido_texto: "Galpão de 1000 m²", pedido_md: "# Galpão",
    referencias: [{ obra_id: obras.obra, similaridade: "87.65432" }, { obra_id: obras.obra, similaridade: 91.5 }],
    itens: [
      item({ origens: [obras.b, obras.a, obras.a] }),
      item({ descricao: "Aço CA-50", unidade: "kg", quantidade: "0.5", custo_unitario: "0.01", estatistica_custo: "moda" }),
      item({ descricao: "Sem custo", custo_unitario: null, estatistica_custo: "media", ajustado: true, n_obras: 0 }),
      item({ descricao: "Terceiro", quantidade: 3, custo_unitario: 0.3333, estatistica_quantidade: "moda", estatistica_custo: null }),
    ],
  }));
  assert.equal(criado.status, 201, criado.texto);
  const { id } = criado.corpo as { id: string };
  const lido = registrar("detalhar", await chamar(lado.base, "GET", `/orcamentos/${id}`, h));
  const itens = lido.corpo.itens as { id: string }[];

  registrar("criar sem preco:ver", await chamar(lado.base, "POST", "/orcamentos", semPreco, { titulo: "Sem preço", pedido_texto: "", itens: [item()] }));
  registrar("criar sem orcamento:criar", await chamar(lado.base, "POST", "/orcamentos", engenheiro, { titulo: "x", pedido_texto: "", itens: [item()] }));
  registrar("criar obra de outra empresa", await chamar(lado.base, "POST", "/orcamentos", h,
    { titulo: "x", pedido_texto: "", referencias: [{ obra_id: obrasB.obra, similaridade: 1 }], itens: [item()] }));
  registrar("criar obra inexistente", await chamar(lado.base, "POST", "/orcamentos", h,
    { titulo: "x", pedido_texto: "", referencias: [{ obra_id: 2147483647, similaridade: 1 }], itens: [item()] }));
  registrar("criar origem pendente", await chamar(lado.base, "POST", "/orcamentos", h, { titulo: "x", pedido_texto: "", itens: [item({ origens: [obras.pendente] })] }));
  registrar("criar origem de outra empresa", await chamar(lado.base, "POST", "/orcamentos", h, { titulo: "x", pedido_texto: "", itens: [item({ origens: [obrasB.a] })] }));
  registrar("criar origem inexistente", await chamar(lado.base, "POST", "/orcamentos", h, { titulo: "x", pedido_texto: "", itens: [item({ origens: [9007199254740991] })] }));
  registrar("criar sem corpo", await chamar(lado.base, "POST", "/orcamentos", h));
  registrar("criar json inválido", await chamar(lado.base, "POST", "/orcamentos", h, "{"));
  registrar("criar 422", await chamar(lado.base, "POST", "/orcamentos", h, { titulo: "", pedido_texto: 1, referencias: [{}], itens: [{ descricao: "", quantidade: -1 }] }));
  registrar("criar sem token", await chamar(lado.base, "POST", "/orcamentos", { "X-Empresa-Id": a.id }, { titulo: "x" }));
  registrar("criar 422 sem permissão", await chamar(lado.base, "POST", "/orcamentos", engenheiro, { titulo: "" }));

  for (const [nome, corpo] of [
    ["editar status validado", { status: "validado" }],
    ["editar status enviado", { status: "enviado", titulo: "Novo título" }],
    ["editar pedido em branco", { pedido_texto: "   ", observacao: " nota " }],
    ["editar observação nula", { observacao: null }],
    ["editar status rascunho", { status: "rascunho" }],
    ["editar sem mudança", { titulo: "Novo título", status: "rascunho" }],
    ["editar título nulo", { titulo: null }],
    ["editar vazio", {}],
    ["editar status inválido", { status: "cancelado" }],
    ["editar aprovado", { status: "aprovado" }],
  ] as [string, object][]) registrar(nome, await chamar(lado.base, "PATCH", `/orcamentos/${id}`, h, corpo));
  registrar("editar sem permissão", await chamar(lado.base, "PATCH", `/orcamentos/${id}`, engenheiro, { titulo: "x" }));
  registrar("editar de outra empresa", await chamar(lado.base, "PATCH", `/orcamentos/${id}`, b.admin, { titulo: "x" }));
  registrar("editar inexistente", await chamar(lado.base, "PATCH", `/orcamentos/${randomUUID()}`, h, { titulo: "x" }));
  registrar("editar inexistente com título nulo", await chamar(lado.base, "PATCH", `/orcamentos/${randomUUID()}`, h, { titulo: null }));
  registrar("editar id inválido e corpo inválido", await chamar(lado.base, "PATCH", "/orcamentos/x", h, { status: "z" }));

  for (const [nome, corpo, headers] of [
    ["adicionar com custo", { descricao: " Pedreiro ", unidade: " h ", quantidade: "2.5", custo_unitario: "10.5" }, h],
    ["adicionar sem custo", { descricao: "Servente", unidade: "h", quantidade: 1 }, h],
    ["adicionar empate", { descricao: "Empate", unidade: "u", quantidade: "0.5", custo_unitario: "0.01" }, h],
    ["adicionar custo sem preco:ver", { descricao: "Pintor", unidade: "h", quantidade: "1", custo_unitario: "1" }, semPreco],
    ["adicionar sem custo e sem preco:ver", { descricao: "Pintor", unidade: "h", quantidade: "1" }, semPreco],
    ["adicionar quantidade zero", { descricao: "Zero", unidade: "", quantidade: 0, custo_unitario: 0 }, h],
    ["adicionar inválido", { descricao: "", unidade: "x".repeat(21), quantidade: "-1" }, h],
    ["adicionar sem permissão", { descricao: "x", unidade: "u", quantidade: 1 }, engenheiro],
    ["adicionar de outra empresa", { descricao: "x", unidade: "u", quantidade: 1 }, b.admin],
  ] as [string, object, Cabecalhos][]) registrar(nome, await chamar(lado.base, "POST", `/orcamentos/${id}/itens`, headers, corpo));
  registrar("adicionar inexistente", await chamar(lado.base, "POST", `/orcamentos/${randomUUID()}/itens`, h, { descricao: "x", unidade: "u", quantidade: 1 }));
  registrar("adicionar inexistente e sem preco:ver", await chamar(lado.base, "POST", `/orcamentos/${randomUUID()}/itens`, semPreco,
    { descricao: "x", unidade: "u", quantidade: 1, custo_unitario: 1 }));
  registrar("adicionar sem corpo", await chamar(lado.base, "POST", `/orcamentos/${id}/itens`, h));

  const [primeiro, segundo, terceiro, quarto] = itens.map(({ id: item }) => item);
  for (const [nome, item, corpo, headers] of [
    ["item quantidade", primeiro, { quantidade: "20" }, h],
    ["item mesma quantidade em outra escala", primeiro, { quantidade: "20.0000" }, h],
    ["item custo", primeiro, { custo_unitario: 500 }, h],
    ["item custo nulo", segundo, { custo_unitario: null }, h],
    ["item custo de volta", segundo, { custo_unitario: "0.0049" }, h],
    ["item custo nulo em item sem custo", terceiro, { custo_unitario: null }, h],
    ["item textos", terceiro, { descricao: " Novo ", unidade: "", justificativa: "porque sim" }, h],
    ["item justificativa vazia", terceiro, { justificativa: "" }, h],
    ["item só justificativa", quarto, { justificativa: " ajuste " }, h],
    ["item descrição nula", quarto, { descricao: null }, h],
    ["item quantidade nula é ignorada", quarto, { quantidade: null }, h],
    ["item custo sem preco:ver", quarto, { custo_unitario: "1" }, semPreco],
    ["item custo nulo sem preco:ver", quarto, { custo_unitario: null }, semPreco],
    ["item texto sem preco:ver", quarto, { descricao: "Sem preço" }, semPreco],
    ["item vazio", quarto, {}, h],
    ["item inválido", quarto, { quantidade: "-1", custo_unitario: "x" }, h],
    ["item sem permissão", quarto, { descricao: "x" }, engenheiro],
    ["item de outra empresa", quarto, { descricao: "x" }, b.admin],
    ["item inexistente", randomUUID(), { descricao: "x" }, h],
    ["item sem projeto:ver", quarto, { descricao: "Sem projeto" }, semProjeto],
  ] as [string, string, object, Cabecalhos][]) registrar(nome, await chamar(lado.base, "PATCH", `/orcamentos/${id}/itens/${item}`, headers, corpo));
  registrar("item de orçamento inexistente", await chamar(lado.base, "PATCH", `/orcamentos/${randomUUID()}/itens/${quarto}`, h, { descricao: "x" }));
  registrar("item ids inválidos", await chamar(lado.base, "PATCH", "/orcamentos/x/itens/y", h, { quantidade: -1 }));
  registrar("detalhar sem projeto:ver", await chamar(lado.base, "GET", `/orcamentos/${id}`, semProjeto));
  registrar("detalhar sem preco:ver", await chamar(lado.base, "GET", `/orcamentos/${id}`, semPreco));

  const remocao = registrar("remover", await chamar(lado.base, "DELETE", `/orcamentos/${id}/itens/${quarto}`, h), false);
  assert.equal(remocao.texto, "");
  passos.push(["remover cabeçalho", 0, remocao.tipo === null ? "sem content-type" : "com content-type"]);
  registrar("remover de novo", await chamar(lado.base, "DELETE", `/orcamentos/${id}/itens/${quarto}`, h));
  registrar("remover de outra empresa", await chamar(lado.base, "DELETE", `/orcamentos/${id}/itens/${primeiro}`, b.admin));
  registrar("remover sem permissão", await chamar(lado.base, "DELETE", `/orcamentos/${id}/itens/${primeiro}`, engenheiro));
  registrar("remover orçamento inexistente", await chamar(lado.base, "DELETE", `/orcamentos/${randomUUID()}/itens/${primeiro}`, h));
  registrar("remover ids inválidos", await chamar(lado.base, "DELETE", "/orcamentos/x/itens/y", h));
  const fim = registrar("detalhar no fim", await chamar(lado.base, "GET", `/orcamentos/${id}`, h));
  for (const { id: restante } of fim.corpo.itens as { id: string }[]) {
    registrar("remover restante", await chamar(lado.base, "DELETE", `/orcamentos/${id}/itens/${restante}`, h), false);
  }
  const vazio = registrar("detalhar sem itens", await chamar(lado.base, "GET", `/orcamentos/${id}`, h));
  assert.equal(vazio.corpo.total, null);

  registrar("criar segundo", await chamar(lado.base, "POST", "/orcamentos", h, { titulo: "Segundo", pedido_texto: "x", itens: [item({ custo_unitario: null })] }));
  registrar("listar", await chamar(lado.base, "GET", "/orcamentos", h));
  return { passos, instantaneo: await instantaneo(a.id, normalizar), empresa: a.id };
}

test("as escritas de orçamento do NestJS respondem e gravam como o legado, lado a lado na mesma base", { skip: !nest || !legado || !auth }, async () => {
  assert.match(nest!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  assert.match(legado!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const dele = await roteiro({ nome: "legado", base: legado! });
  const nosso = await roteiro({ nome: "nest", base: nest! });
  assert.equal(nosso.passos.length, dele.passos.length);
  const divergencias = nosso.passos.flatMap((passo, i) => {
    const esperado = JSON.stringify(dele.passos[i]);
    const atual = JSON.stringify(passo);
    if (esperado === atual) return [];
    const ponto = [...esperado].findIndex((caractere, posicao) => caractere !== atual[posicao]);
    return [`${passo[0]} @${ponto}\n  legado: …${esperado.slice(Math.max(0, ponto - 60), ponto + 120)}\n  nest:   …${atual.slice(Math.max(0, ponto - 60), ponto + 120)}`];
  });
  assert.deepEqual(divergencias, []);
  assert.deepEqual(nosso.instantaneo, dele.instantaneo);
});

test("origem fora do intervalo de bigint é tratada como item não encontrado (o legado responde 500)", { skip: !nest || !auth }, async () => {
  const lado = { nome: "nest", base: nest! };
  const { admin } = await empresa(lado, `int64-${randomUUID().slice(0, 8)}`);
  const resposta = await chamar(lado.base, "POST", "/orcamentos", admin, { titulo: "x", pedido_texto: "", itens: [item({ origens: [1e19] })] });
  assert.equal(resposta.status, 400);
  assert.equal(resposta.corpo.detail, "Item de origem não encontrado ou ainda não revisado");
});

async function ambiente(lado: Lado) {
  const sufixo = randomUUID().slice(0, 8);
  const a = await empresa(lado, `conc-${sufixo}`);
  const outra = await empresa(lado, `conc-b-${sufixo}`);
  const obras = await semear(a.id);
  const criado = await chamar(lado.base, "POST", "/orcamentos", a.admin, {
    titulo: "Concorrência", pedido_texto: "x",
    itens: Array.from({ length: 6 }, (_, i) => item({ descricao: `Item ${i}`, quantidade: String(i + 1), custo_unitario: "10.25", origens: i === 0 ? [obras.a] : [] })),
  });
  assert.equal(criado.status, 201, criado.texto);
  const id = criado.corpo.id as string;
  const itens = (await chamar(lado.base, "GET", `/orcamentos/${id}`, a.admin)).corpo.itens as { id: string }[];
  return { a, outra, id, itens };
}

async function somaNoBanco(id: string) {
  const { rows: [linha] } = await banco.query<{ total: string | null; soma: string | null; itens: number; ordens: number }>(`
    SELECT o.total::text AS total, (SELECT round(sum(quantidade * custo_unitario), 2)::text FROM orcamento_item WHERE orcamento_id = o.id) AS soma,
           (SELECT count(*)::int FROM orcamento_item WHERE orcamento_id = o.id) AS itens,
           (SELECT count(DISTINCT ordem)::int FROM orcamento_item WHERE orcamento_id = o.id) AS ordens
    FROM orcamento o WHERE o.id = $1`, [id]);
  return linha;
}

test("edições simultâneas dos itens do mesmo orçamento não perdem atualização nem quebram o total", { skip: !nest || !auth }, async () => {
  const lado = { nome: "nest", base: nest! };
  const { a, outra, id, itens } = await ambiente(lado);
  const h = a.admin;

  const respostas = await Promise.all([
    ...itens.slice(0, 5).map(({ id: item }, i) => chamar(lado.base, "PATCH", `/orcamentos/${id}/itens/${item}`, h, { quantidade: String(100 + i), justificativa: `r${i}` })),
    ...Array.from({ length: 4 }, (_, i) => chamar(lado.base, "POST", `/orcamentos/${id}/itens`, h, { descricao: `Manual ${i}`, unidade: "h", quantidade: String(i + 1), custo_unitario: "3.5" })),
    chamar(lado.base, "DELETE", `/orcamentos/${id}/itens/${itens[5].id}`, h),
    chamar(lado.base, "PATCH", `/orcamentos/${id}`, h, { status: "validado" }),
    chamar(lado.base, "PATCH", `/orcamentos/${id}/itens/${itens[0].id}`, outra.admin, { quantidade: "1" }),
  ]);
  const status = respostas.map(({ status }) => status);
  assert.deepEqual(status, [200, 200, 200, 200, 200, 201, 201, 201, 201, 204, 200, 404]);

  const depois = await somaNoBanco(id);
  assert.equal(depois.total, depois.soma);
  assert.equal(depois.itens, depois.ordens, "a ordem dos itens não pode repetir");
  const { rows: ajustados } = await banco.query<{ quantidade: string; justificativa_ajuste: string | null }>(
    "SELECT quantidade::text, justificativa_ajuste FROM orcamento_item WHERE orcamento_id = $1 AND estatistica <> 'manual' ORDER BY ordem", [id]);
  assert.equal(ajustados.length, 5);
  for (const [i, linha] of ajustados.entries()) {
    assert.equal(linha.quantidade, `${100 + i}.0000`, "toda edição concorrente foi aplicada");
    assert.equal(linha.justificativa_ajuste, `r${i}`);
  }
  const final = (await chamar(lado.base, "GET", `/orcamentos/${id}`, h)).corpo;
  assert.equal(final.total, depois.total);
  assert.equal(final.status, "validado");
});

test("a mesma coluna editada por vários clientes termina com um dos valores enviados e o total certo", { skip: !nest || !auth }, async () => {
  const lado = { nome: "nest", base: nest! };
  const { a, id, itens } = await ambiente(lado);
  const valores = Array.from({ length: 12 }, (_, i) => String(200 + i));
  const respostas = await Promise.all(valores.map((quantidade) => chamar(lado.base, "PATCH", `/orcamentos/${id}/itens/${itens[1].id}`, a.admin, { quantidade })));
  assert.ok(respostas.every(({ status }) => status === 200));
  const { rows: [linha] } = await banco.query<{ quantidade: string }>("SELECT quantidade::text FROM orcamento_item WHERE id = $1", [itens[1].id]);
  assert.ok(valores.map((v) => `${v}.0000`).includes(linha.quantidade));
  const { total, soma } = await somaNoBanco(id);
  assert.equal(total, soma);
  const respondidos = respostas.map(({ corpo }) => (corpo.itens as { id: string; quantidade: string }[]).find((i) => i.id === itens[1].id)?.quantidade);
  assert.ok(respondidos.every((q) => valores.map((v) => `${v}.0000`).includes(q as string)));
});

test("códigos de orçamentos criados ao mesmo tempo são sequenciais e únicos por empresa", { skip: !nest || !auth }, async () => {
  const lado = { nome: "nest", base: nest! };
  const sufixo = randomUUID().slice(0, 8);
  const a = await empresa(lado, `codigo-a-${sufixo}`);
  const b = await empresa(lado, `codigo-b-${sufixo}`);
  const novo = () => ({ titulo: "Paralelo", pedido_texto: "", itens: [item()] });
  const respostas = await Promise.all([
    ...Array.from({ length: 10 }, () => chamar(lado.base, "POST", "/orcamentos", a.admin, novo())),
    ...Array.from({ length: 3 }, () => chamar(lado.base, "POST", "/orcamentos", b.admin, novo())),
  ]);
  assert.deepEqual(respostas.map(({ status }) => status), Array(13).fill(201));
  const ano = new Date().getUTCFullYear();
  const codigos = (indices: number[]) => indices.map((i) => respostas[i].corpo.codigo as string).sort();
  assert.deepEqual(codigos([...Array(10).keys()]), Array.from({ length: 10 }, (_, i) => `ORC-${ano}-${String(i + 1).padStart(4, "0")}`));
  assert.deepEqual(codigos([10, 11, 12]), [1, 2, 3].map((i) => `ORC-${ano}-000${i}`));
});
