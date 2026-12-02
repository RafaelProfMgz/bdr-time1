const vista = new DataView(new ArrayBuffer(8));

function decompor(x: number) {
  vista.setFloat64(0, x);
  const alto = vista.getUint32(0);
  const expoenteBruto = (alto >>> 20) & 0x7ff;
  const mantissaBruta = (BigInt(alto & 0xfffff) << 32n) | BigInt(vista.getUint32(4));
  return {
    negativo: alto >>> 31 === 1,
    mantissa: expoenteBruto === 0 ? mantissaBruta : mantissaBruta | (1n << 52n),
    expoente: expoenteBruto === 0 ? -1074 : expoenteBruto - 1075,
  };
}

/** Equivalente de `f"{x:.{casas}f}"` do Python: arredonda o valor binário exato do double, e o empate vai para o par. */
export function formatarFixo(x: number, casas: number): string {
  if (!Number.isInteger(casas) || casas < 0) throw new RangeError("casas deve ser um inteiro não negativo");
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x < 0 ? "-inf" : "inf";
  const { negativo, mantissa, expoente } = decompor(x);
  const escalado = mantissa * 10n ** BigInt(casas);
  let quociente: bigint;
  if (expoente >= 0) {
    quociente = escalado << BigInt(expoente);
  } else {
    const divisor = 1n << BigInt(-expoente);
    quociente = escalado / divisor;
    const dobroResto = 2n * (escalado % divisor);
    if (dobroResto > divisor || (dobroResto === divisor && quociente % 2n === 1n)) quociente += 1n;
  }
  const digitos = quociente.toString().padStart(casas + 1, "0");
  const inteiro = digitos.slice(0, digitos.length - casas);
  const fracao = casas ? `.${digitos.slice(digitos.length - casas)}` : "";
  return `${negativo ? "-" : ""}${inteiro}${fracao}`;
}
