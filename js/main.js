// Arranque de la app
import { S, go, initEvents, render, toast } from './ui/core.js';
import './ui/screens.js';
import './ui/game.js';
import './ui/precons.js';
import './ui/sealed.js';
import './ui/help.js';
import './ui/music.js';
import './ui/priotimer.js';
import './ui/stats.js';
import './ui/anim.js';
import './ui/handgest.js';
import './ui/sfx.js';
import './ui/universe.js';
import './ui/mats.js';
import './ui/tips.js';
import './ui/settings.js';
import './ui/phasehelp.js';
import './ui/globalfx.js';
import './ui/rapido.js';
import './ui/reparto.js';
import './ui/charla.js';
import { loadIce } from './net.js';

// Servidores STUN/TURN de data/ice.json (opcional): los usan la sala y el chat de voz
loadIce();

initEvents();

// Enlace de invitación: ?sala=CODIGO abre directamente «Unirse»
const params = new URLSearchParams(location.search);
const sala = params.get('sala');
if (sala) {
  history.replaceState(null, '', location.pathname);
  go('join', { code: sala.toUpperCase().slice(0, 6) });
} else {
  const h = location.hash.slice(1);
  go(['decks', 'search', 'settings'].includes(h) ? h : 'home');
}

// Aviso antes de cerrar si eres anfitrión de una partida
window.addEventListener('beforeunload', (e) => {
  if (S.room?.isHost && !S.room.offline && S.room.game) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// App instalable y disponible sin conexión (las cartas necesitan internet la primera vez)
// Cuando sale una versión nueva, se aplica sola recargando la página; en mitad de una partida
// solo se avisa, para no cortarla.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadSW = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    // Al volver a la app (el móvil la deja abierta días) se busca si hay versión nueva
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSW || reloading) return;
    if (S.room?.game) {
      toast('Hay una versión nueva de Mesa Proxy: recarga la página al terminar la partida.');
      return;
    }
    reloading = true;
    location.reload();
  });
}

window.__mesa = { S, render };
