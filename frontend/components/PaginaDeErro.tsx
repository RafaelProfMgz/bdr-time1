"use client";

import { Building2, ClipboardCheck, FileText, House } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import "@/app/acesso.css";
import { BarrasCarregando } from "@/components/app/BarrasCarregando";
import { Logo } from "@/components/Logo";
import { botao, card } from "@/components/ui";
import { rotas } from "@/lib/rotas";

const ERROS = {
  401: {
    titulo: "Entre para continuar",
    descricao: "Sua sessão expirou ou esta página precisa de uma conta do TRAÇO.",
  },
  404: {
    titulo: "Página não encontrada",
    descricao: "O endereço pode ter mudado. Volte ao início para continuar navegando.",
  },
  500: {
    titulo: "Algo deu errado",
    descricao: "O TRAÇO não conseguiu carregar esta página. Tente novamente em instantes.",
  },
};

const ATALHOS = [
  { href: rotas.inicio(), rotulo: "Início", detalhe: "O que precisa de você hoje", Icone: House },
  { href: rotas.historicos(), rotulo: "Orçamentos", detalhe: "Todos, pelo que falta fazer", Icone: FileText },
  { href: rotas.obras(), rotulo: "Obras", detalhe: "O acervo de obras entregues", Icone: Building2 },
  { href: rotas.revisao(), rotulo: "Revisão", detalhe: "Linhas esperando conferência", Icone: ClipboardCheck },
];

/** Linha de cota com o código no lugar da medida: cortada (404), tracejada (401) ou quebrada (500). */
function CotaDoErro({ codigo }: { codigo: keyof typeof ERROS }) {
  const descricao = { 401: "tracejada", 404: "interrompida", 500: "quebrada" }[codigo];
  return (
    <svg className="cota-erro mb-2" viewBox="0 0 520 120" role="img" aria-label={`Linha de cota ${descricao}, com o número ${codigo}`}>
      <text x="260" y="58" textAnchor="middle">{codigo}</text>
      {codigo === 401 ? (
        <path className="tracejada" d="M10 92H510" />
      ) : (
        <>
          <path className="metade" d="M10 92H215" />
          <path className="metade" d="M510 92H305" />
        </>
      )}
      <path d="M10 78v28M510 78v28" />
      {codigo === 404 ? <path className="corte" d="M215 84l16 16M289 84l16 16" /> : null}
      {codigo === 500 ? <path className="corte" d="M215 92l22-12 22 24 22-24 24 12" /> : null}
    </svg>
  );
}

export function PaginaDeErro({ codigo, aoTentarNovamente }: {
  codigo: keyof typeof ERROS;
  aoTentarNovamente?: () => void;
}) {
  const { titulo, descricao } = ERROS[codigo];
  const [tentando, setTentando] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(temporizador.current), []);

  function tentarNovamente() {
    if (!aoTentarNovamente) return;
    setTentando(true);
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setTentando(false), 1500);
    aoTentarNovamente();
  }

  return (
    <>
      <title>{`${titulo} | TRAÇO`}</title>
      <main className="flex min-h-dvh flex-1 items-center justify-center px-4 py-10">
        <div className={`${card} w-full ${codigo === 404 ? "max-w-xl" : "max-w-md"} p-6 sm:p-8`}>
          <Logo animar />
          <div className="mt-6">
            <CotaDoErro codigo={codigo} />
          </div>
          <p className="mt-2 text-sm font-semibold tabular-nums text-primary">Erro {codigo}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{titulo}</h1>
          <p className="mt-3 leading-relaxed text-muted">{descricao}</p>
          {codigo === 404 ? (
            <nav aria-label="Atalhos" className="mt-6">
              <ul className="grid gap-2 sm:grid-cols-2">
                {ATALHOS.map(({ href, rotulo, detalhe, Icone }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      className="flex min-h-11 items-start gap-3 rounded-lg border border-border bg-surface p-3 transition-colors duration-150 ease-out hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <Icone aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                      <span>
                        <strong className="block font-medium">{rotulo}</strong>
                        <span className="text-xs text-muted">{detalhe}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <div className="mt-6 flex flex-wrap gap-2">
            {codigo === 401 ? <Link href="/login" className={botao.primario}>Entrar</Link> : null}
            {aoTentarNovamente ? (
              <button type="button" onClick={tentarNovamente} aria-busy={tentando || undefined} className={botao.primario}>
                {tentando ? <BarrasCarregando /> : null}
                Tentar novamente
              </button>
            ) : null}
            <Link href="/" className={botao.secundario}>Ir para o início</Link>
          </div>
        </div>
      </main>
    </>
  );
}
