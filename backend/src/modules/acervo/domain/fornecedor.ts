export const UFS = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB",
  "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface NovoFornecedor {
  razao_social: string;
  nome_fantasia?: string | null;
  cnpj?: string | null;
  contato?: string | null;
  email?: string | null;
  telefone?: string | null;
  cidade?: string | null;
  uf?: string | null;
}

export function digitosDoCnpj(cnpj: string | null | undefined) {
  return (cnpj ?? "").replace(/[^0-9]/g, "") || null;
}

export function cnpjValido(cnpj: string) {
  if (!/^[0-9]{14}$/.test(cnpj) || new Set(cnpj).size === 1) return false;
  for (const tamanho of [12, 13]) {
    const pesos = Array.from({ length: tamanho - 8 }, (_, i) => tamanho - 7 - i).concat([9, 8, 7, 6, 5, 4, 3, 2]);
    const soma = [...cnpj.slice(0, tamanho)].reduce((total, digito, i) => total + Number(digito) * pesos[i], 0);
    const resto = soma % 11;
    if (Number(cnpj[tamanho]) !== (resto < 2 ? 0 : 11 - resto)) return false;
  }
  return true;
}

export function dadosDoCadastro(novo: NovoFornecedor, cnpj: string | null) {
  const presentes = Object.entries(novo).filter(([campo, valor]) => campo !== "cnpj" && valor !== null && valor !== undefined);
  return { ...Object.fromEntries(presentes), cnpj } as Record<string, string | null>;
}
