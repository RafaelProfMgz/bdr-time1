"use client";

import { useEffect, useState } from "react";

const PEDIDO = "Armazém graneleiro de 4.800 m², 60 mil t, estaca hélice contínua";
const MATERIAIS = [
  ["Concreto fck 30 MPa", "1.180,00", "m³", "linha 18"],
  ["Aço CA-50", "96.400,00", "kg", "linha 22"],
  ["Estaca hélice Ø 50 cm", "3.240,00", "m", "linha 9"],
];

/** App em vidro fosco: digita o pedido, mostra a obra mais parecida e conta até 92%. Valores fictícios. */
export function DemoApp() {
  const [texto, setTexto] = useState(PEDIDO);
  const [obra, setObra] = useState(true);
  const [pct, setPct] = useState(92);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let vivo = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let quadro = 0;

    const contar = () => {
      const t0 = performance.now();
      const f = (t: number) => {
        if (!vivo) return;
        const k = Math.min(1, (t - t0) / 900);
        setPct(Math.round(92 * (1 - Math.pow(1 - k, 3))));
        if (k < 1) quadro = requestAnimationFrame(f);
      };
      quadro = requestAnimationFrame(f);
    };
    const mostrar = () => {
      if (!vivo) return;
      setObra(true);
      timers.push(setTimeout(contar, 250));
    };
    let i = 0;
    const digitar = () => {
      if (!vivo) return;
      i += 1;
      setTexto(PEDIDO.slice(0, i));
      timers.push(setTimeout(i >= PEDIDO.length ? mostrar : digitar, i >= PEDIDO.length ? 250 : 26));
    };
    timers.push(
      setTimeout(() => {
        setTexto("");
        setObra(false);
        setPct(0);
      }, 0),
    );
    timers.push(setTimeout(digitar, 1300));
    return () => {
      vivo = false;
      timers.forEach(clearTimeout);
      cancelAnimationFrame(quadro);
    };
  }, []);

  const digitando = texto.length < PEDIDO.length;
  return (
    <figure className="lp-app" aria-label="Exemplo com valores fictícios: um pedido e a obra mais parecida do acervo">
      <div className="lp-app-barra" aria-hidden="true">
        <i />
        <i />
        <i />
        <span>traco.app/projetar</span>
      </div>
      <div className="lp-app-corpo">
        <p className={`lp-pedido ${digitando ? "digitando" : ""}`} aria-label={PEDIDO}>
          <span aria-hidden="true">{texto}</span>
        </p>
        <div className={`lp-obra ${obra ? "vis" : ""}`}>
          <div className="lp-obra-cab">
            <div>
              <strong>Armazém graneleiro, Obra A</strong>
              <span>5.000 m², 62.000 t, estaca hélice contínua</span>
            </div>
            <b className="lp-pct" aria-label="92% de semelhança">
              <span aria-hidden="true">{pct}%</span>
            </b>
          </div>
          {MATERIAIS.map(([item, qtd, un, linha], k) => (
            <div key={item} className="lp-mat" style={{ ["--k" as string]: k }}>
              <span>
                <span>{item}</span>
                <small>ORC_R02.xlsx, aba Orçamento, {linha}</small>
              </span>
              <b>
                {qtd} <em>{un}</em>
              </b>
            </div>
          ))}
        </div>
      </div>
      <figcaption className="lp-app-nota">Exemplo ilustrativo, com valores fictícios.</figcaption>
    </figure>
  );
}
