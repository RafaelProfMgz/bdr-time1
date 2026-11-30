export const camposMedidos = ["comprimento", "largura", "altura", "capacidade"] as const;

export function medidaPositiva(valor: string | null | undefined): string | null {
  const bruto = valor?.trim().replaceAll("_", "");
  if (!bruto) return null;
  const normalizado = bruto.includes(",") ? bruto.replaceAll(".", "").replaceAll(",", ".") : bruto;
  const partes = /^\+?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(normalizado);
  if (!partes) return null;
  const [, inteiro, fracao = "", expoente = "0"] = partes;
  const digitos = (inteiro + fracao).replace(/^0+/, "");
  if (!digitos) return null;
  const escala = Number(expoente) - fracao.length;
  if (!Number.isSafeInteger(escala)) return null;
  const ajustado = escala + digitos.length - 1;
  if (escala > 0 || ajustado < -6) {
    const coeficiente = digitos.length === 1 ? digitos : `${digitos[0]}.${digitos.slice(1)}`;
    return `${coeficiente}E${ajustado >= 0 ? "+" : ""}${ajustado}`;
  }
  const divisao = digitos.length + escala;
  if (escala === 0) return digitos;
  if (divisao <= 0) return `0.${"0".repeat(-divisao)}${digitos}`;
  return `${digitos.slice(0, divisao)}.${digitos.slice(divisao)}`;
}
