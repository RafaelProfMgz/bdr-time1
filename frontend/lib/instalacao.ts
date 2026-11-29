/** Detecção do ambiente para instalar o PWA e escolher o fluxo de login. Só roda no navegador. */

export type Ambiente = "instalado" | "embutido" | "ios" | "android" | "computador";

/** O app está aberto pelo ícone (PWA instalado), não numa aba do navegador. */
export function appInstalado(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Navegador embutido em outro app (Instagram, Facebook, LinkedIn, TikTok, WebView do Android):
 * não instala PWA. Quem abre o QR por um desses precisa passar para o Safari ou o Chrome.
 */
export function navegadorEmbutido(ua: string): boolean {
  return /FBAN|FBAV|Instagram|LinkedInApp|Line\/|Snapchat|musical_ly|Bytedance|TikTok|; wv\)/i.test(ua);
}

export function ambienteAtual(): Ambiente {
  if (appInstalado()) return "instalado";
  const ua = navigator.userAgent;
  if (navegadorEmbutido(ua)) return "embutido";
  // iPadOS se apresenta como Mac; o toque denuncia.
  if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/android/i.test(ua)) return "android";
  return "computador";
}

/** Celular ou tablet (pelo navegador, não pela largura da tela). */
export function celular(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /android|iphone|ipad|ipod|mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
