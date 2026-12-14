// Estadísticas de la partida (al estilo de Playgroup): las apunta el motor en el anfitrión y van en la vista de
// todos. Solo son números y nombres de jugadores: nunca qué cartas tiene nadie en la mano o la biblioteca.
//
// st.stats = {
//   t0, t1: inicio y fin (ms) · cur: { n, pid, t } turno en curso · turns: [{ n, pid, ms }] turnos acabados
//   life: [{ n, l: { pid: vidas } }] vidas al empezar cada turno (y al final)
//   p: { pid: { dmg, cmd, creat, taken, self, gained, lost, kills, spells, lands, drawn, tokens, deaths, to: { pid: daño } } }
//   (cada p lleva también heal: { pid: vidas que le ha dado a ese jugador } y healed: total, de los cambios a mano)
//   elim: { pid: { n, by, how, order } } · last: { pid: quién le hizo daño por última vez }
// }

const now = () => Date.now();
const blank = () => ({ dmg: 0, cmd: 0, creat: 0, taken: 0, self: 0, gained: 0, lost: 0, kills: 0, spells: 0, lands: 0, drawn: 0, tokens: 0, deaths: 0, to: {} });

export function initStats(st) {
  const t = now();
  st.stats = {
    t0: t,
    t1: null,
    cur: { n: st.turn.n, pid: st.turn.active, t },
    turns: [],
    life: [{ n: st.turn.n, l: lives(st) }],
    p: Object.fromEntries(st.players.map((p) => [p.id, blank()])),
    elim: {},
    last: {},
  };
}

const lives = (st) => Object.fromEntries(st.players.map((p) => [p.id, p.life]));
const P = (st, pid) => (st.stats && pid ? (st.stats.p[pid] ||= blank()) : null);

// Fin de un turno y principio del siguiente (n y pid son los del nuevo)
export function statTurn(st, n, pid) {
  const T = st.stats;
  if (!T || T.t1) return;
  const t = now();
  if (T.cur) T.turns.push({ n: T.cur.n, pid: T.cur.pid, ms: t - T.cur.t });
  T.cur = { n, pid, t };
  T.life.push({ n, l: lives(st) });
}

// Daño de una fuente controlada por `from`. to: { p: jugador } o { c: carta }
export function statDamage(st, from, to, n, { cmd = false } = {}) {
  if (!st.stats || !(n > 0)) return;
  if (to.c) {
    const s = P(st, from);
    if (s) s.creat += n;
    return;
  }
  const tp = to.p;
  P(st, tp.id).taken += n;
  if (!from) return;
  const s = P(st, from);
  if (from === tp.id) {
    s.self += n;
    return;
  }
  s.dmg += n;
  if (cmd) s.cmd += n;
  s.to[tp.id] = (s.to[tp.id] || 0) + n;
  st.stats.last[tp.id] = from;
}

// Cambios de vida de cada acción (cualquier causa: daño, vínculo vital, pagar vidas, a mano...)
export const lifeSnap = (st) => lives(st);
export function statLife(st, before) {
  if (!st.stats || !before) return;
  for (const p of st.players) {
    const d = p.life - (before[p.id] ?? p.life);
    if (d > 0) P(st, p.id).gained += d;
    else if (d < 0) P(st, p.id).lost -= d;
  }
}

// Vidas que `from` le da a otro jugador (cambio de vida a mano diciendo quién le cura)
export function statHeal(st, from, toPid, n) {
  if (!st.stats || !(n > 0) || !from || from === toPid) return;
  const s = P(st, from);
  s.healed = (s.healed || 0) + n;
  s.heal ||= {};
  s.heal[toPid] = (s.heal[toPid] || 0) + n;
}

export function statCount(st, pid, key, n = 1) {
  const s = P(st, pid);
  if (s && n > 0) s[key] = (s[key] || 0) + n;
}

// Un jugador sale de la partida. how: vidas, veneno, comandante, biblioteca o abandona; by: quién lo eliminó
export function statOut(st, pid, how, by) {
  const T = st.stats;
  if (!T || T.elim[pid]) return;
  const order = Object.keys(T.elim).length + 1;
  T.elim[pid] = { n: st.turn.n, by: by && by !== pid ? by : null, how, order };
  if (by && by !== pid) P(st, by).kills++;
}

export function statEnd(st) {
  const T = st.stats;
  if (!T || T.t1) return;
  const t = now();
  T.t1 = t;
  if (T.cur) T.turns.push({ n: T.cur.n, pid: T.cur.pid, ms: t - T.cur.t, last: true });
  T.cur = null;
  T.life.push({ n: st.turn.n, l: lives(st), end: true });
}

// El anfitrión devuelve a la partida a quien había perdido: se borra su eliminación y, si se había acabado,
// la partida sigue contando (tiempo, turnos, vidas)
export function statRevive(st, pid) {
  const T = st.stats;
  if (!T) return;
  const e = T.elim[pid];
  if (e) {
    if (e.by && T.p[e.by]) T.p[e.by].kills = Math.max(0, T.p[e.by].kills - 1);
    delete T.elim[pid];
  }
  if (T.t1) {
    const last = T.turns[T.turns.length - 1];
    if (last?.last) T.turns.pop();
    if (T.life[T.life.length - 1]?.end) T.life.pop();
    T.cur = { n: st.turn.n, pid: st.turn.active, t: last?.last ? T.t1 - last.ms : now() };
    T.t1 = null;
  }
}

// ---------- resumen (lo usa la pantalla) ----------

const fmt = (ms) => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : m ? `${m}:${ss} min` : `${s} s`;
};
export const fmtTime = fmt;

// Una fila por jugador con lo calculado, y la partida en general
export function summary(v) {
  const T = v.stats;
  if (!T) return null;
  const end = T.t1 || now();
  const turns = [...T.turns, ...(T.cur ? [{ n: T.cur.n, pid: T.cur.pid, ms: end - T.cur.t, live: true }] : [])];
  const rows = v.players.map((p) => {
    const s = T.p[p.id] || blank();
    const mine = turns.filter((t) => t.pid === p.id);
    const ms = mine.reduce((a, t) => a + t.ms, 0);
    const foe = Object.entries(s.to).sort((a, b) => b[1] - a[1])[0];
    const nem = v.players.filter((o) => o.id !== p.id).map((o) => [o.id, T.p[o.id]?.to?.[p.id] || 0]).sort((a, b) => b[1] - a[1])[0];
    return {
      id: p.id,
      name: p.name,
      life: p.life,
      poison: p.poison || 0,
      mull: p.mull || 0,
      win: v.over?.winner === p.id,
      out: T.elim[p.id] || null,
      ...s,
      turns: mine.length,
      ms,
      avg: mine.length ? ms / mine.length : 0,
      longest: mine.reduce((a, t) => Math.max(a, t.ms), 0),
      foe: foe && foe[1] > 0 ? { id: foe[0], n: foe[1] } : null,
      nemesis: nem && nem[1] > 0 ? { id: nem[0], n: nem[1] } : null,
    };
  });
  // Puesto: el ganador, luego los que siguen vivos y después los eliminados del último al primero
  const place = (r) => (r.win ? 0 : r.out ? 1000 - r.out.order : 1);
  rows.sort((a, b) => place(a) - place(b));
  return { rows, ms: end - T.t0, rounds: Math.max(...turns.map((t) => t.n), 1), turns: turns.length, life: T.life, first: v.turn?.first, over: !!T.t1 };
}
