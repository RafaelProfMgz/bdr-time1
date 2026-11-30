// Popula o banco com dados FICTÍCIOS só para desenvolvimento e demonstração.
//
//   node dist/src/comandos/popular-ficticio.js                       # empresa "Demo (dados fictícios)"
//   node dist/src/comandos/popular-ficticio.js --recriar             # apaga a empresa Demo e gera de novo
//   node dist/src/comandos/popular-ficticio.js --empresa-id <uuid>   # grava numa empresa existente
//   node dist/src/comandos/popular-ficticio.js --recriar --email voce@exemplo.com --simular-revisao
//
// - `--email`: dá acesso de administrador à empresa para esse usuário (ele precisa ter entrado no
//   Traço uma vez, para existir em `usuario`).
// - `--simular-revisao`: marca parte dos itens como revisados por esse usuário e dá aos orçamentos
//   status variados; é uma revisão SIMULADA sobre dados inventados. Exige `--email`.
// - Nada vem de documentos da BDR. As obras levam o prefixo `[Demo]`.
// - A semente é fixa (`--semente` varia). As quantidades e os valores numéricos usam o mesmo
//   gerador do legado em Python (Mersenne Twister): com a mesma semente, as contagens e os totais
//   por tabela batem. Nomes, documentos e textos são gerados à parte e diferem do legado.
// - Só roda com APP_ENV=local (padrão local). Conecta como dono do banco: DB_HOST, DB_PORT, DB_NAME,
//   DB_USER, DB_PASSWORD. Tudo ocorre numa transação: se algo falhar, nada muda.
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { Client } from "pg";
import { AleatorioPython } from "./planilhas/aleatorio-python";
import {
  CARGOS,
  CATALOGO,
  GRUPO_ADMIN,
  NOME_EMPRESA_DEMO,
  PREFIXO_OBRA,
  REVISAO_ITEM,
  STATUS_OBRA,
  STATUS_ORCAMENTO,
  TIPOLOGIAS,
  UFS,
} from "./planilhas/ficticio-dados";
import { dinheiro, paraDec4, produto8, produtoArredondado, textoDec4, totalComBdi, type Dec4 } from "./planilhas/ficticio-decimal";
import { TextoFicticio } from "./planilhas/ficticio-texto";
import type { Cliente } from "./planilhas/gravacao";
import { ErroDeUso } from "./planilhas/importar";
import { normalizar } from "./planilhas/celulas";

const DIA_MS = 86_400_000;

type Contagem = Map<string, number>;
type Linha = unknown[];

class Recusa extends ErroDeUso {}

export interface Opcoes {
  empresaId?: string;
  recriar: boolean;
  semente: number;
  email?: string;
  simularRevisao: boolean;
}

interface Empresa {
  id: string;
  nome: string;
}

const diaUtc = (d: Date) => d.toISOString().slice(0, 10);
const somarDias = (d: Date, dias: number) => new Date(d.getTime() + dias * DIA_MS);

function somar(contagem: Contagem, nome: string, qtd: number) {
  contagem.set(nome, (contagem.get(nome) ?? 0) + qtd);
}

async function inserir(db: Cliente, tabela: string, colunas: string[], linhas: Linha[], retorno?: string): Promise<unknown[]> {
  const ids: unknown[] = [];
  const porLote = Math.max(1, Math.floor(30_000 / colunas.length));
  for (let i = 0; i < linhas.length; i += porLote) {
    const lote = linhas.slice(i, i + porLote);
    const valores = lote.map((_, l) => `(${colunas.map((__, c) => `$${l * colunas.length + c + 1}`).join(", ")})`);
    const sql = `INSERT INTO ${tabela} (${colunas.join(", ")}) VALUES ${valores.join(", ")}${retorno ? ` RETURNING ${retorno}` : ""}`;
    const { rows } = await db.query<Record<string, unknown>>(sql, lote.flat());
    if (retorno) ids.push(...rows.map((r) => r[retorno]));
  }
  return ids;
}

async function obterEmpresa(db: Cliente, opcoes: Opcoes): Promise<Empresa> {
  if (opcoes.empresaId) {
    const { rows } = await db.query<Empresa>("SELECT id, nome FROM empresa WHERE id = $1", [opcoes.empresaId]);
    if (!rows[0]) throw new Recusa(`Empresa ${opcoes.empresaId} não existe.`);
    const existe = await db.query("SELECT 1 FROM obra WHERE empresa_id = $1 AND nome LIKE $2 LIMIT 1", [opcoes.empresaId, `${PREFIXO_OBRA}%`]);
    if (existe.rows.length) throw new Recusa("Essa empresa já tem obras [Demo]. Nada foi gravado.");
    return rows[0];
  }
  const atual = await db.query<{ id: string }>("SELECT id FROM empresa WHERE nome = $1 LIMIT 1", [NOME_EMPRESA_DEMO]);
  if (atual.rows[0] && !opcoes.recriar) throw new Recusa("A empresa Demo já existe. Use --recriar para apagá-la e gerar de novo.");
  if (atual.rows[0]) await db.query("DELETE FROM empresa WHERE id = $1", [atual.rows[0].id]); // cascata nas tabelas filhas
  const plano = await db.query<{ id: string }>("SELECT id FROM plano ORDER BY criado_em LIMIT 1");
  if (!plano.rows[0]) throw new Recusa("Nenhum plano cadastrado. Rode as migrações (alembic upgrade head) primeiro.");
  const id = randomUUID();
  await fixarEmpresa(db, id);
  await db.query("INSERT INTO empresa (id, nome, plano_id) VALUES ($1, $2, $3)", [id, NOME_EMPRESA_DEMO, plano.rows[0].id]);
  return { id, nome: NOME_EMPRESA_DEMO };
}

async function fixarEmpresa(db: Cliente, empresaId: string) {
  await db.query("SELECT set_config('app.empresa_id', $1, true), set_config('app.usuario_id', '', true), set_config('app.firebase_uid', '', true)", [empresaId]);
}

async function darAcesso(db: Cliente, empresaId: string, usuarioId: string): Promise<boolean> {
  const existente = await db.query("SELECT 1 FROM membro WHERE empresa_id = $1 AND usuario_id = $2", [empresaId, usuarioId]);
  if (existente.rows.length) return false;
  const grupo = await db.query<{ id: string }>("SELECT id FROM grupo WHERE codigo = $1 AND empresa_id IS NULL", [GRUPO_ADMIN]);
  if (!grupo.rows[0]) throw new Recusa("Grupo admin não encontrado. Rode as migrações (alembic upgrade head) primeiro.");
  await db.query("INSERT INTO membro (empresa_id, usuario_id, grupo_id) VALUES ($1, $2, $3)", [empresaId, usuarioId, grupo.rows[0].id]);
  return true;
}

interface ItemGerado {
  id: number;
  insumoId: string;
  descricao: string;
  unidade: string;
  quantidade: Dec4;
  custoUnitario: Dec4;
}

/** Gera e grava os dados. `rnd` decide quantidades e valores; `texto` decide os textos. */
export async function popular(
  db: Cliente,
  empresaId: string,
  rnd: AleatorioPython,
  texto: TextoFicticio,
  revisor: string | null,
  hoje: Date = new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())),
  agora: Date = new Date(),
): Promise<Contagem> {
  const contagem: Contagem = new Map();
  const eid = empresaId;

  const momento = (inicio: Date, fim: Date): Date => {
    const dia = somarDias(inicio, rnd.inteiro(0, Math.round((fim.getTime() - inicio.getTime()) / DIA_MS)));
    const hora = rnd.inteiro(8, 18);
    const minuto = rnd.inteiro(0, 59);
    return new Date(dia.getTime() + hora * 3_600_000 + minuto * 60_000);
  };

  /** Campos de revisão: pendente sem revisor; com revisor, revisão simulada. */
  const revisao = (): { status: string; revisadoPor: string | null; revisadoEm: string | null } => {
    if (revisor === null) return { status: "pendente", revisadoPor: null, revisadoEm: null };
    const status = rnd.escolherComPeso(REVISAO_ITEM.map(([s]) => s), REVISAO_ITEM.map(([, p]) => p));
    if (status === "pendente") return { status, revisadoPor: null, revisadoEm: null };
    return { status, revisadoPor: revisor, revisadoEm: momento(somarDias(hoje, -180), hoje).toISOString() };
  };

  // --- clientes e fornecedores
  const documentosUsados = new Set<string>();
  const documentoUnico = (gerar: () => string) => {
    for (;;) {
      const d = gerar();
      if (!documentosUsados.has(d)) {
        documentosUsados.add(d);
        return d;
      }
    }
  };
  const clientes: Linha[] = [];
  const clienteIds: string[] = [];
  for (let i = 0; i < 15; i++) {
    const juridica = i % 4 !== 3;
    const id = randomUUID();
    clienteIds.push(id);
    clientes.push([
      eid, id, juridica ? texto.empresa() : texto.nome(), juridica ? "juridica" : "fisica",
      documentoUnico(() => (juridica ? texto.cnpj() : texto.cpf())),
      juridica ? texto.emailEmpresa() : texto.emailPessoa(), texto.telefone(), texto.cidade(), rnd.escolher(UFS),
    ]);
  }
  const fornecedores: Linha[] = [];
  const fornecedorIds: string[] = [];
  for (let i = 0; i < 12; i++) {
    const id = randomUUID();
    fornecedorIds.push(id);
    fornecedores.push([
      eid, id, texto.empresa(), texto.nomeFantasia(), documentoUnico(() => texto.cnpj()), texto.nome(),
      texto.emailEmpresa(), texto.telefone(), texto.cidade(), rnd.escolher(UFS),
    ]);
  }
  await inserir(db, "cliente", ["empresa_id", "id", "nome", "tipo_pessoa", "documento", "email", "telefone", "cidade", "uf"], clientes);
  await inserir(db, "fornecedor", ["empresa_id", "id", "razao_social", "nome_fantasia", "cnpj", "contato", "email", "telefone", "cidade", "uf"], fornecedores);
  somar(contagem, "cliente", clientes.length);
  somar(contagem, "fornecedor", fornecedores.length);

  // --- cargos e funcionários
  const cargoIds = CARGOS.map(() => randomUUID());
  await inserir(
    db, "cargo", ["empresa_id", "id", "nome", "descricao", "custo_hora"],
    CARGOS.map(([nome, custoHora], i) => [eid, cargoIds[i], nome, `Função: ${nome.toLowerCase()}`, dinheiro(custoHora)]),
  );
  const funcionarios: Linha[] = [];
  for (let i = 0; i < 40; i++) {
    const cargoId = rnd.escolher(cargoIds);
    const admissao = texto.dataEntre(new Date(Date.UTC(2018, 0, 1)), new Date(Date.UTC(2025, 5, 30)));
    funcionarios.push([
      eid, randomUUID(), cargoId, texto.nome(), documentoUnico(() => texto.cpf()), `F${1000 + i}`,
      rnd.escolher(["clt", "clt", "clt", "pj", "terceirizado"]), admissao,
    ]);
  }
  await inserir(db, "funcionario", ["empresa_id", "id", "cargo_id", "nome", "cpf", "matricula", "tipo_vinculo", "data_admissao"], funcionarios);
  somar(contagem, "cargo", CARGOS.length);
  somar(contagem, "funcionario", funcionarios.length);

  // --- insumos e preços por fornecedor
  const insumoIds = CATALOGO.map(() => randomUUID());
  await inserir(
    db, "insumo", ["empresa_id", "id", "codigo", "descricao", "unidade", "categoria", "custo_referencia"],
    CATALOGO.map(([desc, un, cat, preco], i) => [eid, insumoIds[i], `INS-${String(i + 1).padStart(4, "0")}`, desc, un, cat, dinheiro(preco, 4)]),
  );
  const precoBase = new Map(insumoIds.map((id, i) => [id, (CATALOGO[i] as (typeof CATALOGO)[number])[3]]));
  const precos: Linha[] = [];
  for (const insumoId of insumoIds) {
    for (const fornecedorId of rnd.amostra(fornecedorIds, rnd.inteiro(1, 3))) {
      for (const mesesAtras of [12, 6, 0]) {
        precos.push([
          eid, randomUUID(), insumoId, fornecedorId, texto.codigoNoFornecedor(),
          dinheiro((precoBase.get(insumoId) as number) * rnd.uniforme(0.85, 1.2), 4), diaUtc(somarDias(hoje, -30 * mesesAtras)),
        ]);
      }
    }
  }
  await inserir(db, "insumo_fornecedor", ["empresa_id", "id", "insumo_id", "fornecedor_id", "codigo_no_fornecedor", "preco", "vigente_desde"], precos);
  somar(contagem, "insumo", insumoIds.length);
  somar(contagem, "insumo_fornecedor", precos.length);

  // --- obras fictícias, com documento, itens e campos extraídos
  interface ObraGerada { id: number; nome: string; tipologia: string; inicio: Date; fim: Date | null; area: string }
  const obrasLinhas: Linha[] = [];
  const obrasBase: Omit<ObraGerada, "id">[] = [];
  for (let i = 0; i < 8; i++) {
    const ano = rnd.inteiro(2019, 2025);
    const inicio = new Date(Date.UTC(ano, rnd.inteiro(1, 12) - 1, 1));
    const status = rnd.escolher(STATUS_OBRA);
    const fim = status === "concluida" ? somarDias(inicio, rnd.inteiro(120, 540)) : null;
    const tipologia = rnd.escolher(TIPOLOGIAS);
    const clienteId = rnd.escolher(clienteIds);
    const nome = `${PREFIXO_OBRA} ${tipologia} ${texto.sobrenome()}`;
    const cidade = texto.cidade();
    const uf = rnd.escolher(UFS);
    const area = dinheiro(rnd.uniforme(400, 9000));
    obrasBase.push({ nome, tipologia, inicio, fim, area });
    obrasLinhas.push([eid, clienteId, nome, tipologia, cidade, uf, ano, area, status, diaUtc(inicio), fim ? diaUtc(fim) : null]);
  }
  const obraIds = (await inserir(
    db, "obra", ["empresa_id", "cliente_id", "nome", "tipologia", "cidade", "uf", "ano", "area_m2", "status", "inicio", "fim"],
    obrasLinhas, "id",
  )) as number[];
  const obras: ObraGerada[] = obrasBase.map((o, i) => ({ ...o, id: obraIds[i] as number }));
  somar(contagem, "obra", obras.length);

  const itensPorObra = new Map<number, ItemGerado[]>();
  for (const obra of obras) {
    const chave = randomUUID().replaceAll("-", "");
    const nomeArquivo = `ORC_${obra.id}_R0${rnd.inteiro(0, 3)}.xlsx`;
    const revisaoDoc = `R0${rnd.inteiro(0, 3)}`;
    const tamanho = rnd.inteiro(50_000, 2_000_000);
    const documentoId = (await inserir(
      db, "documento",
      ["empresa_id", "obra_id", "nome_arquivo", "disciplina", "revisao", "caminho_relativo", "extensao", "tamanho_bytes", "s3_key", "sha256", "status"],
      [[
        eid, obra.id, nomeArquivo, "Orçamento", revisaoDoc, `demo/obra-${obra.id}/orcamento.xlsx`, "xlsx", tamanho,
        `demo/${eid}/obra-${obra.id}/${chave}.xlsx`, randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""), "concluido",
      ]],
      "id",
    )) as number[];
    const docId = documentoId[0] as number;
    const quantidadeItens = rnd.inteiro(18, 30);
    const escolhidos = rnd.amostra(insumoIds, quantidadeItens);
    const itens: Linha[] = [];
    const gerados: Omit<ItemGerado, "id">[] = [];
    escolhidos.forEach((insumoId, indice) => {
      const n = indice + 1;
      const k = insumoIds.indexOf(insumoId);
      const [descricao, unidade] = CATALOGO[k] as (typeof CATALOGO)[number];
      const qtd = dinheiro(rnd.uniforme(1, 5000), 4);
      const cu = dinheiro((precoBase.get(insumoId) as number) * rnd.uniforme(0.85, 1.2), 4);
      const rev = revisao();
      const quantidade = paraDec4(qtd);
      const custoUnitario = paraDec4(cu);
      gerados.push({ insumoId, descricao, unidade, quantidade, custoUnitario });
      itens.push([
        eid, obra.id, docId, "Orçamento", n + 4, `1.${n}`, descricao, normalizar(descricao), unidade, qtd, cu,
        produtoArredondado(quantidade, custoUnitario), insumoId, rev.status, rev.revisadoPor, rev.revisadoEm,
      ]);
    });
    const idsItens = (await inserir(
      db, "item_planilha",
      ["empresa_id", "obra_id", "documento_id", "aba", "linha", "codigo", "descricao", "descricao_normalizada", "unidade", "quantidade", "custo_unitario", "custo_total", "insumo_id", "status", "revisado_por", "revisado_em"],
      itens, "id",
    )) as (number | string)[];
    itensPorObra.set(obra.id, gerados.map((g, i) => ({ ...g, id: Number(idsItens[i]) })));
    const revTipologia = revisao();
    const revArea = revisao();
    await inserir(
      db, "campo_extraido",
      ["empresa_id", "obra_id", "documento_id", "campo", "valor", "unidade", "pagina", "trecho", "confianca", "status", "revisado_por", "revisado_em"],
      [
        [eid, obra.id, docId, "tipologia", obra.tipologia, null, 1, `Obra: ${obra.tipologia}`, "0.900", revTipologia.status, revTipologia.revisadoPor, revTipologia.revisadoEm],
        [eid, obra.id, docId, "area_total", obra.area, "m²", 2, `Área construída: ${obra.area} m²`, "0.750", revArea.status, revArea.revisadoPor, revArea.revisadoEm],
      ],
    );
    somar(contagem, "documento", 1);
    somar(contagem, "item_planilha", itens.length);
    somar(contagem, "campo_extraido", 2);
  }

  // --- alocação de funcionários
  const funcionarioIds = funcionarios.map((f) => f[1] as string);
  const alocacoes: Linha[] = [];
  for (const obra of obras) {
    for (const funcionarioId of rnd.amostra(funcionarioIds, rnd.inteiro(6, 14))) {
      alocacoes.push([eid, obra.id, funcionarioId, diaUtc(obra.inicio), obra.fim ? diaUtc(obra.fim) : null, dinheiro(rnd.uniforme(80, 1800))]);
    }
  }
  await inserir(db, "obra_funcionario", ["empresa_id", "obra_id", "funcionario_id", "inicio", "fim", "horas_previstas"], alocacoes);
  somar(contagem, "obra_funcionario", alocacoes.length);

  // --- depósitos, movimentos e saldos (saldo = soma dos movimentos, nunca negativo)
  const depositos: { id: string; obraId: number | null; nome: string }[] = [{ id: randomUUID(), obraId: null, nome: "Almoxarifado central" }];
  for (const o of obras.slice(0, 3)) {
    depositos.push({ id: randomUUID(), obraId: o.id, nome: `Canteiro ${o.nome.slice(PREFIXO_OBRA.length).trim()}`.slice(0, 120) });
  }
  await inserir(db, "deposito", ["empresa_id", "id", "obra_id", "nome"], depositos.map((d) => [eid, d.id, d.obraId, d.nome]));
  somar(contagem, "deposito", depositos.length);
  const movimentos: Linha[] = [];
  const saldos: Linha[] = [];
  for (const dep of depositos) {
    for (const insumoId of rnd.amostra(insumoIds, 15)) {
      let saldo: Dec4 = 0n;
      for (let passo = rnd.inteiro(2, 5); passo > 0; passo--) {
        let qtd: Dec4;
        let tipo: "entrada" | "saida";
        if (saldo > 0n && rnd.random() < 0.4) {
          const sorteio = paraDec4(dinheiro(rnd.uniforme(1, Number(textoDec4(saldo))), 4));
          qtd = -(saldo < sorteio ? saldo : sorteio);
          tipo = "saida";
        } else {
          qtd = paraDec4(dinheiro(rnd.uniforme(5, 800), 4));
          tipo = "entrada";
        }
        if (qtd === 0n) continue;
        saldo += qtd;
        const custo = dinheiro((precoBase.get(insumoId) as number) * rnd.uniforme(0.9, 1.1), 4);
        const fornecedorId = tipo === "entrada" ? rnd.escolher(fornecedorIds) : null;
        movimentos.push([eid, dep.id, insumoId, tipo, textoDec4(qtd), custo, fornecedorId, tipo === "saida" ? dep.obraId : null, texto.frase(6)]);
      }
      saldos.push([eid, dep.id, insumoId, textoDec4(saldo), dinheiro(rnd.uniforme(5, 100), 4)]);
    }
  }
  await inserir(db, "estoque_movimento", ["empresa_id", "deposito_id", "insumo_id", "tipo", "quantidade", "custo_unitario", "fornecedor_id", "obra_id", "observacao"], movimentos);
  await inserir(db, "estoque_saldo", ["empresa_id", "deposito_id", "insumo_id", "quantidade", "estoque_minimo"], saldos);
  somar(contagem, "estoque_movimento", movimentos.length);
  somar(contagem, "estoque_saldo", saldos.length);

  // --- orçamentos com referências e origem de cada item
  // Sem revisor: 6 rascunhos. Com revisão simulada: 24 em status variados, espalhados por 3 anos.
  const orcamentos: Linha[] = [];
  const referencias: Linha[] = [];
  const itensOrcamento: Linha[] = [];
  const origens: Linha[] = [];
  const total = revisor ? 24 : 6;
  for (let n = 1; n <= total; n++) {
    const refs = rnd.amostra(obras, rnd.inteiro(2, 3));
    const status = revisor ? rnd.escolher(STATUS_ORCAMENTO) : "rascunho";
    const criadoEm = revisor ? momento(new Date(Date.UTC(hoje.getUTCFullYear() - 2, 0, 1)), hoje) : null;
    let validado: Date | null = null;
    if (status !== "rascunho" && criadoEm) {
      const previsto = somarDias(criadoEm, rnd.inteiro(2, 30));
      validado = previsto < agora ? previsto : agora;
    }
    const orcamentoId = randomUUID();
    const titulo = `${rnd.escolher(TIPOLOGIAS)} para ${texto.cidade()}`;
    const clienteId = rnd.escolher(clienteIds);
    const pedido = texto.paragrafo(2);
    const validade = diaUtc(somarDias(criadoEm ?? hoje, rnd.inteiro(15, 60)));
    const bdi = dinheiro(rnd.uniforme(15, 30));
    for (const ref of refs) referencias.push([eid, orcamentoId, ref.id, dinheiro(rnd.uniforme(0.4, 0.95), 4)]);
    const porInsumo = new Map<string, ItemGerado[]>();
    for (const ref of refs) {
      for (const item of itensPorObra.get(ref.id) as ItemGerado[]) {
        const lista = porInsumo.get(item.insumoId);
        if (lista) lista.push(item);
        else porInsumo.set(item.insumoId, [item]);
      }
    }
    let soma = 0n;
    let completo = true;
    const sorteados = rnd.amostra([...porInsumo.entries()], Math.min(10, porInsumo.size));
    sorteados.forEach(([insumoId, itensOrigem], i) => {
      const primeiro = itensOrigem[0] as ItemGerado;
      // às vezes o custo não é identificado: fica NULL, nunca zero
      const semCusto = rnd.random() < 0.03;
      const itemId = randomUUID();
      itensOrcamento.push([
        eid, itemId, orcamentoId, i + 1, "insumo", insumoId, primeiro.descricao, primeiro.unidade, textoDec4(primeiro.quantidade),
        semCusto ? null : textoDec4(primeiro.custoUnitario), "mediana", semCusto ? null : "mediana", itensOrigem.length,
      ]);
      for (const o of itensOrigem) {
        origens.push([eid, itemId, o.id]);
        somar(contagem, "orcamento_item_origem", 1);
      }
      if (semCusto) completo = false;
      else soma += produto8(primeiro.quantidade, primeiro.custoUnitario);
      somar(contagem, "orcamento_item", 1);
    });
    // total só quando todos os custos são conhecidos
    orcamentos.push([
      eid, orcamentoId, `ORC-DEMO-${String(n).padStart(4, "0")}`, titulo, clienteId, pedido, status, validade, bdi,
      completo ? totalComBdi(soma, bdi) : null, revisor, validado ? revisor : null, validado ? validado.toISOString() : null,
      (criadoEm ?? agora).toISOString(),
    ]);
    somar(contagem, "orcamento", 1);
    somar(contagem, "orcamento_referencia", refs.length);
  }
  await inserir(
    db, "orcamento",
    ["empresa_id", "id", "codigo", "titulo", "cliente_id", "pedido_texto", "status", "validade", "bdi_percentual", "total", "criado_por", "validado_por", "validado_em", "criado_em"],
    orcamentos,
  );
  await inserir(db, "orcamento_referencia", ["empresa_id", "orcamento_id", "obra_id", "similaridade"], referencias);
  await inserir(
    db, "orcamento_item",
    ["empresa_id", "id", "orcamento_id", "ordem", "tipo", "insumo_id", "descricao", "unidade", "quantidade", "custo_unitario", "estatistica", "estatistica_custo", "n_obras"],
    itensOrcamento,
  );
  await inserir(db, "orcamento_item_origem", ["empresa_id", "orcamento_item_id", "item_planilha_id"], origens);
  return contagem;
}

const USO = "uso: popular-ficticio [--empresa-id <uuid>] [--recriar] [--semente <n>] [--email <e-mail>] [--simular-revisao]";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function lerOpcoes(argv: string[]): Opcoes {
  let lido;
  try {
    lido = parseArgs({
      args: argv,
      allowPositionals: false,
      options: {
        "empresa-id": { type: "string" },
        recriar: { type: "boolean", default: false },
        semente: { type: "string", default: "2026" },
        email: { type: "string" },
        "simular-revisao": { type: "boolean", default: false },
      },
    });
  } catch (erro) {
    throw new ErroDeUso(`${USO}\n${erro instanceof Error ? erro.message : ""}`, 2);
  }
  const v = lido.values;
  if (v["empresa-id"] && !UUID.test(v["empresa-id"])) throw new ErroDeUso(`--empresa-id inválido: ${v["empresa-id"]}`, 2);
  if (!/^-?\d+$/.test(v.semente as string)) throw new ErroDeUso("--semente deve ser um inteiro", 2);
  if (v["empresa-id"] && v.recriar) throw new Recusa("--recriar só vale para a empresa Demo; não combine com --empresa-id.");
  if (v["simular-revisao"] && !v.email) throw new Recusa("--simular-revisao precisa de --email: a revisão fica em nome de alguém.");
  return {
    empresaId: v["empresa-id"]?.toLowerCase(),
    recriar: v.recriar === true,
    semente: Number(v.semente),
    email: v.email,
    simularRevisao: v["simular-revisao"] === true,
  };
}

function configDono(env: NodeJS.ProcessEnv) {
  const porta = Number(env.DB_PORT ?? "5432");
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new ErroDeUso("DB_PORT deve ser uma porta válida");
  return {
    host: env.DB_HOST?.trim() || "localhost",
    port: porta,
    database: env.DB_NAME?.trim() || "traco",
    user: env.DB_USER?.trim() || "traco",
    password: env.DB_PASSWORD ?? "",
  };
}

export async function executar(argv: string[], env: NodeJS.ProcessEnv = process.env): Promise<number> {
  try {
    const opcoes = lerOpcoes(argv);
    const ambiente = env.APP_ENV?.trim() || "local";
    if (ambiente !== "local") throw new Recusa(`APP_ENV=${ambiente}: este script só roda em ambiente local.`);
    const cliente = new Client(configDono(env));
    await cliente.connect();
    const saida: string[] = [];
    try {
      await cliente.query("BEGIN");
      let usuario: { id: string; email: string } | null = null;
      if (opcoes.email) {
        const email = opcoes.email.trim().toLowerCase();
        const { rows } = await cliente.query<{ id: string; email: string }>("SELECT id, email FROM usuario WHERE email = $1", [email]);
        if (!rows[0]) throw new Recusa(`Usuário ${email} não existe. Entre no Traço uma vez com ele e rode de novo.`);
        usuario = rows[0];
      }
      if (opcoes.empresaId) await fixarEmpresa(cliente, opcoes.empresaId);
      const empresa = await obterEmpresa(cliente, opcoes);
      await fixarEmpresa(cliente, empresa.id);
      const acesso = usuario ? await darAcesso(cliente, empresa.id, usuario.id) : false;
      const revisor = usuario && opcoes.simularRevisao ? usuario.id : null;
      const contagem = await popular(cliente, empresa.id, new AleatorioPython(opcoes.semente), new TextoFicticio(opcoes.semente), revisor);
      await cliente.query("COMMIT");
      saida.push(`Empresa: ${empresa.nome} (${empresa.id})`);
      if (usuario) saida.push(`  acesso de administrador para ${usuario.email}: ${acesso ? "criado" : "já existia"}`);
      for (const [tabela, qtd] of contagem) saida.push(`  ${tabela}: ${qtd}`);
    } catch (erro) {
      await cliente.query("ROLLBACK").catch(() => undefined);
      throw erro;
    } finally {
      await cliente.end();
    }
    for (const linha of saida) process.stdout.write(`${linha}\n`);
    return 0;
  } catch (erro) {
    if (erro instanceof ErroDeUso) {
      process.stderr.write(`${erro.message}\n`);
      return erro.codigoSaida;
    }
    const codigo = (erro as { code?: unknown })?.code;
    process.stderr.write(`Falha ao popular: ${erro instanceof Error ? erro.name : "erro desconhecido"}${typeof codigo === "string" ? ` (${codigo})` : ""}\n`);
    return 1;
  }
}

if (require.main === module) {
  void executar(process.argv.slice(2)).then((codigo) => {
    process.exitCode = codigo;
  });
}
