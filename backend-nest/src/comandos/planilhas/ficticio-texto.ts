// Texto fictício do seed (nomes, documentos, contatos). Fluxo próprio de números aleatórios,
// separado do fluxo compatível com o Python: não altera as quantidades sorteadas.
import {
  CIDADES,
  NUCLEOS_EMPRESA,
  PALAVRAS,
  PRIMEIROS_NOMES,
  RAMOS_EMPRESA,
  SEGMENTOS_BS,
  SOBRENOMES,
} from "./ficticio-dados";

export class TextoFicticio {
  private estado: number;

  constructor(semente: number) {
    this.estado = (semente ^ 0x9e3779b9) >>> 0;
  }

  /** mulberry32 */
  private proximo(): number {
    this.estado = (this.estado + 0x6d2b79f5) >>> 0;
    let t = this.estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  inteiro(a: number, b: number): number {
    return a + Math.floor(this.proximo() * (b - a + 1));
  }

  escolher<T>(lista: readonly T[]): T {
    return lista[this.inteiro(0, lista.length - 1)] as T;
  }

  private digitos(n: number): number[] {
    return Array.from({ length: n }, () => this.inteiro(0, 9));
  }

  private verificador(base: number[], pesos: number[]): number {
    const soma = base.reduce((acc, d, i) => acc + d * (pesos[i] as number), 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  }

  cpf(): string {
    const base = this.digitos(9);
    const d1 = this.verificador(base, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = this.verificador([...base, d1], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return [...base, d1, d2].join("");
  }

  cnpj(): string {
    const base = [...this.digitos(8), 0, 0, 0, 1];
    const d1 = this.verificador(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = this.verificador([...base, d1], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return [...base, d1, d2].join("");
  }

  sobrenome(): string {
    return this.escolher(SOBRENOMES);
  }

  nome(): string {
    return `${this.escolher(PRIMEIROS_NOMES)} ${this.sobrenome()} ${this.sobrenome()}`;
  }

  empresa(): string {
    return `${this.escolher(NUCLEOS_EMPRESA)} ${this.escolher(RAMOS_EMPRESA)} Ltda`;
  }

  nomeFantasia(): string {
    return this.escolher(SEGMENTOS_BS).slice(0, 60);
  }

  cidade(): string {
    return this.escolher(CIDADES);
  }

  emailEmpresa(): string {
    return `contato${this.inteiro(100, 999)}@empresa-ficticia.example.com`;
  }

  emailPessoa(): string {
    return `pessoa${this.inteiro(100, 999)}@exemplo-ficticio.example.com`;
  }

  telefone(): string {
    return `(${this.inteiro(11, 99)}) 9${this.inteiro(1000, 9999)}-${this.inteiro(1000, 9999)}`;
  }

  codigoNoFornecedor(): string {
    const letra = () => String.fromCharCode(65 + this.inteiro(0, 25));
    return `${letra()}${letra()}-${this.inteiro(1000, 9999)}`;
  }

  frase(palavras: number): string {
    const lista = Array.from({ length: palavras }, () => this.escolher(PALAVRAS));
    const texto = lista.join(" ");
    return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}.`;
  }

  paragrafo(frases: number): string {
    return Array.from({ length: frases }, () => this.frase(this.inteiro(5, 9))).join(" ");
  }

  /** Dia entre dois dias (UTC, extremos incluídos), como 'AAAA-MM-DD'. */
  dataEntre(de: Date, ate: Date): string {
    const dias = Math.round((ate.getTime() - de.getTime()) / 86_400_000);
    return new Date(de.getTime() + this.inteiro(0, dias) * 86_400_000).toISOString().slice(0, 10);
  }
}
