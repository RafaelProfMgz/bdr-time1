// Mede contraste WCAG 2.x das combinações da paleta (DESIGN.md §2.3). Uso: node scripts/contraste.mjs
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const razao = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const claro = { fundo: "#F4F4F3", superficie: "#FFFFFF", mudo: "#414141", borda: "#DDDDDA", campo: "#414141", texto: "#252525", primary: "#0E5A5F", primaryTexto: "#FFFFFF", hover: "#0A4448", soft: "#E6F1F1", ring: "#1B7A80", accent: "#F2B705", accentTexto: "#161512", perigo: "#B42318", sucesso: "#047857", alerta: "#92400E", alertaFundo: "#FFFBEB", charts: ["#0E5A5F", "#A67C00", "#4B5E9E", "#7D796E", "#8A5A9E"] };
const escuro = { fundo: "#18191B", superficie: "#25272A", mudo: "#A5A5A5", borda: "#3D4043", campo: "#A5A5A5", texto: "#F2F2F2", primary: "#4DB6BB", primaryTexto: "#062B2E", hover: "#7ACDD1", soft: "#0F3A3D", ring: "#4DB6BB", accent: "#F2B705", accentTexto: "#161512", perigo: "#F97066", sucesso: "#34D399", alerta: "#FDE68A", alertaFundo: "#451A03", charts: ["#4DB6BB", "#F2B705", "#8FA2E0", "#A5A5A5", "#C79BDB"] };

const linhas = [];
for (const [nome, t] of [["Claro", claro], ["Escuro", escuro]]) {
  const par = (rot, a, b, min) => linhas.push([nome, rot, a, b, razao(a, b), min]);
  par("texto / fundo", t.texto, t.fundo, 4.5);
  par("texto / superfície", t.texto, t.superficie, 4.5);
  par("muted / superfície", t.mudo, t.superficie, 4.5);
  par("muted / fundo", t.mudo, t.fundo, 4.5);
  par("primary-foreground / primary", t.primaryTexto, t.primary, 4.5);
  par("primary-foreground / primary-hover", t.primaryTexto, t.hover, 4.5);
  par("primary (texto) / superfície", t.primary, t.superficie, 4.5);
  par("primary (texto) / primary-soft", t.primary, t.soft, 4.5);
  par("accent-foreground / accent", t.accentTexto, t.accent, 4.5);
  par("perigo (texto) / superfície", t.perigo, t.superficie, 4.5);
  par("sucesso (texto) / superfície", t.sucesso, t.superficie, 4.5);
  par("alerta / alerta-bg", t.alerta, t.alertaFundo, 4.5);
  par("borda de campo / superfície", t.campo, t.superficie, 3);
  par("ring / superfície", t.ring, t.superficie, 3);
  par("ring / fundo", t.ring, t.fundo, 3);
  par("borda (decorativa) / superfície", t.borda, t.superficie, 1);
  t.charts.forEach((c, i) => par(`chart-${i + 1} / superfície`, c, t.superficie, 3));
}
let falhou = false;
for (const [tema, rot, a, b, r, min] of linhas) {
  const ok = r >= min;
  if (!ok) falhou = true;
  console.log(`${ok ? "ok   " : "FALHA"} ${tema.padEnd(6)} ${rot.padEnd(36)} ${a} / ${b}  ${r.toFixed(2)}:1 (mín ${min})`);
}
console.log("branco / accent (proibido p/ texto):", razao("#FFFFFF", claro.accent).toFixed(2));
process.exit(falhou ? 1 : 0);
