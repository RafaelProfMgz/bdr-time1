import type { Metadata } from "next";
import Link from "next/link";
import { card } from "@/components/ui";
import { ACERVO } from "@/lib/navegacao";

export const metadata: Metadata = { title: "Acervo | TRAÇO" };

const DESCRICOES: Record<string, string> = {
  "/obras": "Obras com itens, indicadores, custos, quantitativos e arquivos.",
  "/armazens": "Histórico técnico dos armazéns graneleiros.",
  "/fornecedores": "Fornecedores, insumos que fornecem e arquivos.",
  "/precos": "Preços unitários de orçamentos e de fornecedores.",
  "/revisao": "Aprovação de abas inteiras das planilhas importadas, com amostra e linhas com alerta.",
  "/painel": "Cobertura de campos, unidades, acesso à fonte, revisão e a medição antes × depois.",
};

/** Atalhos do acervo (usado principalmente no celular, onde a barra inferior tem pouco espaço). */
export default function Acervo() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Acervo</h1>
      <ul className="grid gap-3 sm:grid-cols-2">
        {ACERVO.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={`${card} flex items-start gap-3 p-4 hover:bg-surface-muted`}>
              <l.icone aria-hidden="true" className="mt-0.5 size-5 text-primary" />
              <span>
                <span className="block font-semibold">{l.rotulo}</span>
                <span className="block text-sm text-muted">{DESCRICOES[l.href]}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
