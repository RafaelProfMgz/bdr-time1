"use client";

import { useEffect } from "react";

const ESPALHO: [number, number, number][] = [
  [-30, 10, -9],
  [150, -20, 7],
  [40, 120, -4],
  [230, 90, 11],
  [-10, 250, 6],
  [180, 230, -8],
  [60, 360, 5],
  [220, 380, -6],
];

const limitar = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Liga os efeitos de rolagem e de mouse da landing. Um único listener de rolagem passivo,
 * com atualização em requestAnimationFrame. Com movimento reduzido nada é ligado e a
 * página fica no layout estático.
 */
export function LandingMotor() {
  useEffect(() => {
    const raiz = document.getElementById("lp");
    if (!raiz) return;
    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)");
    const largura = window.matchMedia("(min-width: 981px)");
    const topo = raiz.querySelector<HTMLElement>(".lp-topo");
    const hero = raiz.querySelector<HTMLElement>(".lp-hero");
    const heroIn = raiz.querySelector<HTMLElement>(".lp-hero-in");
    const problema = raiz.querySelector<HTMLElement>("#problema");
    const como = raiz.querySelector<HTMLElement>("#como-funciona");
    const frase = raiz.querySelector<HTMLElement>(".lp-frase");
    const barras = raiz.querySelector<HTMLElement>(".lp-barras");
    const arquivos = Array.from(raiz.querySelectorAll<HTMLElement>(".lp-arq"));
    const passos = Array.from(raiz.querySelectorAll<HTMLElement>(".lp-passos li"));
    const cenas = Array.from(raiz.querySelectorAll<HTMLElement>(".lp-cena"));
    const palavras = frase ? Array.from(frase.querySelectorAll<HTMLElement>("span")) : [];
    let passoAtual = -1;
    let quadro = 0;

    const aplicarModo = () => {
      raiz.classList.toggle("mov", !reduzido.matches);
      raiz.classList.toggle("largo", largura.matches);
      passoAtual = -1;
      if (!reduzido.matches && largura.matches) return;
      arquivos.forEach((a) => a.removeAttribute("style"));
      heroIn?.removeAttribute("style");
      hero?.style.removeProperty("--sy");
      palavras.forEach((w) => w.style.removeProperty("--on"));
    };

    const contarTabela = () => {
      raiz.querySelectorAll<HTMLElement>('.lp-cena[data-c="2"] td[data-v]').forEach((td) => {
        const alvo = td.dataset.v ?? "";
        const n = parseFloat(alvo.replace(/\./g, ""));
        if (Number.isNaN(n)) return;
        const t0 = performance.now();
        const f = (t: number) => {
          const q = Math.min(1, (t - t0) / 700);
          td.textContent = q < 1 ? Math.round(n * (1 - Math.pow(1 - q, 3))).toLocaleString("pt-BR") : alvo;
          if (q < 1) requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      });
    };

    const desenhar = () => {
      quadro = 0;
      const vh = window.innerHeight;
      const mov = !reduzido.matches;
      const largo = largura.matches;
      if (topo && hero) {
        const fundo = hero.getBoundingClientRect().bottom;
        topo.classList.toggle("solido", fundo < 80);
        hero.toggleAttribute("data-fora", fundo < 0);
      }
      if (!mov) return;

      if (hero && heroIn) {
        hero.style.setProperty("--sy", String(window.scrollY));
        const hp = limitar(window.scrollY / (hero.offsetHeight * 0.9));
        heroIn.style.setProperty("--hp", hp.toFixed(3));
        heroIn.style.filter = hp > 0.01 ? `blur(${(hp * 8).toFixed(1)}px)` : "none";
      }

      if (largo) {
        for (const s of [problema, como]) {
          if (!s) continue;
          const r = s.getBoundingClientRect();
          const p = limitar(-r.top / (r.height - vh || 1));
          s.style.setProperty("--p", p.toFixed(3));
          if (s === problema) {
            s.style.setProperty("--p2", limitar((p - 0.35) / 0.25).toFixed(3));
            s.style.setProperty("--p3", limitar((p - 0.8) / 0.15).toFixed(3));
            arquivos.forEach((a, k) => {
              const [x, y, rot] = ESPALHO[k] ?? [0, 0, 0];
              const t = limitar((p - 0.05) / 0.6 - k * 0.03);
              const e = 1 - Math.pow(1 - t, 3);
              a.style.transform = `translate(${mix(x, 0, e)}px,${mix(y, k * 56, e)}px) rotate(${mix(rot, 0, e)}deg)`;
              a.style.filter = `blur(${mix(3.5, 0, e)}px)`;
              a.style.opacity = String(mix(0.8, 1, e));
              a.style.zIndex = String(10 + k);
              a.style.setProperty("--okv", limitar((p - 0.72 - k * 0.02) / 0.06).toFixed(3));
            });
          } else {
            const k = Math.min(2, Math.floor(p * 3));
            if (k !== passoAtual) {
              passoAtual = k;
              passos.forEach((li, i) => {
                li.classList.toggle("at", i === k);
                li.classList.toggle("ok", i < k);
              });
              cenas.forEach((c, i) => c.classList.toggle("at", i === k));
              if (k === 2) contarTabela();
            }
          }
        }
      }

      if (frase && palavras.length) {
        const r = frase.getBoundingClientRect();
        const p = limitar((vh * 0.85 - r.top) / (vh * 0.6));
        palavras.forEach((w, i) => w.style.setProperty("--on", limitar(p * palavras.length - i).toFixed(3)));
      }
      if (barras && barras.getBoundingClientRect().top < vh * 0.85) barras.classList.add("montando");
    };

    const agendar = () => {
      if (!quadro) quadro = requestAnimationFrame(desenhar);
    };

    // Mouse: luz da grade, brilho do título, paralaxe dos chips e do app (um frame por movimento).
    let ponteiro: PointerEvent | null = null;
    let quadroMouse = 0;
    const moverHero = () => {
      quadroMouse = 0;
      const e = ponteiro;
      if (!e || !hero || reduzido.matches) return;
      const r = hero.getBoundingClientRect();
      hero.style.setProperty("--mx", `${e.clientX - r.left}px`);
      hero.style.setProperty("--my", `${e.clientY - r.top}px`);
      const t = hero.querySelector<HTMLElement>(".lp-l2");
      if (t) {
        const q = t.getBoundingClientRect();
        t.style.setProperty("--tx", `${e.clientX - q.left}px`);
        t.style.setProperty("--ty", `${e.clientY - q.top}px`);
      }
      const nx = ((e.clientX - r.left) / r.width).toFixed(3);
      const ny = ((e.clientY - r.top) / r.height).toFixed(3);
      hero.querySelectorAll<HTMLElement>(".lp-chip, .lp-app").forEach((el) => {
        el.style.setProperty("--mxn", nx);
        el.style.setProperty("--myn", ny);
      });
    };
    const aoMoverHero = (e: PointerEvent) => {
      ponteiro = e;
      if (!quadroMouse) quadroMouse = requestAnimationFrame(moverHero);
    };
    hero?.addEventListener("pointermove", aoMoverHero);

    const aoMoverCartao = (e: Event) => {
      const ev = e as PointerEvent;
      const c = ev.currentTarget as HTMLElement;
      const r = c.getBoundingClientRect();
      c.style.setProperty("--x", `${ev.clientX - r.left}px`);
      c.style.setProperty("--y", `${ev.clientY - r.top}px`);
    };
    const cartoes = Array.from(raiz.querySelectorAll<HTMLElement>(".lp-card"));
    cartoes.forEach((c) => c.addEventListener("pointermove", aoMoverCartao));

    const rodape = raiz.querySelector<HTMLElement>(".lp-rod");
    const aoMoverRodape = (e: PointerEvent) => {
      const g = rodape?.querySelector<HTMLElement>(".lp-marca-g");
      if (!g) return;
      const q = g.getBoundingClientRect();
      g.style.setProperty("--fx", `${e.clientX - q.left}px`);
      g.style.setProperty("--fy", `${e.clientY - q.top}px`);
    };
    rodape?.addEventListener("pointermove", aoMoverRodape);

    // Clicar num passo leva a rolagem até a cena dele.
    const aoClicarPasso = (e: Event) => {
      if (reduzido.matches || !largura.matches || !como) return;
      const li = (e.currentTarget as HTMLElement).closest("li");
      const k = li ? passos.indexOf(li as HTMLElement) : -1;
      if (k < 0) return;
      const topoSecao = como.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: topoSecao + ((k + 0.5) / 3) * (como.offsetHeight - window.innerHeight), behavior: "smooth" });
    };
    const botoesPasso = Array.from(raiz.querySelectorAll<HTMLElement>(".lp-passo-b"));
    botoesPasso.forEach((b) => b.addEventListener("click", aoClicarPasso));

    const aoMudarModo = () => {
      aplicarModo();
      agendar();
    };
    reduzido.addEventListener("change", aoMudarModo);
    largura.addEventListener("change", aoMudarModo);
    window.addEventListener("scroll", agendar, { passive: true });
    window.addEventListener("resize", agendar);
    aplicarModo();
    agendar();

    return () => {
      cancelAnimationFrame(quadro);
      cancelAnimationFrame(quadroMouse);
      reduzido.removeEventListener("change", aoMudarModo);
      largura.removeEventListener("change", aoMudarModo);
      window.removeEventListener("scroll", agendar);
      window.removeEventListener("resize", agendar);
      hero?.removeEventListener("pointermove", aoMoverHero);
      cartoes.forEach((c) => c.removeEventListener("pointermove", aoMoverCartao));
      rodape?.removeEventListener("pointermove", aoMoverRodape);
      botoesPasso.forEach((b) => b.removeEventListener("click", aoClicarPasso));
      raiz.classList.remove("mov", "largo");
    };
  }, []);

  return null;
}
