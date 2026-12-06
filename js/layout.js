// Cómo se coloca la mesa según el tamaño de la pantalla.
//   tall:  móvil en vertical; todo en una columna (como siempre).
//   wide:  móvil en horizontal; tres columnas y un campo de batalla a la vista.
//   split: PC o tableta en horizontal; tres columnas y tu campo y el del rival a la vez.
export const SPLIT_MIN_H = 560;

export function layoutFor(w, h) {
  // Ventanas casi cuadradas o estrechas se quedan con el diseño de móvil
  if (w < 640 || w <= h * 1.05) return 'tall';
  return h >= SPLIT_MIN_H ? 'split' : 'wide';
}

// Rival que se ve arriba en «split»: el que has tocado o, si no, el siguiente en la mesa que sigue jugando
export function shownOpponent(players, me, viewPid) {
  const others = players.filter((p) => p.id !== me);
  if (!others.length) return null;
  const picked = others.find((p) => p.id === viewPid);
  if (picked) return picked.id;
  const i = players.findIndex((p) => p.id === me);
  const after = i < 0 ? others : [...players.slice(i + 1), ...players.slice(0, i)];
  return (after.find((p) => !p.out) || after[0]).id;
}

// ---------- mesa con varios jugadores ----------
// Rivales en el orden de turno, empezando por el que juega después de ti
export function opponentsInOrder(players, me) {
  const i = players.findIndex((p) => p.id === me);
  const rot = i >= 0 ? [...players.slice(i + 1), ...players.slice(0, i)] : players.filter((p) => p.id !== me);
  return rot;
}

// Equipos (Gigante de Dos Cabezas): los rivales del mismo equipo van juntos, en el sitio del primero que juega.
// Cada jugador puede traer «team»; sin él, cada uno va solo. Devuelve [{ team, ids }].
export function teamGroups(opps) {
  const out = [];
  const byTeam = new Map();
  for (const p of opps) {
    const g = p.team != null && byTeam.get(p.team);
    if (g) g.ids.push(p.id);
    else {
      const ng = { team: p.team ?? null, ids: [p.id] };
      out.push(ng);
      if (p.team != null) byTeam.set(p.team, ng);
    }
  }
  return out;
}

// Dónde se sienta cada rival en horizontal, como en una mesa de verdad y en el orden de turno (a tu izquierda el
// siguiente): con 1, enfrente; con 2, a izquierda y derecha; con 3, izquierda, enfrente y derecha; con más, se
// reparten por esos tres lados. left va de arriba abajo (el más cercano a ti, abajo); right, de arriba abajo.
export function seatPlan(ids) {
  const n = ids.length;
  if (n <= 1) return { left: [], top: [...ids], right: [] };
  if (n === 2) return { left: [ids[0]], top: [], right: [ids[1]] };
  const side = Math.round(n / 3);
  const top = n - 2 * side;
  return { left: ids.slice(0, side).reverse(), top: ids.slice(side, side + top), right: ids.slice(side + top) };
}

// Giro de cada carta en las pilas del cementerio y del exilio: «aleatorio», pero siempre el mismo para la misma
// carta (así no baila al redibujar y la animación aterriza con el mismo giro). En grados, entre -max y max.
export function cardTilt(id, max = 7) {
  let h = 2166136261;
  for (const ch of String(id)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const steps = max * 20;
  return (((h >>> 0) % (steps + 1)) / steps) * 2 * max - max;
}

// Grosor de una pila de N cartas: una capa por carta, hasta 40
export const PILE_MAX = 40;
export const pileLayers = (n) => Math.max(0, Math.min(PILE_MAX, n | 0));

// Daño de comandante: aviso a partir de 15 y a los 21 (solo se avisa)
export const cmdLevel = (n) => (n >= 21 ? 'lethal' : n >= 15 ? 'warn' : '');

// ---------- qué rival se ve enfrente (un solo rival, con pestañas) ----------
// Lo decide cada móvil con lo que ya recibe (turno y atacantes). track: { turn, atk, lastAtk } de la vez anterior.
// · Empieza el turno de un rival: ese rival.
// · Empieza tu turno: el último rival que te atacó (si nadie te ha atacado, null: se queda el que estabas viendo).
// · Un rival te declara atacantes (a ti o a tus planeswalkers): ese rival; pasa a ser el último que te atacó.
// Devuelve { track, want } (want: el rival que hay que enseñar ahora, o null si no cambia).
export function viewRule(track, v) {
  const t = { turn: track?.turn ?? null, atk: track?.atk ?? null, lastAtk: track?.lastAtk ?? null };
  const cards = v.cards || {};
  const defender = (c) => c.attTo?.p || cards[c.attTo?.c]?.ctrl;
  const atk = Object.values(cards).filter((c) => c?.z === 'battlefield' && c.att && c.ctrl !== v.me && defender(c) === v.me);
  let want = null;
  const aKey = atk.length ? `${v.turn.n}:${v.turn.active}` : null;
  if (aKey && aKey !== t.atk) {
    t.atk = aKey;
    t.lastAtk = atk[0].ctrl;
    want = atk[0].ctrl;
  }
  const tKey = `${v.turn.n}:${v.turn.active}`;
  if (tKey !== t.turn) {
    t.turn = tKey;
    want = v.turn.active !== v.me ? v.turn.active : t.lastAtk;
  }
  if (want === v.me || !v.players.some((p) => p.id === want)) want = null;
  return { track: t, want };
}
