import { inspect } from "node:util";

const REDIGIDO = "[redigido]";

export class Segredo {
  readonly #valor: string;

  constructor(valor: string) {
    this.#valor = valor;
  }

  revelar() {
    return this.#valor;
  }

  toString() {
    return REDIGIDO;
  }

  toJSON() {
    return REDIGIDO;
  }

  [inspect.custom]() {
    return REDIGIDO;
  }
}
