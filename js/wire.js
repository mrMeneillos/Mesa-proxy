// Troceado de mensajes para el canal de datos.
// PeerJS, con serialización JSON, descarta cualquier mensaje de 16.300 bytes o más y da un error.
// Los mensajes grandes (la biblioteca entera al buscar, muchas cartas de un mazo, una partida
// larga) se envían en trozos y se recomponen al llegar. El canal es fiable y ordenado, así que
// los trozos llegan en orden y sin otros mensajes en medio.

// Caracteres por trozo. Cada carácter ocupa como mucho 3 bytes en el mensaje final,
// así que un trozo no pasa de 15.000 bytes y queda margen para el resto del mensaje.
export const PIECE = 5000;
const MAX_PIECES = 400; // unos 2 millones de caracteres como máximo por mensaje

// Devuelve la lista de mensajes que hay que enviar: el mismo mensaje si es pequeño, o sus trozos
export function pack(m) {
  const s = JSON.stringify(m);
  if (s.length <= PIECE) return [m];
  const parts = [];
  for (let i = 0; i < s.length; ) {
    let end = Math.min(i + PIECE, s.length);
    const c = s.charCodeAt(end - 1);
    if (end < s.length && c >= 0xd800 && c <= 0xdbff) end--; // no partir un emoji por la mitad
    parts.push(s.slice(i, end));
    i = end;
  }
  if (parts.length > MAX_PIECES) throw new Error('Mensaje demasiado grande');
  const id = Math.random().toString(36).slice(2, 10);
  return parts.map((d, i) => ({ t: 'part', id, i, n: parts.length, d }));
}

// Recompone los trozos de una conexión. push() devuelve el mensaje completo cuando lo tiene,
// el propio mensaje si no venía troceado, o null mientras faltan trozos (o si llegan mal).
export class Joiner {
  constructor() {
    this.cur = null;
  }
  push(m) {
    if (!m || typeof m !== 'object' || m.t !== 'part') return m;
    const { id, i, n, d } = m;
    const valid = typeof id === 'string' && typeof d === 'string' && d.length <= PIECE && Number.isInteger(n) && n > 1 && n <= MAX_PIECES;
    if (!valid) return (this.cur = null);
    if (i === 0) this.cur = { id, n, parts: [] };
    const cur = this.cur;
    if (!cur || cur.id !== id || cur.n !== n || cur.parts.length !== i) return (this.cur = null);
    cur.parts.push(d);
    if (cur.parts.length < n) return null;
    this.cur = null;
    try {
      return JSON.parse(cur.parts.join(''));
    } catch {
      return null;
    }
  }
}
