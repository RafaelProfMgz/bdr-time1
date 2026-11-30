// Gerador compatível com `random.Random(semente)` do Python 3.12 (Mersenne Twister). Com a mesma
// semente, o seed fictício sorteia as mesmas quantidades e os mesmos valores numéricos do legado,
// o que permite reconciliar contagens e totais por tabela.

const N = 624;
const M = 397;

export class AleatorioPython {
  private readonly estado = new Uint32Array(N);
  private indice = N;

  constructor(semente: number) {
    if (!Number.isSafeInteger(semente)) throw new Error("A semente deve ser um inteiro");
    this.iniciarComChave(chaveDe(Math.abs(semente)));
  }

  private iniciarComSemente(s: number) {
    this.estado[0] = s >>> 0;
    for (let i = 1; i < N; i++) {
      const anterior = (this.estado[i - 1] as number) ^ ((this.estado[i - 1] as number) >>> 30);
      this.estado[i] = (Math.imul(1812433253, anterior) + i) >>> 0;
    }
    this.indice = N;
  }

  private iniciarComChave(chave: number[]) {
    this.iniciarComSemente(19650218);
    let i = 1;
    let j = 0;
    for (let k = Math.max(N, chave.length); k > 0; k--) {
      const anterior = (this.estado[i - 1] as number) ^ ((this.estado[i - 1] as number) >>> 30);
      this.estado[i] = ((((this.estado[i] as number) ^ Math.imul(anterior, 1664525)) >>> 0) + (chave[j] as number) + j) >>> 0;
      i++;
      j++;
      if (i >= N) {
        this.estado[0] = this.estado[N - 1] as number;
        i = 1;
      }
      if (j >= chave.length) j = 0;
    }
    for (let k = N - 1; k > 0; k--) {
      const anterior = (this.estado[i - 1] as number) ^ ((this.estado[i - 1] as number) >>> 30);
      this.estado[i] = ((((this.estado[i] as number) ^ Math.imul(anterior, 1566083941)) >>> 0) - i) >>> 0;
      i++;
      if (i >= N) {
        this.estado[0] = this.estado[N - 1] as number;
        i = 1;
      }
    }
    this.estado[0] = 0x80000000;
    this.indice = N;
  }

  private gerar(): void {
    const e = this.estado;
    for (let k = 0; k < N; k++) {
      const y = ((e[k] as number) & 0x80000000) | ((e[(k + 1) % N] as number) & 0x7fffffff);
      e[k] = ((e[(k + M) % N] as number) ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0)) >>> 0;
    }
    this.indice = 0;
  }

  private uint32(): number {
    if (this.indice >= N) this.gerar();
    let y = this.estado[this.indice++] as number;
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  /** `random.random()`: float em [0, 1) com 53 bits. */
  random(): number {
    const a = this.uint32() >>> 5;
    const b = this.uint32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }

  private bits(k: number): number {
    return this.uint32() >>> (32 - k);
  }

  private abaixoDe(n: number): number {
    const k = n.toString(2).length;
    let r = this.bits(k);
    while (r >= n) r = this.bits(k);
    return r;
  }

  /** `random.randint(a, b)`, extremos incluídos. */
  inteiro(a: number, b: number): number {
    return a + this.abaixoDe(b - a + 1);
  }

  /** `random.uniform(a, b)`. */
  uniforme(a: number, b: number): number {
    return a + (b - a) * this.random();
  }

  /** `random.choice(lista)`. */
  escolher<T>(lista: readonly T[]): T {
    if (!lista.length) throw new Error("Lista vazia");
    return lista[this.abaixoDe(lista.length)] as T;
  }

  /** `random.choices(itens, pesos)[0]`. */
  escolherComPeso<T>(itens: readonly T[], pesos: readonly number[]): T {
    const acumulado: number[] = [];
    pesos.reduce((soma, peso, i) => (acumulado[i] = soma + peso), 0);
    const alvo = this.random() * ((acumulado[acumulado.length - 1] as number) + 0);
    let baixo = 0;
    let alto = itens.length - 1;
    while (baixo < alto) {
      const meio = (baixo + alto) >> 1;
      if (alvo < (acumulado[meio] as number)) alto = meio;
      else baixo = meio + 1;
    }
    return itens[baixo] as T;
  }

  /** `random.sample(populacao, k)`. */
  amostra<T>(populacao: readonly T[], k: number): T[] {
    const n = populacao.length;
    if (!(k >= 0 && k <= n)) throw new Error("Amostra maior que a população");
    const resultado: T[] = new Array<T>(k);
    let limite = 21;
    if (k > 5) limite += 4 ** Math.ceil(Math.log(k * 3) / Math.log(4));
    if (n <= limite) {
      const reserva = [...populacao];
      for (let i = 0; i < k; i++) {
        const j = this.abaixoDe(n - i);
        resultado[i] = reserva[j] as T;
        reserva[j] = reserva[n - i - 1] as T;
      }
    } else {
      const escolhidos = new Set<number>();
      for (let i = 0; i < k; i++) {
        let j = this.abaixoDe(n);
        while (escolhidos.has(j)) j = this.abaixoDe(n);
        escolhidos.add(j);
        resultado[i] = populacao[j] as T;
      }
    }
    return resultado;
  }
}

function chaveDe(n: number): number[] {
  const chave: number[] = [];
  let resto = BigInt(n);
  do {
    chave.push(Number(resto & 0xffffffffn));
    resto >>= 32n;
  } while (resto > 0n);
  return chave;
}
