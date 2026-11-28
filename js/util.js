// Utilidades comunes (sin dependencias del navegador salvo crypto, disponible también en Node 18+)

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function rng() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
}

export function shuffle(arr, r = rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function randomFrom(alphabet, n) {
  const b = new Uint32Array(n);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += alphabet[x % alphabet.length];
  return s;
}

export const uid = (n = 12) => randomFrom('abcdefghijkmnpqrstuvwxyz23456789', n);
// Sin caracteres ambiguos (0/O, 1/I/L) para dictarlo en voz alta
export const roomCode = () => randomFrom('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 6);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function clampInt(v, def, min, max) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
