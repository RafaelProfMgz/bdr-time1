/** Leitor de XML pequeno e estrito: sem DTD nem entidades próprias (arquivo de origem não confiável). */

export type Evento =
  | { tipo: "abre"; nome: string; atributos: Record<string, string>; vazio: boolean }
  | { tipo: "fecha"; nome: string }
  | { tipo: "texto"; texto: string };

const ENTIDADES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

export function decodificarEntidades(texto: string): string {
  if (!texto.includes("&")) return texto;
  return texto.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z]+);/g, (_todo, ref: string) => {
    if (ref.startsWith("#")) {
      const codigo = ref[1] === "x" ? parseInt(ref.slice(2), 16) : Number(ref.slice(1));
      if (!Number.isInteger(codigo) || codigo < 0 || codigo > 0x10ffff) throw new Error("Referência de caractere inválida no XML");
      return String.fromCodePoint(codigo);
    }
    const valor = ENTIDADES[ref];
    if (valor === undefined) throw new Error("Entidade desconhecida no XML");
    return valor;
  });
}

const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|(<!)|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy;
const ATRIBUTO = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function nomeLocal(nome: string): string {
  return nome.slice(nome.indexOf(":") + 1);
}

export function* eventos(xml: string): Generator<Evento> {
  TOKEN.lastIndex = 0;
  let fim = 0;
  while (fim < xml.length) {
    const m = TOKEN.exec(xml);
    if (!m) throw new Error("XML mal formado");
    fim = TOKEN.lastIndex;
    const [, cdata, doctype, fecha, abre, atributos, vazio, texto] = m;
    if (doctype) throw new Error("DTD não é permitido no XML");
    if (cdata !== undefined) yield { tipo: "texto", texto: cdata };
    else if (fecha) yield { tipo: "fecha", nome: nomeLocal(fecha) };
    else if (abre) {
      const mapa: Record<string, string> = {};
      for (const a of (atributos ?? "").matchAll(ATRIBUTO)) {
        mapa[nomeLocal(a[1] as string)] = decodificarEntidades(a[2] ?? a[3] ?? "");
      }
      yield { tipo: "abre", nome: nomeLocal(abre), atributos: mapa, vazio: vazio === "/" };
      if (vazio === "/") yield { tipo: "fecha", nome: nomeLocal(abre) };
    } else if (texto !== undefined) yield { tipo: "texto", texto: decodificarEntidades(texto) };
  }
}

export interface No {
  nome: string;
  atributos: Record<string, string>;
  filhos: No[];
  texto: string;
}

/** Árvore completa; use só em partes pequenas (documento Word, propriedades). */
export function arvore(xml: string): No {
  const raiz: No = { nome: "#raiz", atributos: {}, filhos: [], texto: "" };
  const pilha: No[] = [raiz];
  for (const ev of eventos(xml)) {
    const topo = pilha[pilha.length - 1] as No;
    if (ev.tipo === "abre") {
      const no: No = { nome: ev.nome, atributos: ev.atributos, filhos: [], texto: "" };
      topo.filhos.push(no);
      pilha.push(no);
    } else if (ev.tipo === "fecha") {
      if (pilha.length < 2 || topo.nome !== ev.nome) throw new Error("XML mal formado");
      pilha.pop();
    } else topo.texto += ev.texto;
  }
  if (pilha.length !== 1 || raiz.filhos.length !== 1) throw new Error("XML mal formado");
  return raiz.filhos[0] as No;
}

export function* descendentes(no: No, nome: string): Generator<No> {
  for (const filho of no.filhos) {
    if (filho.nome === nome) yield filho;
    yield* descendentes(filho, nome);
  }
}
