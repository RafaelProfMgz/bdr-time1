"use client";

import { useEffect, useRef, useState } from "react";
import "@/app/acesso.css";

/** Barra fina no topo que acompanha quanto do documento já foi lido. */
export function BarraDeLeitura() {
  const barra = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let quadro = 0;
    const atualizar = () => {
      quadro = 0;
      const total = document.documentElement.scrollHeight - window.innerHeight;
      const proporcao = total > 0 ? Math.min(1, Math.max(0, window.scrollY / total)) : 0;
      barra.current?.style.setProperty("transform", `scaleX(${proporcao})`);
    };
    const aoRolar = () => {
      if (!quadro) quadro = requestAnimationFrame(atualizar);
    };
    atualizar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    window.addEventListener("resize", aoRolar);
    return () => {
      if (quadro) cancelAnimationFrame(quadro);
      window.removeEventListener("scroll", aoRolar);
      window.removeEventListener("resize", aoRolar);
    };
  }, []);

  return (
    <div aria-hidden="true" className="termos-barra">
      <span ref={barra} />
    </div>
  );
}

/** Índice fixo ao lado do texto; marca a seção que está sendo lida. */
export function IndiceDeTermos({ titulos }: { titulos: readonly string[] }) {
  const [atual, setAtual] = useState(0);

  useEffect(() => {
    const secoes = titulos.map((_, i) => document.getElementById(`secao-${i + 1}`)).filter((s): s is HTMLElement => Boolean(s));
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const entrada of entradas) {
          if (entrada.isIntersecting) setAtual(secoes.indexOf(entrada.target as HTMLElement));
        }
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    secoes.forEach((s) => observador.observe(s));
    return () => observador.disconnect();
  }, [titulos]);

  return (
    <nav aria-label="Seções dos termos" className="termos-indice">
      <ol className="flex flex-col gap-0.5 border-l border-border text-sm">
        {titulos.map((titulo, i) => (
          <li key={titulo}>
            <a href={`#secao-${i + 1}`} aria-current={i === atual ? "location" : undefined} className="min-h-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {titulo}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
