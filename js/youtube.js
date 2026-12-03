// Lectura de enlaces de YouTube (sin DOM, para poder probarla con node --test)
export const DEFAULT_MUSIC = 'https://www.youtube.com/watch?v=B_OB2ExizMM';

// Saca el vídeo y la lista de un enlace de YouTube (watch, youtu.be, shorts, embed, music.youtube…).
// Las «mezclas» automáticas (listas RD…) no se pueden incrustar: se usa solo el vídeo, en bucle.
export function parseYouTube(url) {
  const s = String(url || '').trim();
  if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return { id: s, list: null };
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/)?.[1] || null;
  } else return null;
  let list = u.searchParams.get('list');
  if (list && (/^RD/.test(list) || !/^[\w-]{10,}$/.test(list))) list = null;
  if (id && !/^[\w-]{11}$/.test(id)) id = null;
  if (!id && !list) return null;
  return { id, list };
}

// ---------- música elegible ----------
// Solo el id de cada vídeo (sin list, start_radio ni index: son listas automáticas de YouTube).
// Títulos breves en castellano a partir del título real de cada vídeo (oEmbed de YouTube).
export const TRACKS = [
  { id: 'B_OB2ExizMM', name: 'Nu metal de los 2000' }, // la de siempre: «Korn, Limp Bizkit, System of a Down… #Nu Metal»
  { id: 'h_8jNDjVG8E', name: 'Jazz hip hop relajado' }, // «Chill & Relax Jazz Hiphop | 90s Boom Bap Instrumental Mix»
  { id: '5zEvSLrOV7U', name: 'Drum and bass atmosférico' }, // «Tunnel Vision 2003 | Atmospheric Liquid DnB / Jungle Mix»
  { id: 'svVZr3GD9O0', name: 'Jazz nocturno de JoJo' }, // «JOJO Instrumental Jazz 3時間 | 深夜のジャズラウンジ»
  { id: 'ufFxEDjDnEc', name: 'Lluvia y Death Note' }, // «Study 1 hour with Light Yagami (Rain + Death Note OST)»
  { id: 'FMxj-zHfZbw', name: 'Calma de Dark Souls' }, // «Chilling Souls - A Relaxing Mix from Souls series»
  { id: '7_-ePcoRgHs', name: 'Ambiente de One Piece' }, // «One Piece Ambient: Music mix & ambiance»
];
export const RANDOM = 'random';
export const NO_MUSIC = 'off';

// Pista al azar que no sea la anterior (si solo hay una, esa)
export function pickTrack(last, rnd = Math.random, ids = TRACKS.map((t) => t.id)) {
  const opts = ids.length > 1 ? ids.filter((id) => id !== last) : ids;
  return opts[Math.floor(rnd() * opts.length) % opts.length];
}

// Qué suena en una partida: la elegida, una al azar (sin repetir la anterior) o nada
export function trackFor(choice, last, rnd = Math.random) {
  if (choice === NO_MUSIC) return null;
  if (TRACKS.some((t) => t.id === choice)) return choice;
  return pickTrack(last, rnd);
}

// ---------- lista de música editable (Ajustes > Sonido) ----------
// Es de cada jugador (localStorage) y no se sincroniza. Empieza con la música por defecto y las otras seis pistas.
export const MAX_TRACKS = 50;
export const defaultList = () => TRACKS.map((t) => ({ id: t.id, name: t.name }));

// El id de 11 caracteres de un enlace de vídeo (watch?v=, youtu.be/, /shorts/, /embed/, music.youtube.com…).
// Las listas (list, index, start_radio) se ignoran; un enlace solo de lista no vale.
export function videoId(url) {
  const p = parseYouTube(url);
  return p?.id || null;
}

// Lista limpia: ids válidos, sin repetidos y como mucho 50
export function normList(list) {
  if (!Array.isArray(list)) return defaultList();
  const seen = new Set();
  const out = [];
  for (const t of list) {
    const id = String(t?.id || '');
    if (!/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: String(t.name || '').slice(0, 80) || `Pista ${out.length + 1}`, ...(t.bad ? { bad: String(t.bad).slice(0, 80) } : {}) });
    if (out.length >= MAX_TRACKS) break;
  }
  return out;
}

// Añade un enlace. Devuelve { list, id } o { error: 'invalid' | 'dup' | 'full' }
export function addTrack(list, url, name = '') {
  const id = videoId(url);
  if (!id) return { error: 'invalid' };
  if (list.some((t) => t.id === id)) return { error: 'dup', id };
  if (list.length >= MAX_TRACKS) return { error: 'full' };
  return { id, list: [...list, { id, name: name || `Pista ${list.length + 1}` }] };
}

// Pista al azar de la lista, sin repetir la anterior y evitando las que no se pueden reproducir (si quedan otras).
// Con la lista vacía, ninguna (no suena música).
export function pickFromList(list, last, rnd = Math.random) {
  const ok = list.filter((t) => !t.bad);
  const pool = ok.length ? ok : list;
  if (!pool.length) return null;
  return pickTrack(last, rnd, pool.map((t) => t.id));
}
