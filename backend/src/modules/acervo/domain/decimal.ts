const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

type Decimal = { sinal: "-" | ""; coeficiente: string; expoente: number };

function decompor(texto: string): Decimal {
  const partes = DECIMAL.exec(texto);
  const [, sinal = "", inteira = "", fracao = "", expoente = "0"] = partes ?? [];
  if (!partes || !`${inteira}${fracao}`) throw new Error(`Decimal inválido: ${texto}`);
  return {
    sinal: sinal === "-" ? "-" : "",
    coeficiente: `${inteira}${fracao}`.replace(/^0+(?=\d)/, ""),
    expoente: Number(expoente) - fracao.length,
  };
}

/** Remove os zeros do fim sem regex: `/0+$/` é quadrático com muitos zeros seguidos de outro dígito. */
function semZerosNoFim(texto: string) {
  let fim = texto.length;
  while (fim > 0 && texto[fim - 1] === "0") fim--;
  return texto.slice(0, fim);
}

function canonico(texto: string) {
  const { sinal, coeficiente, expoente } = decompor(texto);
  const significativo = semZerosNoFim(coeficiente);
  if (significativo === "") return "0";
  return `${sinal}${significativo}e${expoente + coeficiente.length - significativo.length}`;
}

export function decimaisIguais(a: string, b: string) {
  return canonico(a) === canonico(b);
}

/** Texto que `str(Decimal(entrada))` do Python produz, que é como o legado devolve e audita o valor enviado. */
export function decimalLegado(entrada: string) {
  const { sinal, coeficiente, expoente } = decompor(entrada);
  const ajustado = expoente + coeficiente.length - 1;
  if (expoente <= 0 && ajustado >= -6) {
    if (expoente === 0) return `${sinal}${coeficiente}`;
    const casas = -expoente;
    const preenchido = coeficiente.padStart(casas + 1, "0");
    return `${sinal}${preenchido.slice(0, -casas)}.${preenchido.slice(-casas)}`;
  }
  const mantissa = coeficiente.length > 1 ? `${coeficiente[0]}.${coeficiente.slice(1)}` : coeficiente;
  return `${sinal}${mantissa}E${ajustado < 0 ? "-" : "+"}${Math.abs(ajustado)}`;
}
