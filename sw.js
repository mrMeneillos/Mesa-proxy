// Service worker: la app funciona sin conexión una vez abierta; las imágenes de cartas y los tapetes se guardan al verlos.
// YouTube (la música) no se guarda nunca: sin conexión, la partida sigue sin música.
const VERSION = 'mesa-proxy-v71';
const SHELL = [
  './', './index.html', './css/app.css', './manifest.webmanifest', './lib/peerjs.min.js',
  './js/main.js', './js/util.js', './js/cardinfo.js', './js/parser.js', './js/formats.js', './js/scryfall.js',
  './js/store.js', './js/engine.js', './js/net.js', './js/wire.js', './js/effects.js', './js/mana.js', './js/rules.js', './js/backgrounds.js', './js/layout.js', './js/guide.js', './js/ui/core.js', './js/ui/room.js', './js/ui/screens.js', './js/ui/game.js', './js/ui/precons.js', './js/ui/importer.js', './js/ui/sealed.js', './js/ui/help.js', './js/ui/arrows.js', './js/ui/music.js', './js/ui/priotimer.js', './js/ui/stats.js', './js/ui/trigfeed.js', './js/ui/anim.js', './js/ui/handgest.js', './js/stats.js', './js/youtube.js', './js/sealed.js', './js/colors.js', './js/mats.js', './js/ui/sfx.js', './js/ui/universe.js', './js/ui/mats.js', './js/glosario.js', './js/ui/cardview.js', './js/ui/iconos.js', './js/ui/tips.js', './js/ui/settings.js', './js/ui/backs.js', './js/ui/phasehelp.js', './js/ui/globalfx.js', './js/ui/simbolos.js', './js/ui/rapido.js', './js/fichas.js', './js/ui/reparto.js', './js/reparto.js', './js/reversos.js', './js/charla.js', './js/voz.js', './js/ui/charla.js', './data/ayuda-fases.json', './data/ice.json', './data/booster-sets.json', './data/precons.json',
  './icons/favicon.png', './icons/icon-192.png', './icons/icon-512.png', './img/fondo.webp', './img/hechizos-verde.webp', './img/hechizos-rojo.webp', './img/hechizos-morado.webp',
  // Sonido al entrar un comandante (funciona sin conexión). Los tapetes (img/mesa/) se guardan al usarlos, no aquí.
  './assets/audio/Sonido_comandante.mp3',
];
const IMG = 'mesa-proxy-img-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== IMG).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Imágenes de cartas, símbolos y fondos de la mesa: primero la caché
  if (/(^|\.)scryfall\.io$/.test(url.hostname) || url.pathname.includes('/img/mesa/')) {
    e.respondWith(
      caches.open(IMG).then(async (c) => {
        const hit = await c.match(e.request);
        if (hit) return hit;
        const res = await fetch(e.request);
        if (res.ok || res.type === 'opaque') c.put(e.request, res.clone());
        return res;
      })
    );
    return;
  }
  // La propia app: primero la red (para recibir actualizaciones), si no hay conexión, la caché
  if (url.origin === self.location.origin) {
    e.respondWith(
      // no-cache: pregunta siempre al servidor si hay versión nueva (si no la hay, responde 304 y no se descarga nada)
      fetch(e.request, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
    );
  }
});
