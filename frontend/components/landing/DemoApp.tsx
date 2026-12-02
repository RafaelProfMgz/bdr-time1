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
  const [texto, setTexto] = useState("");
  const [obra, setObra] = useState(false);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    let vivo = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      timers.push(
        setTimeout(() => {
          setTexto(PEDIDO);
          setObra(true);
          setPct(92);
        }, 0),
      );
      return () => timers.forEach(clearTimeout);
    }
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
      <p className="sr-only">
        Pedido: {PEDIDO}. Obra mais parecida: Armazém graneleiro, Obra A, 92% de semelhança, 5.000 m², 62.000 t, estaca
        hélice contínua. {MATERIAIS.map(([item, qtd, un, linha]) => `${item}: ${qtd} ${un}, ORC_R02.xlsx, aba Orçamento, ${linha}.`).join(" ")}
      </p>
      <div className="lp-app-corpo" aria-hidden="true">
        <p className={`lp-pedido ${digitando ? "digitando" : ""}`}>{texto}</p>
        <div className={`lp-obra ${obra ? "vis" : ""}`}>
          <div className="lp-obra-cab">
            <div>
              <strong>Armazém graneleiro, Obra A</strong>
              <span>5.000 m², 62.000 t, estaca hélice contínua</span>
            </div>
            <b className="lp-pct">{pct}%</b>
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
