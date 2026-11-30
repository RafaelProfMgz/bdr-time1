/** Porte do `csv.Sniffer` e do `csv.reader` (dialeto `excel`) do Python, para o CSV ser lido como no legado. */

const CAMPO_MAX = 131072;
const PREFERIDOS = [",", "\t", ";", " ", ":"];

function contar(linha: string, caractere: string): number {
  let n = 0;
  for (let i = linha.indexOf(caractere); i >= 0; i = linha.indexOf(caractere, i + 1)) n++;
  return n;
}

const PADROES_ASPAS = [
  /(?<delim>[^\p{L}\p{N}_\n"'])(?<space> ?)(?<quote>["']).*?\k<quote>\k<delim>/gsmu,
  /(?:^|\n)(?<quote>["']).*?\k<quote>(?<delim>[^\p{L}\p{N}_\n"'])(?<space> ?)/gsmu,
  /(?<delim>[^\p{L}\p{N}_\n"'])(?<space> ?)(?<quote>["']).*?\k<quote>(?:$|\n)/gsmu,
  /(?:^|\n)(?<quote>["']).*?\k<quote>(?:$|\n)/gsmu,
];

function adivinharAspasEDelimitador(dados: string, delimitadores: string): string {
  let achados: RegExpMatchArray[] = [];
  for (const padrao of PADROES_ASPAS) {
    achados = [...dados.matchAll(padrao)];
    if (achados.length) break;
  }
  if (!achados.length) return "";
  const delims = new Map<string, number>();
  for (const m of achados) {
    const delim = m.groups?.delim;
    if (delim && delimitadores.includes(delim)) delims.set(delim, (delims.get(delim) ?? 0) + 1);
  }
  if (!delims.size) return "";
  let melhor = "";
  let maior = -1;
  for (const [d, n] of delims) {
    if (n > maior) {
      melhor = d;
      maior = n;
    }
  }
  return melhor === "\n" ? "" : melhor;
}

function adivinharDelimitador(dados: string, delimitadores: string): string {
  const linhas = dados.split("\n").filter(Boolean);
  const tamanhoBloco = Math.min(10, linhas.length);
  let iteracao = 0;
  const frequencias = new Map<string, Map<number, number>>();
  const modas = new Map<string, [number, number]>();
  const delims = new Map<string, [number, number]>();
  let inicio = 0;
  let fim = tamanhoBloco;
  while (inicio < linhas.length) {
    iteracao++;
    for (const linha of linhas.slice(inicio, fim)) {
      for (let k = 0; k < 127; k++) {
        const c = String.fromCharCode(k);
        const meta = frequencias.get(c) ?? new Map<number, number>();
        const f = contar(linha, c);
        meta.set(f, (meta.get(f) ?? 0) + 1);
        frequencias.set(c, meta);
      }
    }
    for (const [c, meta] of frequencias) {
      const itens = [...meta.entries()];
      if (itens.length === 1 && (itens[0] as [number, number])[0] === 0) continue;
      if (itens.length > 1) {
        let moda = itens[0] as [number, number];
        for (const item of itens) if (item[1] > moda[1]) moda = item;
        const resto = itens.filter((i) => i !== moda);
        modas.set(c, [moda[0], moda[1] - resto.reduce((s, i) => s + i[1], 0)]);
      } else {
        modas.set(c, itens[0] as [number, number]);
      }
    }
    const total = Math.min(tamanhoBloco * iteracao, linhas.length);
    let consistencia = 1.0;
    while (delims.size === 0 && consistencia >= 0.9) {
      for (const [k, v] of modas) {
        if (v[0] > 0 && v[1] > 0 && v[1] / total >= consistencia && delimitadores.includes(k)) delims.set(k, v);
      }
      consistencia -= 0.01;
    }
    if (delims.size === 1) return [...delims.keys()][0] as string;
    inicio = fim;
    fim += tamanhoBloco;
  }
  if (!delims.size) return "";
  if (delims.size > 1) {
    for (const d of PREFERIDOS) if (delims.has(d)) return d;
  }
  const itens = [...delims.entries()].map(([k, v]) => ({ v, k }));
  itens.sort((a, b) => a.v[0] - b.v[0] || a.v[1] - b.v[1] || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  return (itens[itens.length - 1] as { k: string }).k;
}

/** `csv.Sniffer().sniff(amostra, delimiters).delimiter`; lança erro quando não acha delimitador. */
export function descobrirDelimitador(amostra: string, delimitadores = ",;\t|"): string {
  const delimitador = adivinharAspasEDelimitador(amostra, delimitadores) || adivinharDelimitador(amostra, delimitadores);
  if (!delimitador) throw new ErroCsv("Could not determine delimiter");
  return delimitador;
}

export class ErroCsv extends Error {}

const FIM = "\0";

/** `csv.reader(StringIO(texto), delimiter=...)`: aspas `"`, aspas duplas, sem escape. */
export function lerCsv(texto: string, delimitador: string): string[][] {
  const registros: string[][] = [];
  let campos: string[] = [];
  let campo = "";
  let estado: "inicio" | "campo" | "inicioCampo" | "aspas" | "aspasFim" | "eolf" = "inicio";

  const guardar = () => {
    if (campo.length > CAMPO_MAX) throw new ErroCsv("field larger than field limit");
    campos.push(campo);
    campo = "";
  };
  const processar = (c: string) => {
    switch (estado) {
      case "inicio":
        if (c === "\n" || c === "\r") {
          estado = "eolf";
          return;
        }
        estado = "inicioCampo";
        return processar(c);
      case "inicioCampo":
        if (c === "\n" || c === "\r" || c === FIM) {
          guardar();
          estado = c === FIM ? "inicio" : "eolf";
        } else if (c === '"') estado = "aspas";
        else if (c === delimitador) guardar();
        else {
          campo += c;
          estado = "campo";
        }
        return;
      case "campo":
        if (c === "\n" || c === "\r" || c === FIM) {
          guardar();
          estado = c === FIM ? "inicio" : "eolf";
        } else if (c === delimitador) {
          guardar();
          estado = "inicioCampo";
        } else campo += c;
        return;
      case "aspas":
        if (c === FIM) return;
        if (c === '"') estado = "aspasFim";
        else campo += c;
        return;
      case "aspasFim":
        if (c === '"') {
          campo += c;
          estado = "aspas";
        } else if (c === delimitador) {
          guardar();
          estado = "inicioCampo";
        } else if (c === "\n" || c === "\r" || c === FIM) {
          guardar();
          estado = c === FIM ? "inicio" : "eolf";
        } else {
          campo += c;
          estado = "campo";
        }
        return;
      case "eolf":
        if (c === "\n" || c === "\r") return;
        if (c === FIM) {
          estado = "inicio";
          return;
        }
        throw new ErroCsv("new-line character seen in unquoted field");
    }
  };

  // Cada linha do StringIO termina em "\n"; o leitor recebe um "\0" ao fim de cada uma.
  for (const linha of texto.split(/(?<=\n)/)) {
    for (const c of linha) processar(c);
    processar(FIM);
    if (estado === "inicio") {
      registros.push(campos);
      campos = [];
    }
  }
  if (campo.length || (estado as string) === "aspas") {
    guardar();
    registros.push(campos);
  }
  return registros;
}
