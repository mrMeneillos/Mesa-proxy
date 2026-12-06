// Ciclo de vida de las salas desde la interfaz
import { HostRoom, ClientRoom } from '../net.js';
import { roomCode } from '../util.js';
import * as store from '../store.js';
import { S, go, render, toast, openSheet, confirmDlg } from './core.js';
import { conectarSala, dejarSala } from './charla.js';

export function deckPayload(deckId) {
  const d = store.getDeck(deckId);
  if (!d) return { deckName: '', deck: null, defs: [] };
  return { deckName: d.name, deck: { main: d.main, side: d.side, commanders: d.commanders }, defs: store.deckDefs(d) };
}

function attach(room) {
  S.room = room;
  S.viewPid = null;
  S.lastLogSeen = 0;
  conectarSala(room); // chat de texto y de voz de esta sala
  room.on('update', onUpdate);
  room.on('toast', (m) => toast(m, 'err'));
  room.on('error', (m) => {
    toast(m, 'err');
    if (!room.isHost && !room.view && !room.lobbyView) {
      dejarSala(room);
      room.close();
      S.room = null;
      if (S.screen === 'lobby') go('join', { code: room.code, error: m });
    }
  });
  room.on('priv', (m) => {
    if (m.kind === 'look') openSheet('look', { msg: m, plan: {} });
    else if (m.kind === 'search') openSheet('searchLib', { msg: m });
  });
  room.start();
  go('lobby');
}

function onUpdate() {
  const r = S.room;
  if (!r) return;
  if (r.view) {
    if (S.screen !== 'game') {
      S.lastLogSeen = Math.max(0, ...r.view.log.map((e) => e.i)) - 1;
      go('game');
    } else render({ fromNet: true });
    newLogToasts(r.view);
  } else if (S.screen === 'game') go('lobby');
  else if (S.screen === 'lobby') render({ fromNet: true });
}

// Muestra como aviso lo que hacen los demás (lanzar, revelar, tiradas...)
function newLogToasts(v) {
  const fresh = v.log.filter((e) => e.i > S.lastLogSeen);
  if (!fresh.length) return;
  S.lastLogSeen = Math.max(...fresh.map((e) => e.i));
  if (S.room?.offline) return;
  const mine = (e) => e.by === v.me;
  // Los disparos tienen su propio aviso («⚡ Disparo», en game.js): aquí no se repiten
  // Los avisos fuera de fase y los efectos globales tienen su propia notificación (game.js: notifyWarnings)
  const show = fresh.filter((e) => !mine(e) && !e.trig && !e.ow && !e.gfx && ['stack', 'reveal', 'show', 'roll', 'chat', 'turn', 'warn', 'combat'].includes(e.k)).slice(-2);
  for (const e of show) toast(e.m, e.k === 'warn' ? 'warn' : '');
  // A quien empieza una partida a dos se le avisa de que no roba (es la regla, no un fallo)
  if (fresh.some((e) => e.k === 'nodraw' && mine(e))) toast('No robas: en una partida a dos, quien empieza no roba en su primer turno.', 'warn');
  if (fresh.some((e) => e.k === 'reveal' && !mine(e)) && v.reveal) openSheet('reveal', { n: v.reveal.n });
}

export function hostRoom({ name, format, life, smooth = true, mana = true, rules = true, auto = true, deckId, solo }) {
  const me = { name, ...deckPayload(deckId) };
  if (!me.deck?.main?.length) return toast('Elige un mazo con cartas', 'err');
  if (!solo && !window.Peer) return toast('No se ha cargado la librería de conexión (PeerJS).', 'err');
  leaveRoom(true);
  const room = new HostRoom({ code: solo ? 'SOLO' : roomCode(), me, settings: { format, life, smooth, mana, rules, auto, max: 8 }, offline: !!solo });
  attach(room);
  if (solo) {
    const e = room.startGame();
    if (e) toast(e, 'err');
  }
}

export function joinRoom({ code, name, deckId }) {
  if (!window.Peer) return toast('No se ha cargado la librería de conexión (PeerJS).', 'err');
  const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 6) return toast('El código tiene 6 caracteres', 'err');
  const me = { name, ...deckPayload(deckId) };
  if (!me.deck?.main?.length) return toast('Elige un mazo con cartas', 'err');
  leaveRoom(true);
  attach(new ClientRoom({ code: c, me }));
}

export function restoreHost() {
  const saved = store.get('hostSave');
  if (!saved) return;
  leaveRoom(true);
  const room = new HostRoom({ restore: saved, offline: saved.offline });
  attach(room);
}

export async function leaveRoom(silent = false) {
  if (!S.room) return true;
  if (!silent && !(await confirmDlg('¿Salir de la sala?', S.room.isHost && !S.room.offline ? 'Eres el anfitrión: la partida se cerrará para todos.' : ''))) return false;
  // Fuera del chat de voz (se para el micrófono) y el chat de texto se olvida
  dejarSala(S.room);
  S.room.close();
  S.room = null;
  return true;
}
