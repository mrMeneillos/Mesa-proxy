// Motor de la mesa. Lo ejecuta SOLO el móvil anfitrión: es la fuente de verdad de la partida.
// No aplica las reglas de Magic (eso es la fase 5); gestiona zonas, turnos, pila y prioridad,
// y oculta la información secreta (manos y bibliotecas) a cada jugador.

import { shuffle as shuf, clampInt } from './util.js';
import { typeOf, nameOf, isPermanentType, hasKw, loyaltyOf, isLand, isCreature, ptOf } from './cardinfo.js';
import { spellEffects, activatedAbilities, describe } from './effects.js';
import { emptyPool, parseCost, manaCostOf, manaSources, planPayment, allocate, costText, manaOptions, MANA } from './mana.js';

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
    settings: { life: 20, autoDraw: true, smooth: true, mana: true, ...settings },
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
      pool: emptyPool(), // reserva de maná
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
  c.dmg = 0;
  delete c.pump;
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
        if (it.fx) applyFx(st, it, ctx);
      } else {
        c.z = 'stackgone';
        moveTo(st, c, 'graveyard', ctx);
        log(st, `Se resuelve ${nm}.`, { k: 'stack' });
        if (it.fx) applyFx(st, it, ctx);
      }
    }
  } else {
    log(st, `Se resuelve la habilidad de ${it.srcName || '—'}: ${short(it.fxText || it.text)}`, { k: 'stack' });
    if (it.fx) applyFx(st, it, ctx);
  }
  if (st.stack.length) givePrioTo(st, st.turn.active, ctx);
  else {
    st.turn.prio = null;
    st.turn.passed = [];
  }
}

const short = (t) => (t.length > 90 ? t.slice(0, 87) + '…' : t);

// ---------- efectos de las cartas ----------
// El jugador elige objetivos y X al lanzar o activar; el motor vuelve a leer el texto de la carta
// (no se fía de lo que mande el móvil) y aplica los efectos al resolverse. Lo que no entiende se avisa.

// Referencia a un objetivo enviada por el móvil: {p: jugador} | {c: carta en el campo} | {s: objeto de la pila}
function tgRef(st, t) {
  if (!t || typeof t !== 'object') return null;
  if (t.p && player(st, t.p)) return { p: t.p };
  if (t.c && st.cards[t.c]?.z === 'battlefield') return { c: t.c };
  if (t.s && st.stack.some((x) => x.sid === t.s)) return { s: t.s };
  return null;
}

function refName(st, ref, ctx) {
  if (ref.p) return pname(st, ref.p);
  if (ref.c) return st.cards[ref.c] ? nameFor(st, st.cards[ref.c], ctx) : 'una carta';
  const it = st.stack.find((x) => x.sid === ref.s);
  if (!it) return 'algo de la pila';
  return it.kind === 'spell' && st.cards[it.iid] ? nameFor(st, st.cards[it.iid], ctx) : `la habilidad de ${it.srcName}`;
}

const capWord = (w) => w.charAt(0).toUpperCase() + w.slice(1);

// Ficha que crea un efecto: la que manda el móvil (real, de Scryfall) o una hecha a partir del texto
function tokenDefId(e, given, ctx) {
  if (given && typeof given === 'object' && ctx.addDef) {
    const d = ctx.addDef(given);
    if (d) return d.id;
  }
  const [p, t] = e.pt ? e.pt.split('/') : [];
  const kw = e.kw.map(capWord);
  const type = e.kind === 'creature' ? `Token Creature — ${e.name}` : e.kind === 'artifact' ? `Token Artifact — ${e.name}` : `Token — ${e.name}`;
  const id = ('tok-' + e.name + '-' + (e.pt || '') + '-' + kw.join('-')).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const d = ctx.addDef?.({ id, name: e.name, type_line: type, power: p, toughness: t, colors: e.colors, ci: e.colors, kw, oracle_text: kw.join(', '), custom: true });
  return d?.id || null;
}

// Une lo leído de la carta con lo que ha elegido el jugador (objetivos, X, efectos desmarcados)
function bindFx(st, parsed, a, ctx) {
  const off = new Set(Array.isArray(a.off) ? a.off.slice(0, 50).map(Number) : []);
  const tgs = Array.isArray(a.targets) ? a.targets.slice(0, 50) : [];
  const tok = a.tokDefs && typeof a.tokDefs === 'object' ? a.tokDefs : {};
  const x = clampInt(a.x, 0, 0, 99);
  const fx = [];
  parsed.fx.forEach((e, i) => {
    if (off.has(i)) return;
    const b = { ...e, n: e.n === 'x' ? x : e.n, x };
    if (e.tg) b.ref = tgRef(st, tgs[i]);
    if (e.t === 'token') b.defId = tokenDefId(e, tok[i], ctx);
    fx.push(b);
  });
  const text = fx.map((e) => describe(e, e.ref ? refName(st, e.ref, ctx) : null)).join('. ');
  return { fx, rest: parsed.rest.slice(0, 6), text };
}

const others = (st, pid) => st.players.filter((p) => !p.out && p.id !== pid);
const playersFor = (st, who, P) => (who === 'you' ? [P] : who === 'opps' ? others(st, P.id) : st.players.filter((p) => !p.out));

// Permanentes que encajan con «todas las criaturas que controlas»...
function permsFor(st, all, P, src, ctx) {
  const out = [];
  for (const p of st.players)
    for (const iid of st.zones[p.id].battlefield) {
      const c = st.cards[iid];
      if (all.other && src && c.iid === src.iid) continue;
      if (all.ctrl === 'you' && c.ctrl !== P.id) continue;
      if (all.ctrl === 'opp' && c.ctrl === P.id) continue;
      const t = typeOf(ctx.getDef(c.def), c.face);
      if (all.not?.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(t))) continue;
      if (all.types.some((ty) => ty === 'permanent' || new RegExp(`\\b${ty}\\b`, 'i').test(t))) out.push(c);
    }
  return out;
}

function damageCard(st, c, n, ctx) {
  const d = ctx.getDef(c.def);
  if (isCreature(d, c.face)) c.dmg = (c.dmg || 0) + n;
  else if (/\bPlaneswalker\b/.test(typeOf(d, c.face))) c.ctr.loyalty = Math.max(0, (c.ctr.loyalty || 0) - n);
}

function destroyCard(st, c, ctx, how = 'destroy') {
  const nm = nameFor(st, c, ctx);
  if (how === 'destroy' && hasKw(ctx.getDef(c.def), 'Indestructible')) {
    log(st, `${nm} es indestructible: no se destruye.`, { k: 'warn' });
    return;
  }
  c.z === 'battlefield' && moveTo(st, c, how === 'exile' ? 'exile' : how === 'bounce' ? 'hand' : 'graveyard', ctx);
  return nm;
}

// Acciones basadas en estado tras aplicar efectos: daño letal, resistencia 0, planeswalkers sin lealtad
function stateChecks(st, ctx) {
  for (const p of st.players)
    for (const iid of [...st.zones[p.id].battlefield]) {
      const c = st.cards[iid];
      const d = ctx.getDef(c.def);
      if (isCreature(d, c.face) && !c.down) {
        const t = parseInt(ptOf(c, d)?.t, 10);
        if (!Number.isFinite(t)) continue;
        if (t <= 0 || (c.dmg && c.dmg >= t && !hasKw(d, 'Indestructible'))) {
          const nm = nameFor(st, c, ctx);
          moveTo(st, c, 'graveyard', ctx);
          log(st, `${nm} muere (${t <= 0 ? 'resistencia 0' : 'daño letal'}).`, { k: 'stack' });
        }
      } else if (/\bPlaneswalker\b/.test(typeOf(d, c.face)) && c.ctr.loyalty === 0) {
        const nm = nameFor(st, c, ctx);
        moveTo(st, c, 'graveyard', ctx);
        log(st, `${nm} se queda sin lealtad y va al cementerio.`, { k: 'stack' });
      }
    }
}

// ---------- maná ----------

const manaOn = (st) => st.settings.mana !== false;

// Paga un coste de maná con la reserva y, si no llega, girando fuentes (como MTG Arena).
// skip: la carta que se gira como parte del coste (no puede pagarse a sí misma).
function payMana(st, P, costStr, { x = 0, extra = 0, skip = null } = {}, ctx) {
  P.pool ||= emptyPool();
  const cost = parseCost(costStr, clampInt(x, 0, 0, 99), extra);
  if (!cost.total) return { ok: true, txt: '' };
  const field = st.zones[P.id].battlefield.map((i) => st.cards[i]);
  const plan = planPayment(P.pool, manaSources(field, ctx.getDef, P.id, skip), cost);
  if (!plan.ok) return { ok: false, missing: costText(plan.missing) };
  const names = [];
  for (const t of plan.taps) {
    const c = st.cards[t.iid];
    c.tapped = true;
    for (const m of t.bundle) P.pool[m]++;
    names.push(nameFor(st, c, ctx));
  }
  const r = allocate(P.pool, cost);
  P.pool = r.pool;
  const life = r.left.phy.length * 2;
  if (life) P.life -= life;
  const shown = costStr.replace(/\{X\}/g, `{${cost.xs ? clampInt(x, 0, 0, 99) : 'X'}}`) + (extra ? ` +{${extra}}` : '');
  return { ok: true, txt: `paga ${shown}${names.length ? ` girando ${names.join(', ')}` : ' con su reserva'}${life ? ` y ${life} vidas` : ''}` };
}

// Añade maná a la reserva: opt elige entre «{R} or {G}», «cualquier color»...
function addMana(st, P, manaText, opt) {
  const opts = manaOptions(manaText);
  if (!opts.length) return '';
  const bundle = opts[clampInt(opt, 0, 0, opts.length - 1)];
  P.pool ||= emptyPool();
  for (const m of bundle) P.pool[m]++;
  return bundle.map((m) => `{${m}}`).join('');
}

const INTERACTIVE = new Set(['scry', 'surveil', 'search']);

function applyFx(st, it, ctx, from = 0) {
  const P = player(st, it.ctrl);
  if (!P) return;
  const srcCard = st.cards[it.src || it.iid];
  const srcName = it.srcName || (srcCard ? nameFor(st, srcCard, ctx) : 'el efecto');
  const lines = [];
  const say = (m) => lines.push(m);
  const warn = (m) => log(st, `${srcName}: ${m}`, { k: 'warn' });
  for (let i = from; i < it.fx.length; i++) {
    const e = it.fx[i];
    let tg = null;
    if (e.tg) {
      if (!e.ref) {
        if (!e.opt) warn(`${describe(e)} — no se eligió objetivo; hazlo a mano.`);
        continue;
      }
      tg = e.ref.p ? player(st, e.ref.p) : e.ref.c ? st.cards[e.ref.c] : st.stack.find((x) => x.sid === e.ref.s);
      if (!tg || (e.ref.c && tg.z !== 'battlefield') || (e.ref.p && tg.out)) {
        warn(`${describe(e)} — el objetivo ya no está.`);
        continue;
      }
    }
    const list = e.ref?.p ? [tg] : e.who ? playersFor(st, e.who, P) : [];
    switch (e.t) {
      case 'draw':
        for (const p of list) say(`${p.name} roba ${drawN(st, p.id, e.n)}`);
        break;
      case 'damage':
        if (e.ref?.c) {
          damageCard(st, tg, e.n, ctx);
          say(`${e.n} de daño a ${nameFor(st, tg, ctx)}`);
        }
        if (e.all) {
          const cs = permsFor(st, e.all, P, srcCard, ctx);
          for (const c of cs) damageCard(st, c, e.n, ctx);
          say(`${e.n} de daño a ${cs.length} criatura${cs.length === 1 ? '' : 's'}`);
        }
        for (const p of list) {
          p.life -= e.n;
          say(`${p.name} recibe ${e.n} de daño (vidas: ${p.life})`);
        }
        break;
      case 'gain':
      case 'lose':
        for (const p of list) {
          p.life += e.t === 'gain' ? e.n : -e.n;
          say(`${p.name} ${e.t === 'gain' ? 'gana' : 'pierde'} ${e.n} vidas (vidas: ${p.life})`);
        }
        break;
      case 'destroy':
      case 'exile':
      case 'bounce': {
        const verb = { destroy: 'destruye', exile: 'exilia', bounce: 'devuelve a la mano' }[e.t];
        const cs = e.all ? permsFor(st, e.all, P, srcCard, ctx) : [tg];
        const names = cs.map((c) => destroyCard(st, c, ctx, e.t)).filter(Boolean);
        say(names.length ? `${verb} ${names.length > 4 ? names.length + ' permanentes' : names.join(', ')}` : `no ${verb} nada`);
        break;
      }
      case 'counter': {
        const nm = refName(st, e.ref, ctx);
        if (e.unless) {
          warn(`si su controlador no paga ${e.unless}, retirad ${nm} de la pila (tócalo en la pila).`);
          break;
        }
        st.stack = st.stack.filter((x) => x !== tg);
        if (tg.kind === 'spell') {
          const c = st.cards[tg.iid];
          if (c) {
            c.z = 'stackgone';
            if (tg.copy || c.tok) delete st.cards[c.iid];
            else moveTo(st, c, 'graveyard', ctx);
          }
        }
        say(`contrarresta ${nm}`);
        break;
      }
      case 'token': {
        const d = e.defId && ctx.getDef(e.defId);
        if (!d) {
          warn('no se ha podido crear la ficha; créala a mano.');
          break;
        }
        for (let k = 0; k < e.n; k++) {
          const c = mk(st, d.id, P.id, 'battlefield');
          c.tok = true;
          c.z = 'stackgone';
          moveTo(st, c, 'battlefield', ctx, { ctrl: P.id });
          if (e.tapped) c.tapped = true;
        }
        say(`crea ${e.n === 1 ? 'una ficha' : e.n + ' fichas'} de ${d.name}`);
        break;
      }
      case 'counters': {
        const cs = e.self ? (srcCard?.z === 'battlefield' ? [srcCard] : []) : e.all ? permsFor(st, e.all, P, srcCard, ctx) : [tg];
        for (const c of cs) c.ctr[e.k] = (c.ctr[e.k] || 0) + e.n;
        say(`pone ${e.n} contador${e.n === 1 ? '' : 'es'} ${e.k} en ${cs.length === 1 ? nameFor(st, cs[0], ctx) : cs.length + ' permanentes'}`);
        break;
      }
      case 'tap':
      case 'untap': {
        const cs = e.all ? permsFor(st, e.all, P, srcCard, ctx) : [tg];
        for (const c of cs) c.tapped = e.t === 'tap';
        say(`${e.t === 'tap' ? 'gira' : 'endereza'} ${cs.length === 1 ? nameFor(st, cs[0], ctx) : cs.length + ' permanentes'}`);
        break;
      }
      case 'pump': {
        const val = (v) => (v.endsWith('x') ? (v[0] === '-' ? -e.x : e.x) : parseInt(v, 10) || 0);
        const cs = e.self ? (srcCard?.z === 'battlefield' ? [srcCard] : []) : e.all ? permsFor(st, e.all, P, srcCard, ctx) : [tg];
        for (const c of cs) c.pump = { p: (c.pump?.p || 0) + val(e.p), t: (c.pump?.t || 0) + val(e.tt) };
        say(`${cs.length === 1 ? nameFor(st, cs[0], ctx) : cs.length + ' criaturas'} obtiene ${e.p.replace('x', e.x)}/${e.tt.replace('x', e.x)} hasta el final del turno`);
        break;
      }
      case 'mana': {
        const got = addMana(st, P, e.mana, 0);
        if (got) say(`añade ${got} a la reserva de ${P.name}${manaOptions(e.mana).length > 1 ? ' (si querías otro color, cámbialo en tu reserva)' : ''}`);
        break;
      }
      case 'mill':
        for (const p of list) {
          const z = st.zones[p.id];
          let k = 0;
          for (; k < e.n && z.library.length; k++) moveTo(st, st.cards[z.library[0]], 'graveyard', ctx);
          say(`${p.name} muele ${k}`);
        }
        break;
      case 'scry':
      case 'surveil':
      case 'search': {
        const z = st.zones[P.id];
        const msg = e.t === 'search' ? { kind: 'search', iids: [...z.library] } : { kind: 'look', iids: z.library.slice(0, e.n), why: describe(e) };
        ctx.priv?.push({ to: P.id, msg });
        say(e.t === 'search' ? `${P.name} busca en su biblioteca` : `${P.name} ${e.t === 'scry' ? 'adivina' : 'vigila'} ${e.n}`);
        // Lo que venga después (p. ej. «roba una carta» tras adivinar) espera a que el jugador coloque las cartas
        if (e.t !== 'search' && i < it.fx.length - 1) {
          st.pendingFx = { pid: P.id, it: { ...it, srcName }, from: i + 1 };
          if (lines.length) log(st, `${srcName}: ${lines.join('; ')}.`, { k: 'stack' });
          return;
        }
        break;
      }
    }
  }
  if (lines.length) log(st, `${srcName}: ${lines.join('; ')}.`, { k: 'stack' });
  if (from === 0 || !st.pendingFx) for (const r of it.rest || []) warn(`hazlo a mano: «${short(r)}»`);
  stateChecks(st, ctx);
}

// Termina un efecto que esperaba al jugador (adivinar, vigilar...)
function runPending(st, ctx) {
  const pf = st.pendingFx;
  if (!pf) return;
  st.pendingFx = null;
  applyFx(st, pf.it, ctx, pf.from);
}

// ---------- turnos ----------

function newTurn(st, ctx) {
  clearCombat(st);
  // El daño y los «hasta el final del turno» desaparecen
  for (const p of st.players)
    for (const iid of st.zones[p.id].battlefield) {
      const c = st.cards[iid];
      c.dmg = 0;
      delete c.pump;
    }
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
  // El maná que no se ha usado se pierde al cambiar de paso o de fase
  for (const p of st.players) p.pool = emptyPool();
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
    const nm0 = nameFor(st, c, ctx);
    // Coste de maná (más el impuesto de comandante): se paga antes de nada; si no llega, no se lanza
    let payTxt = '';
    if (manaOn(st) && !a.free) {
      const tax = from === 'command' && c.cmd && owner ? (owner.cmdTax[c.iid] || 0) * 2 : 0;
      const pay = payMana(st, P, manaCostOf(d, c.face), { x: a.x, extra: tax }, ctx);
      if (!pay.ok) return err(`No tienes maná suficiente para ${nm0}: te falta ${pay.missing}`);
      payTxt = pay.txt;
    } else if (manaOn(st)) log(st, `Aviso: ${P.name} lanza ${nm0} sin pagar su coste de maná.`, { k: 'warn', by: P.id });
    // Efectos del hechizo con los objetivos elegidos (antes de ponerlo en la pila: no puede apuntarse a sí mismo)
    const parsed = a.auto === false ? null : spellEffects(d, c.face);
    const bound = parsed && (parsed.fx.length || parsed.rest.length) ? bindFx(st, parsed, a, ctx) : null;
    moveTo(st, c, 'stack', ctx);
    c.ctrl = P.id;
    const it = { sid: 's' + st.nid++, kind: 'spell', iid: c.iid, ctrl: P.id, from };
    if (bound) Object.assign(it, { fx: bound.fx, rest: bound.rest, fxText: bound.text });
    st.stack.push(it);
    let extra = '';
    if (from === 'command' && c.cmd && owner) {
      owner.cmdTax[c.iid] = (owner.cmdTax[c.iid] || 0) + 1;
      const tax = (owner.cmdTax[c.iid] - 1) * 2;
      extra = tax ? ` desde la zona de mando (impuesto de comandante: +${tax})` : ' desde la zona de mando';
    } else if (from !== 'hand') extra = ` desde ${from === 'library' ? 'la biblioteca' : 'el ' + ZONE_NAMES[from]}`;
    log(st, `${P.name} lanza ${nameFor(st, c, ctx)}${extra}${payTxt ? ` (${payTxt})` : ''}${it.fxText ? `: ${it.fxText}` : ''}.`, { k: 'stack', by: P.id });
    afterStackAdd(st, P.id, ctx);
  },

  // Activar una habilidad de un permanente: se pagan los costes que la app entiende ({T}, lealtad,
  // sacrificarlo, vidas, quitar contadores) y, si no es de maná, va a la pila con sus efectos.
  activate(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield') return err('Solo se activan habilidades de permanentes en el campo');
    if (c.down) return err('Las cartas boca abajo no tienen habilidades');
    const d = ctx.getDef(c.def);
    const ab = activatedAbilities(d, c.face)[clampInt(a.idx, -1, 0, 50)];
    if (!ab) return err('Esa habilidad no existe');
    const nm = nameFor(st, c, ctx);
    const warns = [];
    const paid = [];
    // El maná del coste se paga primero: si no llega, no se activa (la propia carta no paga si se gira)
    if (ab.cost.mana && manaOn(st) && !a.free) {
      const pay = payMana(st, P, ab.cost.mana, { x: a.x, skip: ab.cost.tap ? c.iid : null }, ctx);
      if (!pay.ok) return err(`No tienes maná suficiente para activar ${nm}: te falta ${pay.missing}`);
      paid.push(pay.txt);
    } else if (ab.cost.mana) {
      paid.push(`${ab.cost.mana} sin pagar`);
      if (manaOn(st)) warns.push(`${P.name} activa ${nm} sin pagar su coste de maná`);
    }
    if (c.ctrl !== P.id) warns.push(`no controlas ${nm}`);
    if (ab.cost.tap) {
      if (c.tapped) warns.push(`${nm} ya estaba girada`);
      else if (c.sick && isCreature(d, c.face) && !hasKw(d, 'Haste')) warns.push(`${nm} tiene mareo de invocación`);
      c.tapped = true;
      paid.push('la gira');
    }
    if (ab.cost.untap) {
      c.tapped = false;
      paid.push('la endereza');
    }
    if (ab.cost.loyalty != null) {
      const v = ab.cost.loyalty === '-x' ? -clampInt(a.x, 0, 0, 99) : ab.cost.loyalty === 'x' ? clampInt(a.x, 0, 0, 99) : ab.cost.loyalty;
      const now = (c.ctr.loyalty || 0) + v;
      if (now < 0) warns.push(`${nm} no tiene lealtad suficiente`);
      if (st.turn.active !== P.id || st.stack.length) warns.push('las habilidades de lealtad solo se activan en tu fase principal con la pila vacía');
      c.ctr.loyalty = Math.max(0, now);
      paid.push(`lealtad ${v > 0 ? '+' : ''}${v}`);
    }
    if (ab.cost.life) {
      P.life -= ab.cost.life;
      paid.push(`paga ${ab.cost.life} vidas`);
    }
    if (ab.cost.ctr) {
      const have = c.ctr[ab.cost.ctr.k] || 0;
      if (have < ab.cost.ctr.n) warns.push(`${nm} no tiene contadores ${ab.cost.ctr.k} suficientes`);
      const left = Math.max(0, have - ab.cost.ctr.n);
      if (left) c.ctr[ab.cost.ctr.k] = left;
      else delete c.ctr[ab.cost.ctr.k];
      paid.push(`quita ${ab.cost.ctr.n} contador${ab.cost.ctr.n === 1 ? '' : 'es'} ${ab.cost.ctr.k}`);
    }
    for (const o of ab.cost.other) paid.push(`(a mano: ${o})`);
    if (ab.sorcery && (st.turn.active !== P.id || st.stack.length)) warns.push('esta habilidad solo se activa como un conjuro');
    for (const w of warns) log(st, `Aviso: ${w}.`, { k: 'warn', by: P.id });
    const costTxt = paid.length ? ` (${paid.join(', ')})` : '';
    if (ab.mana) {
      // Habilidad de maná: no usa la pila; el maná va a la reserva
      const got = manaOn(st) ? addMana(st, P, ab.fx.find((x) => x.t === 'mana').mana, a.opt) : '';
      log(st, `${P.name} activa ${nm}${costTxt}: ${got ? `añade ${got}` : ab.fx.filter((x) => x.t === 'mana').map((x) => describe(x)).join(', ')}.`, { by: P.id });
      if (ab.side) {
        const sideFx = bindFx(st, { fx: ab.fx.filter((x) => x.t !== 'mana'), rest: ab.rest }, {}, ctx);
        applyFx(st, { ctrl: P.id, src: c.iid, srcName: nm, fx: sideFx.fx, rest: sideFx.rest }, ctx);
      }
      if (ab.cost.sacSelf) moveTo(st, c, 'graveyard', ctx);
      return;
    }
    const bound = bindFx(st, ab, a, ctx);
    st.stack.push({ sid: 's' + st.nid++, kind: 'ability', src: c.iid, srcName: nm, ctrl: P.id, text: ab.text, fx: bound.fx, rest: bound.rest, fxText: bound.text });
    log(st, `${P.name} activa ${nm}${costTxt}${bound.text ? `: ${bound.text}` : ''}.`, { k: 'stack', by: P.id });
    if (ab.cost.sacSelf) moveTo(st, c, 'graveyard', ctx);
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

  // Corregir la reserva de maná a mano (+1 / -1 de un color)
  pool(st, P, a) {
    if (!MANA.includes(a.c)) return err('Color no válido');
    P.pool ||= emptyPool();
    P.pool[a.c] = Math.max(0, P.pool[a.c] + clampInt(a.d, 0, -20, 20));
    log(st, `${P.name} ajusta su reserva: {${a.c}} = ${P.pool[a.c]}.`, { by: P.id, merge: `pool:${P.id}:${a.c}`, d: 0, fmt: () => `${P.name} ajusta su reserva: {${a.c}} = ${P.pool[a.c]}.` });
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
    if (st.pendingFx?.pid === P.id) runPending(st, ctx);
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
  ctx.priv = []; // mensajes privados que generan los efectos al resolverse (adivinar, buscar...)
  // Si el jugador tenía un efecto a medias (p. ej. no colocó las cartas al adivinar), se termina antes
  if (st.pendingFx?.pid === pid && a.type !== 'arrange') runPending(st, ctx);
  const res = ACTIONS[a.type](st, P, a, ctx) || {};
  if (res.err) return { ok: false, err: res.err, priv: ctx.priv };
  if (!st.stack.length) {
    st.turn.prio = null;
    st.turn.passed = [];
  } else if (!st.turn.prio) givePrioTo(st, st.turn.active, ctx);
  st.v++;
  return { ok: true, priv: [...(res.priv || []), ...ctx.priv] };
}

// Cuando un jugador se desconecta con la prioridad, se pasa automáticamente
export function onDisconnect(st, pid, ctx) {
  if (st.stack.length && st.turn.prio === pid) {
    st.turn.passed.push(pid);
    giveNext(st, pid, ctx);
    st.v++;
  }
}
