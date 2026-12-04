// Lógica pura del chat de texto, del chat de voz y del enlace de Discord (sin navegador: se prueba en
// tests/charla.test.js). La usan net.js (el anfitrión filtra el chat y el límite de la voz), voz.js (quién llama a
// quién y quién está hablando), ui/music.js (bajar la música cuando alguien habla) y ui/charla.js.

// ---------- chat de texto ----------
export const CHAT_MAX = 300; // caracteres por mensaje
export const CHAT_GAP = 1000; // ms mínimos entre dos mensajes del mismo jugador
export const CHAT_KEEP = 100; // mensajes que se guardan en memoria mientras dura la sala

// Texto de un mensaje: sin caracteres de control ni de dirección (que podrían desordenar lo que se ve) y con los
// espacios seguidos juntos. Se muestra siempre como texto (textContent), nunca como HTML.
export function limpiarTexto(t) {
  return String(t ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// El anfitrión pasa cada mensaje por aquí: descarta los de más de 300 caracteres y los que llegan a menos de 1 s del
// anterior del mismo jugador. Devuelve el texto limpio o null si se descarta.
export class ChatGate {
  constructor({ max = CHAT_MAX, gap = CHAT_GAP } = {}) {
    this.max = max;
    this.gap = gap;
    this.last = new Map(); // pid -> hora del último mensaje aceptado
  }
  admitir(pid, texto, ahora = Date.now()) {
    if (typeof texto !== 'string' || texto.length > this.max) return null;
    const t = limpiarTexto(texto);
    if (!t) return null;
    const prev = this.last.get(pid);
    if (prev != null && ahora - prev < this.gap) return null;
    this.last.set(pid, ahora);
    return t;
  }
  olvidar(pid) {
    this.last.delete(pid);
  }
}

// ---------- chat de voz ----------
export const VOZ_MAX = 6; // jugadores con voz a la vez (malla: cada uno envía su audio a todos los demás)

// Entre cada pareja de jugadores llama solo el de identificador de PeerJS menor (así no hay llamadas dobles)
export const debeLlamar = (mio, suyo) => !!mio && !!suyo && mio !== suyo && String(mio) < String(suyo);
// A quiénes de la lista tengo que llamar yo
export const aLlamar = (mio, ids) => [...new Set(ids)].filter((id) => debeLlamar(mio, id));

// ¿Cabe un jugador más en la voz? (si ya está dentro, sí)
export const cabeEnVoz = (voces, pid, max = VOZ_MAX) => !!voces?.[pid] || Object.keys(voces || {}).length < max;

// Estado de voz de un jugador tal como viaja por la red (lo limpia el anfitrión y cada invitado al recibirlo)
export function limpiarVoz(v) {
  if (!v || typeof v !== 'object') return null;
  const peer = String(v.peer || '').slice(0, 80);
  if (!/^[\w-]+$/.test(peer)) return null;
  return { peer, mute: !!v.mute, nomic: !!v.nomic };
}

// Quién está hablando: el nivel de su audio pasa del umbral. Para que el aro no parpadee entre sílabas, sigue
// encendido «mantener» ms después de la última vez que pasó del umbral.
export class DetectorHabla {
  constructor({ umbral = 0.02, mantener = 300 } = {}) {
    this.umbral = umbral;
    this.mantener = mantener;
    this.on = false;
    this.hasta = 0;
  }
  paso(nivel, ahora) {
    if (nivel >= this.umbral) {
      this.on = true;
      this.hasta = ahora + this.mantener;
    } else if (this.on && ahora >= this.hasta) this.on = false;
    return this.on;
  }
}

// ---------- bajar la música cuando alguien habla ----------
export const DUCK = 0.3; // la música baja al 30 % de su volumen

// A qué fracción de su volumen tiene que ir la música ahora
export const factorMusica = ({ alguienHabla, bajar = true }) => (bajar !== false && alguienHabla ? DUCK : 1);

// Volumen que se pone de verdad en el reproductor (0-100): el elegido por el factor, y 0 mientras suena el comandante
export const volumenMusica = ({ vol, factor = 1, comandante = false }) => (comandante ? 0 : Math.max(0, Math.min(100, Math.round(vol * factor))));

// Fundido: un paso de dt ms hacia el objetivo. Baja deprisa (bajada ms para todo el recorrido) y sube despacio.
export function pasoFundido(actual, objetivo, dt, { bajada = 250, subida = 900 } = {}) {
  if (actual === objetivo) return actual;
  const baja = objetivo < actual;
  const paso = ((1 - DUCK) * Math.max(0, dt)) / (baja ? bajada : subida);
  return baja ? Math.max(objetivo, actual - paso) : Math.min(objetivo, actual + paso);
}

// ---------- servidores ICE (data/ice.json y Ajustes › Conexión avanzada) ----------
export const DEFAULT_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

// Lista de servidores de data/ice.json, limpia: solo direcciones stun:, turn: y turns:, como mucho 8
export function limpiarIce(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.iceServers) ? data.iceServers : [];
  const out = [];
  for (const s of list.slice(0, 8)) {
    const urls = (Array.isArray(s?.urls) ? s.urls : [s?.urls]).map((u) => String(u || '').trim()).filter((u) => /^(stun|turns?):[^\s]{3,200}$/i.test(u)).slice(0, 4);
    if (!urls.length) continue;
    const e = { urls };
    if (typeof s.username === 'string' && s.username) e.username = s.username.slice(0, 200);
    if (typeof s.credential === 'string' && s.credential) e.credential = s.credential.slice(0, 200);
    out.push(e);
  }
  return out;
}

// Servidores que usa la sala (datos y voz): los de data/ice.json (o los STUN de siempre) y, si hay uno en Ajustes,
// también ese TURN. El usuario y la contraseña de Ajustes (que se guardan solo en ese móvil) se ponen también a los
// TURN de data/ice.json que no los traen: así el repositorio nunca lleva credenciales.
export function iceServers(ice, s = {}) {
  const base = (ice && ice.length ? ice : DEFAULT_ICE).map((e) => ({ ...e, urls: [...e.urls] }));
  const isTurn = (e) => e.urls.some((u) => /^turns?:/i.test(u));
  for (const e of base) {
    if (isTurn(e) && !e.username && s.turnUser) e.username = s.turnUser;
    if (isTurn(e) && !e.credential && s.turnPass) e.credential = s.turnPass;
  }
  if (s.turnUrl) base.push({ urls: s.turnUrl, username: s.turnUser || undefined, credential: s.turnPass || undefined });
  return base;
}

// ---------- Discord del grupo ----------
// Solo enlaces https de Discord: invitaciones (discord.gg/xxxx, discord.com/invite/xxxx) y canales
// (discord.com/channels/servidor/canal). Se acepta sin «https://». Devuelve el enlace limpio o ''.
const DISCORD_HOSTS = ['discord.com', 'www.discord.com', 'ptb.discord.com', 'canary.discord.com', 'discordapp.com', 'www.discordapp.com'];
export function limpiarDiscord(url) {
  let s = String(url || '').trim();
  if (!s || s.length > 200) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  let u;
  try {
    u = new URL(s);
  } catch {
    return '';
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.search || u.hash) return '';
  const h = u.hostname.toLowerCase();
  const path = u.pathname.replace(/\/$/, '');
  const ok =
    h === 'discord.gg' ? /^\/[A-Za-z0-9-]{2,40}$/.test(path) : DISCORD_HOSTS.includes(h) && /^\/(invite\/[A-Za-z0-9-]{2,40}|channels\/(\d{5,25}|@me)\/\d{5,25})$/.test(path);
  return ok ? `https://${h}${path}` : '';
}
