"use client";

import { useEffect, useRef, useState } from "react";
import { Moeda, Numero, casasPara } from "@/components/historico/comum";
import { SeloAlerta } from "@/components/revisao/comum";
import { NaoIdentificado, botao, card } from "@/components/ui";
import type { LinhaDaAba } from "@/lib/revisao";

/**
 * Conferência de uma linha grande por vez, só leitura: a API aprova a aba em lote, então aqui não há
 * decisão por linha. Setas e J/K andam pela fila; a aprovação continua no bloco abaixo.
 */
export function ModoFoco({ linhas }: { linhas: LinhaDaAba[] }) {
  const [posicao, setPosicao] = useState(0);
  const cartao = useRef<HTMLElement>(null);
  const primeira = useRef(true);
  const total = linhas.length;
  const linha = linhas[posicao];
  const depois = linhas.slice(posicao + 1, posicao + 6);

  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    cartao.current?.animate(
      [
        { opacity: 0, transform: "translateX(1.5rem)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 240, easing: "ease-out" },
    );
  }, [posicao]);

  function ir(delta: number) {
    setPosicao((p) => Math.min(total - 1, Math.max(0, p + delta)));
  }

  function aoTeclar(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight" || e.key.toLowerCase() === "j") ir(1);
    else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "k") ir(-1);
    else return;
    e.preventDefault();
  }

  if (!linha) return <p className={`${card} p-6 text-muted`}>Nenhuma linha pendente para conferir.</p>;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex flex-col gap-4">
        <section
          ref={cartao}
          tabIndex={-1}
          aria-labelledby="foco-descricao"
          onKeyDown={aoTeclar}
          className={`${card} flex flex-col gap-4 p-5 outline-none focus-visible:ring-2 focus-visible:ring-primary`}
        >
          <p className="text-sm text-muted" aria-live="polite">
            Linha {linha.linha} da planilha, {posicao + 1} de {total} nesta conferência
          </p>
          <h2 id="foco-descricao" className="text-2xl leading-tight font-semibold">
            {linha.descricao.trim() ? linha.descricao : <NaoIdentificado />}
          </h2>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Campo rotulo="Unidade">{linha.unidade ? linha.unidade : <NaoIdentificado />}</Campo>
            <Campo rotulo="Quantidade"><Numero valor={linha.quantidade} casas={casasPara(linha.quantidade)} /></Campo>
            <Campo rotulo="Valor unitário"><Moeda valor={linha.valor} /></Campo>
            <Campo rotulo="Total"><Moeda valor={linha.total} /></Campo>
          </dl>
          {linha.alertas.length ? (
            <ul aria-label="Alertas da linha" className="flex flex-wrap gap-2">
              {linha.alertas.map((a) => (
                <li key={a}><SeloAlerta alerta={a} /></li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={botao.secundario} disabled={posicao === 0} onClick={() => ir(-1)}>
              Linha anterior
            </button>
            <button type="button" className={botao.secundario} disabled={posicao + 1 >= total} onClick={() => ir(1)}>
              Próxima linha
            </button>
          </div>
        </section>

        <section aria-labelledby="foco-depois">
          <h2 id="foco-depois" className="text-base font-semibold">
            Depois desta{depois.length ? ` (${total - posicao - 1})` : ""}
          </h2>
          {depois.length ? (
            <ul className="mt-2 divide-y divide-border">
              {depois.map((l) => (
                <li key={`${l.tabela}-${l.id}`} className="flex items-center gap-3 py-2 text-sm">
                  <span
                    aria-hidden="true"
                    className={`size-2.5 shrink-0 rounded-full border-2 ${l.alertas.length ? "border-warning" : "border-border-input"}`}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {l.descricao.trim() ? l.descricao : "Descrição vazia"}
                    <span className="text-muted"> (linha {l.linha}{l.alertas.length ? ", com alerta" : ""})</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">Esta é a última linha.</p>
          )}
        </section>
      </div>

      <aside aria-label="Atalhos" className="h-fit rounded-lg border border-border bg-surface-muted p-4 text-sm">
        <h2 className="font-semibold">Atalhos</h2>
        <p className="mt-2 text-muted">
          Com o foco na linha, <kbd className="rounded border border-border-input bg-surface px-1.5 font-mono">J</kbd> ou seta para a direita
          avança, <kbd className="rounded border border-border-input bg-surface px-1.5 font-mono">K</kbd> ou seta para a esquerda volta.
        </p>
        <p className="mt-2 text-muted">Aprovar, corrigir e rejeitar linha a linha ainda não existem na API: a aprovação é da aba inteira.</p>
      </aside>
    </div>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{rotulo}</dt>
      <dd className="text-lg font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
