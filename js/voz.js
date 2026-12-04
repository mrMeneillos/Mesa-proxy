// Chat de voz de la sala: WebRTC con PeerJS, en malla. Cada jugador llama a cada uno de los demás que estén en la voz
// (entre cada pareja, solo el de identificador de PeerJS menor) y el audio va directo de móvil a móvil: no pasa por el
// anfitrión. El anfitrión solo lleva la lista de quién está dentro y con qué identificador (net.js: voces), y pone el
// límite de 6 jugadores.
//
// API: unirse(room), salir(), silenciarme(sí/no), volumenDe(pid, 0-100), silenciarA(pid), hablar(pulsado) (pulsar
// para hablar) y on('habla' | 'estado' | 'cambio' | 'aviso', fn).
//   · 'habla' (pid, sí/no): alguien empieza o deja de hablar (se mantiene encendido 300 ms tras dejar de hablar).
//   · 'estado' (pid, 'conectado' | 'desconectado' | 'fallo'): la conexión de voz con un jugador.
//   · 'cambio': cualquier otro cambio (entrar, salir, silenciar, quién está dentro).
// Privacidad: el micrófono solo se pide al pulsar «Unirse al chat de voz» (tras un toque: lo exige el iPhone). Silenciarse
// apaga la pista (track.enabled = false: no se envía audio) y al salir se paran todas (track.stop()). Nunca se graba
// ni se guarda audio.
import { debeLlamar, cabeEnVoz, DetectorHabla, VOZ_MAX } from './charla.js';
import * as store from './store.js';

const ESPERA = 15000; // ms para que llegue el audio de una llamada antes de darla por fallida
const INTENTOS = 3; // reintentos automáticos antes de avisar de que no hay conexión
const TICK = 80; // ms entre medidas del nivel de audio

const h = {};
export function on(ev, fn) {
  (h[ev] ||= []).push(fn);
  return () => (h[ev] = h[ev].filter((f) => f !== fn));
}
function emit(ev, ...a) {
  for (const f of h[ev] || []) {
    try {
      f(...a);
    } catch (e) {
      console.error(e);
    }
  }
}

const st = {
  on: false,
  joining: false,
  room: null,
  peer: null, // el Peer con el que se atienden las llamadas
  mic: null, // MediaStream del micrófono (null si no hay o no hay permiso)
  silent: null, // pista muda que se envía si no hay micrófono (PeerJS no deja llamar sin audio)
  out: null, // lo que se envía: el micrófono o la pista muda
  mute: false,
  nomic: false,
  pulsado: false, // pulsar para hablar: la tecla V o el botón del micrófono
  ctx: null,
  calls: new Map(), // pid -> llamada
  pend: new Map(), // peer -> llamada entrante de alguien que aún no está en la lista
  fallos: new Map(), // pid -> {peer, n}
  det: new Map(), // pid -> DetectorHabla
  habla: new Set(),
  localAn: null,
  loop: 0,
  offRoom: [],
  ducking: false,
};

// ---------- consultas para la interfaz ----------
export const activo = () => st.on;
export const uniendo = () => st.joining;
export const sinMic = () => st.nomic;
export const ptt = () => !!store.settings().ptt;
export const muteado = () => st.nomic || (ptt() ? !st.pulsado : st.mute);
export const silenciadoPorMi = () => st.mute;
export const hablando = (pid) => st.habla.has(pid);
export const voces = () => (st.room || {}).voces || {};
// Estado de la conexión de voz con un jugador: 'ok', 'conectando', 'reintentando' o 'fallo'
export function estadoDe(pid) {
  const e = st.calls.get(pid);
  if (e) return e.estado === 'ok' ? 'ok' : st.fallos.get(pid)?.n ? 'reintentando' : 'conectando';
  const f = st.fallos.get(pid);
  if (f && f.n >= INTENTOS) return 'fallo';
  return st.on && voces()[pid] && pid !== st.room?.me ? (f?.n ? 'reintentando' : 'conectando') : '';
}

// Volumen (0-100) y «silenciar solo para mí» de cada jugador: se recuerdan en el móvil por su nombre
const nombreDe = (pid) => {
  const r = st.room;
  return r?.view?.players?.find((p) => p.id === pid)?.name || (r?.lobbyView || r?.lobby)?.seats?.find((s) => s.id === pid)?.name || pid;
};
export function volumen(pid) {
  const v = +store.get('vozVol', {})[nombreDe(pid)];
  return Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 100;
}
export const silenciado = (pid) => (store.get('vozOff', []) || []).includes(nombreDe(pid));

// ---------- audio ----------
function audioCtx() {
  if (!st.ctx || st.ctx.state === 'closed') {
    const C = window.AudioContext || window.webkitAudioContext;
    st.ctx = C ? new C() : null;
  }
  return st.ctx;
}
// Una pista muda (si no hay micrófono, para poder llamar y escuchar a los demás)
function silencio(ctx) {
  try {
    const d = ctx.createMediaStreamDestination();
    st.silent = d.stream;
    return d.stream;
  } catch {
    return null;
  }
}
// En iPhone no se puede cambiar el volumen de un <audio>: allí el volumen va por Web Audio
let fijo = null;
function volumenFijo() {
  if (fijo == null) {
    try {
      const a = new Audio();
      a.volume = 0.5;
      fijo = a.volume !== 0.5;
    } catch {
      fijo = false;
    }
  }
  return fijo;
}
function caja() {
  let el = document.getElementById('vozAudio');
  if (!el) {
    el = document.createElement('div');
    el.id = 'vozAudio';
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}
function analizador(stream) {
  const ctx = audioCtx();
  if (!ctx) return null;
  try {
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    return { src, an };
  } catch {
    return null;
  }
}
let buf = null;
function nivel(a) {
  if (!a?.an) return 0;
  buf ||= new Float32Array(512);
  a.an.getFloatTimeDomainData(buf);
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

// ---------- entrar y salir ----------
function aviso(msg, kind = 'warn') {
  emit('aviso', msg, kind);
}

// Unirse al chat de voz. Hay que llamarlo desde un toque (el iPhone no deja usar el micrófono ni el audio si no).
export async function unirse(room) {
  if (st.on || st.joining) return st.on;
  if (!room || room.offline || !room.peer) {
    aviso('El chat de voz funciona en una sala con otros jugadores.');
    return false;
  }
  if (!cabeEnVoz(room.voces || {}, room.me)) {
    aviso(`El chat de voz admite hasta ${VOZ_MAX} jugadores`);
    return false;
  }
  st.joining = true;
  emit('cambio');
  // El contexto de audio se crea y se reanuda dentro del toque
  const ctx = audioCtx();
  try {
    ctx?.resume();
  } catch {}
  let mic = null;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
  } catch (e) {
    console.info('Voz: sin micrófono', e?.name || e);
    aviso('No se ha podido usar el micrófono: revisa el permiso del navegador. Puedes escuchar a los demás sin hablar.', 'err');
  }
  st.joining = false;
  // Mientras se pedía el permiso, se ha salido de la sala
  if (room.closed || (st.room && st.room !== room) || !room.peer) {
    mic?.getTracks().forEach((t) => t.stop());
    emit('cambio');
    return false;
  }
  st.room = room;
  st.mic = mic;
  st.nomic = !mic;
  st.out = mic || silencio(ctx);
  // Empieza abierto, salvo que la vez anterior se dejara silenciado
  st.mute = st.nomic ? true : !!store.get('vozMute', false);
  st.pulsado = false;
  st.on = true;
  st.fallos.clear();
  aplicarMic();
  st.localAn = mic ? analizador(mic) : null;
  st.offRoom = [
    room.on('voces', sincronizar),
    room.on('peer', () => setTimeout(sincronizar, 0)),
    room.on('vozLleno', () => {
      salir();
      aviso(`El chat de voz admite hasta ${VOZ_MAX} jugadores`, 'err');
    }),
  ];
  atender(room.peer);
  anunciar();
  clearInterval(st.loop);
  st.loop = setInterval(medir, TICK);
  sincronizar();
  emit('cambio');
  return true;
}

// Salir del chat de voz: se cuelgan todas las llamadas y se paran todas las pistas del micrófono (el móvil deja de
// avisar de que el micrófono está en uso)
export function salir() {
  if (!st.on && !st.mic) return;
  for (const e of [...st.calls.values()]) quitar(e);
  for (const c of st.pend.values()) {
    try {
      c.close();
    } catch {}
  }
  st.pend.clear();
  st.mic?.getTracks().forEach((t) => t.stop());
  st.silent?.getTracks().forEach((t) => t.stop());
  try {
    st.localAn?.src.disconnect();
  } catch {}
  st.localAn = null;
  st.mic = st.silent = st.out = null;
  if (st.peer) st.peer.off?.('call', onCall);
  st.peer = null;
  for (const f of st.offRoom) f();
  st.offRoom = [];
  const room = st.room;
  st.on = false;
  st.pulsado = false;
  clearInterval(st.loop);
  st.loop = 0;
  for (const pid of [...st.habla]) {
    st.habla.delete(pid);
    emit('habla', pid, false);
  }
  st.det.clear();
  st.fallos.clear();
  duck(false);
  try {
    if (room && !room.closed) room.vozEstado({ on: false });
  } catch {}
  st.room = null;
  try {
    st.ctx?.suspend();
  } catch {}
  emit('cambio');
}

// La sala se cierra o cambia: fuera de la voz
export function salirDeSala(room) {
  if (!room || st.room === room) salir();
}

function aplicarMic() {
  const on = !muteado();
  for (const t of st.mic?.getAudioTracks() || []) t.enabled = on;
}
function anunciar() {
  try {
    st.room?.vozEstado({ on: true, mute: muteado(), nomic: st.nomic });
  } catch {}
}

export function silenciarme(si) {
  if (!st.on || st.nomic) return;
  st.mute = !!si;
  store.set('vozMute', st.mute);
  aplicarMic();
  anunciar();
  emit('cambio');
}
// Pulsar para hablar: mientras se mantiene la tecla V o el botón del micrófono
export function hablar(pulsado) {
  if (!st.on || st.nomic || !ptt() || st.pulsado === !!pulsado) return;
  st.pulsado = !!pulsado;
  aplicarMic();
  anunciar();
  emit('cambio');
}
// Se ha cambiado «Pulsar para hablar» en Ajustes
export function cambioPtt() {
  st.pulsado = false;
  if (!st.on) return;
  aplicarMic();
  anunciar();
  emit('cambio');
}

export function volumenDe(pid, v) {
  const n = Math.max(0, Math.min(100, Math.round(+v || 0)));
  const all = store.get('vozVol', {}) || {};
  all[nombreDe(pid)] = n;
  store.set('vozVol', all);
  aplicarVol(pid);
  return n;
}
export function silenciarA(pid, si) {
  const name = nombreDe(pid);
  const list = new Set(store.get('vozOff', []) || []);
  const off = si == null ? !list.has(name) : !!si;
  if (off) list.add(name);
  else list.delete(name);
  store.set('vozOff', [...list]);
  aplicarVol(pid);
  emit('cambio');
  return off;
}
function aplicarVol(pid) {
  const e = st.calls.get(pid);
  if (!e?.audio) return;
  const v = silenciado(pid) ? 0 : volumen(pid) / 100;
  if (e.gain) e.gain.gain.value = v;
  else {
    e.audio.volume = v;
    e.audio.muted = v === 0;
  }
}

// ---------- llamadas ----------
const pidDePeer = (peerId) => Object.entries(voces()).find(([, v]) => v.peer === peerId)?.[0] || null;

// Atender las llamadas con el Peer de la sala (cambia si el invitado se reconecta con otro)
function atender(peer) {
  if (st.peer === peer) return;
  if (st.peer) st.peer.off?.('call', onCall);
  // Las llamadas del Peer anterior ya no valen
  for (const e of [...st.calls.values()]) quitar(e);
  st.peer = peer || null;
  st.peer?.on('call', onCall);
}

function onCall(call) {
  if (!st.on || !st.out) {
    try {
      call.close();
    } catch {}
    return;
  }
  const pid = pidDePeer(call.peer);
  if (pid) return aceptar(call, pid);
  // Aún no sabemos quién es (la lista llega a la vez): se contesta cuando llegue
  st.pend.set(call.peer, call);
  setTimeout(() => {
    if (st.pend.get(call.peer) === call) {
      st.pend.delete(call.peer);
      try {
        call.close();
      } catch {}
    }
  }, 10000);
}

function aceptar(call, pid) {
  const old = st.calls.get(pid);
  if (old) quitar(old);
  try {
    call.answer(st.out);
  } catch {
    return;
  }
  preparar(call, pid, false);
}

function llamar(pid, peerId) {
  let call = null;
  try {
    call = st.peer?.call(peerId, st.out, { metadata: { voz: 1 } });
  } catch {}
  if (!call) return fallo({ pid, peer: peerId, yo: true, falso: true });
  preparar(call, pid, true);
}

function preparar(call, pid, yo) {
  const e = { call, pid, peer: call.peer, yo, estado: 'conectando', audio: null, stream: null };
  st.calls.set(pid, e);
  e.t = setTimeout(() => e.estado !== 'ok' && fallo(e), ESPERA);
  call.on('stream', (s) => conectar(e, s));
  call.on('close', () => st.calls.get(pid) === e && cerrada(e));
  call.on('error', () => st.calls.get(pid) === e && fallo(e));
  const pc = call.peerConnection;
  if (pc) {
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed') fallo(e);
    });
    // «disconnected» puede arreglarse solo: si sigue así 6 s, se da por fallida
    pc.addEventListener('iceconnectionstatechange', () => {
      clearTimeout(e.dt);
      if (pc.iceConnectionState === 'failed') fallo(e);
      else if (pc.iceConnectionState === 'disconnected') e.dt = setTimeout(() => pc.iceConnectionState === 'disconnected' && fallo(e), 6000);
    });
  }
  emit('cambio');
}

function conectar(e, stream) {
  if (st.calls.get(e.pid) !== e || e.stream === stream) return;
  e.stream = stream;
  e.estado = 'ok';
  clearTimeout(e.t);
  st.fallos.delete(e.pid);
  const a = document.createElement('audio');
  a.autoplay = true;
  a.setAttribute('playsinline', '');
  a.srcObject = stream;
  caja().appendChild(a);
  e.audio = a;
  e.an = analizador(stream);
  if (volumenFijo() && e.an && st.ctx) {
    e.gain = st.ctx.createGain();
    e.an.src.connect(e.gain).connect(st.ctx.destination);
    a.muted = true;
  }
  aplicarVol(e.pid);
  a.play()?.catch?.(() => {});
  emit('estado', e.pid, 'conectado');
  emit('cambio');
}

// La otra parte ha colgado: si sigue en la voz con el mismo identificador, es un fallo (se vuelve a llamar)
function cerrada(e) {
  const v = voces()[e.pid];
  if (st.on && v && v.peer === e.peer) return fallo(e);
  quitar(e);
  emit('estado', e.pid, 'desconectado');
  emit('cambio');
}

function fallo(e) {
  if (e.call && st.calls.get(e.pid) !== e) return;
  if (e.call) quitar(e);
  const prev = st.fallos.get(e.pid);
  const f = prev && prev.peer === e.peer ? prev : { peer: e.peer, n: 0 };
  f.n++;
  st.fallos.set(e.pid, f);
  if (f.n >= INTENTOS) {
    if (!f.avisado) {
      f.avisado = true;
      aviso(`No hay conexión de voz con ${nombreDe(e.pid)} (puede que su red necesite un servidor TURN)`, 'err');
    }
    emit('estado', e.pid, 'fallo');
  } else {
    emit('estado', e.pid, 'desconectado');
    // Vuelve a llamar quien llama (el de identificador menor); el otro espera la llamada
    setTimeout(sincronizar, 1500 * f.n);
  }
  emit('cambio');
}

// Volver a intentarlo a mano (desde Menú › Voz)
export function reintentar(pid) {
  st.fallos.delete(pid);
  sincronizar();
}

function quitar(e) {
  if (st.calls.get(e.pid) === e) st.calls.delete(e.pid);
  clearTimeout(e.t);
  clearTimeout(e.dt);
  try {
    e.call?.close();
  } catch {}
  try {
    e.an?.src.disconnect();
    e.gain?.disconnect();
  } catch {}
  if (e.audio) {
    e.audio.pause();
    e.audio.srcObject = null;
    e.audio.remove();
  }
  if (st.habla.delete(e.pid)) emit('habla', e.pid, false);
}

// Con la lista de quién está en la voz (la manda el anfitrión): se llama a quien toca y se cuelga a quien se ha ido
function sincronizar() {
  const r = st.room;
  if (!st.on || !r) return;
  if (r.peer !== st.peer) atender(r.peer);
  const vs = r.voces || {};
  const me = r.me;
  const mio = st.peer?.id;
  for (const [pid, e] of [...st.calls]) if (!vs[pid] || vs[pid].peer !== e.peer) quitar(e);
  for (const [peerId, call] of [...st.pend]) {
    const pid = pidDePeer(peerId);
    if (pid) {
      st.pend.delete(peerId);
      aceptar(call, pid);
    }
  }
  for (const [pid, f] of [...st.fallos]) if (!vs[pid] || vs[pid].peer !== f.peer) st.fallos.delete(pid);
  // Hasta que el anfitrión no me tiene en la lista no llamo a nadie (puede que la voz esté llena)
  if (vs[me] && mio) {
    for (const [pid, v] of Object.entries(vs)) {
      if (pid === me || st.calls.has(pid)) continue;
      if ((st.fallos.get(pid)?.n || 0) >= INTENTOS) continue;
      if (debeLlamar(mio, v.peer)) llamar(pid, v.peer);
    }
  }
  emit('cambio');
}

// ---------- quién habla ----------
function medir() {
  if (!st.on) return;
  const now = performance.now();
  const me = st.room?.me;
  const det = (pid) => {
    let d = st.det.get(pid);
    if (!d) st.det.set(pid, (d = new DetectorHabla()));
    return d;
  };
  const set = (pid, on) => {
    if (on === st.habla.has(pid)) return;
    if (on) st.habla.add(pid);
    else st.habla.delete(pid);
    emit('habla', pid, on);
  };
  for (const e of st.calls.values()) if (e.an) set(e.pid, det(e.pid).paso(nivel(e.an), now));
  if (me) set(me, det(me).paso(muteado() ? 0 : nivel(st.localAn), now));
  duck([...st.habla].some((pid) => pid !== me && !silenciado(pid)));
}

// La música de ambiente baja mientras habla alguien (ui/music.js escucha este aviso)
function duck(on) {
  if (st.ducking === on) return;
  st.ducking = on;
  document.dispatchEvent(new CustomEvent('mesa:voz-habla', { detail: { on } }));
}

// Al cerrar la página, fuera (se paran las pistas)
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => st.on && salir());

// Para las pruebas en Chrome (tests/e2e/charla.py): el estado de cada llamada, sin datos de audio
export function debug() {
  return {
    on: st.on,
    nomic: st.nomic,
    mute: muteado(),
    mic: (st.mic?.getAudioTracks() || []).map((t) => ({ enabled: t.enabled, state: t.readyState })),
    calls: [...st.calls.values()].map((e) => ({
      pid: e.pid,
      estado: e.estado,
      yo: e.yo,
      tracks: (e.stream?.getAudioTracks() || []).map((t) => ({ enabled: t.enabled, state: t.readyState, muted: t.muted })),
    })),
    habla: [...st.habla],
  };
}
