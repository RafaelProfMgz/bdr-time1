import assert from "node:assert/strict";
import { test } from "node:test";
import {
  avaliarLinhas, camposAlterados, CAMPOS_FORNECEDOR, interpretarFornecedor, nomeComparavel, type FornecedorExistente,
} from "./importacao-fornecedores";
import { chaveDoLote, type LinhaDoLote } from "./importacao/lote";
import { errosDoMapeamento, sugerirMapeamento } from "./importacao/mapeamento";
import type { CelulaLida } from "./importacao/planilha";

const t = (texto: string): CelulaLida => ({ tipo: "texto", texto });
const n = (numero: number): CelulaLida => ({ tipo: "numero", texto: Number.isInteger(numero) ? numero.toFixed(0) : String(numero), numero });

function linha(numero: number, celulas: Record<string, CelulaLida | null>, extra: Partial<LinhaDoLote> = {}): LinhaDoLote {
  return { numero, celulas, edicoes: {}, excluida: false, acao: null, alvo: null, resultado: null, entidade_id: null, ...extra };
}

const existente = (dados: Partial<FornecedorExistente>): FornecedorExistente => ({
  id: "f-1", razao_social: "Cadastrado Exemplo Ltda", nome_fantasia: null, cnpj: null, contato: null, email: null, telefone: null,
  cidade: null, uf: null, ativo: true, versao: "v1", ...dados,
});

const mensagens = (celulas: Record<string, CelulaLida | null>, numero = 12) =>
  interpretarFornecedor(linha(numero, celulas)).mensagens.map((m) => `${m.nivel}:${m.campo}:${m.mensagem}`);

test("razão social é obrigatória e a mensagem traz a linha", () => {
  assert.deepEqual(mensagens({ razao_social: t("   ") }), ["erro:razao_social:Linha 12: razão social não informada."]);
  assert.deepEqual(mensagens({}), ["erro:razao_social:Linha 12: razão social não informada."]);
  assert.deepEqual(mensagens({ razao_social: t("A".repeat(201)) }), ["erro:razao_social:Linha 12: razão social tem 201 caracteres; o máximo é 200."]);
});

test("campos opcionais vazios ficam null, nunca presumidos; ativo ausente fica null", () => {
  const { valores, mensagens: lista } = interpretarFornecedor(linha(2, { razao_social: t(" Exemplo "), cidade: t("  ") }));
  assert.deepEqual(valores, {
    razao_social: "Exemplo", nome_fantasia: null, cnpj: null, contato: null, email: null, telefone: null, cidade: null, uf: null, ativo: null,
  });
  assert.deepEqual(lista, []);
});

test("CNPJ é texto: pontuação sai, zeros à esquerda ficam e os dígitos são conferidos", () => {
  assert.equal(interpretarFornecedor(linha(2, { razao_social: t("X"), cnpj: t("00.990.011/0001-66") })).valores.cnpj, "00990011000166");
  assert.deepEqual(mensagens({ razao_social: t("X"), cnpj: t("00.990.011/0001-67") }), ["erro:cnpj:Linha 12: CNPJ inválido: confira os dígitos."]);
  assert.deepEqual(mensagens({ razao_social: t("X"), cnpj: t("1234") }), ["erro:cnpj:Linha 12: o CNPJ deve ter 14 dígitos; tem 4."]);
  assert.deepEqual(mensagens({ razao_social: t("X"), cnpj: t("CNPJ 123") }),
    ["erro:cnpj:Linha 12: o CNPJ deve ter só números (pontos, barra e traço são aceitos)."]);
});

test("CNPJ numérico que perdeu zeros ou precisão gera erro sem adivinhar; numérico completo gera alerta", () => {
  const curto = interpretarFornecedor(linha(5, { razao_social: t("X"), cnpj: n(990011000166) }));
  assert.equal(curto.valores.cnpj, "990011000166");
  assert.match(curto.mensagens[0].mensagem, /^Linha 5: o CNPJ veio como número com 12 dígitos e pode ter perdido zeros/);
  assert.deepEqual(mensagens({ razao_social: t("X"), cnpj: n(11444777000161) }), ["alerta:cnpj:Linha 12: o CNPJ veio como número; confira se está completo."]);
  assert.match(mensagens({ razao_social: t("X"), cnpj: n(1.1444777e13 + 0.5) })[0], /perdeu precisão/);
  assert.match(mensagens({ razao_social: t("X"), cnpj: t("1,14448E+13") })[0], /notação científica/);
  assert.equal(interpretarFornecedor(linha(5, { razao_social: t("X"), cnpj: t("1,14448E+13") })).valores.cnpj, null);
});

test("e-mail, telefone, UF e ativo", () => {
  const ok = interpretarFornecedor(linha(3, {
    razao_social: t("X"), email: t("compras@example.test"), telefone: t("(11) 0000-0000"), uf: t(" sp "), ativo: t("Não"),
  }));
  assert.deepEqual([ok.valores.email, ok.valores.telefone, ok.valores.uf, ok.valores.ativo], ["compras@example.test", "(11) 0000-0000", "SP", false]);
  assert.deepEqual(ok.mensagens, []);
  assert.equal(interpretarFornecedor(linha(3, { razao_social: t("X"), ativo: t("sim") })).valores.ativo, true);
  assert.equal(interpretarFornecedor(linha(3, { razao_social: t("X"), ativo: { tipo: "booleano", texto: "FALSO", valor: false } })).valores.ativo, false);
  assert.deepEqual(mensagens({ razao_social: t("X"), email: t("sem-arroba"), uf: t("XX"), ativo: t("talvez") }), [
    "erro:email:Linha 12: e-mail inválido (sem-arroba).",
    "erro:uf:Linha 12: UF \"XX\" não é uma sigla válida.",
    "erro:ativo:Linha 12: ativo deve ser \"sim\" ou \"não\" (veio \"talvez\").",
  ]);
  assert.deepEqual(mensagens({ razao_social: t("X"), telefone: n(11999990000) }),
    ["alerta:telefone:Linha 12: o telefone veio como número; confira se não perdeu zeros ou o DDD."]);
  assert.match(mensagens({ razao_social: t("X"), telefone: t("9".repeat(31)) })[0], /telefone tem 31 caracteres; o máximo é 30/);
});

test("fórmula sem valor e erro de célula ficam ausentes com alerta", () => {
  const lida = interpretarFornecedor(linha(4, {
    razao_social: { tipo: "formula_sem_valor", texto: "=A1" }, cidade: { tipo: "erro", texto: "#N/A" },
  }));
  assert.equal(lida.valores.razao_social, null);
  assert.equal(lida.valores.cidade, null);
  assert.deepEqual(lida.mensagens.map((m) => m.mensagem), [
    "Linha 4: razão social é uma fórmula sem valor calculado (=A1); digite o valor.",
    "Linha 4: razão social não informada.",
    "Linha 4: cidade tem erro na célula (#N/A); corrija o valor.",
  ]);
});

test("edição da prévia vale como texto e limpar um campo deixa null", () => {
  const editada = interpretarFornecedor(linha(2, { razao_social: t("Antiga"), cidade: t("Curitiba") }, {
    edicoes: { razao_social: "Nova Exemplo", cidade: null, cnpj: "11.444.777/0001-61" },
  }));
  assert.deepEqual([editada.valores.razao_social, editada.valores.cidade, editada.valores.cnpj], ["Nova Exemplo", null, "11444777000161"]);
});

test("duplicados: CNPJ repetido no arquivo é erro; CNPJ já cadastrado pede ignorar ou atualizar", () => {
  const cadastrado = existente({ id: "f-9", cnpj: "11444777000161", razao_social: "Já Existe", cidade: "Curitiba" });
  const linhas = [
    linha(2, { razao_social: t("Primeira"), cnpj: t("00990011000166") }),
    linha(3, { razao_social: t("Repetida"), cnpj: t("00.990.011/0001-66") }),
    linha(4, { razao_social: t("Já Existe Nova"), cnpj: t("11444777000161"), cidade: t("") }),
    linha(5, { razao_social: t("Já Existe Nova"), cnpj: t("11444777000161") }, { excluida: true }),
  ];
  const [primeira, repetida, duplicada, excluida] = avaliarLinhas(linhas, [cadastrado]);
  assert.equal(primeira.status, "novo");
  assert.equal(repetida.status, "erro");
  assert.match(repetida.mensagens.at(-1)!.mensagem, /^Linha 3: CNPJ repetido na linha 2 do arquivo/);
  assert.equal(duplicada.status, "duplicado");
  assert.equal(duplicada.pendente, true);
  assert.equal(duplicada.existente?.id, "f-9");
  assert.deepEqual(duplicada.alteracoes, ["razao_social"]);
  assert.deepEqual([excluida.status, excluida.pendente], ["excluida", false]);
  for (const acao of ["ignorar", "atualizar"]) {
    assert.equal(avaliarLinhas([{ ...linhas[2], acao }], [cadastrado])[0].pendente, false, acao);
  }
});

test("sem CNPJ, nome parecido gera alerta e não bloqueia", () => {
  const cadastrado = existente({ razao_social: "Açoforte Exemplo LTDA" });
  const [contraCadastro, contraArquivo, outra] = avaliarLinhas([
    linha(2, { razao_social: t("Acoforte Exemplo Ltda.") }),
    linha(3, { razao_social: t("açoforte exemplo") }),
    linha(4, { razao_social: t("Outra Empresa"), cnpj: t("00990011000166") }),
  ], [cadastrado]);
  assert.equal(contraCadastro.status, "alerta");
  assert.equal(contraCadastro.pendente, false);
  assert.match(contraCadastro.mensagens[0].mensagem, /^Linha 2: já existe o fornecedor "Açoforte Exemplo LTDA" com nome parecido/);
  assert.ok(contraArquivo.mensagens.some((m) => /nome parecido com o da linha 2 do arquivo/.test(m.mensagem)));
  assert.equal(outra.status, "novo");
  assert.equal(nomeComparavel("Exemplo S/A"), nomeComparavel("EXEMPLO S.A."));
});

test("atualização só muda campos preenchidos e diferentes", () => {
  const cadastrado = existente({ cnpj: "11444777000161", cidade: "Curitiba", ativo: false, email: "a@example.test" });
  const { valores } = interpretarFornecedor(linha(2, {
    razao_social: t("Cadastrado Exemplo Ltda"), cnpj: t("11444777000161"), cidade: t(""), ativo: t("sim"), email: t("b@example.test"),
  }));
  assert.deepEqual(camposAlterados(valores, cadastrado), ["email", "ativo"]);
});

test("mapeamento: sugestão pelos cabeçalhos e validação", () => {
  const cabecalhos = ["Nome da empresa", "C.N.P.J.", "E-mail", "Município", null, "Situação"];
  const sugerido = sugerirMapeamento(cabecalhos, CAMPOS_FORNECEDOR);
  assert.deepEqual(sugerido, {
    razao_social: 0, nome_fantasia: null, cnpj: 1, contato: null, email: 2, telefone: null, cidade: 3, uf: null, ativo: null,
  });
  assert.deepEqual(errosDoMapeamento(sugerido, CAMPOS_FORNECEDOR, 6), []);
  assert.deepEqual(errosDoMapeamento({ cnpj: 1, email: 1, uf: 9, extra: 0 }, CAMPOS_FORNECEDOR, 6).map((e) => e.mensagem), [
    "Campo desconhecido: extra.",
    "Associe uma coluna a Razão social.",
    "A mesma coluna foi associada a CNPJ e a E-mail.",
    "A coluna escolhida para UF não existe no arquivo.",
  ]);
});

test("chave do lote não depende da ordem das chaves do mapeamento e muda com o mapeamento ou a aba", () => {
  const leitura = { formato: "xlsx" as const, aba: "A", linha_cabecalho: 1, separador: null };
  const um = chaveDoLote("fornecedor", "h", leitura, { razao_social: 0, cnpj: 1 }, CAMPOS_FORNECEDOR);
  assert.equal(um, chaveDoLote("fornecedor", "h", leitura, { cnpj: 1, razao_social: 0, uf: null }, CAMPOS_FORNECEDOR));
  assert.notEqual(um, chaveDoLote("fornecedor", "h", leitura, { razao_social: 0, cnpj: 2 }, CAMPOS_FORNECEDOR));
  assert.notEqual(um, chaveDoLote("fornecedor", "h", { ...leitura, aba: "B" }, { razao_social: 0, cnpj: 1 }, CAMPOS_FORNECEDOR));
  assert.notEqual(um, chaveDoLote("fornecedor", "outro", leitura, { razao_social: 0, cnpj: 1 }, CAMPOS_FORNECEDOR));
});
