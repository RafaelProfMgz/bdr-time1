"use client";

import { Download, FileSpreadsheet, Upload } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { Alerta, botao, campo, card, NaoIdentificado } from "@/components/ui";
import { formatarData } from "@/lib/formato";
import { FORMATOS_ACEITOS, mensagensDoErro, TAMANHO_MAXIMO, type OpcoesDeLeitura } from "@/lib/importacao";
import {
  baixarModeloDePrecos, confirmarImportacaoDePrecos, criarImportacaoDePrecos, definirParametros, editarLinhaDePreco, lerTabela,
  ROTULO_CATEGORIA,
  type CampoPreco, type EdicaoDaLinhaDePreco, type ImportacaoDePrecos, type LeituraDeTabelaDePrecos, type LinhaDePreco,
  type MapeamentoDePrecos, type ModoPreco, type PedidoDeParametros, type StatusDaLinha,
} from "@/lib/importacao-precos";

const MODOS: Record<ModoPreco, { rotulo: string; descricao: string }> = {
  referencia: {
    rotulo: "Referência histórica",
    descricao: "Preços usados em orçamentos, com categoria, unidade e, se houver, centro de custo, quantidade e referência.",
  },
  fornecedor: {
    rotulo: "Preços de fornecedor",
    descricao: "Tabela de um fornecedor cadastrado, com o insumo do catálogo e a data a partir da qual cada preço vale.",
  },
};

const ROTULOS: Record<CampoPreco, string> = {
  descricao: "Descrição", unidade: "Unidade", preco_unitario: "Preço unitário", categoria: "Categoria", centro_custo_codigo: "Centro de custo",
  quantidade: "Quantidade", referencia: "Referência", codigo_insumo: "Código do insumo", fornecedor: "Fornecedor",
  codigo_no_fornecedor: "Código no fornecedor", vigente_desde: "Vigente desde", moeda: "Moeda",
};

const CAMPOS_DO_MODO: Record<ModoPreco, CampoPreco[]> = {
  referencia: ["descricao", "unidade", "preco_unitario", "categoria", "centro_custo_codigo", "quantidade", "referencia", "moeda"],
  fornecedor: ["codigo_insumo", "descricao", "unidade", "preco_unitario", "categoria", "fornecedor", "codigo_no_fornecedor", "vigente_desde", "moeda"],
};

const SITUACAO: Record<StatusDaLinha, { rotulo: string; tom: string }> = {
  novo: { rotulo: "Novo", tom: "bg-success/10 text-success" },
  duplicado: { rotulo: "Já cadastrado", tom: "bg-primary-soft text-foreground" },
  erro: { rotulo: "Erro", tom: "bg-danger/10 text-danger" },
  alerta: { rotulo: "Alerta", tom: "bg-warning-bg text-warning" },
  excluida: { rotulo: "Excluída", tom: "border border-border-input text-muted" },
};

const PAGINA = 100;

const letraDaColuna = (indice: number) => {
  let n = indice + 1;
  let letra = "";
  while (n > 0) {
    letra = String.fromCharCode(65 + ((n - 1) % 26)) + letra;
    n = Math.floor((n - 1) / 26);
  }
  return letra;
};

/** Decimal da API (ponto, sem arredondar) no formato brasileiro, com todas as casas recebidas. */
function decimalBr(valor: string) {
  const [inteira, fracao] = valor.split(".");
  const agrupada = inteira.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return fracao ? `${agrupada},${fracao}` : agrupada;
}

function Selo({ status }: { status: StatusDaLinha }) {
  const { rotulo, tom } = SITUACAO[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${tom}`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {rotulo}
    </span>
  );
}

function Erros({ titulo, erros }: { titulo: string; erros: string[] }) {
  if (!erros.length) return null;
  return (
    <Alerta tom="danger" titulo={titulo}>
      <ul className="list-disc pl-5">{erros.map((m) => <li key={m}>{m}</li>)}</ul>
    </Alerta>
  );
}

function Parametros({
  lote, ocupado, aoMudar,
}: { lote: ImportacaoDePrecos; ocupado: boolean; aoMudar: (pedido: PedidoDeParametros) => void }) {
  const { parametros } = lote;
  const [categorias, setCategorias] = useState<Record<string, string>>(() =>
    Object.fromEntries(lote.categorias.map((c) => [c.chave, c.destino ?? c.sugestao ?? ""])));
  const naoConfirmadas = lote.categorias.filter((c) => c.destino === null || (categorias[c.chave] ?? "") !== c.destino).length;
  const precisaCategoria = lote.categorias.length > 0;

  return (
    <section aria-labelledby="titulo-parametros" className={`${card} flex flex-col gap-4 p-4`}>
      <h2 id="titulo-parametros" className="text-xl font-semibold">3. Como ler os valores</h2>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Convenção decimal do arquivo
          <select
            value={parametros.convencao_decimal ?? ""}
            disabled={ocupado}
            onChange={(e) => aoMudar({ convencao_decimal: e.target.value === "" ? null : (e.target.value as "virgula" | "ponto") })}
            className={`${campo} h-10 font-normal`}
          >
            <option value="">Escolha…</option>
            <option value="virgula">Vírgula decimal (1.234,56)</option>
            <option value="ponto">Ponto decimal (1,234.56)</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={parametros.moeda === "BRL"}
            disabled={ocupado}
            onChange={(e) => aoMudar({ moeda: e.target.checked ? "BRL" : null })}
          />
          Os valores estão em reais (BRL)
        </label>
        {lote.modo === "fornecedor" ? (
          <>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Fornecedor do lote
              <select
                value={parametros.fornecedor_id ?? ""}
                disabled={ocupado}
                onChange={(e) => aoMudar({ fornecedor_id: e.target.value || null })}
                className={`${campo} h-10 font-normal`}
              >
                <option value="">Identificado em cada linha</option>
                {lote.fornecedores.map((f) => <option key={f.id} value={f.id}>{f.razao_social}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Vigente desde (para linhas sem data)
              <input
                type="date"
                defaultValue={parametros.vigente_desde ?? ""}
                disabled={ocupado}
                onBlur={(e) => {
                  const valor = e.target.value || null;
                  if (valor !== parametros.vigente_desde) aoMudar({ vigente_desde: valor });
                }}
                className={`${campo} h-10 font-normal`}
              />
            </label>
          </>
        ) : null}
      </div>
      <p className="max-w-prose text-xs text-muted">
        Valores ambíguos (como 1.234 sem casas decimais) e preços zero ficam pendentes até você conferir. Nada é convertido de
        outra moeda, nem de caixa para unidade.
        {lote.modo === "fornecedor" ? " A data de hoje nunca é usada como vigência automática." : null}
      </p>

      {precisaCategoria ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Categorias</h3>
          <p className="text-xs text-muted">
            {lote.modo === "referencia"
              ? "Associe cada categoria da planilha a uma categoria do histórico."
              : "Usadas só nos insumos novos: associe cada categoria da planilha a uma categoria do catálogo de insumos."}
            {" "}A sugestão só vale depois de confirmada.
          </p>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <caption className="sr-only">Associação das categorias da planilha</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-9 px-3 font-medium">Na planilha</th>
                  <th scope="col" className="h-9 px-3 text-right font-medium">Linhas</th>
                  <th scope="col" className="h-9 px-3 font-medium">Categoria do destino</th>
                </tr>
              </thead>
              <tbody>
                {lote.categorias.map((c) => (
                  <tr key={c.chave} className="border-t border-border">
                    <th scope="row" className="px-3 py-1.5 font-medium">{c.valor ?? <span className="text-muted">(sem categoria)</span>}</th>
                    <td className="px-3 py-1.5 text-right tabular-nums">{c.linhas}</td>
                    <td className="px-3 py-1.5">
                      <select
                        aria-label={`Categoria do destino para ${c.valor ?? "linhas sem categoria"}`}
                        value={categorias[c.chave] ?? ""}
                        onChange={(e) => setCategorias((atual) => ({ ...atual, [c.chave]: e.target.value }))}
                        className={`${campo} h-9 font-normal`}
                      >
                        <option value="">Não associar</option>
                        {lote.categorias_destino.map((d) => <option key={d} value={d}>{ROTULO_CATEGORIA[d] ?? d}</option>)}
                      </select>
                      {c.destino === null ? <span className="ml-2 text-xs text-warning">não confirmada</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className={`${botao.secundario} self-start`}
            disabled={ocupado || naoConfirmadas === 0}
            onClick={() => aoMudar({ categorias: Object.fromEntries(lote.categorias.map((c) => [c.chave, categorias[c.chave] || null])) })}
          >
            Confirmar categorias
          </button>
        </div>
      ) : null}
    </section>
  );
}

function Preco({ linha }: { linha: LinhaDePreco }) {
  const valor = linha.valores.preco_unitario;
  const original = linha.original.preco_unitario ?? null;
  return (
    <>
      {valor === null ? <NaoIdentificado /> : <span className="whitespace-nowrap tabular-nums">R$ {decimalBr(valor)}</span>}
      {linha.editados.includes("preco_unitario") ? <span className="block text-xs text-muted">editado na prévia</span>
        : original !== null && original.trim() !== valor ? <span className="block text-xs text-muted">no arquivo: {original}</span> : null}
    </>
  );
}

function Decisoes({
  lote, linha, ocupado, aoMudar,
}: { lote: ImportacaoDePrecos; linha: LinhaDePreco; ocupado: boolean; aoMudar: (edicao: EdicaoDaLinhaDePreco) => void }) {
  const [justificativa, setJustificativa] = useState(linha.justificativa ?? "");
  if (linha.excluida) return null;
  const erroDe = (nome: CampoPreco) => linha.mensagens.some((m) => m.nivel === "erro" && m.campo === nome);
  const podeInsumoNovo = lote.modo === "fornecedor" && (linha.insumo?.novo || erroDe("codigo_insumo"));
  const escolherFornecedor = lote.modo === "fornecedor" && (erroDe("fornecedor") || linha.fornecedor_escolhido !== null);
  return (
    <div className="mt-2 flex flex-col gap-2 text-sm">
      {linha.conferir ? (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={linha.conferido} disabled={ocupado} onChange={(e) => aoMudar({ conferido: e.target.checked })} />
          Conferi o valor
        </label>
      ) : null}
      {podeInsumoNovo ? (
        <button
          type="button"
          className={`${botao.fantasma} self-start`}
          disabled={ocupado}
          onClick={() => aoMudar({ insumo: linha.insumo_escolhido === "novo" ? null : "novo" })}
        >
          {linha.insumo_escolhido === "novo" ? "Desfazer insumo novo" : "Aprovar como insumo novo"}
        </button>
      ) : null}
      {escolherFornecedor ? (
        <label className="flex flex-col gap-1">
          Fornecedor da linha
          <select
            value={linha.fornecedor_escolhido ?? ""}
            disabled={ocupado}
            onChange={(e) => aoMudar({ fornecedor_id: e.target.value || null })}
            className={`${campo} h-9 font-normal`}
          >
            <option value="">Escolha…</option>
            {lote.fornecedores.map((f) => <option key={f.id} value={f.id}>{f.razao_social}</option>)}
          </select>
        </label>
      ) : null}
      {linha.conflito && linha.existente ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="font-medium">
            Já existe R$ {decimalBr(linha.existente.preco)} desde {formatarData(linha.existente.vigente_desde)}
          </legend>
          <label className="flex items-center gap-2">
            <input type="radio" name={`acao-${linha.numero}`} checked={linha.acao === "manter"} disabled={ocupado} onChange={() => aoMudar({ acao: "manter" })} />
            Manter o preço cadastrado
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name={`acao-${linha.numero}`}
              checked={linha.acao === "substituir"}
              disabled={ocupado}
              onChange={() => aoMudar({ acao: "substituir", ...(justificativa.trim().length >= 5 && { justificativa: justificativa.trim() }) })}
            />
            Substituir pelo da planilha
          </label>
          {linha.acao === "substituir" ? (
            <label className="flex flex-col gap-1">
              Justificativa (fica na auditoria)
              <input
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                onBlur={() => {
                  const texto = justificativa.trim();
                  if (texto.length >= 5 && texto !== linha.justificativa) aoMudar({ justificativa: texto });
                }}
                className={`${campo} h-9 font-normal`}
                minLength={5}
                maxLength={500}
              />
            </label>
          ) : null}
        </fieldset>
      ) : null}
    </div>
  );
}

function EdicaoInline({
  modo, linha, aoSalvar, aoCancelar, ocupado,
}: { modo: ModoPreco; linha: LinhaDePreco; aoSalvar: (valores: Partial<Record<CampoPreco, string | null>>) => void; aoCancelar: () => void; ocupado: boolean }) {
  const campos = CAMPOS_DO_MODO[modo];
  const inicial = Object.fromEntries(campos.map((nome) => [nome, linha.original[nome] ?? ""])) as Record<string, string>;
  const [dados, setDados] = useState(inicial);
  function salvar(evento: FormEvent) {
    evento.preventDefault();
    const alterados = campos.filter((nome) => dados[nome] !== inicial[nome]);
    aoSalvar(Object.fromEntries(alterados.map((nome) => [nome, dados[nome].trim() ? dados[nome].trim() : null])));
  }
  return (
    <form onSubmit={salvar} className="grid gap-3 p-3 sm:grid-cols-3" aria-label={`Corrigir linha ${linha.numero}`}>
      {campos.map((nome) => (
        <label key={nome} className="flex flex-col gap-1 text-sm font-medium">
          {ROTULOS[nome]}
          <input
            value={dados[nome]}
            onChange={(e) => setDados((d) => ({ ...d, [nome]: e.target.value }))}
            className={`${campo} h-9 font-normal`}
            placeholder={nome === "vigente_desde" ? "DD/MM/AAAA" : nome === "preco_unitario" ? "na convenção escolhida" : undefined}
          />
        </label>
      ))}
      <div className="flex gap-2 sm:col-span-3">
        <button type="submit" className={botao.pequeno} disabled={ocupado}>Salvar correção</button>
        <button type="button" className={botao.fantasma} onClick={aoCancelar} disabled={ocupado}>Cancelar</button>
      </div>
    </form>
  );
}

function LinhaDaPrevia({
  lote, linha, editando, ocupado, aoEditar, aoCancelar, aoMudar,
}: {
  lote: ImportacaoDePrecos; linha: LinhaDePreco; editando: boolean; ocupado: boolean;
  aoEditar: () => void; aoCancelar: () => void; aoMudar: (edicao: EdicaoDaLinhaDePreco) => void;
}) {
  const fundo = linha.pendente ? "bg-warning-bg/40" : linha.excluida ? "text-muted" : "";
  const { valores } = linha;
  return (
    <>
      <tr className={`border-t border-border align-top ${fundo}`}>
        <td className="px-3 py-2 text-right tabular-nums">{linha.numero}</td>
        <td className="px-3 py-2"><Selo status={linha.status} /></td>
        <td className="px-3 py-2">
          {valores.descricao ?? <NaoIdentificado />}
          {valores.unidade ? <span className="text-muted"> ({valores.unidade})</span> : null}
          {lote.modo === "fornecedor" ? (
            <span className="block text-xs text-muted">
              {linha.insumo?.novo ? "insumo novo" : linha.insumo ? `insumo ${linha.insumo.codigo ?? "sem código"}` : "insumo não identificado"}
              {valores.codigo_no_fornecedor ? ` · cód. fornecedor ${valores.codigo_no_fornecedor}` : null}
            </span>
          ) : null}
        </td>
        <td className="px-3 py-2 text-right"><Preco linha={linha} /></td>
        <td className="px-3 py-2 text-xs">
          {lote.modo === "referencia" ? (
            valores.categoria ? ROTULO_CATEGORIA[valores.categoria] ?? valores.categoria : <NaoIdentificado />
          ) : (
            <>
              {linha.fornecedor?.razao_social ?? <NaoIdentificado />}
              <span className="block text-muted">desde {valores.vigente_desde ? formatarData(valores.vigente_desde) : "data não informada"}</span>
            </>
          )}
        </td>
        <td className="max-w-sm px-3 py-2">
          <ul className="flex flex-col gap-1">
            {linha.mensagens.map((m) => (
              <li key={m.mensagem} className={m.nivel === "erro" ? "text-danger" : "text-foreground"}>
                <span className="sr-only">{m.nivel === "erro" ? "Erro: " : "Alerta: "}</span>{m.mensagem}
              </li>
            ))}
          </ul>
          <Decisoes lote={lote} linha={linha} ocupado={ocupado} aoMudar={aoMudar} />
        </td>
        <td className="px-3 py-2">
          <div className="flex flex-col items-start gap-1">
            {!linha.excluida ? (
              <button type="button" className={botao.fantasma} onClick={aoEditar} disabled={ocupado} aria-label={`Corrigir linha ${linha.numero}`}>
                Corrigir
              </button>
            ) : null}
            <button
              type="button"
              className={botao.fantasma}
              disabled={ocupado}
              onClick={() => aoMudar({ excluida: !linha.excluida })}
              aria-label={`${linha.excluida ? "Devolver" : "Excluir"} linha ${linha.numero}`}
            >
              {linha.excluida ? "Devolver" : "Excluir"}
            </button>
          </div>
        </td>
      </tr>
      {editando ? (
        <tr className="border-t border-border bg-surface-muted">
          <td colSpan={7}>
            <EdicaoInline modo={lote.modo} linha={linha} ocupado={ocupado} aoCancelar={aoCancelar} aoSalvar={(v) => aoMudar({ valores: v })} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Previa({ empresa, lote, aoAtualizar }: { empresa: string; lote: ImportacaoDePrecos; aoAtualizar: (lote: ImportacaoDePrecos) => void }) {
  const [soAtencao, setSoAtencao] = useState(false);
  const [limite, setLimite] = useState(PAGINA);
  const [editando, setEditando] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const [confirmando, setConfirmando] = useState(false);

  const visiveis = useMemo(
    () => lote.linhas.filter((l) => !soAtencao || l.pendente || l.status === "alerta" || l.status === "duplicado"),
    [lote.linhas, soAtencao],
  );

  async function executar(acao: () => Promise<ImportacaoDePrecos>) {
    setOcupado(true);
    setErros([]);
    try {
      aoAtualizar(await acao());
      setEditando(null);
    } catch (e) {
      setErros(mensagensDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar() {
    setConfirmando(true);
    setErros([]);
    try {
      aoAtualizar(await confirmarImportacaoDePrecos(empresa, lote.id));
    } catch (e) {
      setErros(mensagensDoErro(e));
    } finally {
      setConfirmando(false);
    }
  }

  const { contagens } = lote;
  const bloqueado = contagens.pendentes > 0 || lote.pendencias_do_lote.length > 0;
  const resumo: [string, number][] = [
    ["Novos", contagens.novos], ["Já cadastrados", contagens.duplicados], ["Com alerta", contagens.alertas],
    ["Com erro", contagens.erros], ["Excluídas", contagens.excluidas],
  ];

  return (
    <>
      <Parametros
        key={JSON.stringify(lote.categorias.map((c) => [c.chave, c.destino]))}
        lote={lote}
        ocupado={ocupado}
        aoMudar={(pedido) => void executar(() => definirParametros(empresa, lote.id, pedido))}
      />
      <section aria-labelledby="titulo-previa" className={`${card} flex flex-col gap-4 p-4`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="titulo-previa" className="text-xl font-semibold">4. Prévia e revisão</h2>
            <p className="text-sm text-muted">
              {MODOS[lote.modo].rotulo} · <span className="font-mono text-xs">{lote.nome_arquivo}</span>
              {lote.aba ? <> · aba {lote.aba}</> : null} · cabeçalho na linha {lote.linha_cabecalho} · {contagens.total} linhas.
              Nenhum preço aparece na tabela antes de você confirmar.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={soAtencao} onChange={(e) => setSoAtencao(e.target.checked)} />
            Só linhas que precisam de atenção
          </label>
        </div>
        <ul aria-label="Resumo da prévia" className="flex flex-wrap gap-2 text-sm">
          {resumo.map(([rotulo, valor]) => (
            <li key={rotulo} className="rounded-md border border-border px-3 py-1">
              {rotulo}: <strong className="tabular-nums">{valor}</strong>
            </li>
          ))}
        </ul>
        {lote.alertas.map((alerta) => <Alerta key={alerta} tom="warning" titulo="Atenção ao arquivo">{alerta}</Alerta>)}
        <Erros titulo="Revise antes de confirmar" erros={erros} />

        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <caption className="sr-only">Prévia da importação da tabela de preços</caption>
            <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" className="h-10 px-3 text-right font-medium">Linha</th>
                <th scope="col" className="h-10 px-3 font-medium">Situação</th>
                <th scope="col" className="h-10 px-3 font-medium">Item</th>
                <th scope="col" className="h-10 px-3 text-right font-medium">Preço unitário</th>
                <th scope="col" className="h-10 px-3 font-medium">{lote.modo === "referencia" ? "Categoria" : "Fornecedor e vigência"}</th>
                <th scope="col" className="h-10 px-3 font-medium">Mensagens</th>
                <th scope="col" className="h-10 px-3 font-medium">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.slice(0, limite).map((linha) => (
                <LinhaDaPrevia
                  key={`${linha.numero}-${linha.justificativa ?? ""}`}
                  lote={lote}
                  linha={linha}
                  editando={editando === linha.numero}
                  ocupado={ocupado}
                  aoEditar={() => setEditando(linha.numero)}
                  aoCancelar={() => setEditando(null)}
                  aoMudar={(edicao) => void executar(() => editarLinhaDePreco(empresa, lote.id, linha.numero, edicao))}
                />
              ))}
            </tbody>
          </table>
        </div>
        {visiveis.length > limite ? (
          <button type="button" className={`${botao.secundario} self-start`} onClick={() => setLimite((l) => l + PAGINA)}>
            Mostrar mais {Math.min(PAGINA, visiveis.length - limite)} linhas
          </button>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <button type="button" className={botao.primario} disabled={bloqueado || confirmando || ocupado} onClick={() => void confirmar()}>
            {confirmando ? "Confirmando…" : "Confirmar importação"}
          </button>
          <div aria-live="polite" className="text-sm text-muted">
            {lote.pendencias_do_lote.map((p) => <p key={p.campo}>{p.mensagem}</p>)}
            {contagens.pendentes > 0 ? (
              <p>{contagens.pendentes} {contagens.pendentes === 1 ? "linha precisa" : "linhas precisam"} de correção, conferência, exclusão ou escolha antes de confirmar.</p>
            ) : !lote.pendencias_do_lote.length ? <p>Tudo revisado. Ao confirmar, os preços são gravados de uma vez.</p> : null}
          </div>
        </div>
      </section>
    </>
  );
}

function Resultado({ lote, aoRecomecar }: { lote: ImportacaoDePrecos; aoRecomecar: () => void }) {
  const r = lote.resultado ?? { criados: 0, atualizados: 0, ignorados: 0, excluidas: 0 };
  const fichas = [...new Map(lote.linhas.filter((l) => l.fornecedor && (l.resultado === "criado" || l.resultado === "atualizado"))
    .map((l) => [l.fornecedor!.id, l.fornecedor!])).values()];
  return (
    <section aria-labelledby="titulo-resultado" className={`${card} flex flex-col gap-4 p-4`}>
      <h2 id="titulo-resultado" className="text-xl font-semibold">Importação confirmada</h2>
      <p role="status" className="text-sm">
        <strong className="tabular-nums">{r.criados}</strong> {r.criados === 1 ? "preço cadastrado" : "preços cadastrados"},{" "}
        <strong className="tabular-nums">{r.atualizados}</strong> {r.atualizados === 1 ? "substituído" : "substituídos"},{" "}
        <strong className="tabular-nums">{r.ignorados}</strong> {r.ignorados === 1 ? "já existente ignorado" : "já existentes ignorados"} e{" "}
        <strong className="tabular-nums">{r.excluidas}</strong> {r.excluidas === 1 ? "linha excluída" : "linhas excluídas"}.
      </p>
      {fichas.length ? (
        <ul aria-label="Fichas dos fornecedores" className="flex flex-col gap-1 text-sm">
          {fichas.map((f) => (
            <li key={f.id}><Link href={`/fornecedores/${f.id}`} className="text-primary underline">{f.razao_social}</Link></li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Link href="/precos" className={botao.primario}>Ver tabela de preços</Link>
        <button type="button" className={botao.secundario} onClick={aoRecomecar}>Importar outra tabela</button>
      </div>
    </section>
  );
}

/** Fluxo de importação da tabela de preços: modo e arquivo, colunas, parâmetros, prévia com revisão e confirmação. */
export function ImportarPrecos({ empresa }: { empresa: string }) {
  const [modo, setModo] = useState<ModoPreco>("referencia");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesDeLeitura>({});
  const [leitura, setLeitura] = useState<LeituraDeTabelaDePrecos | null>(null);
  const [mapeamento, setMapeamento] = useState<MapeamentoDePrecos | null>(null);
  const [lote, setLote] = useState<ImportacaoDePrecos | null>(null);
  const [carregando, setCarregando] = useState<string | null>(null);
  const [erros, setErros] = useState<string[]>([]);
  const [entrada, setEntrada] = useState(0);

  function recomecar() {
    setArquivo(null);
    setOpcoes({});
    setLeitura(null);
    setMapeamento(null);
    setLote(null);
    setErros([]);
    setEntrada((n) => n + 1);
  }

  async function ler(escolhido: File, novas: OpcoesDeLeitura, modoEscolhido = modo) {
    setErros([]);
    setLote(null);
    if (escolhido.size > TAMANHO_MAXIMO) {
      setErros(["Arquivo maior que 10 MiB. Divida a planilha em arquivos menores."]);
      return;
    }
    setCarregando("Lendo a planilha…");
    try {
      const lida = await lerTabela(empresa, modoEscolhido, escolhido, novas);
      setLeitura(lida);
      setMapeamento(lida.mapeamento);
      setOpcoes(novas);
    } catch (e) {
      setLeitura(null);
      setErros(mensagensDoErro(e));
    } finally {
      setCarregando(null);
    }
  }

  async function gerarPrevia() {
    if (!arquivo || !mapeamento) return;
    setErros([]);
    setCarregando("Preparando a prévia…");
    try {
      setLote(await criarImportacaoDePrecos(empresa, modo, arquivo, opcoes, mapeamento));
    } catch (e) {
      setErros(mensagensDoErro(e));
    } finally {
      setCarregando(null);
    }
  }

  const colunas = leitura?.cabecalhos ?? [];
  const exemplo = (coluna: number | null | undefined) =>
    coluna === null || coluna === undefined ? null : leitura?.amostra.find((l) => l.celulas[coluna])?.celulas[coluna] ?? null;
  const faltando = leitura && mapeamento ? leitura.campos.filter((c) => c.obrigatorio && (mapeamento[c.campo] ?? null) === null) : [];
  const usadas = mapeamento ? Object.values(mapeamento).filter((c): c is number => c !== null && c !== undefined) : [];
  const repetidas = new Set(usadas).size !== usadas.length;

  if (lote?.estado === "confirmado") return <Resultado lote={lote} aoRecomecar={recomecar} />;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="titulo-arquivo" className={`${card} flex flex-col gap-3 p-4`}>
        <h2 id="titulo-arquivo" className="text-xl font-semibold">1. Tipo e arquivo</h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">Tipo de importação</legend>
          {(Object.keys(MODOS) as ModoPreco[]).map((m) => (
            <label key={m} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="modo"
                className="mt-1"
                checked={modo === m}
                disabled={Boolean(carregando)}
                onChange={() => {
                  setModo(m);
                  if (arquivo) void ler(arquivo, opcoes, m);
                }}
              />
              <span><strong>{MODOS[m].rotulo}</strong><span className="block text-muted">{MODOS[m].descricao}</span></span>
            </label>
          ))}
        </fieldset>
        <p className="max-w-prose text-sm text-muted">
          CSV em UTF-8 (vírgula ou ponto e vírgula), XLSX ou XLSM, até 10 MiB e 5.000 linhas de dados. Macros, fórmulas e vínculos
          não são executados: valem os valores gravados nas células. Cada linha é um preço unitário.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Tabela de preços
            <input
              key={entrada}
              type="file"
              accept={FORMATOS_ACEITOS}
              className="text-sm font-normal"
              onChange={(e) => {
                const escolhido = e.target.files?.[0] ?? null;
                setArquivo(escolhido);
                if (escolhido) void ler(escolhido, {});
              }}
            />
          </label>
          <button
            type="button"
            className={botao.secundario}
            onClick={() => void baixarModeloDePrecos(empresa, modo).catch((e: unknown) => setErros(mensagensDoErro(e)))}
          >
            <Download aria-hidden="true" className="size-4" />
            Baixar modelo ({MODOS[modo].rotulo.toLowerCase()})
          </button>
        </div>
        {carregando ? <p role="status" className="text-sm text-muted">{carregando}</p> : null}
        <Erros titulo="Não foi possível continuar" erros={erros} />
      </section>

      {leitura && arquivo && mapeamento ? (
        <section aria-labelledby="titulo-colunas" className={`${card} flex flex-col gap-4 p-4`}>
          <h2 id="titulo-colunas" className="text-xl font-semibold">2. Leitura e colunas</h2>
          <div className="flex flex-wrap gap-4">
            {leitura.abas.length > 1 ? (
              <label className="flex flex-col gap-1 text-sm font-medium">
                Aba
                <select value={leitura.aba ?? ""} onChange={(e) => void ler(arquivo, { aba: e.target.value })} className={`${campo} h-10 font-normal`}>
                  {leitura.abas.map((aba) => <option key={aba} value={aba}>{aba}</option>)}
                </select>
              </label>
            ) : null}
            <label className="flex flex-col gap-1 text-sm font-medium">
              Linha do cabeçalho
              <input
                type="number"
                min={1}
                defaultValue={leitura.linha_cabecalho}
                key={`${leitura.aba}-${leitura.linha_cabecalho}`}
                onBlur={(e) => {
                  const linha = Number(e.target.value);
                  if (Number.isInteger(linha) && linha >= 1 && linha !== leitura.linha_cabecalho) {
                    void ler(arquivo, { ...opcoes, aba: leitura.aba ?? undefined, linha_cabecalho: linha });
                  }
                }}
                className={`${campo} h-10 w-28 font-normal tabular-nums`}
              />
            </label>
            {leitura.formato === "csv" ? (
              <label className="flex flex-col gap-1 text-sm font-medium">
                Separador
                <select
                  value={leitura.separador ?? ","}
                  onChange={(e) => void ler(arquivo, { ...opcoes, separador: e.target.value as "," | ";" })}
                  className={`${campo} h-10 font-normal`}
                >
                  <option value=",">Vírgula (,)</option>
                  <option value=";">Ponto e vírgula (;)</option>
                </select>
              </label>
            ) : null}
            <p className="self-end text-sm text-muted">
              <FileSpreadsheet aria-hidden="true" className="mr-1 inline size-4" />
              {leitura.total_linhas} {leitura.total_linhas === 1 ? "linha de dados" : "linhas de dados"}
            </p>
          </div>
          {leitura.alertas.map((alerta) => <Alerta key={alerta} tom="warning" titulo="Atenção ao arquivo">{alerta}</Alerta>)}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <caption className="sr-only">Associação das colunas do arquivo aos campos do preço</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 px-3 font-medium">Campo</th>
                  <th scope="col" className="h-10 px-3 font-medium">Coluna do arquivo</th>
                  <th scope="col" className="h-10 px-3 font-medium">Exemplo no arquivo</th>
                </tr>
              </thead>
              <tbody>
                {leitura.campos.map(({ campo: nome, rotulo, obrigatorio }) => (
                  <tr key={nome} className="border-t border-border">
                    <th scope="row" className="px-3 py-2 font-medium">
                      {rotulo}
                      {obrigatorio ? <span className="text-danger"> *</span> : <span className="text-xs font-normal text-muted"> (opcional)</span>}
                    </th>
                    <td className="px-3 py-2">
                      <select
                        aria-label={`Coluna para ${rotulo}`}
                        value={mapeamento[nome] ?? ""}
                        onChange={(e) => setMapeamento((m) => ({ ...m!, [nome]: e.target.value === "" ? null : Number(e.target.value) }))}
                        className={`${campo} h-9 font-normal`}
                      >
                        <option value="">Não importar</option>
                        {colunas.map(({ coluna, nome: cabecalho }) => (
                          <option key={coluna} value={coluna}>{letraDaColuna(coluna)} · {cabecalho ?? "(sem título)"}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-muted">{exemplo(mapeamento[nome]) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {faltando.map((c) => <p key={c.campo} className="text-sm text-danger">Associe uma coluna a {c.rotulo}.</p>)}
          {repetidas ? <p className="text-sm text-danger">Cada coluna só pode ir para um campo.</p> : null}
          <button
            type="button"
            className={`${botao.primario} self-start`}
            disabled={faltando.length > 0 || repetidas || Boolean(carregando)}
            onClick={() => void gerarPrevia()}
          >
            <Upload aria-hidden="true" className="size-4" />
            Ver prévia
          </button>
        </section>
      ) : null}

      {lote ? <Previa empresa={empresa} lote={lote} aoAtualizar={setLote} /> : null}
    </div>
  );
}
