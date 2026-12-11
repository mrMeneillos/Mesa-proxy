// Salas de juego. El móvil que crea la sala es el anfitrión: ejecuta el motor y reparte
// a cada jugador solo lo que puede ver. La conexión entre móviles es WebRTC (PeerJS):
// el servidor de PeerJS solo sirve para presentar a los jugadores; la partida va directa.

import { createGame, apply, viewFor, defIdsInView, onDisconnect, log } from './engine.js';
import { sanitizeDef, tokenFor } from './scryfall.js';
import { validateDeck, FORMATS } from './formats.js';
import { rng, uid } from './util.js';
import { pack, Joiner } from './wire.js';
import { pickBackground } from './backgrounds.js';
import { freeColor } from './colors.js';
import { resolveMat } from './mats.js';
import * as store from './store.js';
import { cleanBack } from './reversos.js';
import { ChatGate, CHAT_MAX, VOZ_MAX, cabeEnVoz, limpiarVoz, limpiarTexto, limpiarIce, iceServers, limpiarDiscord } from './charla.js';

// Deshacer: cuántas acciones se recuerdan y qué acciones no se guardan.
// 'skip': no cambian la mesa (charlar, mirar) y no cuentan. 'barrier': no se pueden deshacer y además
// impiden deshacer lo anterior (tirar un dado: si no, se podría repetir la tirada; abandonar).
const UNDO_MAX = 20;
const UNDO = { chat: 'skip', look: 'skip', search: 'skip', roll: 'barrier', concede: 'barrier', revive: 'barrier' };

const PREFIX = 'mesaproxy-';

// Cartas que en una vista solo aparecen porque alguien las ha revelado (no hay ninguna otra suya a la vista)
function shownOnly(view) {
  const other = new Set(Object.values(view.cards || {}).map((c) => c.def).filter(Boolean));
  for (const r of view.reveal?.list || []) other.add(r.def);
  const out = new Set();
  for (const z of Object.values(view.zones || {})) for (const r of z.shown || []) if (!other.has(r.def)) out.add(r.def);
  return out;
}
const MAX_DEFS = 4000;

// Servidores STUN/TURN de data/ice.json (opcional, sin credenciales: ver README, «Chat de voz»). Se cargan al abrir la
// app; hasta entonces (o si no hay archivo) valen los STUN de siempre. Los usan la sala y el chat de voz.
let ICE = null;
export async function loadIce(url = './data/ice.json') {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (r.ok) ICE = limpiarIce(await r.json());
  } catch {}
  return ICE;
}

export function peerOptions() {
  const s = store.settings();
  const o = {
    debug: 1,
    config: { iceServers: iceServers(ICE, s) },
  };
  if (s.peerHost) {
    o.host = s.peerHost;
    o.port = parseInt(s.peerPort, 10) || (s.peerSecure === false ? 80 : 443);
    o.path = s.peerPath || '/';
    o.secure = s.peerSecure !== false;
  }
  return o;
}

const PEER_ERRORS = {
  'unavailable-id': 'Ese código de sala ya está en uso.',
  'peer-unavailable': 'No existe ninguna sala con ese código (o el anfitrión no está conectado).',
  network: 'No se puede conectar con el servidor de emparejamiento. Revisa tu conexión.',
  'server-error': 'El servidor de emparejamiento no responde.',
  'browser-incompatible': 'Este navegador no permite conexiones entre móviles (WebRTC).',
  'socket-error': 'Se perdió la conexión con el servidor de emparejamiento.',
  'socket-closed': 'Se perdió la conexión con el servidor de emparejamiento.',
};
const peerErr = (e) => PEER_ERRORS[e?.type] || e?.message || 'Error de conexión';

class Emitter {
  constructor() {
    this.h = {};
  }
  on(ev, fn) {
    (this.h[ev] ||= []).push(fn);
    return () => (this.h[ev] = this.h[ev].filter((f) => f !== fn));
  }
  emit(ev, ...a) {
    for (const f of this.h[ev] || []) {
      try {
        f(...a);
      } catch (e) {
        console.error(e);
      }
    }
  }
}

// ============================ ANFITRIÓN ============================

export class HostRoom extends Emitter {
  // me: {name, deckName, deck, defs}; settings: {format, life, smooth, mana, rules, max}
  constructor({ code, me, settings, offline = false, restore = null }) {
    super();
    this.isHost = true;
    this.offline = offline;
    this.defs = new Map();
    this.conns = new Map(); // pid -> conexión
    this.sent = new Map(); // pid -> Set de defs ya enviadas
    this.priv = new Map(); // pid -> último mensaje privado (para reenviar al reconectar)
    this.hist = []; // copias de la partida antes de cada acción, para deshacer (solo en memoria)
    // Chat de voz: quién está dentro ({pid: {peer, mute, nomic}}), con su identificador de PeerJS para que los demás
    // le llamen. El audio no pasa por aquí: va de móvil a móvil (js/voz.js). Solo en memoria.
    this.voces = {};
    // Chat de texto: el anfitrión filtra (longitud y frecuencia) y reenvía. No se guarda en ningún sitio.
    this.chatGate = new ChatGate();
    this.chatN = 0;
    this.status = offline ? 'ready' : 'connecting';
    if (restore) {
      this.code = restore.code;
      this.lobby = restore.lobby;
      this.game = restore.game;
      for (const d of restore.defs || []) this.defs.set(d.id, d);
      this.lobby.seats.forEach((s) => (s.connected = !!s.host));
      this.pid = this.lobby.seats.find((s) => s.host).id;
    } else {
      this.code = code;
      this.pid = 'p' + uid(8);
      this.lobby = {
        code,
        // Prioridad: desactivada salvo que el anfitrión la active (Ajustes > Juego; se recuerda para sus salas)
        settings: { format: 'casual', life: 20, max: 8, prio: store.settings().prio === true, ...settings },
        seats: [{ id: this.pid, name: me.name, token: null, host: true, connected: true, deckName: me.deckName, deck: me.deck, color: 0 }],
      };
      this.game = null;
      this.addDefs(me.defs, true);
    }
    this.ctx = {
      getDef: (id) => this.defs.get(id),
      addDef: (d) => this.addDef(d),
      rng,
      isHost: (p) => p === this.pid,
      connected: (p) => this.lobby.seats.find((s) => s.id === p)?.connected,
    };
  }

  get me() {
    return this.pid;
  }
  getDef(id) {
    return this.defs.get(id);
  }

  addDef(d, trusted = false) {
    const s = trusted ? d : sanitizeDef(d);
    if (!s) return null;
    if (!this.defs.has(s.id) && this.defs.size >= MAX_DEFS) return null;
    this.defs.set(s.id, s);
    return s;
  }
  addDefs(list, trusted) {
    for (const d of list || []) this.addDef(d, trusted);
  }

  start() {
    // Al recuperar una partida guardada, la vista se reconstruye antes de reconectar
    if (!this.offline) this.openPeer(0);
    this.broadcast();
  }

  openPeer(attempt) {
    const peer = (this.peer = new window.Peer(PREFIX + this.code, peerOptions()));
    this.emit('peer', peer); // el chat de voz atiende las llamadas con este Peer
    peer.on('open', () => {
      this.status = 'ready';
      this.emit('update');
    });
    peer.on('connection', (conn) => this.onConn(conn));
    peer.on('disconnected', () => {
      // Se perdió el servidor de emparejamiento: las partidas en curso siguen; reintentamos
      if (!peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 2000);
    });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && attempt < 6) {
        // Puede pasar al recuperar una partida: el servidor aún recuerda el código
        peer.destroy();
        setTimeout(() => this.openPeer(attempt + 1), 4000);
        this.status = 'connecting';
        this.emit('update');
        return;
      }
      if (e.type === 'peer-unavailable') return;
      this.status = 'error';
      this.error = peerErr(e);
      this.emit('error', this.error);
      this.emit('update');
    });
  }

  onConn(conn) {
    const joiner = new Joiner();
    conn.on('data', (raw) => {
      const m = joiner.push(raw);
      if (m) this.onMsg(conn, m);
    });
    conn.on('close', () => this.onClose(conn));
    // Un mensaje que no se ha podido enviar no es una desconexión: se avisa y la partida sigue
    conn.on('error', (e) => {
      if (e?.type === 'message-too-big' || e?.type === 'not-open-yet') return console.warn('conn', e);
      this.onClose(conn);
    });
  }

  onClose(conn) {
    const pid = conn.pid;
    if (!pid || this.conns.get(pid) !== conn) return;
    this.conns.delete(pid);
    const seat = this.lobby.seats.find((s) => s.id === pid);
    if (seat) seat.connected = false;
    // Sin conexión con el anfitrión, fuera de la voz (al reconectar vuelve a entrar solo: lo pide su móvil)
    if (this.voces[pid]) {
      delete this.voces[pid];
      this.sendVoces();
    }
    if (this.game) {
      log(this.game, `${seat?.name || 'Un jugador'} se ha desconectado.`, { k: 'warn' });
      onDisconnect(this.game, pid, this.ctx);
      this.game.v++;
    } else if (seat) {
      // En la sala de espera, quien se va libera su sitio
      this.lobby.seats = this.lobby.seats.filter((s) => s !== seat);
    }
    this.changed();
  }

  send(conn, m) {
    try {
      if (conn?.open) for (const p of pack(m)) conn.send(p);
    } catch (e) {
      console.warn('send', e);
    }
  }

  onMsg(conn, m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') return this.onHello(conn, m);
    const pid = conn.pid;
    if (!pid || this.conns.get(pid) !== conn) return;
    const seat = this.lobby.seats.find((s) => s.id === pid);
    if (!seat) return;
    switch (m.t) {
      case 'defs':
        if (Array.isArray(m.defs)) this.addDefs(m.defs.slice(0, 200));
        break;
      case 'deck':
        if (this.game) return;
        seat.deckName = String(m.deckName || '').slice(0, 60);
        seat.deck = cleanDeck(m.deck);
        this.changed();
        break;
      case 'act':
        this.act(pid, m.a, conn);
        break;
      case 'pref':
        seat.mat = String(m.mat || '').slice(0, 40);
        break;
      case 'back':
        this.setBack(pid, m.back);
        break;
      case 'voz':
        this.setVoz(pid, m, conn);
        break;
      case 'chat':
        this.onChat(pid, m.txt);
        break;
      case 'ping':
        this.send(conn, { t: 'pong' });
        break;
    }
  }

  onHello(conn, m) {
    const token = String(m.token || '').slice(0, 40);
    let seat = token && this.lobby.seats.find((s) => s.token === token);
    if (seat) {
      const old = this.conns.get(seat.id);
      if (old && old !== conn) old.close();
    } else {
      if (this.game) return this.reject(conn, 'La partida ya ha empezado.');
      if (this.lobby.seats.length >= this.lobby.settings.max) return this.reject(conn, 'La sala está llena.');
      seat = { id: 'p' + uid(8), name: String(m.name || 'Jugador').slice(0, 24), token, host: false, connected: true, deckName: '', deck: null, color: freeColor(this.lobby.seats.map((s) => s.color)) };
      this.lobby.seats.push(seat);
    }
    seat.connected = true;
    if (m.name) seat.name = String(m.name).slice(0, 24);
    // Tapete que quiere (uno de los incluidos o «al azar»; una imagen subida no viaja: se le pone uno al azar)
    if (m.mat !== undefined) seat.mat = String(m.mat || '').slice(0, 40);
    conn.pid = seat.id;
    this.conns.set(seat.id, conn);
    this.sent.set(seat.id, new Set());
    this.send(conn, { t: 'welcome', pid: seat.id, code: this.code });
    // Los reversos personalizados de los demás, una vez al entrar (después, solo los que cambien)
    if (this.backs?.size) this.send(conn, { t: 'backs', backs: Object.fromEntries([...this.backs].filter(([id]) => id !== seat.id)) });
    // Quién está en el chat de voz (para llamarles si entra)
    if (Object.keys(this.voces).length) this.send(conn, { t: 'voces', voces: this.voces });
    if (this.game) {
      log(this.game, `${seat.name} se ha conectado.`);
      this.game.v++;
      const p = this.priv.get(seat.id);
      if (p) setTimeout(() => this.sendPriv(seat.id, p), 300);
    }
    this.changed();
  }

  reject(conn, msg) {
    this.send(conn, { t: 'reject', msg });
    setTimeout(() => conn.close(), 500);
  }

  // Reverso personalizado de un jugador (Ajustes > Mesa): se guarda y se reenvía a los demás. Es el mismo para todas
  // sus cartas y no lleva datos de ninguna carta; los diseños incluidos viajan solo por su id.
  setBack(pid, back) {
    const b = cleanBack(back);
    this.backs ||= new Map();
    if (b) this.backs.set(pid, b);
    else this.backs.delete(pid);
    const m = { t: 'backs', backs: { [pid]: b } };
    for (const [id, conn] of this.conns) if (id !== pid) this.send(conn, m);
    this.emit('update');
  }

  // ---- chat de voz: quién está dentro y con qué identificador de PeerJS ----
  // m: {on, mute, nomic}. Como mucho VOZ_MAX jugadores: al siguiente se le avisa y no entra (la partida sigue igual).
  setVoz(pid, m, conn) {
    if (!m?.on) {
      if (!this.voces[pid]) return;
      delete this.voces[pid];
      return this.sendVoces();
    }
    if (!cabeEnVoz(this.voces, pid, VOZ_MAX)) {
      if (pid === this.pid) this.emit('vozLleno');
      else this.send(conn, { t: 'vozLleno' });
      return;
    }
    const v = limpiarVoz({ peer: pid === this.pid ? this.peer?.id : conn?.peer, mute: m.mute, nomic: m.nomic });
    if (!v) return;
    this.voces[pid] = v;
    this.sendVoces();
  }
  sendVoces() {
    const m = { t: 'voces', voces: this.voces };
    for (const conn of this.conns.values()) this.send(conn, m);
    this.emit('voces');
  }
  // El propio anfitrión entra, sale o se silencia
  vozEstado(st) {
    this.setVoz(this.pid, st, null);
  }

  // ---- chat de texto: el anfitrión lo filtra y lo reenvía a todos (también a quien lo escribió) ----
  onChat(pid, txt) {
    const t = this.chatGate.admitir(pid, txt);
    if (!t) return;
    const seat = this.lobby.seats.find((s) => s.id === pid);
    const m = { id: ++this.chatN, pid, name: seat?.name || 'Jugador', color: seat?.color ?? 0, txt: t, at: Date.now() };
    for (const conn of this.conns.values()) this.send(conn, { t: 'chat', m });
    this.emit('chat', m);
  }
  decir(txt) {
    this.onChat(this.pid, txt);
  }

  // Acción de un jugador (incluido el propio anfitrión)
  act(pid, a, conn) {
    if (!this.game) return;
    if (a?.type === 'undo') return this.undo(pid, conn);
    if (!['look', 'search', 'move', 'shuffle'].includes(a?.type)) this.priv.delete(pid);
    // Copia de la partida antes de la acción, para poder deshacerla
    const kind = UNDO[a?.type] || 'keep';
    const snap = kind === 'keep' ? JSON.stringify(this.game) : null;
    const nlog = this.game.log.length;
    const r = apply(this.game, pid, a, this.ctx);
    if (!r.ok) {
      this.fail(pid, r.err, conn);
      return;
    }
    // Pulsaciones seguidas sobre el mismo contador (una carta o un jugador): un solo «Deshacer» las quita todas
    const grp = ['counter', 'stat'].includes(a.type) ? `${a.type}:${a.iid || a.to || pid}:${a.k}` : null;
    const last = this.hist[this.hist.length - 1];
    if (kind === 'barrier') this.hist = [];
    else if (snap && grp && last && last.pid === pid && last.grp === grp && Date.now() - last.t < 6000) {
      const e = [...this.game.log].reverse().find((x) => x.m);
      if (e?.m) last.what = e.m.length > 90 ? `${e.m.slice(0, 88)}…` : e.m;
      last.t = Date.now();
    } else if (snap) {
      const what = this.game.log.slice(nlog).map((e) => e.m).filter(Boolean)[0] || this.game.log[this.game.log.length - 1]?.m || 'la última acción';
      this.hist.push({ snap, pid, grp, t: Date.now(), what: what.length > 90 ? `${what.slice(0, 88)}…` : what });
      if (this.hist.length > UNDO_MAX) this.hist.shift();
    }
    for (const p of r.priv) this.sendPriv(p.to, p.msg);
    this.changed();
  }

  fail(pid, msg, conn) {
    if (pid === this.pid) this.emit('toast', msg);
    else this.send(conn || this.conns.get(pid), { t: 'err', msg });
  }

  // Lo que puede deshacer un jugador: su última acción, si nadie ha hecho nada después
  undoFor(pid) {
    const last = this.hist[this.hist.length - 1];
    return last && last.pid === pid ? last.what : null;
  }

  // Deshacer: la partida vuelve a como estaba antes de la última acción y se avisa a todos
  undo(pid, conn) {
    const last = this.hist[this.hist.length - 1];
    if (!last) return this.fail(pid, 'No hay nada que deshacer', conn);
    if (last.pid !== pid) {
      const who = this.game.players.find((p) => p.id === last.pid)?.name || 'otro jugador';
      return this.fail(pid, `Solo se puede deshacer tu última acción si nadie ha jugado después (la última es de ${who})`, conn);
    }
    const v = this.game.v;
    this.hist.pop();
    this.game = JSON.parse(last.snap);
    this.game.v = v + 1;
    const name = this.game.players.find((p) => p.id === pid)?.name || '';
    log(this.game, `↶ ${name} deshace: ${last.what.replace(/\.+$/, '')}.`);
    this.priv.delete(pid);
    this.changed();
  }

  sendPriv(pid, msg) {
    const g = this.game;
    const cards = {};
    const defs = new Map(); // cada carta distinta una sola vez
    for (const i of msg.iids || []) {
      const c = g.cards[i];
      if (c) {
        cards[i] = c;
        const d = this.defs.get(c.def);
        if (d) defs.set(d.id, d);
      }
    }
    const full = { ...msg, cards, defs: [...defs.values()] };
    this.priv.set(pid, full);
    if (pid === this.pid) this.emit('priv', full);
    else this.send(this.conns.get(pid), { t: 'priv', msg: full });
  }

  clearPriv(pid) {
    this.priv.delete(pid);
  }

  // ---- sala de espera ----
  setMyDeck(deckName, deck, defs) {
    const seat = this.lobby.seats.find((s) => s.id === this.pid);
    seat.deckName = deckName;
    seat.deck = deck;
    this.addDefs(defs, true);
    this.changed();
  }

  kick(pid) {
    if (pid === this.pid) return;
    const conn = this.conns.get(pid);
    if (conn) this.reject(conn, 'El anfitrión te ha sacado de la sala.');
    this.lobby.seats = this.lobby.seats.filter((s) => s.id !== pid);
    this.changed();
  }

  // Sorteo de quién empieza: lo hace el anfitrión y todos ven la misma animación (mismo orden y resultado).
  // Vale para la próxima partida mientras no entre ni salga nadie de la sala.
  drawFirst() {
    if (this.game) return 'La partida ya ha empezado';
    const seats = this.lobby.seats;
    if (seats.length < 2) return 'Hace falta más de un jugador para sortear';
    const pick = seats[Math.floor(rng() * seats.length)].id;
    this.lobby.drawN = (this.lobby.drawN || 0) + 1;
    this.lobby.draw = { n: this.lobby.drawN, ids: seats.map((s) => s.id), pick, at: Date.now() };
    this.changed();
    return null;
  }

  // El sorteo deja de valer si ha entrado o salido alguien
  validDraw() {
    const d = this.lobby.draw;
    if (!d) return null;
    const now = this.lobby.seats.map((s) => s.id);
    if (now.length !== d.ids.length || now.some((id) => !d.ids.includes(id))) {
      this.lobby.draw = null;
      return null;
    }
    return d;
  }

  startGame() {
    const seats = this.lobby.seats.filter((s) => s.deck && s.deck.main.length && (s.connected || s.host));
    if (!seats.length) return 'Nadie tiene mazo';
    const missing = this.lobby.seats.filter((s) => !s.deck || !s.deck.main.length);
    if (missing.length) return `Falta el mazo de: ${missing.map((s) => s.name).join(', ')}`;
    // Los datos de las cartas de cada invitado llegan por la red. Si falta alguno, se le piden otra vez
    // y se espera; si al volver a pulsar siguen faltando los mismos, se empieza sin ellos (con aviso).
    this._asked ||= {};
    for (const s of seats) {
      if (s.host) continue;
      const ids = [...new Set([...s.deck.main.map((e) => e.id), ...(s.deck.commanders || [])])].filter((id) => !this.defs.has(id));
      const key = ids.join(',');
      if (ids.length && this._asked[s.id] !== key) {
        this._asked[s.id] = key;
        this.send(this.conns.get(s.id), { t: 'needDefs', ids });
        return `Aún faltan los datos de ${ids.length} carta${ids.length > 1 ? 's' : ''} del mazo de ${s.name}. Espera unos segundos y vuelve a pulsar Empezar partida.`;
      }
    }
    const f = FORMATS[this.lobby.settings.format] || FORMATS.casual;
    // Fondo de la mesa: uno distinto en cada partida (el anfitrión lo elige y todos ven el mismo)
    const bg = pickBackground(store.get('lastBg'));
    store.set('lastBg', bg);
    this.game = createGame({
      settings: { life: this.lobby.settings.life, format: this.lobby.settings.format, commander: !!f.commander, freeMull: f.freeMull, smooth: this.lobby.settings.smooth !== false, mana: this.lobby.settings.mana !== false, rules: this.lobby.settings.rules !== false, auto: this.lobby.settings.auto !== false, prio: this.lobby.settings.prio === true, autoDraw: true, bg },
      seats: seats.map((s) => ({ id: s.id, name: s.name, deck: s.deck })),
      getDef: (id) => this.defs.get(id),
      rng,
      first: this.validDraw()?.pick,
    });
    // Color de cada jugador (el de su asiento) y su tapete: el que eligió o uno al azar entre los incluidos
    for (const p of this.game.players) {
      const s = this.lobby.seats.find((x) => x.id === p.id);
      p.color = s?.color ?? 0;
      p.mat = resolveMat(s?.host ? store.settings().mat : s?.mat, rng);
    }
    this.hist = [];
    this.lobby.draw = null; // el sorteo vale para una partida (la revancha se sortea otra vez o al azar)
    this.priv.clear();
    for (const k of this.sent.keys()) this.sent.set(k, new Set());
    this.changed();
    return null;
  }

  rematch() {
    this.game = null;
    this.hist = [];
    return this.startGame();
  }

  publicLobby() {
    const fmt = this.lobby.settings.format;
    const d = this.validDraw();
    const nameOf = (id) => this.lobby.seats.find((s) => s.id === id)?.name || '';
    return {
      code: this.code,
      settings: this.lobby.settings,
      // Discord del grupo del anfitrión (Ajustes › Partida): los demás tienen el botón aunque no lo hayan puesto
      discord: limpiarDiscord(store.settings().discord),
      started: !!this.game,
      // ago: hace cuánto se sorteó (en el reloj del anfitrión): si ya pasó, no se repite la animación
      draw: d ? { n: d.n, order: d.ids.map((id) => ({ id, name: nameOf(id) })), pick: d.pick, ago: Date.now() - d.at } : null,
      seats: this.lobby.seats.map((s) => {
        if (s.deck && (s._ck?.deck !== s.deck || s._ck?.fmt !== fmt)) {
          const v = validateDeck(s.deck, fmt, (id) => this.defs.get(id));
          Object.defineProperty(s, '_ck', { value: { deck: s.deck, fmt, n: v.counts.total, errors: v.errors.slice(0, 4), nErr: v.errors.length }, writable: true, configurable: true, enumerable: false });
        }
        const check = s.deck && s._ck ? { n: s._ck.n, errors: s._ck.errors, nErr: s._ck.nErr } : null;
        if (!Number.isInteger(s.color)) s.color = freeColor(this.lobby.seats.filter((x) => x !== s).map((x) => x.color));
        return { id: s.id, name: s.name, host: s.host, connected: s.connected, deckName: s.deckName, check, color: s.color };
      }),
    };
  }

  changed() {
    this.broadcast();
    this.save();
    this.fixTokens();
  }

  // Fichas creadas por cartas que salieron como fichas de texto: se busca la ficha de la misma colección que
  // la carta (Scryfall) y se cambia en todas (y en las que se creen después). Si no hay, se queda la de texto.
  fixTokens() {
    const g = this.game;
    if (!g) return;
    this.tokMap ||= new Map();
    this.tokBusy ||= new Set();
    let swapped = false;
    for (const c of Object.values(g.cards)) {
      if (!c.tok || !c.tokFrom || !this.defs.get(c.def)?.custom) continue;
      const key = `${c.tokFrom}|${c.def}`;
      const real = this.tokMap.get(key);
      if (real) {
        if (real !== 'none') {
          c.def = real;
          swapped = true;
        }
        delete c.tokFrom;
        delete c.tokSpec;
        continue;
      }
      if (this.tokBusy.has(key)) continue;
      this.tokBusy.add(key);
      const src = this.defs.get(c.tokFrom);
      const want = c.tokSpec || { name: this.defs.get(c.def)?.name };
      tokenFor(src, want)
        .then((d) => {
          const s = d && this.addDef(d);
          this.tokMap.set(key, s ? s.id : 'none');
        })
        .catch(() => this.tokMap.set(key, 'none'))
        .finally(() => {
          this.tokBusy.delete(key);
          if (this.game === g) this.fixTokens();
        });
    }
    if (swapped) {
      g.v++;
      this.broadcast();
      this.save();
    }
  }

  broadcast() {
    const lobby = this.publicLobby();
    this.lobbyView = lobby;
    for (const s of this.lobby.seats) {
      if (s.id === this.pid) continue;
      const conn = this.conns.get(s.id);
      if (!conn?.open) continue;
      let view = null;
      let defs = [];
      if (this.game && this.game.players.some((p) => p.id === s.id)) {
        view = viewFor(this.game, s.id);
        view.undo = this.undoFor(s.id);
        const sent = this.sent.get(s.id) || new Set();
        const need = defIdsInView(view);
        // Datos de cartas que solo le llegaron por un revelado: cuando deja de estar revelada, el invitado los olvida
        // (shownOnly, la misma cuenta en los dos lados) y, si se revela otra vez, se le vuelven a enviar
        const viaShown = (this.viaShown ||= new Map()).get(s.id) || new Set();
        for (const id of [...viaShown]) if (!need.has(id)) (viaShown.delete(id), sent.delete(id));
        for (const id of shownOnly(view)) viaShown.add(id); // la misma regla que el invitado
        this.viaShown.set(s.id, viaShown);
        for (const id of need) {
          if (!sent.has(id) && this.defs.has(id)) {
            sent.add(id);
            defs.push(this.defs.get(id));
          }
        }
        this.sent.set(s.id, sent);
      }
      // Las definiciones van primero en mensajes pequeños para no superar el límite del canal
      for (let i = 0; i < defs.length; i += 25) this.send(conn, { t: 'defs', defs: defs.slice(i, i + 25) });
      this.send(conn, { t: 'state', lobby, view });
    }
    this.view = this.game ? { ...viewFor(this.game, this.pid), undo: this.undoFor(this.pid) } : null;
    this.emit('update');
  }

  save() {
    if (this.offline && !this.game) return;
    clearTimeout(this._saveT);
    this._saveT = setTimeout(() => {
      const used = new Set();
      if (this.game) for (const c of Object.values(this.game.cards)) used.add(c.def);
      for (const s of this.lobby.seats) if (s.deck) [...s.deck.main, ...(s.deck.side || [])].forEach((e) => used.add(e.id)), (s.deck.commanders || []).forEach((id) => used.add(id));
      const defs = [...used].map((id) => this.defs.get(id)).filter(Boolean);
      store.set('hostSave', { code: this.code, offline: this.offline, lobby: this.lobby, game: this.game, defs, savedAt: Date.now() });
    }, 800);
  }

  close() {
    clearTimeout(this._saveT);
    for (const c of this.conns.values()) this.reject(c, 'El anfitrión ha cerrado la sala.');
    setTimeout(() => this.peer?.destroy(), 600);
    store.del('hostSave');
  }
}

function cleanDeck(d) {
  if (!d || typeof d !== 'object') return null;
  const list = (l) =>
    (Array.isArray(l) ? l : [])
      .slice(0, 300)
      .map((e) => ({ id: String(e?.id || '').slice(0, 64), n: Math.max(0, Math.min(250, parseInt(e?.n, 10) || 0)) }))
      .filter((e) => e.id && e.n);
  return { main: list(d.main), side: list(d.side), commanders: (Array.isArray(d.commanders) ? d.commanders : []).slice(0, 2).map((x) => String(x).slice(0, 64)) };
}

// ============================ INVITADO ============================

export class ClientRoom extends Emitter {
  constructor({ code, me }) {
    super();
    this.isHost = false;
    this.code = code.toUpperCase();
    this.meInfo = me; // {name, deckName, deck, defs}
    this.defs = new Map();
    for (const d of me.defs || []) this.defs.set(d.id, d);
    this.token = store.get('tok.' + this.code) || uid(16);
    store.set('tok.' + this.code, this.token);
    this.status = 'connecting';
    this.pid = null;
    this.lobbyView = null;
    this.view = null;
    this.voces = {};
    this.closed = false;
    this.retries = 0;
  }
  get me() {
    return this.pid;
  }
  getDef(id) {
    return this.defs.get(id);
  }

  start() {
    this.peer = new window.Peer(peerOptions());
    this.emit('peer', this.peer); // el chat de voz atiende las llamadas con este Peer
    this.peer.on('open', () => this.connect());
    this.peer.on('error', (e) => {
      if (this.closed) return;
      if (e.type === 'peer-unavailable') {
        this.status = this.view ? 'reconnecting' : 'error';
        this.error = peerErr(e);
        if (this.view || this.lobbyView) this.retry();
        else this.emit('error', this.error);
        this.emit('update');
        return;
      }
      this.status = 'error';
      this.error = peerErr(e);
      this.emit('error', this.error);
      this.emit('update');
      this.retry();
    });
    this.peer.on('disconnected', () => {
      if (!this.closed && !this.peer.destroyed) setTimeout(() => this.peer.reconnect(), 2000);
    });
  }

  connect() {
    if (this.closed) return;
    const conn = (this.conn = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' }));
    const joiner = new Joiner();
    const timer = setTimeout(() => {
      if (!conn.open) {
        conn.close();
        this.retry();
      }
    }, 15000);
    conn.on('open', () => {
      clearTimeout(timer);
      this.retries = 0;
      const { name, deckName, deck, defs } = this.meInfo;
      this.tx({ t: 'hello', name, token: this.token, mat: store.settings().mat || 'random' }, conn);
      if (this.myBack) this.tx({ t: 'back', back: this.myBack }, conn);
      // Si estaba en el chat de voz, vuelve a entrar (con el identificador de PeerJS de ahora)
      if (this.myVoz) this.tx({ t: 'voz', ...this.myVoz }, conn);
      this.sendDefs(defs || [], conn);
      if (deck) this.tx({ t: 'deck', deckName, deck }, conn);
    });
    conn.on('data', (raw) => {
      const m = joiner.push(raw);
      if (m) this.onMsg(m);
    });
    conn.on('close', () => {
      clearTimeout(timer);
      if (this.closed || this.conn !== conn) return;
      this.status = 'reconnecting';
      this.emit('update');
      this.retry();
    });
    conn.on('error', () => {});
  }

  // Envía un mensaje al anfitrión, troceado si es grande
  tx(m, conn = this.conn) {
    try {
      if (conn?.open) for (const p of pack(m)) conn.send(p);
    } catch (e) {
      console.warn('send', e);
    }
  }

  sendDefs(defs, conn = this.conn) {
    const lite = defs.map(stripForNet);
    for (let i = 0; i < lite.length; i += 20) this.tx({ t: 'defs', defs: lite.slice(i, i + 20) }, conn);
  }

  retry() {
    if (this.closed) return;
    clearTimeout(this._retryT);
    this.retries++;
    this.emit('update'); // la sala de espera explica qué comprobar si no se consigue conectar
    const wait = Math.min(10000, 1500 * this.retries);
    this._retryT = setTimeout(() => {
      if (this.closed) return;
      if (this.peer.destroyed || this.peer.disconnected) {
        try {
          this.peer.destroy();
        } catch {}
        this.start();
      } else this.connect();
    }, wait);
  }

  onMsg(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'welcome':
        this.pid = m.pid;
        this.status = 'ready';
        this.emit('update');
        break;
      case 'defs':
        for (const d of m.defs || []) {
          const s = sanitizeDef(d);
          if (s) this.defs.set(s.id, s);
        }
        break;
      case 'state':
        this.lobbyView = m.lobby;
        this.view = m.view;
        if (m.view) {
          // Lo que solo se veía por un revelado que ya acabó se borra de la memoria (como en el anfitrión)
          const need = defIdsInView(m.view);
          this.viaShown ||= new Set();
          for (const id of [...this.viaShown]) if (!need.has(id)) (this.viaShown.delete(id), this.defs.delete(id));
          for (const id of shownOnly(m.view)) this.viaShown.add(id);
        }
        this.status = 'ready';
        this.emit('update');
        break;
      case 'priv':
        for (const d of m.msg?.defs || []) {
          const s = sanitizeDef(d);
          if (s) this.defs.set(s.id, s);
        }
        this.emit('priv', m.msg);
        break;
      case 'backs':
        // Reversos personalizados de los demás (los que no valgan se quedan en el color del jugador)
        this.backs ||= new Map();
        for (const [id, b] of Object.entries(m.backs || {}).slice(0, 12)) {
          const c = cleanBack(b);
          if (c) this.backs.set(String(id), c);
          else this.backs.delete(String(id));
        }
        this.emit('update');
        break;
      case 'voces': {
        // Quién está en el chat de voz
        const out = {};
        for (const [id, v] of Object.entries(m.voces || {}).slice(0, 12)) {
          const c = limpiarVoz(v);
          if (c) out[String(id).slice(0, 40)] = c;
        }
        this.voces = out;
        this.emit('voces');
        break;
      }
      case 'vozLleno':
        this.emit('vozLleno');
        break;
      case 'chat': {
        // Mensaje del chat de texto (lo reenvía el anfitrión). Se vuelve a limpiar por si acaso.
        const c = m.m || {};
        const txt = limpiarTexto(c.txt).slice(0, CHAT_MAX);
        if (!txt) break;
        this.emit('chat', { id: +c.id || 0, pid: String(c.pid || '').slice(0, 40), name: limpiarTexto(c.name).slice(0, 24) || 'Jugador', color: Number.isInteger(c.color) ? c.color : 0, txt, at: +c.at || Date.now() });
        break;
      }
      case 'needDefs': {
        // El anfitrión no ha recibido los datos de algunas cartas de nuestro mazo
        const ids = Array.isArray(m.ids) ? m.ids.slice(0, 300) : [];
        this.sendDefs(ids.map((id) => this.defs.get(String(id))).filter(Boolean));
        break;
      }
      case 'err':
        this.emit('toast', m.msg);
        break;
      case 'reject':
        this.closed = true;
        this.status = 'closed';
        this.error = m.msg;
        this.emit('error', m.msg);
        this.emit('update');
        break;
    }
  }

  // Chat de voz: entrar, salir o silenciarme (se repite al reconectar)
  vozEstado(st) {
    this.myVoz = st?.on ? { on: true, mute: !!st.mute, nomic: !!st.nomic } : null;
    this.tx({ t: 'voz', on: !!st?.on, mute: !!st?.mute, nomic: !!st?.nomic });
  }
  decir(txt) {
    if (this.conn?.open) this.tx({ t: 'chat', txt: String(txt || '').slice(0, CHAT_MAX + 1) });
    else this.emit('toast', 'Sin conexión con el anfitrión. Reintentando…');
  }

  // Mi reverso personalizado: al anfitrión (y otra vez al reconectar)
  setBack(pid, back) {
    this.myBack = cleanBack(back);
    this.tx({ t: 'back', back: this.myBack });
  }

  act(a) {
    if (this.conn?.open) this.tx({ t: 'act', a });
    else this.emit('toast', 'Sin conexión con el anfitrión. Reintentando…');
  }

  setMyDeck(deckName, deck, defs) {
    this.meInfo = { ...this.meInfo, deckName, deck, defs };
    for (const d of defs) this.defs.set(d.id, d);
    if (this.conn?.open) {
      this.sendDefs(defs);
      this.tx({ t: 'deck', deckName, deck });
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this._retryT);
    try {
      this.conn?.close();
      this.peer?.destroy();
    } catch {}
  }
}

// Se envía la carta tal cual (la legalidad la usa el anfitrión para validar los mazos; el nombre,
// el tipo y el texto impresos, para que los demás vean en castellano las cartas que lo están)
function stripForNet(d) {
  return d;
}

// Acciones locales del anfitrión con la misma interfaz que el invitado
HostRoom.prototype.do = function (a) {
  this.act(this.pid, a);
};
ClientRoom.prototype.do = function (a) {
  this.act(a);
};
