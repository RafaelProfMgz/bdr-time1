"use client";

import { Download, FileSpreadsheet, Upload } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { Alerta, botao, campo, card, NaoIdentificado } from "@/components/ui";
import { ZonaDeArquivo } from "@/components/historico/ZonaDeArquivo";
import { formatarCnpj } from "@/lib/historico";
import { rotas } from "@/lib/rotas";
import {
  baixarModelo, CAMPOS_FORNECEDOR, confirmarImportacao, criarImportacao, editarLinha, FORMATOS_ACEITOS, lerPlanilha,
  mensagensDoErro, TAMANHO_MAXIMO,
  type AcaoDuplicado, type CampoFornecedor, type EdicaoDaLinha, type ImportacaoDeFornecedores, type LeituraDePlanilha,
  type LinhaDaImportacao, type Mapeamento, type OpcoesDeLeitura, type StatusDaLinha,
} from "@/lib/importacao";

const ROTULOS: Record<CampoFornecedor, string> = {
  razao_social: "Razão social", nome_fantasia: "Nome fantasia", cnpj: "CNPJ", contato: "Contato", email: "E-mail",
  telefone: "Telefone", cidade: "Cidade", uf: "UF", ativo: "Ativo",
};

const SITUACAO: Record<StatusDaLinha, { rotulo: string; tom: string }> = {
  novo: { rotulo: "Novo", tom: "bg-success/10 text-success" },
  duplicado: { rotulo: "CNPJ já cadastrado", tom: "bg-primary-soft text-foreground" },
  erro: { rotulo: "Erro", tom: "bg-danger/10 text-danger" },
  alerta: { rotulo: "Alerta", tom: "bg-warning-bg text-warning" },
  excluida: { rotulo: "Excluída", tom: "border border-border-input text-muted" },
};

const RESULTADO: Record<NonNullable<LinhaDaImportacao["resultado"]>, string> = {
  criado: "Criado", atualizado: "Atualizado", ignorado: "Ignorado", excluida: "Excluída",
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

function Selo({ status }: { status: StatusDaLinha }) {
  const { rotulo, tom } = SITUACAO[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${tom}`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {rotulo}
    </span>
  );
}

function valorExibido(linha: LinhaDaImportacao, campoNome: CampoFornecedor) {
  const valor = linha.valores[campoNome];
  if (valor === null) return null;
  if (campoNome === "ativo") return valor ? "sim" : "não";
  if (campoNome === "cnpj") return formatarCnpj(valor as string);
  return String(valor);
}

/** Valor interpretado e, quando difere, o texto original da célula. */
function Celula({ linha, nome }: { linha: LinhaDaImportacao; nome: CampoFornecedor }) {
  const exibido = valorExibido(linha, nome);
  const original = linha.original[nome];
  const interpretado = linha.valores[nome];
  const diferente = original !== null && String(interpretado ?? "") !== original.trim();
  return (
    <>
      {exibido === null ? <NaoIdentificado /> : <span className={nome === "cnpj" ? "font-mono text-xs" : ""}>{exibido}</span>}
      {linha.editados.includes(nome) ? <span className="block text-xs text-muted">editado na prévia</span> : null}
      {diferente && !linha.editados.includes(nome) ? <span className="block text-xs text-muted">no arquivo: {original}</span> : null}
    </>
  );
}

function EdicaoInline({
  linha, aoSalvar, aoCancelar, ocupado,
}: { linha: LinhaDaImportacao; aoSalvar: (valores: Record<CampoFornecedor, string | null>) => void; aoCancelar: () => void; ocupado: boolean }) {
  const inicial = Object.fromEntries(CAMPOS_FORNECEDOR.map((nome) => [nome, valorExibido(linha, nome) ?? linha.original[nome] ?? ""]));
  const [dados, setDados] = useState<Record<string, string>>(inicial);
  function salvar(evento: FormEvent) {
    evento.preventDefault();
    const alterados = CAMPOS_FORNECEDOR.filter((nome) => dados[nome] !== inicial[nome]);
    aoSalvar(Object.fromEntries(alterados.map((nome) => [nome, dados[nome].trim() ? dados[nome].trim() : null])) as Record<CampoFornecedor, string | null>);
  }
  return (
    <form onSubmit={salvar} className="grid gap-3 p-3 sm:grid-cols-3" aria-label={`Corrigir linha ${linha.numero}`}>
      {CAMPOS_FORNECEDOR.map((nome) => (
        <label key={nome} className="flex flex-col gap-1 text-sm font-medium">
          {ROTULOS[nome]}
          <input
            value={dados[nome]}
            onChange={(e) => setDados((d) => ({ ...d, [nome]: e.target.value }))}
            className={`${campo} h-9 font-normal`}
            placeholder={nome === "ativo" ? "sim ou não" : undefined}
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

function Previa({
  empresa, lote, aoAtualizar,
}: { empresa: string; lote: ImportacaoDeFornecedores; aoAtualizar: (lote: ImportacaoDeFornecedores) => void }) {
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

  async function editar(numero: number, edicao: EdicaoDaLinha) {
    setOcupado(true);
    setErros([]);
    try {
      aoAtualizar(await editarLinha(empresa, lote.id, numero, edicao));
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
      aoAtualizar(await confirmarImportacao(empresa, lote.id));
    } catch (e) {
      setErros(mensagensDoErro(e));
    } finally {
      setConfirmando(false);
    }
  }

  const { contagens } = lote;
  const resumo: [string, number][] = [
    ["Novos", contagens.novos], ["CNPJ já cadastrado", contagens.duplicados], ["Com alerta", contagens.alertas],
    ["Com erro", contagens.erros], ["Excluídas", contagens.excluidas],
  ];

  return (
    <section aria-labelledby="titulo-previa" className={`${card} flex flex-col gap-4 p-4`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="titulo-previa" className="text-xl font-semibold">3. Prévia e revisão</h2>
          <p className="text-sm text-muted">
            <span className="font-mono text-xs">{lote.nome_arquivo}</span>
            {lote.aba ? <> · aba {lote.aba}</> : null} · cabeçalho na linha {lote.linha_cabecalho} · {contagens.total} linhas.
            Nada entra no cadastro antes de você confirmar.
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
      {erros.length ? (
        <Alerta tom="danger" titulo="Revise antes de confirmar">
          <ul className="list-disc pl-5">{erros.map((m) => <li key={m}>{m}</li>)}</ul>
        </Alerta>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[56rem] text-left text-sm">
          <caption className="sr-only">Prévia da importação de fornecedores</caption>
          <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
            <tr>
              <th scope="col" className="h-10 px-3 text-right font-medium">Linha</th>
              <th scope="col" className="h-10 px-3 font-medium">Situação</th>
              <th scope="col" className="h-10 px-3 font-medium">Razão social</th>
              <th scope="col" className="h-10 px-3 font-medium">CNPJ</th>
              <th scope="col" className="h-10 px-3 font-medium">Cidade / UF</th>
              <th scope="col" className="h-10 px-3 font-medium">Mensagens</th>
              <th scope="col" className="h-10 px-3 font-medium">Ações</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.slice(0, limite).map((linha) => (
              <LinhaDaPrevia
                key={linha.numero}
                linha={linha}
                editando={editando === linha.numero}
                ocupado={ocupado}
                aoEditar={() => setEditando(linha.numero)}
                aoCancelar={() => setEditando(null)}
                aoMudar={(edicao) => void editar(linha.numero, edicao)}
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
        <button type="button" className={botao.primario} disabled={contagens.pendentes > 0 || confirmando || ocupado} onClick={() => void confirmar()}>
          {confirmando ? "Confirmando…" : "Confirmar importação"}
        </button>
        <p aria-live="polite" className="text-sm text-muted">
          {contagens.pendentes > 0
            ? `${contagens.pendentes} ${contagens.pendentes === 1 ? "linha precisa" : "linhas precisam"} de correção, exclusão ou escolha antes de confirmar.`
            : "Tudo revisado. Ao confirmar, as linhas são gravadas de uma vez."}
        </p>
      </div>
    </section>
  );
}

function LinhaDaPrevia({
  linha, editando, ocupado, aoEditar, aoCancelar, aoMudar,
}: {
  linha: LinhaDaImportacao; editando: boolean; ocupado: boolean;
  aoEditar: () => void; aoCancelar: () => void; aoMudar: (edicao: EdicaoDaLinha) => void;
}) {
  const fundo = linha.pendente ? "bg-warning-bg/40" : linha.excluida ? "text-muted" : "";
  return (
    <>
      <tr className={`border-t border-border align-top ${fundo}`}>
        <td className="px-3 py-2 text-right tabular-nums">{linha.numero}</td>
        <td className="px-3 py-2"><Selo status={linha.status} /></td>
        <td className="px-3 py-2"><Celula linha={linha} nome="razao_social" /></td>
        <td className="px-3 py-2"><Celula linha={linha} nome="cnpj" /></td>
        <td className="px-3 py-2">
          {linha.valores.cidade || linha.valores.uf ? [linha.valores.cidade, linha.valores.uf].filter(Boolean).join("/") : <NaoIdentificado />}
        </td>
        <td className="max-w-sm px-3 py-2">
          <ul className="flex flex-col gap-1">
            {linha.mensagens.map((m) => (
              <li key={m.mensagem} className={m.nivel === "erro" ? "text-danger" : "text-foreground"}>
                <span className="sr-only">{m.nivel === "erro" ? "Erro: " : "Alerta: "}</span>{m.mensagem}
              </li>
            ))}
          </ul>
          {linha.status === "duplicado" && linha.existente ? (
            <fieldset className="mt-2 flex flex-col gap-1 text-sm">
              <legend className="font-medium">
                Já cadastrado: <Link className="text-primary underline" href={rotas.fornecedores({ id: linha.existente.id })}>{linha.existente.razao_social}</Link>
              </legend>
              {(["ignorar", "atualizar"] as AcaoDuplicado[]).map((acao) => (
                <label key={acao} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`acao-${linha.numero}`}
                    checked={linha.acao === acao}
                    disabled={ocupado}
                    onChange={() => aoMudar({ acao })}
                  />
                  {acao === "ignorar" ? "Ignorar a linha" : linha.alteracoes.length
                    ? `Atualizar ${linha.alteracoes.map((c) => ROTULOS[c].toLowerCase()).join(", ")}`
                    : "Atualizar (nada muda)"}
                </label>
              ))}
              <span className="text-xs text-muted">Campos vazios na planilha não apagam o que já está cadastrado.</span>
            </fieldset>
          ) : null}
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
            <EdicaoInline linha={linha} ocupado={ocupado} aoCancelar={aoCancelar} aoSalvar={(valores) => aoMudar({ valores })} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Resultado({ lote, aoRecomecar }: { lote: ImportacaoDeFornecedores; aoRecomecar: () => void }) {
  const resultado = lote.resultado ?? { criados: 0, atualizados: 0, ignorados: 0, excluidas: 0 };
  const gravados = lote.linhas.filter((l) => l.fornecedor_id && (l.resultado === "criado" || l.resultado === "atualizado"));
  return (
    <section aria-labelledby="titulo-resultado" className={`${card} flex flex-col gap-4 p-4`}>
      <h2 id="titulo-resultado" className="text-xl font-semibold">Importação confirmada</h2>
      <p role="status" className="text-sm">
        <strong className="tabular-nums">{resultado.criados}</strong> {resultado.criados === 1 ? "fornecedor criado" : "fornecedores criados"},{" "}
        <strong className="tabular-nums">{resultado.atualizados}</strong> {resultado.atualizados === 1 ? "atualizado" : "atualizados"},{" "}
        <strong className="tabular-nums">{resultado.ignorados}</strong> {resultado.ignorados === 1 ? "ignorado" : "ignorados"} e{" "}
        <strong className="tabular-nums">{resultado.excluidas}</strong> {resultado.excluidas === 1 ? "linha excluída" : "linhas excluídas"}.
      </p>
      {gravados.length ? (
        <ul aria-label="Fornecedores gravados" className="flex flex-col gap-1 text-sm">
          {gravados.slice(0, 50).map((l) => (
            <li key={l.numero}>
              <Link href={rotas.fornecedores({ id: l.fornecedor_id! })} className="text-primary underline">{l.valores.razao_social}</Link>
              <span className="text-muted"> · linha {l.numero} · {RESULTADO[l.resultado!].toLowerCase()}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Link href={rotas.fornecedores()} className={botao.primario}>Ver fornecedores</Link>
        <button type="button" className={botao.secundario} onClick={aoRecomecar}>Importar outra planilha</button>
      </div>
    </section>
  );
}

/** Fluxo de importação: arquivo, leitura e colunas, prévia com revisão e confirmação. */
export function ImportarFornecedores({ empresa }: { empresa: string }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesDeLeitura>({});
  const [leitura, setLeitura] = useState<LeituraDePlanilha | null>(null);
  const [mapeamento, setMapeamento] = useState<Mapeamento | null>(null);
  const [lote, setLote] = useState<ImportacaoDeFornecedores | null>(null);
  const [carregando, setCarregando] = useState<string | null>(null);
  const [erros, setErros] = useState<string[]>([]);

  function recomecar() {
    setArquivo(null);
    setOpcoes({});
    setLeitura(null);
    setMapeamento(null);
    setLote(null);
    setErros([]);
  }

  async function ler(escolhido: File, novas: OpcoesDeLeitura) {
    setErros([]);
    setLote(null);
    if (escolhido.size > TAMANHO_MAXIMO) {
      setErros(["Arquivo maior que 10 MiB. Divida a planilha em arquivos menores."]);
      return;
    }
    setCarregando("Lendo a planilha…");
    try {
      const lida = await lerPlanilha(empresa, escolhido, novas);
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
      setLote(await criarImportacao(empresa, arquivo, opcoes, mapeamento));
    } catch (e) {
      setErros(mensagensDoErro(e));
    } finally {
      setCarregando(null);
    }
  }

  async function modelo() {
    try {
      await baixarModelo(empresa);
    } catch (e) {
      setErros(mensagensDoErro(e));
    }
  }

  const colunas = leitura?.cabecalhos ?? [];
  const exemplo = (coluna: number | null) => (coluna === null ? null : leitura?.amostra.find((l) => l.celulas[coluna])?.celulas[coluna] ?? null);
  const semRazao = mapeamento?.razao_social === null;
  const repetidas = mapeamento
    ? Object.values(mapeamento).filter((c, i, todos) => c !== null && todos.indexOf(c) !== i).length > 0
    : false;

  if (lote?.estado === "confirmado") return <Resultado lote={lote} aoRecomecar={recomecar} />;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="titulo-arquivo" className={`${card} flex flex-col gap-3 p-4`}>
        <h2 id="titulo-arquivo" className="text-xl font-semibold">1. Arquivo</h2>
        <div className="max-w-prose text-sm text-muted">
          <p className="font-medium text-foreground">Regras do arquivo</p>
          <ul className="mt-1 list-disc pl-5">
            <li>CSV em UTF-8 (vírgula ou ponto e vírgula), XLSX ou XLSM.</li>
            <li>Até 10 MiB e 5.000 linhas de dados.</li>
            <li>A razão social é obrigatória em cada linha.</li>
            <li>Macros, fórmulas e vínculos não são executados: valem os valores gravados nas células.</li>
          </ul>
        </div>
        <ZonaDeArquivo
          rotulo="Planilha de fornecedores"
          aceitos={FORMATOS_ACEITOS}
          arquivo={arquivo}
          ocupado={carregando}
          aoEscolher={(escolhido) => {
            setArquivo(escolhido);
            void ler(escolhido, {});
          }}
        />
        <div>
          <button type="button" className={botao.secundario} onClick={() => void modelo()}>
            <Download aria-hidden="true" className="size-4" />
            Baixar modelo
          </button>
        </div>
        {erros.length ? (
          <Alerta tom="danger" titulo="Não foi possível continuar">
            <ul className="list-disc pl-5">{erros.map((m) => <li key={m}>{m}</li>)}</ul>
          </Alerta>
        ) : null}
      </section>

      {leitura && arquivo && mapeamento ? (
        <section aria-labelledby="titulo-colunas" className={`${card} flex flex-col gap-4 p-4`}>
          <h2 id="titulo-colunas" className="text-xl font-semibold">2. Leitura e colunas</h2>
          <div className="flex flex-wrap gap-4">
            {leitura.abas.length > 1 ? (
              <label className="flex flex-col gap-1 text-sm font-medium">
                Aba
                <select
                  value={leitura.aba ?? ""}
                  onChange={(e) => void ler(arquivo, { aba: e.target.value })}
                  className={`${campo} h-10 font-normal`}
                >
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
              <caption className="sr-only">Associação das colunas do arquivo aos campos do cadastro</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 px-3 font-medium">Campo do cadastro</th>
                  <th scope="col" className="h-10 px-3 font-medium">Coluna do arquivo</th>
                  <th scope="col" className="h-10 px-3 font-medium">Exemplo</th>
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
          {semRazao ? <p className="text-sm text-danger">Associe uma coluna a Razão social.</p> : null}
          {repetidas ? <p className="text-sm text-danger">Cada coluna só pode ir para um campo.</p> : null}
          <button
            type="button"
            className={`${botao.primario} self-start`}
            disabled={semRazao || repetidas || Boolean(carregando)}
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
