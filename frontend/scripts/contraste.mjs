// Mede contraste WCAG 2.x das combinações da paleta (DESIGN.md §2.3). Uso: node scripts/contraste.mjs
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const razao = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const claro = { fundo: "#F0F0ED", superficie: "#FFFFFF", mudo: "#55524B", borda: "#DEDDD7", campo: "#6B6860", texto: "#18191A", primary: "#0E5A5F", primaryTexto: "#FFFFFF", hover: "#0A4448", soft: "#E3EFEF", ring: "#1B7A80", accent: "#F2B705", accentTexto: "#161512", perigo: "#B42318", sucesso: "#047857", alerta: "#92400E", alertaFundo: "#FFFBEB", noite: "#062B2E", noiteTexto: "#E6F1F1", noiteMudo: "#8FB5B7", charts: ["#0E5A5F", "#A67C00", "#4B5E9E", "#6B6860", "#8A5A9E"] };
const escuro = { fundo: "#0B1618", superficie: "#132225", mudo: "#9DB3B3", borda: "#29403F", campo: "#7FA3A5", texto: "#EEF3F2", primary: "#4DB6BB", primaryTexto: "#062B2E", hover: "#7ACDD1", soft: "#0F3A3D", ring: "#4DB6BB", accent: "#F2B705", accentTexto: "#161512", perigo: "#F97066", sucesso: "#34D399", alerta: "#FDE68A", alertaFundo: "#451A03", noite: "#061012", noiteTexto: "#E6F1F1", noiteMudo: "#8FB5B7", charts: ["#4DB6BB", "#F2B705", "#8FA2E0", "#9DB3B3", "#C79BDB"] };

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
  par("noite-foreground / noite", t.noiteTexto, t.noite, 4.5);
  par("noite-muted / noite", t.noiteMudo, t.noite, 4.5);
  par("sinal / noite", t.accent, t.noite, 4.5);
  par("primary-claro (logo) / noite", "#4DB6BB", t.noite, 3);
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
