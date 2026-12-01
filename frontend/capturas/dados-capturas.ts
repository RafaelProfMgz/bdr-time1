import { DETALHES, EMPRESA, USUARIO, type Rota } from "../e2e/api-simulada";

const origem = (arq: string, aba: string, linha: number, coluna: number | null = null) => ({ documento_id: 7, nome_arquivo: arq, aba, linha, coluna });

const TIPOLOGIAS = ["Armazém graneleiro", "Galpão industrial", "Armazém graneleiro", "Centro de distribuição", "Armazém graneleiro", "Galpão industrial", "Silo vertical", "Armazém graneleiro"];
const CIDADES: [string, string][] = [["Cidade Fictícia", "MT"], ["Vila Exemplo", "GO"], ["Porto Modelo", "MS"], ["Campo Teste", "PR"], ["Serra Imaginária", "MG"], ["Vale Ilustrativo", "RS"], ["Rio Amostra", "BA"], ["Planalto Demo", "SP"]];
const FUNDACOES = ["Estaca hélice contínua", "Sapata", "Estaca pré-moldada", "Radier", "Estaca hélice contínua", "Sapata", "Tubulão", "Estaca hélice contínua"];

const OBRAS = TIPOLOGIAS.map((tipologia, i) => {
  const [cidade, uf] = CIDADES[i];
  const area = 3200 + i * 650;
  return {
    id: i + 1, nome: `${tipologia.split(" ")[0]} Fictício ${["Norte", "Sul", "Leste", "Oeste", "Centro", "Alfa", "Beta", "Gama"][i]}`,
    tipologia, cidade, uf, ano: 2017 + i, area_m2: String(area), status: i === 6 ? "pendente" : "revisado",
    comprimento: String(80 + i * 6), largura: String(40 + i * 2), altura: String(10 + (i % 3)),
    capacidade: i === 3 ? null : String(30000 + i * 7500), fundacao: FUNDACOES[i], arquivo: `memorial-${i + 1}.pdf`,
  };
});
const resumoObra = ({ id, nome, tipologia, cidade, uf, ano, area_m2, status, capacidade, fundacao }: (typeof OBRAS)[number]) => ({ id, nome, tipologia, cidade, uf, ano, area_m2, status, capacidade, fundacao });

const MATERIAIS: [string, string, number, number][] = [
  ["Concreto fck 30 MPa", "m3", 0.045, 520], ["Aço CA-50", "kg", 3.1, 8.9], ["Telha metálica trapezoidal", "m2", 1.08, 78], ["Estaca hélice contínua Ø40", "m", 0.22, 96],
  ["Forma de madeira compensada", "m2", 0.7, 64], ["Pilar pré-moldado", "un", 0.012, 5400], ["Piso industrial e=15 cm", "m2", 0.95, 118], ["Perfil metálico W200", "kg", 14, 11.4],
  ["Chumbador químico M20", "un", 0.05, 62], ["Calha de chapa galvanizada", "m", 0.09, 210],
];
const itensDe = (o: (typeof OBRAS)[number]) => MATERIAIS.map(([descricao, unidade, fator, preco], k) => ({
  id: `${o.id}0${k}`, descricao, unidade, quantidade: String(Math.round(Number(o.area_m2) * fator * 100) / 100),
  custo_unitario: k === 9 && o.id % 3 === 0 ? null : String((preco * (1 + (o.id % 4) * 0.03)).toFixed(2)),
  nome_arquivo: `orcamento-${o.id}.xlsx`, revisao: "R01", aba: "Orçamento", linha: 10 + k,
}));
const DETALHE_OBRA = Object.fromEntries(OBRAS.map((o) => [String(o.id), { ...o, itens: itensDe(o) }]));
Object.assign(DETALHES, DETALHE_OBRA);

const ARMAZENS = OBRAS.filter((o) => o.tipologia === "Armazém graneleiro").map((o, i) => ({
  id: i + 1, obra_id: o.id, obra_nome: o.nome, obra_referencia: `AG-${o.ano}-${String(i + 1).padStart(2, "0")}`, ano: o.ano,
  parede: "Painel pré-moldado", vao: String(30 + i * 2), comprimento: o.comprimento, projeto: `PRJ-${100 + i}`, tipo: "Fundo plano", produto: ["Soja", "Milho", "Trigo", "Soja"][i % 4],
  area: o.area_m2, capacidade: o.capacidade, tipo_estaca: i % 2 ? "Pré-moldada" : "Hélice contínua", peso_aco_total: String(42000 + i * 3100), taxa_aco_m2: String((11.8 + i * 0.4).toFixed(2)),
  status: i === 2 ? "pendente" : "aprovado", origem: origem("armazens-graneleiros.xlsx", "Armazéns", 6 + i, 3),
}));
const PARAMETROS = [
  ["Geometria", "Vão livre", "vao_livre", "32"], ["Geometria", "Pé-direito", "pe_direito", "11.5"], ["Estrutura", "Taxa de aço", "taxa_aco", "12.4"],
  ["Estrutura", "Fck do concreto", "fck", "30"], ["Fundação", "Estacas", "estacas", "186"], [null, "Cobertura", "cobertura", null],
].map(([grupo, indicador, chave, valor], k) => ({ grupo, indicador, chave, valor, valor_texto: valor === null ? "Telha trapezoidal TP40" : null, status: "aprovado", coluna: 4 + k }));

const FORNECEDORES = [
  ["Aços Exemplo Ltda", "Aços Exemplo", "11222333000181", "Cidade Fictícia", "MT"], ["Concreteira Modelo S.A.", "Concreto Modelo", "45997418000153", "Vila Exemplo", "GO"],
  ["Estruturas Metálicas Teste Ltda", "MetalTeste", "11444777000161", "Porto Modelo", "MS"], ["Telhas Imaginárias EIRELI", null, "07526557000100", "Campo Teste", "PR"],
  ["Estaqueamento Demo Ltda", "EstacaDemo", "33000167000101", "Serra Imaginária", "MG"], ["Pré-Moldados Amostra Ltda", "PréAmostra", "60701190000104", "Rio Amostra", "BA"],
].map(([razao_social, nome_fantasia, cnpj, cidade, uf], i) => ({ id: `f0000000-0000-4000-8000-00000000000${i + 1}`, razao_social, nome_fantasia, cnpj, cidade, uf, ativo: i !== 4, n_insumos: 4 + i * 3, n_arquivos: i % 3 }));
const detalheFornecedor = (f: (typeof FORNECEDORES)[number], i: number) => ({
  ...f, contato: "Contato Fictício", email: `comercial${i + 1}@fornecedor-exemplo.test`, telefone: `(65) 3000-${1000 + i}`, pode_ver_precos: true,
  precos: MATERIAIS.slice(0, 6).map(([descricao, unidade, , preco], k) => ({
    insumo_id: `i${k}`, codigo: `INS-${100 + k}`, descricao, unidade, codigo_no_fornecedor: `F${i}${k}`, preco: String((preco * (1.02 + i * 0.015)).toFixed(2)), vigente_desde: `2026-0${1 + (k % 9)}-15`,
  })),
});

const PRECOS = MATERIAIS.flatMap(([descricao, unidade, , preco], k) => [
  { id: 500 + k, fonte: "planilha", categoria: ["Estrutura", "Cobertura", "Fundação", "Piso"][k % 4], centro_custo_codigo: `0${1 + (k % 4)}.0${k}`, descricao, unidade, preco_unitario: String(preco), quantidade: String(100 + k * 40),
    fornecedor: null, vigente_desde: "2026-03-01", status: k % 4 === 0 ? "pendente" : "aprovado", origem: origem("orcamento-1.xlsx", "Orçamento", 10 + k, 6), importacao: null },
  { id: null, fonte: "fornecedor", categoria: null, centro_custo_codigo: null, descricao, unidade, preco_unitario: String((preco * 1.05).toFixed(2)), quantidade: null,
    fornecedor: FORNECEDORES[k % FORNECEDORES.length].razao_social, vigente_desde: "2026-05-10", status: null, origem: null, importacao: null },
]);

const STATUS_ORC = ["aprovado", "enviado", "validado", "rascunho", "recusado", "aprovado", "enviado", "aprovado", "recusado", "validado"];
const CLIENTES = ["Cooperativa Fictícia Agro", "Grãos Modelo S.A.", "Logística Exemplo Ltda", "Fazenda Imaginária", "Agroindustrial Demo", "Terminal Teste"];
const ORCAMENTOS = STATUS_ORC.map((status, i) => ({
  id: `o0000000-0000-4000-8000-0000000000${String(i + 1).padStart(2, "0")}`, codigo: `ORC-2026-${String(i + 1).padStart(3, "0")}`,
  titulo: `${TIPOLOGIAS[i % 8]} ${3000 + i * 500} m² em ${CIDADES[i % 8][1]}`, status, criado_em: `2026-${String(1 + (i % 11)).padStart(2, "0")}-${String(3 + i * 2).padStart(2, "0")}T14:00:00Z`,
  total: i === 3 ? null : String(2_400_000 + i * 385_000), autor: ["Pessoa de Teste", "Orçamentista Fictício", "Engenheira Exemplo"][i % 3], n_itens: 8 + i, itens_sem_custo: i === 3 ? 3 : 0, cliente: CLIENTES[i % 6],
}));
const fichaOrcamento = (o: (typeof ORCAMENTOS)[number], idx: number) => ({
  ...o, pedido_texto: "Armazém graneleiro com 5.000 m², fundação em estacas e cobertura metálica, em Mato Grosso.", observacao: "Valores de referência, sujeitos a revisão do orçamentista.",
  referencias: OBRAS.slice(0, 3).map((ob, k) => ({ obra_id: ob.id, obra_nome: ob.nome, similaridade: String(((92 - k * 9) / 100).toFixed(2)) })),
  itens: MATERIAIS.slice(0, 8).map(([descricao, unidade, fator, preco], k) => ({
    id: `it${idx}${k}`, descricao, unidade, quantidade: String(Math.round(5000 * fator * 100) / 100), custo_unitario: o.itens_sem_custo && k > 4 ? null : String(preco),
    estatistica: k % 2 ? "mediana" : "media", estatistica_custo: o.itens_sem_custo && k > 4 ? null : "mediana", ajustado: k === 2, n_obras: 3,
    origens: OBRAS.slice(0, 2).map((ob) => ({ obra_id: ob.id, obra_nome: ob.nome, item_planilha_id: `${ob.id}0${k}`, nome_arquivo: `orcamento-${ob.id}.xlsx`, revisao: "R01", aba: "Orçamento", linha: 10 + k })),
  })),
  pode_ver_precos: true,
});

const PROPOSTAS = Array.from({ length: 36 }, (_, i) => ({
  id: `p0000000-0000-4000-8000-0000000000${String(i + 1).padStart(2, "0")}`, ano: 2024 + (i % 3), numero: String(100 + i), cliente: CLIENTES[i % 6], obra: `Obra ${TIPOLOGIAS[i % 8]}`,
  municipio: CIDADES[i % 8][0], estado: CIDADES[i % 8][1], status: ["aprovado", "recusado", "enviado", "aprovado", "validado", "rascunho"][i % 6],
  categoria: ["Agro", "Indústria", "Logística"][i % 3], orcamentista: ["Orçamentista Fictício", "Engenheira Exemplo", "Pessoa de Teste"][i % 3],
  solicitacao: `202${4 + (i % 3)}-0${1 + (i % 9)}-05`, entrega: `202${4 + (i % 3)}-0${1 + (i % 9)}-${12 + (i % 14)}`,
  area: String(2500 + i * 180), concreto: i % 7 === 0 ? null : String(800 + i * 25), aco: String(60000 + i * 1800),
}));

const baseObra = (id: string) => {
  const o = OBRAS[Number(id) - 1];
  return { obra_id: o.id, o };
};

const rota = (re: RegExp, fn: (m: RegExpExecArray, u: URL) => unknown): Rota => (r, u) => {
  if (r.method() !== "GET") return undefined;
  const m = re.exec(u.pathname);
  return m ? { json: fn(m, u) } : undefined;
};
const pagina = <T,>(lista: T[], u: URL) => {
  const off = Number(u.searchParams.get("offset") ?? 0);
  const lim = Number(u.searchParams.get("limite") ?? 50);
  return lista.slice(off, off + lim);
};

export const rotasExtras: Rota[] = [
  rota(/^\/referencias$/, () => OBRAS.map(({ id, nome, tipologia, cidade, uf, ano, area_m2, status, comprimento, largura, altura, capacidade, fundacao, arquivo }) =>
    ({ id, nome, tipologia, cidade, uf, ano, area_m2, status, comprimento, largura, altura, capacidade, fundacao, arquivo }))),
  rota(/^\/referencias\/(\d+)$/, (m) => DETALHE_OBRA[m[1]]),
  rota(/^\/obras$/, () => OBRAS.map(resumoObra)),
  rota(/^\/obras\/(\d+)\/historico$/, (m) => {
    const b = baseObra(m[1]);
    return {
      obra_id: b.obra_id, pode_ver_precos: true,
      indicadores: [["Taxa de aço", "11.8"], ["Concreto por área", "0.21"], ["Custo direto por área", "1840.50"], ["Margem de contribuição", "18.4"]].map(([indicador, valor], k) => ({
        grupo: k < 2 ? "Quantitativos" : "Financeiro", indicador, chave: `ind_${k}`, valor, valor_texto: null, status: "aprovado", fonte: ["quantitativos_globais", "historico_geral", "historico_concreto", "historico_margens"][k], origem: origem("historico-geral.xlsx", "Indicadores", 4 + k, 5),
      })),
      custos: [["01", "Fundação", "Estacas", 640000], ["02", "Estrutura", "Pré-moldados", 1280000], ["03", "Cobertura", "Telhas e calhas", 760000], ["04", "Piso", "Piso industrial", 520000]].map(([cod, familia, desc, v], k) => ({
        ano: b.o.ano, familia_codigo: cod, familia, centro_custo_codigo: `${cod}.01`, centro_custo_descricao: desc, orcado: String(v), realizado: String(Number(v) * (0.96 + k * 0.03)), comprometido: String(Number(v) * 0.99), status: "aprovado", origem: origem("custo-sienge.xlsx", "Custo Sienge", 12 + k, 7),
      })),
      armazens: ARMAZENS.filter((a) => a.obra_id === b.obra_id),
      contagens: { propostas: 3, indicadores: 4, custos: 4, armazens: 1, quantitativos: 12, orcamento: 40, mc_total: 18, custo_sienge: 22 },
    };
  }),
  rota(/^\/obras\/(\d+)\/propostas$/, (m) => {
    const o = baseObra(m[1]).o;
    return [0, 1, 2].map((k) => ({
      id: 900 + k, ano: o.ano + k, numero: `${200 + k}`, codificacao: `PROP-${o.ano}-${k + 1}`, cliente: CLIENTES[k], descricao: `Proposta ${k + 1} para ${o.nome}`, municipio: o.cidade, uf: o.uf,
      solicitacao: `${o.ano}-02-10`, entrega: `${o.ano}-03-01`, data_fechamento: k === 0 ? `${o.ano}-04-20` : null, status_orcamento: ["Ganha", "Perdida", "Em aberto"][k], revisao: `R0${k}`, categoria: "Agro", segmento: "Grãos", tipo: "Armazém",
      prazo_contratado: "180 dias", orcamentista: "Orçamentista Fictício", area_m2: o.area_m2, aco_civil_kg: "41000", aco_ca_kg: "38500", concreto_m3: "1250", pre_moldado_m3: "430", isopainel_m2: "1800",
      venda: String(5_600_000 + k * 210_000), custo_direto: String(4_300_000 + k * 160_000), observacao: null, status: "aprovado", origem: origem("controle-propostas.xlsx", "Propostas", 5 + k, 2),
    }));
  }),
  rota(/^\/obras\/(\d+)\/orcamento$/, (m, u) => {
    const fonte = u.searchParams.get("fonte") ?? "orcamento";
    const o = baseObra(m[1]).o;
    const todas = itensDe(o).map((it, k) => ({
      id: 3000 + k, nivel: k % 3 === 0 ? "1" : "2", item: `${1 + Math.floor(k / 3)}.${(k % 3) + 1}`, codigo_gc: `GC${100 + k}`, descricao: it.descricao, unidade: it.unidade, quantidade: it.quantidade, custo_unitario: it.custo_unitario,
      custo_total: it.custo_unitario ? String((Number(it.custo_unitario) * Number(it.quantidade)).toFixed(2)) : null, material: it.custo_unitario ? String((Number(it.custo_unitario) * 0.6).toFixed(2)) : null,
      mao_de_obra: it.custo_unitario ? String((Number(it.custo_unitario) * 0.3).toFixed(2)) : null, equipamento: "0", verbas: null, eletromecanica: null, venda_unitaria: it.custo_unitario ? String((Number(it.custo_unitario) * 1.25).toFixed(2)) : null,
      venda_total: null, memorial_parametro: null, memorial_unidade: null, memorial_valor: null, memorial_texto: null, status: k % 5 === 0 ? "pendente" : "aprovado", origem: origem("orcamento.xlsx", "Orçamento", 10 + k, 3),
    }));
    return { fonte, total: todas.length, itens: pagina(todas, u), pode_ver_precos: true };
  }),
  rota(/^\/obras\/(\d+)\/quantitativos$/, (m, u) => {
    const o = baseObra(m[1]).o;
    const todas = MATERIAIS.map(([descricao, unidade, fator, preco], k) => {
      const orc = Number(o.area_m2) * fator; const proj = orc * (1 + (k % 3 - 1) * 0.04);
      return { id: 4000 + k, unidade_construtiva: "Armazém", etapa: ["Fundação", "Estrutura", "Cobertura"][k % 3], subetapa: null, nivel: "2", item: `${k + 1}`, descricao, codigo_gc: `GC${200 + k}`, unidade,
        quantidade_orcada: orc.toFixed(2), quantidade_projeto: proj.toFixed(2), preco_unitario_orcado: String(preco), valor_orcado: (orc * preco).toFixed(2), valor_projeto: (proj * preco).toFixed(2),
        tipo_desvio: proj > orc ? "acréscimo" : proj < orc ? "redução" : null, status: "aprovado", origem: origem("quantitativos-globais.xlsx", "Quantitativos", 8 + k, 4) };
    });
    return { total: todas.length, itens: pagina(todas, u), pode_ver_precos: true };
  }),
  rota(/^\/arquivos$/, () => [
    { id: 1, nome_arquivo: "memorial-descritivo.pdf", extensao: "pdf", tamanho_bytes: 2_480_000, disciplina: "Estrutura", status: "concluido", criado_em: "2026-03-12T13:00:00Z" },
    { id: 2, nome_arquivo: "orcamento-base.xlsx", extensao: "xlsx", tamanho_bytes: 845_000, disciplina: null, status: "concluido", criado_em: "2026-03-14T09:30:00Z" },
    { id: 3, nome_arquivo: "planta-geral.dwg", extensao: "dwg", tamanho_bytes: 5_120_000, disciplina: "Arquitetura", status: "processando", criado_em: "2026-04-02T16:45:00Z" },
  ]),
  rota(/^\/armazens$/, () => ARMAZENS),
  rota(/^\/armazens\/(\d+)$/, (m) => ({ ...ARMAZENS[Number(m[1]) - 1], parametros: PARAMETROS })),
  rota(/^\/fornecedores$/, () => FORNECEDORES),
  rota(/^\/fornecedores\/([^/]+)$/, (m) => {
    const i = FORNECEDORES.findIndex((f) => f.id === m[1]);
    return detalheFornecedor(FORNECEDORES[i < 0 ? 0 : i], Math.max(i, 0));
  }),
  rota(/^\/precos$/, (_, u) => {
    const busca = (u.searchParams.get("busca") ?? u.searchParams.get("q") ?? "").toLowerCase();
    const lista = busca ? PRECOS.filter((p) => p.descricao.toLowerCase().includes(busca)) : PRECOS;
    return { total: lista.length, itens: pagina(lista, u) };
  }),
  rota(/^\/precos\/(\d+)$/, (m) => {
    const p = PRECOS.find((x) => x.id === Number(m[1])) ?? PRECOS[0];
    return { ...p, revisado_por: "Engenheira Exemplo", revisado_em: "2026-04-10T12:00:00Z",
      linha_planilha: [["Item", "1.2"], ["Descrição", p.descricao], ["Unidade", p.unidade], ["Preço unitário", p.preco_unitario]].map(([cabecalho, valor], k) => ({ coluna: k + 1, cabecalho, valor })),
      revisoes: [{ acao: "aprovar", usuario: "Engenheira Exemplo", em: "2026-04-10T12:00:00Z", justificativa: "Conferido com a tabela do fornecedor.", antes: { preco_unitario: "505.00" }, depois: { preco_unitario: p.preco_unitario } }] };
  }),
  rota(/^\/orcamentos$/, () => ({ orcamentos: ORCAMENTOS, pode_ver_precos: true })),
  rota(/^\/orcamentos\/([^/]+)$/, (m) => {
    const i = ORCAMENTOS.findIndex((o) => o.id === m[1]);
    return fichaOrcamento(ORCAMENTOS[i < 0 ? 0 : i], Math.max(i, 0));
  }),
  rota(/^\/propostas$/, () => PROPOSTAS),
  rota(/^\/painel$/, () => ({
    obras: OBRAS.length,
    cobertura_campos: [["cidade", 8, "100.0"], ["uf", 8, "100.0"], ["ano", 8, "100.0"], ["area_m2", 8, "100.0"], ["comprimento", 8, "100.0"], ["largura", 8, "100.0"], ["altura", 7, "87.5"], ["capacidade", 7, "87.5"], ["fundacao", 6, "75.0"]].map(([campo, obras, percentual]) => ({ campo, obras, percentual })),
    unidades: { total: 1240, conhecidas: 1186, percentual: "95.6" },
    fonte: { total: 1240, com_fonte: 1240, percentual: "100.0" },
    revisao: { total: 1240, revisados: 1012, pendentes: 198, rejeitados: 30, percentual: "81.6" },
    baseline: { medido_em: "2026-02-20", metricas: [
      { chave: "tempo_pesquisa", nome: "Tempo de pesquisa por orçamento", unidade: "min", antes: "95", depois: "12" },
      { chave: "arquivos_abertos", nome: "Arquivos abertos por orçamento", unidade: "arquivos", antes: "14", depois: "2" },
      { chave: "etapas", nome: "Etapas manuais", unidade: "etapas", antes: "11", depois: "4" },
    ] },
  })),
  rota(/^\/empresas\/ativa$/, () => ({
    id: EMPRESA.id, nome: EMPRESA.nome, cnpj: "11222333000181", cep: "78000000", logradouro: "Avenida Exemplo", numero: "1000", complemento: "Sala 12", bairro: "Centro", cidade: "Cidade Fictícia", uf: "MT",
    plano: "Profissional", grupo: "admin", max_usuarios: 10, pode_gerenciar_membros: true,
  })),
  rota(/^\/membros$/, () => [
    { id: "m1", usuario_id: "u1", email: USUARIO.email, nome: USUARIO.nome, grupo: "admin", ativo: true },
    { id: "m2", usuario_id: "u2", email: "orcamentista@exemplo.test", nome: "Orçamentista Fictício", grupo: "comercial", ativo: true },
    { id: "m3", usuario_id: "u3", email: "engenharia@exemplo.test", nome: "Engenheira Exemplo", grupo: "engenheiro", ativo: true },
    { id: "m4", usuario_id: "u4", email: "antigo@exemplo.test", nome: null, grupo: "comercial", ativo: false },
  ]),
];
