// Arranque de la app
import { S, go, initEvents, render } from './ui/core.js';
import './ui/screens.js';
import './ui/game.js';
import './ui/precons.js';
import './ui/sealed.js';
import './ui/help.js';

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
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

window.__mesa = { S, render };
