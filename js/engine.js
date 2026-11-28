// Motor de la mesa. Lo ejecuta SOLO el móvil anfitrión: es la fuente de verdad de la partida.
// No aplica las reglas de Magic (eso es la fase 5); gestiona zonas, turnos, pila y prioridad,
// y oculta la información secreta (manos y bibliotecas) a cada jugador.

import { shuffle as shuf, clampInt } from './util.js';
import { typeOf, nameOf, isPermanentType, hasKw, loyaltyOf, isLand } from './cardinfo.js';

export const PHASES = [
  { k: 'untap', n: 'Enderezar', s: 'enderezar' },
  { k: 'upkeep', n: 'Mantenimiento', s: 'mantenimiento' },
  { k: 'draw', n: 'Robar', s: 'robar' },
  { k: 'main1', n: 'Principal 1', s: 'principal 1' },
  { k: 'combat', n: 'Inicio de combate', s: 'combate' },
  { k: 'attack', n: 'Declarar atacantes', s: 'atacantes' },
  { k: 'block', n: 'Declarar bloqueadores', s: 'bloqueos' },
  { k: 'damage', n: 'Daño de combate', s: 'daño' },
  { k: 'endcombat', n: 'Fin de combate', s: 'fin de combate' },
  { k: 'main2', n: 'Principal 2', s: 'principal 2' },
  { k: 'end', n: 'Paso final', s: 'paso final' },
  { k: 'cleanup', n: 'Limpieza', s: 'limpieza' },
];
export const phaseIndex = (k) => PHASES.findIndex((p) => p.k === k);

export const ZONE_NAMES = {
  library: 'biblioteca',
  hand: 'mano',
  battlefield: 'campo de batalla',
  graveyard: 'cementerio',
  exile: 'exilio',
  command: 'zona de mando',
  stack: 'pila',
};
const HIDDEN = new Set(['library', 'hand']);
const MOVABLE = new Set(['library', 'hand', 'battlefield', 'graveyard', 'exile', 'command']);

// ---------- creación ----------

export function createGame({ settings, seats, getDef, rng }) {
  const st = {
    v: 1,
    settings: { life: 20, autoDraw: true, smooth: true, ...settings },
    players: [],
    cards: {},
    zones: {},
    stack: [],
    turn: null,
    log: [],
    nid: 1,
    reveal: null,
    over: null,
  };
  const missing = [];
  for (const s of seats) {
    st.players.push({
      id: s.id,
      name: s.name,
      life: st.settings.life,
      poison: 0,
      energy: 0,
      exp: 0,
      cmdDmg: {},
      cmdTax: {},
      mull: 0,
      kept: false,
      out: false,
      lands: 0,
    });
    const z = (st.zones[s.id] = { library: [], hand: [], battlefield: [], graveyard: [], exile: [], command: [] });
    let miss = 0; // cartas sin datos (no han llegado por la red o no están en la caché)
    for (const id of s.deck.commanders || []) {
      if (!getDef(id)) {
        miss++;
        continue;
      }
      const c = mk(st, id, s.id, 'command');
      c.cmd = true;
      z.command.push(c.iid);
    }
    for (const { id, n } of s.deck.main || []) {
      if (!getDef(id)) {
        miss += n;
        continue;
      }
      for (let i = 0; i < n; i++) z.library.push(mk(st, id, s.id, 'library').iid);
    }
    if (miss) missing.push(`${s.name} (${miss})`);
    shuffleForHand(st, s.id, getDef, rng);
  }
  const first = st.players[Math.floor(rng() * st.players.length)].id;
  st.turn = { n: 1, active: first, first, phase: 1, prio: null, passed: [] };
  for (const p of st.players) drawN(st, p.id, 7);
  log(st, `Empieza la partida. Empieza ${pname(st, first)}.`, { k: 'turn' });
  if (missing.length) log(st, `Faltan los datos de algunas cartas y no se han añadido a la biblioteca: ${missing.join(', ')}.`, { k: 'warn' });
  if (st.settings.smooth) log(st, `Mano suavizada activada (como en MTG Arena): la mano inicial y cada mulligan se eligen entre ${SMOOTH_TRIES} barajados.`);
  log(st, 'Cada jugador roba 7 cartas. Haz mulligan o quédate la mano.');
  return st;
}

// Mano suavizada, como en las partidas al mejor de uno de MTG Arena: se baraja varias veces
// y se queda el orden cuyas 7 primeras cartas tienen la proporción de tierras más parecida
// a la del mazo. Así casi no salen manos sin tierras o solo con tierras.
// Solo se ejecuta en el anfitrión y no cambia qué cartas hay en la biblioteca, solo su orden.
export const SMOOTH_TRIES = 3;
function shuffleForHand(st, pid, getDef, rng) {
  const lib = st.zones[pid].library;
  shuf(lib, rng);
  if (!st.settings.smooth || lib.length <= 7) return;
  const land = (iid) => isLand(getDef(st.cards[iid].def));
  const want = (7 * lib.filter(land).length) / lib.length; // tierras esperadas en 7 cartas
  const off = () => Math.abs(lib.slice(0, 7).filter(land).length - want);
  let best = [...lib];
  let bestOff = off();
  for (let t = 1; t < SMOOTH_TRIES && bestOff >= 0.5; t++) {
    shuf(lib, rng);
    const o = off();
    if (o < bestOff) [best, bestOff] = [[...lib], o];
  }
  lib.splice(0, lib.length, ...best);
}

function mk(st, def, owner, z) {
  const c = { iid: 'c' + st.nid++, def, owner, ctrl: owner, z, zp: owner, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '' };
  st.cards[c.iid] = c;
  return c;
}

// ---------- utilidades de estado ----------

const player = (st, id) => st.players.find((p) => p.id === id);
const pname = (st, id) => player(st, id)?.name || '¿?';

export function log(st, m, extra = {}) {
  const last = st.log[st.log.length - 1];
  // Agrupa cambios seguidos de vida del mismo tipo (p. ej. pulsar -1 cinco veces)
  if (extra.merge && last && last.merge === extra.merge && Date.now() - last.t < 6000) {
    last.sum += extra.d;
    last.m = extra.fmt(last.sum);
    last.t = Date.now();
    last.i = st.nid++;
    return;
  }
  const e = { i: st.nid++, t: Date.now(), m, k: extra.k || '', by: extra.by || null };
  if (extra.merge) {
    e.merge = extra.merge;
    e.sum = extra.d;
    e.m = extra.fmt(extra.d);
  }
  st.log.push(e);
  if (st.log.length > 300) st.log.splice(0, st.log.length - 300);
}

function nameFor(st, c, ctx) {
  return nameOf(ctx.getDef(c.def), c.face);
}

function zoneArr(st, c) {
  if (c.z === 'stack') return null;
  return st.zones[c.zp]?.[c.z] || null;
}

function detach(st, c) {
  const arr = zoneArr(st, c);
  if (arr) {
    const i = arr.indexOf(c.iid);
    if (i >= 0) arr.splice(i, 1);
  }
  if (c.z === 'stack') st.stack = st.stack.filter((it) => it.iid !== c.iid);
}

function resetPerm(c) {
  c.tapped = false;
  c.ctr = {};
  c.att = false;
  c.blk = false;
  c.attT = false;
  c.sick = false;
  c.face = 0;
  c.down = false;
  c.note = '';
}

// Mueve una carta a una zona. Devuelve la carta o null si era una ficha y deja de existir.
function moveTo(st, c, to, ctx, { pos = 'top', ctrl, down = false } = {}) {
  const from = c.z;
  detach(st, c);
  if (from === 'battlefield' && to !== 'battlefield') resetPerm(c);
  if (from === 'stack' && to !== 'battlefield') c.down = false;
  if (c.tok && to !== 'battlefield' && to !== 'stack') {
    delete st.cards[c.iid];
    return null;
  }
  let zp = c.owner;
  if (to === 'battlefield') {
    if (from !== 'battlefield') {
      c.ctrl = ctrl || c.ctrl || c.owner;
      c.sick = true;
      c.down = !!down;
      const loy = c.down ? null : loyaltyOf(ctx.getDef(c.def), c.face);
      if (loy != null) c.ctr = { loyalty: loy };
    } else if (ctrl) c.ctrl = ctrl;
    zp = c.ctrl;
  } else if (to !== 'stack') {
    c.ctrl = c.owner;
    if (to === 'exile') c.down = !!down;
  }
  c.z = to;
  c.zp = zp;
  if (to === 'stack') return c;
  const arr = st.zones[zp][to];
  if (to === 'library' && pos !== 'bottom') arr.unshift(c.iid);
  else arr.push(c.iid);
  return c;
}

function drawN(st, pid, n) {
  const z = st.zones[pid];
  let k = 0;
  for (; k < n && z.library.length; k++) {
    const iid = z.library.shift();
    const c = st.cards[iid];
    c.z = 'hand';
    c.zp = pid;
    z.hand.push(iid);
  }
  return k;
}

const alive = (st) => st.players.filter((p) => !p.out);

function nextAlive(st, pid) {
  const ps = st.players;
  const i = ps.findIndex((p) => p.id === pid);
  for (let k = 1; k <= ps.length; k++) {
    const p = ps[(i + k) % ps.length];
    if (!p.out) return p.id;
  }
  return pid;
}

function clearCombat(st) {
  for (const c of Object.values(st.cards)) {
    c.att = false;
    c.blk = false;
    c.attT = false;
  }
}

// ---------- prioridad y pila ----------

const isConnected = (ctx, pid) => !ctx.connected || ctx.connected(pid);

// Da la prioridad al siguiente jugador que no haya pasado. Si todos han pasado, se resuelve la carta de arriba.
function giveNext(st, fromPid, ctx) {
  let cur = fromPid;
  for (let k = 0; k < st.players.length; k++) {
    cur = nextAlive(st, cur);
    if (st.turn.passed.includes(cur)) continue;
    if (!isConnected(ctx, cur)) {
      st.turn.passed.push(cur);
      continue;
    }
    st.turn.prio = cur;
    return;
  }
  resolveTop(st, ctx);
}

function givePrioTo(st, pid, ctx) {
  st.turn.passed = [];
  const p = player(st, pid);
  if (p && !p.out && isConnected(ctx, pid)) st.turn.prio = pid;
  else {
    st.turn.passed.push(pid);
    giveNext(st, pid, ctx);
  }
}

// Tras añadir algo a la pila, quien lo lanzó pasa automáticamente y la prioridad va al siguiente
function afterStackAdd(st, pid, ctx) {
  st.turn.passed = [pid];
  giveNext(st, pid, ctx);
}

function resolveTop(st, ctx) {
  const it = st.stack.pop();
  if (!it) return;
  if (it.kind === 'spell') {
    const c = st.cards[it.iid];
    if (c) {
      const nm = nameFor(st, c, ctx);
      const d = ctx.getDef(c.def);
      if (isPermanentType(typeOf(d, c.face))) {
        c.z = 'stackgone';
        moveTo(st, c, 'battlefield', ctx, { ctrl: it.ctrl });
        log(st, `Se resuelve ${nm}: entra en el campo de batalla.`, { k: 'stack' });
      } else if (it.copy || c.tok) {
        delete st.cards[c.iid];
        log(st, `Se resuelve la copia de ${nm}.`, { k: 'stack' });
      } else {
        c.z = 'stackgone';
        moveTo(st, c, 'graveyard', ctx);
        log(st, `Se resuelve ${nm}.`, { k: 'stack' });
      }
    }
  } else {
    log(st, `Se resuelve la habilidad de ${it.srcName || '—'}: ${short(it.text)}`, { k: 'stack' });
  }
  if (st.stack.length) givePrioTo(st, st.turn.active, ctx);
  else {
    st.turn.prio = null;
    st.turn.passed = [];
  }
}

const short = (t) => (t.length > 90 ? t.slice(0, 87) + '…' : t);

// ---------- turnos ----------

function newTurn(st, ctx) {
  clearCombat(st);
  const next = nextAlive(st, st.turn.active);
  st.turn.n++;
  st.turn.active = next;
  st.turn.prio = null;
  st.turn.passed = [];
  for (const p of st.players) p.lands = 0;
  for (const iid of st.zones[next].battlefield) {
    const c = st.cards[iid];
    c.tapped = false;
    c.sick = false;
  }
  st.turn.phase = 1; // el paso de enderezar se hace automáticamente
  log(st, `Turno ${st.turn.n}: ${pname(st, next)}. Endereza sus permanentes.`, { k: 'turn', by: next });
}

function advance(st, ctx) {
  if (st.turn.phase >= PHASES.length - 1) return newTurn(st, ctx);
  st.turn.phase++;
  const k = PHASES[st.turn.phase].k;
  const act = st.turn.active;
  if (k === 'draw' && st.settings.autoDraw !== false) {
    const skip = st.turn.n === 1 && act === st.turn.first && alive(st).length === 2;
    if (skip) log(st, `${pname(st, act)} no roba en su primer turno (partida a dos).`);
    else {
      const got = drawN(st, act, 1);
      log(st, got ? `${pname(st, act)} roba por el turno.` : `${pname(st, act)} no puede robar: su biblioteca está vacía.`, { k: got ? '' : 'warn' });
    }
  }
  if (k === 'endcombat') clearCombat(st);
}

// ---------- visibilidad ----------

// Lo que ve cada jugador: oculta manos y bibliotecas ajenas, y cartas boca abajo de otros
export function viewFor(st, pid) {
  const cards = {};
  const add = (iid, hide) => {
    const c = st.cards[iid];
    if (!c) return;
    cards[iid] = hide ? { ...c, def: null } : c;
  };
  const zones = {};
  for (const p of st.players) {
    const z = st.zones[p.id];
    const me = p.id === pid;
    zones[p.id] = {
      lib: z.library.length,
      handN: z.hand.length,
      hand: me ? [...z.hand] : null,
      battlefield: [...z.battlefield],
      graveyard: [...z.graveyard],
      exile: [...z.exile],
      command: [...z.command],
    };
    if (me) z.hand.forEach((i) => add(i));
    for (const zn of ['battlefield', 'graveyard', 'exile', 'command'])
      for (const i of z[zn]) {
        const c = st.cards[i];
        add(i, c.down && c.owner !== pid && c.ctrl !== pid);
      }
  }
  for (const it of st.stack) if (it.iid) add(it.iid);
  return {
    v: st.v,
    me: pid,
    settings: st.settings,
    players: st.players,
    zones,
    cards,
    stack: st.stack,
    turn: st.turn,
    log: st.log.slice(-120),
    reveal: st.reveal,
    over: st.over,
  };
}

export function defIdsInView(view) {
  const s = new Set();
  for (const c of Object.values(view.cards)) if (c.def) s.add(c.def);
  if (view.reveal) for (const r of view.reveal.list) s.add(r.def);
  return s;
}

// ---------- acciones ----------

const err = (m) => ({ err: m });

function cardFor(st, P, iid, { mineHidden = true } = {}) {
  const c = st.cards[iid];
  if (!c) return [null, 'Esa carta ya no está'];
  if (mineHidden && HIDDEN.has(c.z) && c.zp !== P.id) return [null, 'No puedes tocar cartas ocultas de otro jugador'];
  return [c, null];
}

function describeMove(st, P, c, nm, from, to, pos) {
  const hidden = HIDDEN.has(from) && HIDDEN.has(to);
  const what = hidden || (to === 'battlefield' && c.down) || (to === 'exile' && c.down) ? 'una carta' : nm;
  let dest = ZONE_NAMES[to];
  if (to === 'library') dest = pos === 'bottom' ? 'el fondo de la biblioteca' : 'la parte de arriba de la biblioteca';
  else dest = `${to === 'exile' ? 'el' : to === 'command' ? 'la' : to === 'hand' ? 'la' : 'el'} ${dest}`;
  const owner = c.owner !== P.id ? ` (de ${pname(st, c.owner)})` : '';
  return `${P.name} mueve ${what}${owner} de ${ZONE_NAMES[from] || from} a ${dest}.`;
}

const ACTIONS = {
  chat(st, P, a) {
    const t = String(a.text || '').slice(0, 200).trim();
    if (!t) return err('Mensaje vacío');
    log(st, `${P.name}: ${t}`, { k: 'chat', by: P.id });
  },

  draw(st, P, a) {
    const n = clampInt(a.n, 1, 1, 60);
    const k = drawN(st, P.id, n);
    log(st, `${P.name} roba ${k === 1 ? '1 carta' : k + ' cartas'}.`, { by: P.id });
    if (k < n) log(st, `${P.name} intentó robar con la biblioteca vacía.`, { k: 'warn', by: P.id });
  },

  shuffle(st, P, a, ctx) {
    shuf(st.zones[P.id].library, ctx.rng);
    log(st, `${P.name} baraja su biblioteca.`, { by: P.id });
  },

  mill(st, P, a, ctx) {
    const n = clampInt(a.n, 1, 1, 60);
    const z = st.zones[P.id];
    const names = [];
    for (let k = 0; k < n && z.library.length; k++) {
      const c = st.cards[z.library[0]];
      moveTo(st, c, 'graveyard', ctx);
      names.push(nameFor(st, c, ctx));
    }
    log(st, `${P.name} muele ${names.length}: ${names.join(', ') || 'nada'}.`, { by: P.id });
  },

  mulligan(st, P, a, ctx) {
    if (P.kept) return err('Ya te has quedado la mano');
    const z = st.zones[P.id];
    for (const iid of [...z.hand]) moveTo(st, st.cards[iid], 'library', ctx);
    shuffleForHand(st, P.id, ctx.getDef, ctx.rng);
    drawN(st, P.id, 7);
    P.mull++;
    log(st, `${P.name} hace mulligan (${P.mull}).`, { by: P.id });
  },

  keep(st, P, a, ctx) {
    if (P.kept) return err('Ya te has quedado la mano');
    // Regla 103.5c: en partidas multijugador (y siempre en Brawl) el primer mulligan es gratis
    const free = st.settings.freeMull === 'always' || st.players.length > 2 ? 1 : 0;
    const need = Math.max(0, P.mull - free);
    const bottom = Array.isArray(a.bottom) ? [...new Set(a.bottom)] : [];
    if (bottom.length !== need) return err(`Tienes que poner ${need} carta(s) en el fondo de la biblioteca`);
    const z = st.zones[P.id];
    if (!bottom.every((i) => z.hand.includes(i))) return err('Esas cartas no están en tu mano');
    for (const iid of bottom) moveTo(st, st.cards[iid], 'library', ctx, { pos: 'bottom' });
    P.kept = true;
    log(st, `${P.name} se queda con ${z.hand.length} cartas.`, { by: P.id });
  },

  move(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (!MOVABLE.has(a.to)) return err('Zona no válida');
    if (c.z === 'stack') return ACTIONS.stackRemove(st, P, { sid: st.stack.find((s) => s.iid === c.iid)?.sid, to: a.to }, ctx);
    const from = c.z;
    const nm = nameFor(st, c, ctx);
    const ctrl = a.to === 'battlefield' && from !== 'battlefield' ? P.id : undefined;
    const r = moveTo(st, c, a.to, ctx, { pos: a.pos, ctrl, down: !!a.down });
    log(st, describeMove(st, P, c, nm, from, a.to, a.pos) + (r ? '' : ' La ficha deja de existir.'), { by: P.id });
    if (a.to === 'library' && a.shuffle) shuf(st.zones[c.owner].library, ctx.rng);
  },

  // Jugar una tierra desde la mano
  play(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'hand' || c.zp !== P.id) return err('La tierra tiene que estar en tu mano');
    moveTo(st, c, 'battlefield', ctx, { ctrl: P.id });
    c.sick = false;
    P.lands++;
    log(st, `${P.name} juega ${nameFor(st, c, ctx)}.`, { by: P.id });
  },

  cast(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (!['hand', 'command', 'graveyard', 'exile', 'library'].includes(c.z)) return err('No se puede lanzar desde ahí');
    const d = ctx.getDef(c.def);
    const t = typeOf(d, c.face);
    if (isLand(d, c.face) && !/\b(Creature|Artifact|Enchantment|Instant|Sorcery|Planeswalker|Battle)\b/.test(t))
      return err('Las tierras no se lanzan: usa «Jugar tierra»');
    const from = c.z;
    const owner = player(st, c.owner);
    moveTo(st, c, 'stack', ctx);
    c.ctrl = P.id;
    const it = { sid: 's' + st.nid++, kind: 'spell', iid: c.iid, ctrl: P.id, from };
    st.stack.push(it);
    let extra = '';
    if (from === 'command' && c.cmd && owner) {
      owner.cmdTax[c.iid] = (owner.cmdTax[c.iid] || 0) + 1;
      const tax = (owner.cmdTax[c.iid] - 1) * 2;
      extra = tax ? ` desde la zona de mando (impuesto de comandante: +${tax})` : ' desde la zona de mando';
    } else if (from !== 'hand') extra = ` desde ${from === 'library' ? 'la biblioteca' : 'el ' + ZONE_NAMES[from]}`;
    log(st, `${P.name} lanza ${nameFor(st, c, ctx)}${extra}.`, { k: 'stack', by: P.id });
    afterStackAdd(st, P.id, ctx);
  },

  ability(st, P, a, ctx) {
    const text = String(a.text || '').trim().slice(0, 400);
    if (!text) return err('Escribe qué hace la habilidad');
    let srcName = '';
    if (a.iid) {
      const [c, e] = cardFor(st, P, a.iid);
      if (!c) return err(e);
      srcName = c.down && c.ctrl !== P.id ? 'una carta boca abajo' : nameFor(st, c, ctx);
    }
    const kind = a.trigger ? 'trigger' : 'ability';
    st.stack.push({ sid: 's' + st.nid++, kind, src: a.iid || null, srcName: srcName || 'efecto', ctrl: P.id, text });
    log(st, `${P.name} pone en la pila ${kind === 'trigger' ? 'un disparo' : 'una habilidad'} de ${srcName || 'un efecto'}: ${short(text)}`, { k: 'stack', by: P.id });
    afterStackAdd(st, P.id, ctx);
  },

  pass(st, P, a, ctx) {
    if (!st.stack.length) return err('La pila está vacía');
    if (st.turn.prio !== P.id) return err('No tienes la prioridad');
    if (!st.turn.passed.includes(P.id)) st.turn.passed.push(P.id);
    log(st, `${P.name} pasa la prioridad.`, { k: 'prio', by: P.id });
    giveNext(st, P.id, ctx);
  },

  // Resolver ya (por ejemplo, si quien tiene la prioridad se ha desconectado)
  resolve(st, P, a, ctx) {
    if (!st.stack.length) return err('La pila está vacía');
    if (!ctx.isHost(P.id) && isConnected(ctx, st.turn.prio)) return err('Solo el anfitrión puede forzar la resolución');
    log(st, `${P.name} fuerza la resolución.`, { k: 'stack', by: P.id });
    resolveTop(st, ctx);
  },

  // Retirar de la pila (contrarrestado, devuelto a la mano...)
  stackRemove(st, P, a, ctx) {
    const it = st.stack.find((s) => s.sid === a.sid);
    if (!it) return err('Ya no está en la pila');
    const to = MOVABLE.has(a.to) ? a.to : 'graveyard';
    if (it.kind === 'spell') {
      const c = st.cards[it.iid];
      st.stack = st.stack.filter((s) => s !== it);
      if (c) {
        const nm = nameFor(st, c, ctx);
        c.z = 'stackgone';
        const r = it.copy || c.tok ? (delete st.cards[c.iid], null) : moveTo(st, c, to, ctx);
        log(st, `${P.name} retira ${nm} de la pila${r ? ` (va a${to === 'hand' ? ' la mano' : to === 'library' ? ' la biblioteca' : 'l ' + ZONE_NAMES[to]})` : ''}.`, { k: 'stack', by: P.id });
      }
    } else {
      st.stack = st.stack.filter((s) => s !== it);
      log(st, `${P.name} retira de la pila la habilidad de ${it.srcName}.`, { k: 'stack', by: P.id });
    }
    if (st.stack.length) givePrioTo(st, st.turn.active, ctx);
  },

  next(st, P, a, ctx) {
    const e = canDriveTurn(st, P, ctx);
    if (e) return err(e);
    advance(st, ctx);
  },

  // Saltar a una fase posterior del mismo turno
  phase(st, P, a, ctx) {
    const e = canDriveTurn(st, P, ctx);
    if (e) return err(e);
    const target = clampInt(a.to, -1, 0, PHASES.length - 1);
    if (target <= st.turn.phase) return err('Solo puedes avanzar a una fase posterior');
    const n = st.turn.n;
    while (st.turn.phase < target && st.turn.n === n) advance(st, ctx);
  },

  endTurn(st, P, a, ctx) {
    const e = canDriveTurn(st, P, ctx);
    if (e) return err(e);
    const n = st.turn.n;
    while (st.turn.n === n) advance(st, ctx);
  },

  untapAll(st, P) {
    for (const iid of st.zones[P.id].battlefield) st.cards[iid].tapped = false;
    log(st, `${P.name} endereza todos sus permanentes.`, { by: P.id });
  },

  tap(st, P, a, ctx) {
    const ids = Array.isArray(a.iids) ? a.iids.slice(0, 100) : [a.iid];
    const cs = ids.map((i) => st.cards[i]).filter((c) => c && c.z === 'battlefield');
    if (!cs.length) return err('Solo se pueden girar permanentes');
    const val = typeof a.tapped === 'boolean' ? a.tapped : !cs[0].tapped;
    for (const c of cs) c.tapped = val;
    const foreign = cs.filter((c) => c.ctrl !== P.id);
    if (foreign.length) log(st, `${P.name} ${val ? 'gira' : 'endereza'} ${foreign.map((c) => nameFor(st, c, ctx)).join(', ')}.`, { by: P.id });
  },

  attack(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield' || c.ctrl !== P.id) return err('Solo puedes atacar con tus criaturas');
    c.att = !c.att;
    const vig = hasKw(ctx.getDef(c.def), 'Vigilance');
    if (c.att && !vig && !c.tapped) {
      c.tapped = true;
      c.attT = true;
    } else if (!c.att && c.attT) {
      c.tapped = false;
      c.attT = false;
    }
    log(st, `${P.name} ${c.att ? 'ataca con' : 'retira del ataque a'} ${nameFor(st, c, ctx)}.`, { k: 'combat', by: P.id });
  },

  block(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield' || c.ctrl !== P.id) return err('Solo puedes bloquear con tus criaturas');
    c.blk = !c.blk;
    log(st, `${P.name} ${c.blk ? 'bloquea con' : 'deja de bloquear con'} ${nameFor(st, c, ctx)}.`, { k: 'combat', by: P.id });
  },

  counter(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield') return err('Los contadores van en permanentes');
    const k = String(a.k || '').trim().slice(0, 24);
    if (!k) return err('Tipo de contador vacío');
    const d = clampInt(a.d, 0, -99, 99);
    const v = Math.max(0, (c.ctr[k] || 0) + d);
    if (v) c.ctr[k] = v;
    else delete c.ctr[k];
    log(st, `${nameFor(st, c, ctx)}: contadores ${k} = ${v}`, { by: P.id, merge: `ctr:${c.iid}:${k}`, d, fmt: () => `${nameFor(st, c, ctx)}: contadores ${k} = ${v}` });
  },

  flip(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    const d = ctx.getDef(c.def);
    if (!d?.faces || d.faces.length < 2) return err('Esta carta no tiene otra cara');
    const before = nameFor(st, c, ctx);
    c.face = (c.face + 1) % d.faces.length;
    log(st, `${P.name} transforma ${before} en ${nameFor(st, c, ctx)}.`, { by: P.id });
  },

  facedown(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (!['battlefield', 'exile'].includes(c.z)) return err('Solo en el campo o en el exilio');
    if (c.down && c.ctrl !== P.id && c.owner !== P.id) return err('Solo su controlador puede ponerla boca arriba');
    c.down = !c.down;
    log(st, c.down ? `${P.name} pone una carta boca abajo.` : `${P.name} pone boca arriba ${nameFor(st, c, ctx)}.`, { by: P.id });
  },

  token(st, P, a, ctx) {
    const d = ctx.addDef(a.def);
    if (!d) return err('Ficha no válida');
    const n = clampInt(a.n, 1, 1, 50);
    for (let i = 0; i < n; i++) {
      const c = mk(st, d.id, P.id, 'battlefield');
      c.tok = true;
      c.z = 'stackgone';
      moveTo(st, c, 'battlefield', ctx, { ctrl: P.id });
      if (a.tapped) c.tapped = true;
    }
    log(st, `${P.name} crea ${n === 1 ? 'una ficha' : n + ' fichas'} de ${d.name}${a.tapped ? ' giradas' : ''}.`, { by: P.id });
  },

  copy(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    const nm = nameFor(st, c, ctx);
    if (c.z === 'stack') {
      const t = mk(st, c.def, P.id, 'stack');
      t.tok = true;
      t.face = c.face;
      t.ctrl = P.id;
      st.stack.push({ sid: 's' + st.nid++, kind: 'spell', iid: t.iid, ctrl: P.id, copy: true });
      log(st, `${P.name} copia ${nm} en la pila.`, { k: 'stack', by: P.id });
      return afterStackAdd(st, P.id, ctx);
    }
    if (c.z !== 'battlefield') return err('Solo se copian permanentes o hechizos');
    const t = mk(st, c.def, P.id, 'battlefield');
    t.tok = true;
    t.face = c.face;
    t.z = 'stackgone';
    moveTo(st, t, 'battlefield', ctx, { ctrl: P.id });
    log(st, `${P.name} crea una ficha copia de ${nm}.`, { by: P.id });
  },

  note(st, P, a) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    c.note = String(a.text || '').slice(0, 60);
  },

  control(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    const to = player(st, a.to);
    if (!to || c.z !== 'battlefield') return err('No se puede cambiar el control');
    moveTo(st, c, 'battlefield', ctx, { ctrl: to.id });
    log(st, `${nameFor(st, c, ctx)} pasa a estar controlada por ${to.name}.`, { by: P.id });
  },

  life(st, P, a) {
    const T = player(st, a.to || P.id);
    if (!T) return err('Jugador desconocido');
    const d = clampInt(a.d, 0, -999, 999);
    T.life += d;
    log(st, '', { by: P.id, merge: `life:${P.id}:${T.id}`, d, fmt: (s) => `${T.name}: ${s > 0 ? '+' : ''}${s} vidas (queda en ${T.life})${P.id !== T.id ? ` — ${P.name}` : ''}.` });
  },

  stat(st, P, a) {
    const T = player(st, a.to || P.id);
    if (!T || !['poison', 'energy', 'exp'].includes(a.k)) return err('Contador no válido');
    const d = clampInt(a.d, 0, -99, 99);
    T[a.k] = Math.max(0, T[a.k] + d);
    const lbl = { poison: 'veneno', energy: 'energía', exp: 'experiencia' }[a.k];
    log(st, '', { by: P.id, merge: `${a.k}:${T.id}`, d, fmt: () => `${T.name}: ${lbl} ${T[a.k]}.` });
  },

  cmdDmg(st, P, a, ctx) {
    const T = player(st, a.to);
    const c = st.cards[a.src];
    if (!T || !c || !c.cmd) return err('Comandante no válido');
    const d = clampInt(a.d, 0, -99, 99);
    const before = T.cmdDmg[c.iid] || 0;
    const now = Math.max(0, before + d);
    T.cmdDmg[c.iid] = now;
    T.life -= now - before;
    const nm = nameFor(st, c, ctx);
    log(st, '', { by: P.id, merge: `cmd:${T.id}:${c.iid}`, d, fmt: () => `${T.name} lleva ${T.cmdDmg[c.iid]} de daño de ${nm} (vidas: ${T.life}).` });
  },

  look(st, P, a, ctx) {
    const z = st.zones[P.id];
    const n = clampInt(a.n, 1, 1, Math.max(1, z.library.length));
    const iids = z.library.slice(0, n);
    log(st, `${P.name} mira las ${iids.length} primeras cartas de su biblioteca.`, { by: P.id });
    return { priv: [{ to: P.id, msg: { kind: 'look', iids } }] };
  },

  // Recolocar las cartas miradas: arriba (en orden), fondo, cementerio o mano
  arrange(st, P, a, ctx) {
    const z = st.zones[P.id];
    const lists = { top: a.top, bottom: a.bottom, grave: a.grave, hand: a.hand };
    const all = [];
    for (const k in lists) {
      lists[k] = Array.isArray(lists[k]) ? lists[k] : [];
      all.push(...lists[k]);
    }
    if (new Set(all).size !== all.length || !all.every((i) => z.library.includes(i))) return err('Esas cartas no están en tu biblioteca');
    z.library = z.library.filter((i) => !all.includes(i));
    z.library.unshift(...lists.top);
    z.library.push(...lists.bottom);
    const graveNames = [];
    for (const i of lists.grave) {
      const c = st.cards[i];
      c.z = 'stackgone';
      moveTo(st, c, 'graveyard', ctx);
      graveNames.push(nameFor(st, c, ctx));
    }
    for (const i of lists.hand) {
      const c = st.cards[i];
      c.z = 'stackgone';
      moveTo(st, c, 'hand', ctx);
    }
    const parts = [];
    if (lists.top.length) parts.push(`${lists.top.length} arriba`);
    if (lists.bottom.length) parts.push(`${lists.bottom.length} al fondo`);
    if (lists.hand.length) parts.push(`${lists.hand.length} a la mano`);
    if (graveNames.length) parts.push(`al cementerio: ${graveNames.join(', ')}`);
    log(st, `${P.name} coloca las cartas: ${parts.join('; ') || 'sin cambios'}.`, { by: P.id });
  },

  search(st, P) {
    log(st, `${P.name} busca en su biblioteca.`, { by: P.id });
    return { priv: [{ to: P.id, msg: { kind: 'search', iids: [...st.zones[P.id].library] } }] };
  },

  reveal(st, P, a, ctx) {
    const z = st.zones[P.id];
    let iids = [];
    if (a.what === 'hand') iids = [...z.hand];
    else if (a.what === 'top') iids = z.library.slice(0, 1);
    else if (a.iid) {
      const [c, e] = cardFor(st, P, a.iid);
      if (!c) return err(e);
      iids = [c.iid];
    }
    if (!iids.length) return err('No hay nada que revelar');
    const list = iids.map((i) => ({ def: st.cards[i].def, face: st.cards[i].face }));
    st.reveal = { by: P.id, list, n: st.nid++ };
    const names = iids.map((i) => nameFor(st, st.cards[i], ctx));
    log(st, `${P.name} revela ${a.what === 'hand' ? 'su mano' : ''}: ${names.join(', ')}.`, { k: 'reveal', by: P.id });
  },

  roll(st, P, a, ctx) {
    const sides = [2, 6, 20].includes(a.sides) ? a.sides : 6;
    const r = 1 + Math.floor(ctx.rng() * sides);
    const m = sides === 2 ? `${P.name} lanza una moneda: ${r === 1 ? 'cara' : 'cruz'}.` : `${P.name} tira un dado de ${sides}: ${r}.`;
    log(st, m, { k: 'roll', by: P.id });
  },

  concede(st, P, a, ctx) {
    if (P.out) return;
    P.out = true;
    log(st, `${P.name} abandona la partida.`, { k: 'warn', by: P.id });
    const left = alive(st);
    if (left.length === 1 && st.players.length > 1) {
      st.over = { winner: left[0].id };
      log(st, `¡${left[0].name} gana la partida!`, { k: 'turn' });
    }
    if (st.turn.active === P.id && left.length) {
      for (const it of [...st.stack].reverse()) {
        const c = it.iid && st.cards[it.iid];
        if (c) {
          c.z = 'stackgone';
          if (it.copy || c.tok) delete st.cards[c.iid];
          else moveTo(st, c, 'graveyard', ctx);
        }
      }
      st.stack = [];
      newTurn(st, ctx);
    } else if (st.turn.prio === P.id) giveNext(st, P.id, ctx);
  },
};

function canDriveTurn(st, P, ctx) {
  if (st.stack.length) return 'Primero hay que resolver la pila';
  if (st.turn.active === P.id) return null;
  if (ctx.isHost(P.id) && !isConnected(ctx, st.turn.active)) return null;
  return 'Solo el jugador activo puede avanzar el turno';
}

export function apply(st, pid, a, ctx) {
  const P = player(st, pid);
  if (!P) return { ok: false, err: 'Jugador desconocido' };
  if (!a || typeof a.type !== 'string' || !Object.hasOwn(ACTIONS, a.type)) return { ok: false, err: 'Acción desconocida' };
  if (P.out && !['chat'].includes(a.type)) return { ok: false, err: 'Has abandonado la partida' };
  const res = ACTIONS[a.type](st, P, a, ctx) || {};
  if (res.err) return { ok: false, err: res.err };
  if (!st.stack.length) {
    st.turn.prio = null;
    st.turn.passed = [];
  } else if (!st.turn.prio) givePrioTo(st, st.turn.active, ctx);
  st.v++;
  return { ok: true, priv: res.priv || [] };
}

// Cuando un jugador se desconecta con la prioridad, se pasa automáticamente
export function onDisconnect(st, pid, ctx) {
  if (st.stack.length && st.turn.prio === pid) {
    st.turn.passed.push(pid);
    giveNext(st, pid, ctx);
    st.v++;
  }
}
