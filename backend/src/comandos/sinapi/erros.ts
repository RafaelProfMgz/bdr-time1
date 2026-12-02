/** A planilha não segue o layout oficial esperado: a importação para, sem gravar nada e sem adivinhar. */
export class LayoutInesperado extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "LayoutInesperado";
  }
}

export class ErroDeUso extends Error {
  constructor(
    mensagem: string,
    readonly codigoSaida = 1,
  ) {
    super(mensagem);
    this.name = "ErroDeUso";
  }
}
