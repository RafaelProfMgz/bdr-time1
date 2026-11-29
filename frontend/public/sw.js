/* Service worker do Traço (PWA).
 * - Guarda só arquivos estáticos do app (/_next/static, ícones) e a página /offline.html (HTML puro, sem o JavaScript do app).
 * - NUNCA guarda respostas da API nem páginas com dados: dados da empresa são confidenciais
 *   e precisam estar sempre atualizados. Requisições de outra origem (a API) passam direto.
 */
const VERSAO = "traco-v4";
const PRECACHE = ["/offline.html", "/icons/icone-192.png", "/icons/icone-512.png"];

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(VERSAO).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
  const req = evento.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API e serviços externos: sem cache

  // Arquivos versionados pelo build: podem vir do cache.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    evento.respondWith(
      caches.match(req).then(
        (salvo) =>
          salvo ||
          fetch(req).then((resp) => {
            if (resp.ok) {
              const copia = resp.clone();
              caches.open(VERSAO).then((c) => c.put(req, copia));
            }
            return resp;
          }),
      ),
    );
    return;
  }

  // Navegação: sempre da rede; sem conexão, mostra a página offline.
  if (req.mode === "navigate") {
    evento.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
  }
});
