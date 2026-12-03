// Mede contraste WCAG 2.x das combinações da paleta (DESIGN.md §2.3). Uso: node scripts/contraste.mjs
import { readFileSync } from "node:fs";

const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const razao = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
function lerTokens(seletor) {
  const bloco = css.split(`${seletor} {`)[1].split("}")[0];
  return Object.fromEntries(
    Array.from(bloco.matchAll(/--([\w-]+):\s*([^;]+);/g), ([, nome, valor]) => [nome, valor]),
  );
}
const claro = lerTokens(":root");
const escuro = { ...claro, ...lerTokens(':root[data-theme="dark"]') };

const linhas = [];
for (const [nome, tokens] of [["Claro", claro], ["Escuro", escuro]]) {
  function cor(token) {
    const valor = tokens[token];
    const alias = valor?.match(/^var\(--([\w-]+)\)$/);
    if (alias) return cor(alias[1]);
    if (!/^#[\da-f]{6}$/i.test(valor ?? "")) throw new Error(`Cor inválida em --${token}: ${valor}`);
    return valor;
  }
  function par(frente, fundo, min) {
    const a = cor(frente);
    const b = cor(fundo);
    linhas.push([nome, `${frente} / ${fundo}`, a, b, razao(a, b), min]);
  }
  par("foreground", "background", 4.5);
  par("foreground", "surface", 4.5);
  par("muted", "surface", 4.5);
  par("muted", "surface-muted", 4.5);
  par("muted", "background", 4.5);
  par("primary-foreground", "primary", 4.5);
  par("primary-foreground", "primary-hover", 4.5);
  par("primary-text", "surface", 4.5);
  par("primary-text", "primary-soft", 4.5);
  par("accent-foreground", "accent", 4.5);
  par("danger", "surface", 4.5);
  par("success", "surface", 4.5);
  par("warning", "warning-bg", 4.5);
  par("border-input", "surface", 3);
  par("ring", "surface", 3);
  par("ring", "background", 3);
  par("noite-foreground", "noite", 4.5);
  par("noite-muted", "noite", 4.5);
  par("noite-muted", "noite-2", 4.5);
  par("noite-sinal", "noite", 4.5);
  par("accent-foreground", "noite-sinal", 4.5);
  par("noite-destaque", "noite", 3);
  for (let serie = 1; serie <= 5; serie++) par(`chart-${serie}`, "surface", 3);
}
let falhou = false;
for (const [tema, rot, a, b, r, min] of linhas) {
  const ok = r >= min;
  if (!ok) falhou = true;
  console.log(`${ok ? "ok   " : "FALHA"} ${tema.padEnd(6)} ${rot.padEnd(36)} ${a} / ${b}  ${r.toFixed(2)}:1 (mín ${min})`);
}
process.exit(falhou ? 1 : 0);
