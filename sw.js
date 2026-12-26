// Service worker: guarda os ficheiros da app em cache para funcionar sem internet.
// Sempre que mudares algum ficheiro da app, aumenta o número da versão.
const VERSAO = "futtrack-v29";

const FICHEIROS = [
  "./",
  "index.html",
  "css/styles.css",
  "js/app.js",
  "js/db.js",
  "js/taticas.js",
  "js/vista-estatisticas.js",
  "js/i18n.js",
  "js/versao.js",
  "js/atualizacoes.js",
  "js/barra-scroll.js",
  "js/videos.js",
  "js/vista-video.js",
  "js/idiomas/en.js",
  "js/idiomas/es.js",
  "js/util.js",
  "js/vista-equipas.js",
  "js/vista-equipa.js",
  "js/vista-plantel.js",
  "js/posicoes.js",
  "js/zona-imagem.js",
  "js/vista-tatica.js",
  "js/vista-jogo.js",
  "js/eventos.js",
  "js/formacoes.js",
  "js/campo-onze.js",
  "js/estatisticas.js",
  "js/lugares.js",
  "js/escolha-onze.js",
  "js/vista-plano.js",
  "js/armazenamento.js",
  "js/vista-dados.js",
  "js/nuvem.js",
  "js/vista-conta.js",
  "js/sync.js",
  "vendor/sql-wasm.js",
  "vendor/supabase.js",
  "vendor/sql-wasm.wasm",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/logo.png",
  "icons/eventos/amarelo.png",
  "icons/eventos/autogolo.png",
  "icons/eventos/canto.png",
  "icons/eventos/encarnado.png",
  "icons/eventos/falta.png",
  "icons/eventos/golo.png",
  "icons/eventos/penalti-falhado.png",
  "icons/eventos/penalti-marcado.png",
  "icons/eventos/penalti.png",
  "icons/eventos/remate.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(FICHEIROS)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Rede primeiro (para receber atualizações); se não houver internet, usa a cache.
self.addEventListener("fetch", (e) => {
  // Só os ficheiros da app; os pedidos ao servidor (Supabase) passam sem cache.
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((resp) => {
        if (resp.ok && new URL(e.request.url).origin === location.origin) {
          const copia = resp.clone();
          caches.open(VERSAO).then((c) => c.put(e.request, copia));
        }
        return resp;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
