// Motor de la mesa. Lo ejecuta SOLO el móvil anfitrión: es la fuente de verdad de la partida.
// Gestiona zonas, turnos, pila y prioridad, oculta la información secreta (manos y bibliotecas) a cada
// jugador y aplica las reglas que entiende (rules.js). Con «Aplicar las reglas» desactivado, solo avisa.

import { shuffle as shuf, clampInt } from './util.js';
import { typeOf, nameOf, isPermanentType, loyaltyOf, isLand, isCreature, creatureNow, typeNow, crewOf } from './cardinfo.js';
import { castEffects, activatedAbilities, triggeredAbilities, entersWith, describe, normText, kwName } from './effects.js';
import { lethalOf, autoSplit, cleanPlan, splitTotal, splitWarnings } from './reparto.js';
import { initStats, statTurn, statDamage, statHeal, lifeSnap, statLife, statCount, statOut, statEnd, statRevive } from './stats.js';
import { emptyPool, parseCost, manaCostOf, manaSources, planPayment, allocate, costText, manaOptions, convokeApply, MANA, manaPain, commanderIdentity } from './mana.js';
import { autoOn, rulesOn, fieldCards, fieldStatics, charsOf, sourceOf, canTarget, quality, qualityName, blockIssue, legendDupes, maxHand, spellCost, colorsOf, landIssues, castTiming, abilityTiming, attackIssues, tapIssues } from './rules.js';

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

// first: quién empieza si se ha sorteado en la sala de espera (si no, se elige al azar aquí)
export function createGame({ settings, seats, getDef, rng, first: drawn = null }) {
  const st = {
    v: 1,
    gid: Date.now().toString(36), // identifica la partida (para no repetir avisos de otra anterior)
    settings: { life: 20, autoDraw: true, smooth: true, mana: true, rules: true, ...settings },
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
  const byDraw = st.players.some((p) => p.id === drawn);
  const first = byDraw ? drawn : st.players[Math.floor(rng() * st.players.length)].id;
  st.turn = { n: 1, active: first, first, phase: 1, prio: null, passed: [] };
  for (const p of st.players) drawN(st, p.id, 7);
  initStats(st);
  log(st, `Empieza la partida. Empieza ${pname(st, first)}${byDraw ? ' (por sorteo)' : ''}.`, { k: 'turn' });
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
// Barajar avisa a la interfaz (para la animación) con un contador por jugador: nunca con el orden de las cartas
function shuffled(st, pid) {
  st.shuf ||= {};
  st.shuf[pid] = (st.shuf[pid] || 0) + 1;
}
function shuffleForHand(st, pid, getDef, rng) {
  const lib = st.zones[pid].library;
  shuffled(st, pid);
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
  if (extra.to) e.to = extra.to; // solo lo ven estos jugadores
  if (extra.ow) e.ow = String(extra.ow).slice(0, 300); // aviso de acción fuera de fase: el texto de la notificación
  if (extra.cast) e.cast = extra.cast; // carta lanzada (pública): los demás la ven en grande
  if (extra.gfx) e.gfx = String(extra.gfx).slice(0, 200); // efecto global: notificación para todos
  if (extra.trig) {
    // Disparo de una carta: los móviles lo notifican; a los rivales, con su texto para que lo comprueben
    e.trig = extra.trig;
    if (extra.src) e.src = extra.src;
    if (extra.tt) e.tt = String(extra.tt).slice(0, 300);
  }
  if (extra.merge) {
    e.merge = extra.merge;
    e.sum = extra.d;
    e.m = extra.fmt(extra.d);
  }
  st.log.push(e);
  if (st.log.length > 300) st.log.splice(0, st.log.length - 300);
}

const enteredTapped = (st, c, ctx) => !!c && c.tapped && c.etbT === st.turn?.n && isLand(ctx.getDef(c.def), c.face);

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
  delete c.keep0;
  delete c.die0;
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
  delete c.gain;
  delete c.dtouch;
  delete c.etbT;
  delete c.manaGot;
  delete c.dbl;
  delete c.attTo;
  delete c.blkOf;
  delete c.blocked;
  delete c.attach;
  delete c.attachP;
  delete c.kicked;
  delete c.crew;
}

// Mueve una carta a una zona. Devuelve la carta o null si era una ficha y deja de existir.
function moveTo(st, c, to, ctx, { pos = 'top', ctrl, down = false, x = 0 } = {}) {
  const from = c.z;
  // Si sale de la mano, deja de estar revelada (aunque vaya al campo, al cementerio o a la biblioteca)
  if (from === 'hand' && to !== 'hand' && st.shown?.length) st.shown = st.shown.filter((r) => r.iid !== c.iid);
  // Sale del campo: puede activar disparos («when ~ dies», «whenever another creature dies»...)
  if (from === 'battlefield' && to !== 'battlefield' && ctx) {
    const d = ctx.getDef(c.def);
    const creature = !c.down && creatureNow(d, c);
    raise(st, { type: 'leave', to, card: { ...c }, creature, typeLine: c.down ? '' : typeNow(d, c) }, ctx);
    if (creature && to === 'graveyard') statCount(st, c.owner, 'deaths');
  }
  detach(st, c);
  if (from === 'exile' && to !== 'exile') {
    delete c.exBy;
    delete c.exAt;
    delete c.exWas;
  }
  if (from === 'battlefield' && to !== 'battlefield') {
    const held = Object.values(st.cards).filter((x) => x.exBy === c.iid && x.z === 'exile');
    if (held.length && ctx) {
      log(st, `${nameFor(st, c, ctx)} sale del campo: tenía exiliada${held.length > 1 ? 's' : ''} ${held.map((x) => nameFor(st, x, ctx)).join(', ')}. Si su texto dice que vuelve${held.length > 1 ? 'n' : ''}, tócala${held.length > 1 ? 's' : ''} en el exilio y «Devolver al campo».`, { k: 'warn' });
    }
    for (const x of held) {
      delete x.exBy;
      delete x.exAt;
      x.exWas = c.iid; // para ofrecer devolverla aunque ya no esté enlazada
    }
    resetPerm(c);
  }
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
  // Entra el comandante de alguien en el campo (al resolverse, no al lanzarlo; y cada vez que vuelva a entrar):
  // aviso para que cada móvil haga sonar su efecto
  if (to === 'battlefield' && from !== 'battlefield' && c.cmd && !c.down) st.cmdIn = { n: (st.cmdIn?.n || 0) + 1, pid: c.owner, iid: c.iid };
  if (to === 'stack') return c;
  const arr = st.zones[zp][to];
  if (to === 'library' && pos !== 'bottom') arr.unshift(c.iid);
  else arr.push(c.iid);
  if (to === 'battlefield' && from !== 'battlefield' && ctx) {
    const d = ctx.getDef(c.def);
    if (!c.down && d) {
      // «Enters with two +1/+1 counters on it», «enters tapped»
      const ew = entersWith(d, c.face);
      for (const k of ew.counters) {
        const n = k.n === 'x' ? x : k.n;
        if (n > 0) c.ctr[k.k] = (c.ctr[k.k] || 0) + n;
      }
      if (ew.tapped) {
        c.tapped = true;
        c.etbT = st.turn?.n ?? 0; // entró girada este turno: no da maná hasta enderezarse en su paso
      }
    }
    raise(st, { type: 'enter', card: c, typeLine: c.down ? '' : typeNow(d, c) }, ctx);
  }
  return c;
}

// Robar n cartas. Con ctx (durante la partida, no al repartir ni en el mulligan), robar con la
// biblioteca vacía hace perder la partida (se comprueba al acabar la acción).
function drawN(st, pid, n, ctx = null) {
  const z = st.zones[pid];
  let k = 0;
  for (; k < n && z.library.length; k++) {
    const iid = z.library.shift();
    const c = st.cards[iid];
    c.z = 'hand';
    c.zp = pid;
    z.hand.push(iid);
    if (ctx) raise(st, { type: 'draw', pid }, ctx);
  }
  if (ctx) statCount(st, pid, 'drawn', k);
  if (ctx && k < n && player(st, pid)) player(st, pid).drewEmpty = true;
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
    delete c.attTo;
    delete c.blkOf;
    delete c.blocked;
  }
  st.combat = null;
  delete st.dmgSplit;
  delete st.dmgRun;
}

// ---------- combate ----------
// Al atacar se elige a quién (jugador, planeswalker o batalla). Al pasar a «Declarar bloqueadores»
// se pregunta a cada defensor con criaturas sin girar; cuando todos deciden, el daño se hace solo.

// Habilidades, fuerza y resistencia de ahora (con señores, equipos, auras y «hasta el final del turno»)
const KW = (st, c, ctx, k) => charsOf(st, c, ctx.getDef).kw.has(k.toLowerCase());
const attackers = (st) => Object.values(st.cards).filter((c) => c.att && c.z === 'battlefield');
const blockersOf = (st, a) => Object.values(st.cards).filter((c) => c.blk && c.blkOf === a.iid && c.z === 'battlefield');
const defenderOf = (st, c) => (c.attTo?.p ? c.attTo.p : c.attTo?.c ? st.cards[c.attTo.c]?.ctrl : null);
const powerOf = (st, c, ctx) => Math.max(0, charsOf(st, c, ctx.getDef).pn);
const toughOf = (st, c, ctx) => charsOf(st, c, ctx.getDef).tn;
const untappedCreatures = (st, pid, ctx) =>
  st.zones[pid].battlefield.map((i) => st.cards[i]).filter((c) => !c.tapped && !c.down && creatureNow(ctx.getDef(c.def), c));

// A quién ataca: el jugador o el planeswalker/batalla pedido, o el primer rival
function attackTarget(st, P, to, ctx) {
  if (to?.p && to.p !== P.id && player(st, to.p) && !player(st, to.p).out) return { p: to.p };
  if (to?.c) {
    const t = st.cards[to.c];
    if (t && t.z === 'battlefield' && t.ctrl !== P.id && /\b(Planeswalker|Battle)\b/.test(typeNow(ctx.getDef(t.def), t))) return { c: to.c };
  }
  const o = others(st, P.id)[0];
  return o ? { p: o.id } : null;
}
const targetName = (st, to, ctx) => (to?.p ? pname(st, to.p) : to?.c && st.cards[to.c] ? nameFor(st, st.cards[to.c], ctx) : '—');

// ¿Falta algún defensor por decidir sus bloqueos?
function blocksPending(st, ctx) {
  if (PHASES[st.turn.phase]?.k !== 'block' || !st.combat) return false;
  return st.combat.asked.some((pid) => !st.combat.done.includes(pid) && isConnected(ctx, pid) && !player(st, pid)?.out);
}
const pendingNames = (st, ctx) => st.combat.asked.filter((pid) => !st.combat.done.includes(pid) && isConnected(ctx, pid)).map((pid) => pname(st, pid)).join(', ');

// Al entrar en «Declarar bloqueadores»: a quién hay que preguntar
function startBlocks(st, ctx) {
  const atts = attackers(st);
  if (!atts.length) {
    st.combat = null;
    return;
  }
  const defenders = [...new Set(atts.map((c) => defenderOf(st, c)).filter(Boolean))];
  const asked = defenders.filter((pid) => isConnected(ctx, pid) && untappedCreatures(st, pid, ctx).length);
  st.combat = { asked, done: [] };
  for (const pid of defenders) if (!asked.includes(pid)) log(st, `${pname(st, pid)} no tiene criaturas sin girar: no puede bloquear.`, { k: 'combat' });
  if (asked.length) log(st, `${asked.map((pid) => pname(st, pid)).join(', ')}: ¿bloqueas o recibes el daño?`, { k: 'combat' });
}

// Bloquear un atacante con una criatura (la legalidad se comprueba antes, en blockProblems)
function doBlock(st, P, b, at, ctx, lines) {
  const bn = nameFor(st, b, ctx);
  const an = nameFor(st, at, ctx);
  b.blk = true;
  b.blkOf = at.iid;
  at.blocked = true;
  lines.push(`${an} con ${bn}`);
  raise(st, { type: 'block', card: b }, ctx);
}

// Problemas de unos bloqueos: volar, alcance, amenaza, protección, criaturas giradas...
// pairs: [[bloqueador, atacante]]. Devuelve la lista para ruleCheck.
function blockProblems(st, pairs, ctx) {
  const sts = fieldStatics(st, ctx.getDef);
  const out = [];
  for (const [b, at] of pairs) {
    const why = blockIssue(st, at, b, ctx.getDef, sts);
    const bn = nameFor(st, b, ctx);
    const an = nameFor(st, at, ctx);
    if (why) out.push({ me: `${bn} no puede bloquear a ${an}: ${why}`, all: `bloquea a ${an} con ${bn}, que no puede: ${why}` });
  }
  const count = new Map();
  for (const [, at] of pairs) count.set(at, (count.get(at) || 0) + 1);
  for (const [at, n] of count)
    if (n === 1 && charsOf(st, at, ctx.getDef, sts).kw.has('menace')) {
      const an = nameFor(st, at, ctx);
      out.push({ me: `${an} tiene amenaza: hacen falta dos o más criaturas para bloquearla`, all: `bloquea a ${an} con una sola criatura, pero tiene amenaza` });
    }
  return out;
}

// Daño de una fuente a un jugador ({p}) o a un permanente ({c}), con lo que lo previene (protección,
// niebla, escudos, «prevent all damage that would be dealt to ~») y lo multiplica («deals double that
// damage»). Aplica infectar, marchitar, tóxico, toque mortal, vínculo vital y daño de comandante.
// Devuelve el daño hecho de verdad. notes: dónde apuntar por qué se previene.
function dealDamage(st, src, to, n, ctx, { combat = false, ctrl = src?.ctrl, notes = null, raw = false } = {}) {
  if (!(n > 0)) return 0;
  const sts = fieldStatics(st, ctx.getDef);
  const sq = sourceOf(st, src, ctx.getDef, ctrl, sts);
  const tc = to.c || null;
  const tp = to.p || null;
  if (tc) {
    const pr = charsOf(st, tc, ctx.getDef, sts).prot.find((q) => quality(q, sq));
    if (pr) {
      notes?.push(`se previene: ${nameFor(st, tc, ctx)} tiene protección contra ${qualityName(pr)}`);
      return 0;
    }
  }
  if (combat && st.fog === st.turn.n) return 0;
  for (const sh of st.shields || []) {
    if (sh.left <= 0 || (tc ? sh.c !== tc.iid : sh.p !== tp.id)) continue;
    const k = Math.min(sh.left, n);
    sh.left -= k;
    n -= k;
    if (n <= 0) {
      notes?.push(`se previene el daño a ${tc ? nameFor(st, tc, ctx) : tp.name}`);
      return 0;
    }
  }
  for (const s of sts)
    if (s.ab.k === 'prevent' && (!s.ab.combat || combat) && (s.ab.to === 'self' ? tc && s.src.iid === tc.iid : tp && s.src.ctrl === tp.id)) {
      notes?.push(`se previene (${s.srcName})`);
      return 0;
    }
  // raw: daño que se repite tal cual («Repetir su daño»): ya se multiplicó la primera vez
  for (const s of raw ? [] : sts) {
    const a = s.ab;
    if (a.k !== 'amp' || (a.mine && sq.ctrl !== s.src.ctrl) || (a.color && !sq.colors.includes(a.color)) || (a.noncombat && combat)) continue;
    if (a.opp && (tc ? tc.ctrl : tp.id) === s.src.ctrl) continue;
    // «Double all damage that creatures you control [with counters on them] would deal» (Raphael, the Muscle)
    if (a.creature && !(src?.z === 'battlefield' && creatureNow(ctx.getDef(src.def), src))) continue;
    if (a.ctr && !Object.values(src?.ctr || {}).some((k) => k > 0)) continue;
    if (a.combatOnly && !combat) continue;
    n = n * a.mult + a.plus;
  }
  // Duplicado a mano (para lo que la app no lee sola): hasta el final del turno
  if (!raw && src?.dbl) n *= 2;
  const infect = sq.kw.has('infect');
  if (tc) {
    const d = ctx.getDef(tc.def);
    const cr = creatureNow(d, tc) && !tc.down;
    if (cr && (infect || sq.kw.has('wither'))) tc.ctr['-1/-1'] = (tc.ctr['-1/-1'] || 0) + n;
    else damageCard(st, tc, n, ctx);
    if (cr && sq.kw.has('deathtouch')) tc.dtouch = true;
  } else {
    if (infect) tp.poison += n;
    else tp.life -= n;
    if (combat && src?.cmd) tp.cmdDmg[src.iid] = (tp.cmdDmg[src.iid] || 0) + n;
    const tox = combat && sq.kw.has('toxic') ? toxicOf(ctx.getDef(src.def), src.face) : 0;
    if (tox) tp.poison += tox;
  }
  statDamage(st, sq.ctrl, tc ? { c: tc } : { p: tp }, n, { cmd: combat && !!src?.cmd });
  if (sq.kw.has('lifelink')) {
    const C = player(st, sq.ctrl);
    if (C) {
      C.life += n;
      raise(st, { type: 'gain', pid: C.id }, ctx);
    }
  }
  return n;
}
const toxicOf = (d, i) => parseInt(normText(d, i).match(/\btoxic (\d+)/i)?.[1], 10) || 0;

// Un paso de daño de combate. who(c): qué criaturas hacen daño en este paso (dañar primero...)
function dealStep(st, ctx, who, lines, plans = {}) {
  const ev = [];
  for (const a of attackers(st)) {
    const bls = blockersOf(st, a);
    if (who(a)) {
      let left = powerOf(st, a, ctx);
      const dt = KW(st, a, ctx, 'Deathtouch');
      const trample = KW(st, a, ctx, 'Trample');
      const tgt = a.attTo?.p ? { p: a.attTo.p } : a.attTo?.c && st.cards[a.attTo.c]?.z === 'battlefield' ? { c: st.cards[a.attTo.c] } : null;
      const plan = plans[a.iid];
      if (!a.blocked) {
        if (left && tgt) ev.push({ src: a, ...tgt, n: left });
      } else if (plan) {
        // Repartido por su controlador (panel «Repartir daño»)
        for (const b of bls) if (plan.c?.[b.iid] > 0) ev.push({ src: a, c: b, n: plan.c[b.iid] });
        if (plan.def > 0 && trample && tgt) ev.push({ src: a, ...tgt, n: plan.def });
      } else {
        // Daño letal a cada bloqueador en orden; lo que sobre, al último (o al defensor si arrolla)
        bls.forEach((b, k) => {
          if (left <= 0) return;
          const lethal = dt ? 1 : Math.max(1, toughOf(st, b, ctx) - (b.dmg || 0));
          const give = k === bls.length - 1 && !trample ? left : Math.min(left, lethal);
          ev.push({ src: a, c: b, n: give });
          left -= give;
        });
        if (left > 0 && trample && tgt) ev.push({ src: a, ...tgt, n: left });
      }
    }
    for (const b of bls) if (who(b) && powerOf(st, b, ctx)) ev.push({ src: b, c: a, n: powerOf(st, b, ctx) });
  }
  for (const e of ev) {
    if (e.n <= 0) continue;
    const sn = nameFor(st, e.src, ctx);
    const notes = [];
    if (e.c) {
      if (e.c.z !== 'battlefield') continue;
      const n = dealDamage(st, e.src, { c: e.c }, e.n, ctx, { combat: true, notes });
      st.combatFx?.hits.push({ s: e.src.iid, c: e.c.iid, n }); // para la animación del combate
      lines.push(n ? `${sn} hace ${n} a ${nameFor(st, e.c, ctx)}` : `${sn} no hace daño a ${nameFor(st, e.c, ctx)}${notes.length ? ` (${notes.join(', ')})` : ''}`);
    } else {
      const T = player(st, e.p);
      if (!T) continue;
      const n = dealDamage(st, e.src, { p: T }, e.n, ctx, { combat: true, notes });
      st.combatFx?.hits.push({ s: e.src.iid, p: T.id, n });
      if (!n) {
        lines.push(`${sn} no hace daño a ${T.name}${notes.length ? ` (${notes.join(', ')})` : ''}`);
        continue;
      }
      lines.push(`${sn} hace ${n} a ${T.name} (${T.life} vidas${T.poison ? `, ${T.poison} de veneno` : ''}${e.src.cmd ? `, ${T.cmdDmg[e.src.iid]} de comandante` : ''})`);
      raise(st, { type: 'combatDamage', card: e.src }, ctx);
    }
  }
}

// Al entrar en «Daño de combate»: se hace todo el daño (primero quien daña primero)
function combatDamage(st, ctx) {
  const atts = attackers(st);
  if (!atts.length) return;
  // Los golpes de este combate (quién, a quién y cuánto): los móviles los animan
  st.combatFx = { id: st.nid++, hits: [], turn: st.turn.n };
  const fighters = atts.flatMap((a) => [a, ...blockersOf(st, a)]);
  // Con dañar primero hay dos pasos de daño, y en cada uno se reparte otra vez
  st.dmgRun = { steps: fighters.some((c) => firstStrike(st, c, ctx)) ? ['first', 'normal'] : ['all'], i: 0, lines: [] };
  runDamage(st, ctx);
}
const firstStrike = (st, c, ctx) => KW(st, c, ctx, 'First strike') || KW(st, c, ctx, 'Double strike');
function stepWho(st, ctx, k) {
  if (k === 'first') return (c) => firstStrike(st, c, ctx);
  if (k === 'normal') return (c) => !firstStrike(st, c, ctx) || KW(st, c, ctx, 'Double strike');
  return () => true;
}
// Atacantes que en este paso reparten su daño: bloqueadas por dos o más, o con arrollar (y bloqueadas)
function splitsNeeded(st, ctx, who) {
  const need = [];
  for (const a of attackers(st)) {
    if (!who(a) || !a.blocked) continue;
    const bls = blockersOf(st, a);
    const trample = KW(st, a, ctx, 'Trample');
    if (!(bls.length >= 2 || (trample && bls.length >= 1))) continue;
    const power = powerOf(st, a, ctx);
    if (power <= 0) continue;
    const dt = KW(st, a, ctx, 'Deathtouch');
    const to = trample ? (a.attTo?.p ? { p: a.attTo.p } : a.attTo?.c && st.cards[a.attTo.c]?.z === 'battlefield' ? { c: a.attTo.c } : null) : null;
    const rows = bls.map((b) => ({ c: b.iid, t: toughOf(st, b, ctx), dmg: b.dmg || 0, lethal: lethalOf(toughOf(st, b, ctx), b.dmg || 0, dt) }));
    need.push({ src: a.iid, ctrl: a.ctrl, power, dt, trample: trample && !!to, to, rows });
  }
  return need;
}
// Hace los pasos de daño que quedan. Si en uno hay daño que repartir, espera (st.dmgSplit) a que cada controlador
// lo reparta (acción «split»); el anfitrión puede repartirlo automáticamente por quien no responde.
function runDamage(st, ctx) {
  const r = st.dmgRun;
  if (!r) return;
  while (r.i < r.steps.length) {
    const who = stepWho(st, ctx, r.steps[r.i]);
    if (!st.dmgSplit) {
      const need = st.fog === st.turn.n ? [] : splitsNeeded(st, ctx, who);
      if (need.length) {
        st.dmgSplit = { step: r.steps[r.i], need, plans: {}, t: Date.now() };
        const names = [...new Set(need.map((x) => pname(st, x.ctrl)))];
        log(st, `${names.join(' y ')} ${names.length > 1 ? 'reparten' : 'reparte'} el daño de combate…`, { k: 'combat' });
        return;
      }
    } else if (st.dmgSplit.need.some((x) => !st.dmgSplit.plans[x.src])) return;
    dealStep(st, ctx, who, r.lines, st.dmgSplit?.plans || {});
    st.dmgSplit = null;
    r.i++;
    if (r.i < r.steps.length) stateChecks(st, ctx);
  }
  const lines = r.lines;
  delete st.dmgRun;
  // Un id nuevo para que los móviles animen los golpes aunque se hayan repartido más tarde
  if (st.combatFx) st.combatFx.id = st.nid++;
  log(st, st.fog === st.turn.n ? 'Daño de combate: se previene todo (niebla).' : lines.length ? `Daño de combate: ${lines.join('; ')}.` : 'Daño de combate: nadie hace daño.', { k: 'combat' });
  stateChecks(st, ctx);
}
// Quién falta por repartir
const splitPendingNames = (st) => [...new Set((st.dmgSplit?.need || []).filter((x) => !st.dmgSplit.plans[x.src]).map((x) => pname(st, x.ctrl)))].join(', ');

// ---------- prioridad y pila ----------

// Prioridad (settings.prio). Sin ella, lo que se lanza o se activa se resuelve al momento, sin esperar a que pasen
// los demás. Las salas de la app empiezan sin prioridad (net.js); una partida sin el ajuste (las pruebas), con ella.
export const prioOn = (st) => st.settings?.prio !== false;
// Habilidades que se pueden dar a mano desde las «Acciones» de un hechizo (hasta el final del turno)
export const GRANT_KW = ['indestructible', 'hexproof', 'unblockable', 'flying', 'trample', 'first strike', 'double strike', 'deathtouch', 'lifelink', 'vigilance', 'haste', 'menace', 'reach'];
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

// Antes de resolverse algo que contrarresta (Counterspell, «counter target activated ability»...), su
// dueño confirma si lo hace: puede que ya no le interese. Mientras decide, la pila espera.
function askCounter(st, it, ctx) {
  const e = it.fx?.find((x) => x.t === 'counter' && !x.unless && x.ref?.s);
  if (!e || !st.stack.some((x) => x.sid === e.ref.s) || !isConnected(ctx, it.ctrl)) return false;
  if ((st.pendingChoice || []).some((x) => x.kind === 'counter' && x.sid === it.sid)) return true;
  const src = it.kind === 'spell' && st.cards[it.iid] ? nameFor(st, st.cards[it.iid], ctx) : it.srcName || 'la habilidad';
  const name = refName(st, e.ref, ctx);
  (st.pendingChoice ||= []).push({ id: 'h' + st.nid++, kind: 'counter', pid: it.ctrl, sid: it.sid, name, src });
  log(st, `Se va a resolver ${src}: ${pname(st, it.ctrl)} decide si contrarresta ${name}.`, { k: 'stack', by: it.ctrl });
  return true;
}

function resolveTop(st, ctx) {
  const top = st.stack[st.stack.length - 1];
  if (top && top.counterOk === undefined && askCounter(st, top, ctx)) return;
  const it = st.stack.pop();
  if (!it) return;
  if (it.kind === 'spell') {
    const c = st.cards[it.iid];
    if (c) {
      const nm = nameFor(st, c, ctx);
      const d = ctx.getDef(c.def);
      if (isPermanentType(typeNow(d, c))) {
        // Aura: entra anexada a lo que eligió; si ya no es legal, va al cementerio
        const aura = it.fx?.find((e) => e.t === 'attach');
        let host = null;
        if (aura?.ref) {
          const ref = aura.ref;
          const there = ref.p ? player(st, ref.p) && !player(st, ref.p).out : st.cards[ref.c]?.z === 'battlefield';
          const r = there && !it.forced ? canTarget(st, { ctrl: it.ctrl, colors: colorsOf(d), typeLine: typeNow(d, c) }, ref, ctx.getDef) : { ok: there };
          if (!there || (!r.ok && rulesOn(st.settings))) {
            spellAway(st, it, 'graveyard', ctx);
            log(st, `${nm} no se resuelve: ${refName(st, ref, ctx)} ${there ? r.why : 'ya no está'}. Va al cementerio.`, { k: 'stack' });
            return afterResolve(st, ctx);
          }
          if (!r.ok) log(st, `${nm}: ${refName(st, ref, ctx)} ${r.why} (se anexa igualmente).`, { k: 'warn' });
          host = ref;
        }
        c.z = 'stackgone';
        moveTo(st, c, 'battlefield', ctx, { ctrl: it.ctrl, x: it.x || 0 });
        if (host?.c) c.attach = host.c;
        if (host?.p) c.attachP = host.p;
        if (it.kicked) c.kicked = true;
        // Criatura 0/0 (elegido al lanzarla): se queda aunque tenga resistencia 0, o va al cementerio
        if (it.zero === 'field') c.keep0 = true;
        if (it.zero === 'grave') c.die0 = true;
        const who = player(st, it.ctrl)?.name || '';
        const zeroTxt = it.zero === 'field' ? ` (0/0: se queda en el campo, como ha elegido ${who})` : '';
        log(st, `Se resuelve ${nm}: entra en el campo de batalla${host ? ` anexada a ${refName(st, host, ctx)}` : ''}${it.kicked ? ' (con estímulo)' : ''}${zeroTxt}.`, { k: 'stack' });
        // Evocar: al entrar se sacrifica (es un disparo; sus otros disparos de entrar se resuelven antes)
        if (it.evoked) st.stack.push({ sid: 's' + st.nid++, kind: 'trigger', src: c.iid, srcName: nm, ctrl: it.ctrl, text: 'Evocar: al entrar, se sacrifica.', fx: [{ t: 'sacrifice', self: true }], rest: [], fxText: 'Se sacrifica (evocar)' });
      } else if (it.copy || c.tok) {
        delete st.cards[c.iid];
        log(st, `Se resuelve la copia de ${nm}.`, { k: 'stack' });
        if (it.fx) applyFx(st, it, ctx);
      } else {
        spellAway(st, it, 'graveyard', ctx);
        log(st, `Se resuelve ${nm}${it.flashback ? ' (retrospectiva: va al exilio)' : ''}.`, { k: 'stack' });
        if (it.fx) applyFx(st, it, ctx);
      }
    }
  } else {
    log(st, `Se resuelve ${it.kind === 'trigger' ? 'el disparo' : 'la habilidad'} de ${it.srcName || '—'}: ${short(it.fxText || it.text)}`, { k: 'stack' });
    if (it.fx) applyFx(st, it, ctx);
  }
  afterResolve(st, ctx);
}

function afterResolve(st, ctx) {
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
      const t = typeNow(ctx.getDef(c.def), c);
      if (all.not?.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(t))) continue;
      if (all.types.some((ty) => ty === 'permanent' || new RegExp(`\\b${ty}\\b`, 'i').test(t))) out.push(c);
    }
  return out;
}

function damageCard(st, c, n, ctx) {
  const d = ctx.getDef(c.def);
  if (creatureNow(d, c)) c.dmg = (c.dmg || 0) + n;
  else if (/\bPlaneswalker\b/.test(typeNow(d, c))) c.ctr.loyalty = Math.max(0, (c.ctr.loyalty || 0) - n);
}

// Cartas exiliadas «con» un permanente: se enlazan para verlas junto a él y devolverlas
function linkExile(st, c, src) {
  c.exBy = src.iid;
  c.exAt = st.nid++;
}

function destroyCard(st, c, ctx, how = 'destroy') {
  const nm = nameFor(st, c, ctx);
  if (how === 'destroy' && charsOf(st, c, ctx.getDef).kw.has('indestructible')) {
    log(st, `${nm} es indestructible: no se destruye.`, { k: 'warn' });
    return;
  }
  c.z === 'battlefield' && moveTo(st, c, how === 'exile' ? 'exile' : how === 'bounce' ? 'hand' : 'graveyard', ctx);
  return nm;
}

// Acciones basadas en estado tras aplicar efectos: daño letal, resistencia 0, planeswalkers sin lealtad,
// auras que ya no están anexadas a nada y equipos que se caen. Todo a la vez y se repite (si muere un
// señor, otra criatura puede quedarse sin resistencia).
function stateChecks(st, ctx) {
  for (let pass = 0; pass < 10; pass++) {
    const sts = fieldStatics(st, ctx.getDef);
    const dead = [];
    for (const c of fieldCards(st)) {
      const d = ctx.getDef(c.def);
      // Un contador +1/+1 y uno -1/-1 en la misma carta se anulan
      const both = Math.min(c.ctr['+1/+1'] || 0, c.ctr['-1/-1'] || 0);
      if (both) {
        for (const k of ['+1/+1', '-1/-1']) {
          c.ctr[k] -= both;
          if (!c.ctr[k]) delete c.ctr[k];
        }
      }
      if (c.die0) {
        // Criatura 0/0 que quien la lanzó ha mandado al cementerio
        dead.push([c, `muere (0/0: va al cementerio, como ha elegido ${player(st, c.ctrl)?.name || 'su jugador'})`]);
      } else if (!autoOn(st.settings)) continue; // modo manual: nada muere ni se cae solo
      else if (creatureNow(d, c) && !c.down) {
        const ch = charsOf(st, c, ctx.getDef, sts);
        const t = parseInt(ch.t, 10);
        // Criatura 0/0 que se ha quedado en el campo por decisión de su jugador: no muere por resistencia 0 hasta que
        // tenga resistencia (contadores, un señor...); desde entonces, las reglas de siempre. Con resistencia negativa
        // (contadores -1/-1) sí muere.
        if (c.keep0 && Number.isFinite(t) && t > 0) delete c.keep0;
        const zero = Number.isFinite(t) && (t < 0 || (t === 0 && !c.keep0));
        if (zero || (Number.isFinite(t) && c.dmg && t > 0 && (c.dmg >= t || c.dtouch) && !ch.kw.has('indestructible'))) dead.push([c, `muere (${t <= 0 ? 'resistencia 0' : 'daño letal'})`]);
      } else if (/\bPlaneswalker\b/.test(typeNow(d, c)) && c.ctr.loyalty === 0) dead.push([c, 'se queda sin lealtad y va al cementerio']);
      if (c.attach && !c.down) {
        const host = st.cards[c.attach];
        const aura = /\bAura\b/.test(typeNow(d, c));
        let why = !host || host.z !== 'battlefield' ? 'ya no está anexada a nada' : '';
        if (!why && !aura && !creatureNow(ctx.getDef(host.def), host)) why = `${nameFor(st, host, ctx)} ya no es una criatura`;
        if (!why) {
          const pr = charsOf(st, host, ctx.getDef, sts).prot.find((q) => quality(q, sourceOf(st, c, ctx.getDef, c.ctrl, sts)));
          if (pr) why = `${nameFor(st, host, ctx)} tiene protección contra ${qualityName(pr)}`;
        }
        if (why && aura) dead.push([c, `va al cementerio: ${why}`]);
        else if (why) {
          delete c.attach;
          log(st, `${nameFor(st, c, ctx)} se queda sin equipar: ${why}.`, { k: 'stack' });
        }
      }
    }
    if (!dead.length) return;
    for (const [c, why] of dead) {
      if (c.z !== 'battlefield') continue;
      const nm = nameFor(st, c, ctx);
      // Las que mueren por daño o resistencia 0 (los móviles animan su resistencia bajando a 0)
      if (/^muere/.test(why)) st.died = [...(st.died || []), c.iid].slice(-30);
      moveTo(st, c, 'graveyard', ctx);
      log(st, `${nm} ${why}.`, { k: 'stack' });
    }
  }
}

// ---------- reglas de la partida: leyendas, fin de partida, limpieza ----------

// Una jugada que no cumple las reglas. problems: [{me: para quien juega, all: para el registro}]
// Con «Aplicar las reglas» no se deja hacer salvo que se fuerce (a.force); si se fuerza o las reglas
// están desactivadas, se avisa a todos en el registro.
function ruleCheck(st, P, a, problems, ow = null) {
  if (!problems.length) return null;
  if (rulesOn(st.settings) && !a.force) return problems.map((p) => p.me).join('. ');
  // Si es una acción fuera de su momento, el aviso del registro lleva además la notificación para los demás (ow)
  const owText = typeof ow === 'function' ? ow(problems.filter((p) => TIMING.has(p.code))) : ow;
  log(st, `Aviso: ${P.name} ${problems.map((p) => p.all).join('; ')}.`, { k: 'warn', by: P.id, ...(owText && owOn(st) ? { ow: `${P.name} ${owText}` } : {}) });
  return null;
}

// ---------- avisos de acciones fuera de fase ----------
// Cuando alguien hace algo que no corresponde al momento (jugar una tierra en el turno de otro, lanzar un conjuro con
// la pila llena, robar fuera del paso de robar…), se avisa a todos: queda en el registro como aviso (con «ow», el
// texto de la notificación) y cada móvil enseña una notificación breve. No bloquea nada (las reglas se avisan, no se
// bloquean). Solo nombra cartas públicas (hechizos lanzados, tierras jugadas, permanentes); las robadas se cuentan.
// El anfitrión lo puede quitar para toda la sala (settings.offWarn). Los instantáneos, el destello y las habilidades
// no avisan; si no se puede saber si es legal, tampoco.
const TIMING = new Set(['turn', 'phase', 'stack', 'count']);
const owOn = (st) => st.settings.offWarn !== false && st.players.length > 1;
function offPhase(st, P, text) {
  if (!text || !owOn(st)) return false;
  log(st, `Aviso: ${P.name} ${text}.`, { k: 'warn', ow: `${P.name} ${text}`, by: P.id });
  return true;
}
// Por qué está fuera de su momento, en palabras: «fuera de su fase principal y con la pila no vacía»
const WHY = { turn: 'en el turno de otro jugador', stack: 'con la pila no vacía', phase: 'fuera de su fase principal' };
const whyText = (ps) => {
  const w = [...new Set(ps.map((p) => WHY[p.code]).filter(Boolean))];
  return w.length ? w.join(' y ') : '';
};
// Ajustes de la sala que puede cambiar el anfitrión durante la partida
function roomSetting(st, P, a, ctx) {
  if (!ctx.isHost(P.id)) return 'Solo el anfitrión puede cambiar los ajustes de la sala';
  if ('prio' in a && !!a.prio !== prioOn(st)) {
    st.settings.prio = !!a.prio;
    log(st, `${P.name} ${a.prio ? 'activa' : 'quita'} la prioridad: ${a.prio ? 'lo que se lanza espera en la pila a que todos pasen' : 'lo que se lanza se resuelve al momento'}.`, { by: P.id });
  }
  if ('offWarn' in a) {
    st.settings.offWarn = !!a.offWarn;
    log(st, `${P.name} ${a.offWarn ? 'activa' : 'quita'} los avisos de acciones fuera de fase.`, { by: P.id });
  }
  if ('auto' in a && !!a.auto !== autoOn(st.settings)) {
    st.settings.auto = !!a.auto;
    // Los disparos que esperaban a su dueño ya no se ponen en la pila: se hacen a mano
    if (!a.auto) {
      st.trigQ = [];
      st.pendingTrig = [];
    }
    log(st, a.auto ? `${P.name} activa las automatizaciones: la app vuelve a leer las cartas, pagar el maná y hacer el combate.` : `${P.name} pasa a modo manual: la app ya no aplica efectos, disparos, maná ni daño de combate; todo se hace a mano.`, { k: 'warn', by: P.id, gfx: a.auto ? 'Automatizaciones activadas' : 'Modo manual' });
  }
  return null;
}

const choicesPending = (st, ctx) => (st.pendingChoice || []).filter((x) => isConnected(ctx, x.pid));

// Regla de leyendas: si un jugador controla dos legendarios con el mismo nombre, elige uno y los demás
// van al cementerio. Se le pregunta (si no está conectado, se queda el último que entró).
function legendRule(st, ctx) {
  if (!rulesOn(st.settings)) return;
  const groups = legendDupes(st, ctx.getDef);
  const same = (x, g) => x.kind === 'legend' && x.pid === g.pid && (x.key || x.name) === g.key;
  st.pendingChoice = (st.pendingChoice || []).filter((x) => {
    if (x.kind !== 'legend') return true;
    const g = groups.find((g) => same(x, g));
    if (g) x.iids = g.iids;
    return !!g;
  });
  for (const g of groups) {
    if (st.pendingChoice.some((x) => same(x, g))) continue;
    if (!isConnected(ctx, g.pid)) {
      keepLegend(st, g.pid, g.iids, g.iids[g.iids.length - 1], ctx);
      continue;
    }
    st.pendingChoice.push({ id: 'h' + st.nid++, kind: 'legend', pid: g.pid, key: g.key, name: g.name, iids: g.iids });
    log(st, `Regla de leyendas: ${pname(st, g.pid)} controla ${g.iids.length} permanentes legendarios llamados ${g.name} y tiene que elegir con cuál se queda.`, { k: 'warn' });
  }
}

function keepLegend(st, pid, iids, keep, ctx) {
  const gone = [];
  for (const i of iids) if (i !== keep && st.cards[i]?.z === 'battlefield') gone.push(moveTo(st, st.cards[i], 'graveyard', ctx));
  const nm = st.cards[keep] ? nameFor(st, st.cards[keep], ctx) : '';
  log(st, `Regla de leyendas: ${pname(st, pid)} se queda con un ${nm}; ${gone.length === 1 ? 'el otro va' : `los otros ${gone.length} van`} al cementerio.`, { k: 'stack', by: pid });
}

// Fin de partida: 0 vidas, 10 contadores de veneno, 21 de daño de un comandante o robar con la biblioteca vacía.
// Con 3 o más jugadores, quien pierde sale y la partida sigue con los demás (se salta su turno); acaba cuando queda
// uno (gana) o ninguno (empate, si pierden a la vez).
function lossCheck(st, ctx) {
  const losers = [];
  for (const p of st.players) {
    if (p.out) continue;
    const cmd = Object.values(p.cmdDmg || {}).some((n) => n >= 21);
    const why = p.life <= 0 ? `se ha quedado en ${p.life} vidas` : p.poison >= 10 ? `tiene ${p.poison} contadores de veneno` : cmd ? 'ha recibido 21 de daño de un mismo comandante' : p.drewEmpty ? 'ha intentado robar con la biblioteca vacía' : null;
    if (!why) {
      delete p.lossWarned;
      continue;
    }
    // 0 vidas, 10 de veneno o 21 de un comandante: se pierde siempre, también con las reglas sin aplicar (si fue un
    // error, el anfitrión lo devuelve a la partida desde sus contadores). Robar sin cartas solo se aplica con las
    // reglas; si no, se avisa.
    if (rulesOn(st.settings) || !p.drewEmpty || p.life <= 0 || p.poison >= 10 || cmd) losers.push([p, why]);
    else if (p.lossWarned !== why) {
      // Sin aplicar las reglas: solo se avisa (una vez)
      p.lossWarned = why;
      log(st, `${p.name} ${why}: ha perdido (puede abandonar desde el menú).`, { k: 'warn' });
    }
  }
  if (losers.length) eliminate(st, losers, ctx);
}

// Jugadores que dejan la partida (pierden o abandonan). losers: [[jugador, motivo o null si abandona]]
function eliminate(st, losers, ctx) {
  for (const [P, why] of losers) {
    // Cómo y quién (para las estadísticas): el último que le hizo daño, o el dueño del comandante
    const cmdK = Object.entries(P.cmdDmg || {}).find(([, n]) => n >= 21)?.[0];
    const how = !why ? 'abandona' : P.life <= 0 ? 'vidas' : P.poison >= 10 ? 'veneno' : cmdK ? 'comandante' : P.drewEmpty ? 'biblioteca' : 'otro';
    const by = how === 'comandante' ? st.cards[cmdK]?.owner : how === 'vidas' || how === 'veneno' ? st.stats?.last[P.id] : null;
    statOut(st, P.id, how, by);
    P.out = true;
    if (why) P.lost = why;
    log(st, why ? `${P.name} ${why}: pierde la partida.` : `${P.name} abandona la partida.`, { k: 'warn', by: why ? null : P.id });
    st.pendingTrig = (st.pendingTrig || []).filter((t) => t.pid !== P.id);
    st.pendingChoice = (st.pendingChoice || []).filter((t) => t.pid !== P.id);
    if (st.pendingFx?.pid === P.id) st.pendingFx = null;
  }
  const left = alive(st);
  if (!st.over && st.players.length > 1 && left.length <= 1) {
    st.over = { winner: left[0]?.id || null };
    statEnd(st);
    log(st, left[0] ? `¡${left[0].name} gana la partida!` : 'Empate: todos han perdido a la vez.', { k: 'turn' });
  } else if (!st.over && !left.length) {
    st.over = { winner: null };
    statEnd(st);
    log(st, 'Fin de la partida.', { k: 'turn' });
  }
  const ids = losers.map(([P]) => P.id);
  if (ids.includes(st.turn.active) && left.length) {
    for (const it of [...st.stack].reverse()) if (it.iid) spellAway(st, it, 'graveyard', ctx);
    st.stack = [];
    newTurn(st, ctx);
  } else if (st.turn.prio && ids.includes(st.turn.prio)) {
    st.turn.passed.push(st.turn.prio);
    giveNext(st, st.turn.prio, ctx);
  }
}

// Limpieza: el jugador activo se descarta hasta su tamaño máximo de mano (normalmente 7)
function cleanupHand(st, ctx) {
  const pid = st.turn.active;
  const hand = st.zones[pid].hand.length;
  const max = maxHand(st, pid, ctx.getDef);
  if (hand <= max) return;
  const n = hand - max;
  if (!rulesOn(st.settings) || !isConnected(ctx, pid)) return log(st, `Limpieza: ${pname(st, pid)} tiene ${hand} cartas en la mano; tiene que descartarse ${n} (el máximo es ${max}).`, { k: 'warn' });
  (st.pendingChoice ||= []).push({ id: 'h' + st.nid++, kind: 'discard', pid, n, max });
  log(st, `Limpieza: ${pname(st, pid)} tiene ${hand} cartas y tiene que descartarse ${n} hasta quedarse con ${max}.`, { k: 'warn' });
}

// Las elecciones pendientes de quien no responde se resuelven solas: se queda la última leyenda que
// entró y se descarta las últimas cartas que robó.
function autoChoice(st, ch, ctx) {
  st.pendingChoice = (st.pendingChoice || []).filter((x) => x !== ch);
  if (ch.kind === 'counter') return counterDecided(st, ch, true, ctx); // si no decide, se contrarresta
  if (ch.kind === 'legend') return keepLegend(st, ch.pid, ch.iids, ch.iids[ch.iids.length - 1], ctx);
  const hand = st.zones[ch.pid].hand;
  discard(st, player(st, ch.pid), hand.slice(-ch.n), ctx);
}

function counterDecided(st, ch, yes, ctx) {
  const it = st.stack.find((x) => x.sid === ch.sid);
  if (!it) return;
  it.counterOk = !!yes;
  if (!yes) log(st, `${pname(st, ch.pid)} decide no contrarrestar ${ch.name}.`, { k: 'stack', by: ch.pid });
  if (st.stack[st.stack.length - 1] === it) {
    resolveTop(st, ctx);
  }
}

function discard(st, P, iids, ctx) {
  const names = iids.map((i) => {
    const c = st.cards[i];
    const nm = nameFor(st, c, ctx);
    moveTo(st, c, 'graveyard', ctx);
    return nm;
  });
  log(st, `${P.name} se descarta de ${names.join(', ')}.`, { by: P.id });
}

// Un hechizo deja la pila (se resuelve, se contrarresta, se retira): con retrospectiva va al exilio
function spellAway(st, it, to, ctx) {
  const c = st.cards[it.iid];
  if (!c) return null;
  c.z = 'stackgone';
  if (it.copy || c.tok) {
    delete st.cards[c.iid];
    return null;
  }
  return moveTo(st, c, it.flashback ? 'exile' : to, ctx);
}

// Antes de pagar: objetivos que no se pueden elegir (antimaleficio, velo, protección) y guardas que pagar
function targetProblems(st, fx, src, ctx, problems) {
  const sts = fieldStatics(st, ctx.getDef);
  const wards = [];
  const seen = new Set();
  for (const e of fx) {
    if (!e.ref || e.ref.s) continue;
    const key = e.ref.p ? 'p' + e.ref.p : 'c' + e.ref.c;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = canTarget(st, src, e.ref, ctx.getDef, sts);
    const nm = refName(st, e.ref, ctx);
    if (!r.ok) problems.push({ me: `No puedes elegir a ${nm}: ${r.why}`, all: `elige como objetivo a ${nm}, que ${r.why}` });
    else if (r.ward) wards.push({ ...r.ward, name: nm });
  }
  return wards;
}

// Paga las guardas que no son de maná (vidas) y avisa de las que hay que hacer a mano
function payWards(st, P, wards, srcName) {
  for (const w of wards) {
    if (w.life) {
      P.life -= w.life;
      log(st, `${P.name} paga ${w.life} vidas por la guarda de ${w.name}.`, { by: P.id });
    } else if (w.other) log(st, `${srcName}: ${w.name} tiene guarda («${w.other}»). Si ${P.name} no lo paga, se contrarresta: hacedlo a mano.`, { k: 'warn' });
  }
}

// ---------- disparos ----------
// Los eventos (entrar, morir, atacar, fases, lanzar, ganar vidas, robar) se apuntan en una cola.
// Al acabar cada acción, la cola se vacía: los disparos que se entienden van a la pila; los que
// piden objetivo o son opcionales esperan a que su dueño elija; los que no se entienden se avisan.

const whoOk = (who, actor, ctrl) => (who === 'you' ? actor === ctrl : who === 'opp' ? actor !== ctrl : true);
function spellOk(spell, tl = '') {
  if (spell === 'noncreature') return !/\bCreature\b/.test(tl);
  if (spell === 'creature') return /\bCreature\b/.test(tl);
  if (spell === 'instant') return /\b(Instant|Sorcery)\b/.test(tl);
  return true;
}

function specMatch(st, sp, ev, L) {
  const onField = L.z === 'battlefield';
  switch (sp.ev) {
    case 'enter':
      if (ev.type !== 'enter') return false;
      if (sp.self) return ev.card.iid === L.iid;
      break;
    case 'die':
      if (ev.type !== 'leave' || ev.to !== 'graveyard' || !ev.creature) return false;
      if (sp.self) return ev.card.iid === L.iid;
      break;
    case 'leave':
      return ev.type === 'leave' && sp.self && ev.card.iid === L.iid;
    case 'attack':
      if (ev.type !== 'attack') return false;
      return sp.self ? ev.card.iid === L.iid : onField && ev.card.ctrl === L.ctrl;
    case 'block':
      return ev.type === 'block' && ev.card.iid === L.iid;
    case 'combatDamage':
      return ev.type === 'combatDamage' && ev.card.iid === L.iid;
    case 'tapped':
      return ev.type === 'tapped' && ev.card.iid === L.iid;
    case 'phase':
      return ev.type === 'phase' && onField && ev.phase === sp.phase && whoOk(sp.who, st.turn.active, L.ctrl);
    case 'cast':
      return ev.type === 'cast' && onField && whoOk(sp.who, ev.pid, L.ctrl) && spellOk(sp.spell, ev.typeLine);
    case 'gain':
    case 'draw':
      return ev.type === sp.ev && onField && ev.pid === L.ctrl;
    default:
      return false;
  }
  // Entra o muere otra carta: filtros de tipo, controlador y fichas
  if (!onField || (sp.other && ev.card.iid === L.iid)) return false;
  if (sp.ctrl === 'you' && ev.card.ctrl !== L.ctrl) return false;
  if (sp.ctrl === 'opp' && ev.card.ctrl === L.ctrl) return false;
  if (sp.nontoken && ev.card.tok) return false;
  const t = ev.typeLine || '';
  if (!sp.types.some((ty) => ty === 'permanent' || new RegExp(`\\b${ty}\\b`, 'i').test(t))) return false;
  return !sp.sub || new RegExp(`\\b${sp.sub}s?\\b`, 'i').test(t);
}

// Gira un permanente que estaba sin girar: dispara «whenever ~ becomes tapped» (City of Brass)
// El paso en que se añadió un maná: al cambiar de paso la reserva se vacía y ya no se puede recuperar
const manaStamp = (st) => `${st.turn?.n ?? 0}.${st.turn?.phase ?? 0}`;
// ¿Se puede deshacer el giro para maná de esta carta? (sigue girada, en el mismo paso y su maná sin gastar)
export function manaBack(st, c) {
  const g = c?.manaGot;
  if (!g || !c.tapped || c.z !== 'battlefield' || g.at !== manaStamp(st)) return null;
  const P = player(st, c.ctrl);
  const need = {};
  for (const m of g.m) need[m] = (need[m] || 0) + 1;
  return P && Object.entries(need).every(([m, n]) => (P.pool?.[m] || 0) >= n) ? g.m : null;
}

function tapCard(st, c, ctx) {
  if (c.tapped) return;
  c.tapped = true;
  delete c.manaGot;
  raise(st, { type: 'tapped', card: c }, ctx);
}

// Un evento: se buscan disparos en las cartas del campo (y en la que sale, si sale del campo)
function raise(st, ev, ctx) {
  if (!ctx?.getDef || !autoOn(st.settings)) return; // modo manual: los disparos se hacen a mano
  const listeners = [];
  for (const p of st.players) for (const iid of st.zones[p.id].battlefield) listeners.push(st.cards[iid]);
  if (ev.type === 'leave') listeners.push(ev.card);
  for (const L of listeners) {
    if (!L || L.down) continue;
    if (ev.type === 'leave' && L !== ev.card && L.iid === ev.card.iid) continue; // la que sale cuenta una vez (como era)
    const d = ctx.getDef(L.def);
    if (!d) continue;
    triggeredAbilities(d, L.face).forEach((t, k) => {
      if (t.specs.some((sp) => specMatch(st, sp, ev, L))) {
        (st.trigQ ||= []).push({ src: L.iid, def: L.def, face: L.face, ctrl: L.ctrl, srcName: nameOf(d, L.face), tidx: k, obj: ev.card?.iid || null });
      }
    });
  }
}

function pushTrigger(st, q, t, a, ctx) {
  const b = bindFx(st, t, a, ctx);
  st.stack.push({ sid: 's' + st.nid++, kind: 'trigger', src: q.src, srcName: q.srcName, ctrl: q.ctrl, text: t.text, fx: b.fx, rest: b.rest, fxText: b.text, obj: q.obj, ...(a.force ? { forced: true } : {}) });
  log(st, `Disparo de ${q.srcName}: ${b.text || short(t.text)}.`, { k: 'stack', by: q.ctrl, trig: q.ctrl, src: q.src, tt: t.text.replace(/~/g, q.srcName) });
}

function flushTriggers(st, ctx) {
  let guard = 0;
  while (st.trigQ?.length && guard++ < 100) {
    const q = st.trigQ.shift();
    const d = ctx.getDef(q.def);
    const t = d && triggeredAbilities(d, q.face)[q.tidx];
    if (!t) continue;
    if (!t.fx.length) {
      log(st, `Disparo de ${q.srcName} (${pname(st, q.ctrl)}): hazlo a mano — «${short(t.text)}»`, { k: 'warn', trig: q.ctrl, src: q.src, tt: t.text.replace(/~/g, q.srcName) });
      continue;
    }
    // Con objetivo, opcional, condicional, modal o con X: decide su dueño
    if (t.fx.some((e) => e.tg) || t.optional || t.cond || t.modal || t.fx.some((e) => e.n === 'x')) {
      if (!isConnected(ctx, q.ctrl)) {
        log(st, `Disparo de ${q.srcName}: ${pname(st, q.ctrl)} no está conectado; hacedlo a mano.`, { k: 'warn' });
        continue;
      }
      (st.pendingTrig ||= []).push({ id: 't' + st.nid++, pid: q.ctrl, src: q.src, def: q.def, face: q.face, srcName: q.srcName, tidx: q.tidx, obj: q.obj });
      log(st, `Disparo de ${q.srcName}: ${pname(st, q.ctrl)} tiene que ${t.optional || t.cond ? 'decidir si lo usa' : 'elegir'}.`, { k: 'stack', by: q.ctrl, trig: q.ctrl, src: q.src, tt: t.text.replace(/~/g, q.srcName) });
      continue;
    }
    pushTrigger(st, q, t, {}, ctx);
  }
  if (st.trigQ?.length) st.trigQ = [];
}

const trigPending = (st, ctx) => (st.pendingTrig || []).filter((t) => isConnected(ctx, t.pid));

// ---------- maná ----------

const manaOn = (st) => st.settings.mana !== false && autoOn(st.settings);

// Paga un coste de maná con la reserva y, si no llega, girando fuentes (como MTG Arena).
// skip: la carta que se gira como parte del coste (no puede pagarse a sí misma).
// extra / reduce: genérico que se suma o se descuenta; convoke: criaturas que se giran para convocar.
function payMana(st, P, costStr, { x = 0, extra = 0, reduce = 0, skip = null, convoke = [] } = {}, ctx) {
  P.pool ||= emptyPool();
  const base = parseCost(costStr, clampInt(x, 0, 0, 99), extra, reduce);
  let cost = base;
  let conv = [];
  if (convoke.length) {
    const r = convokeApply(base, convoke.map((c) => ({ iid: c.iid, colors: colorsOf(ctx.getDef(c.def)) })));
    cost = r.cost;
    conv = r.used.map((i) => st.cards[i]);
  }
  if (!cost.total && !conv.length) return { ok: true, txt: extra || reduce ? `paga {0}` : '' };
  const field = st.zones[P.id].battlefield.map((i) => st.cards[i]);
  const plan = planPayment(P.pool, manaSources(field, ctx.getDef, P.id, [...[].concat(skip || []), ...conv.map((c) => c.iid)], commanderIdentity(st, P.id, ctx.getDef)), cost);
  if (!plan.ok) return { ok: false, missing: costText(plan.missing) };
  const names = [];
  const pains = [];
  for (const t of plan.taps) {
    const c = st.cards[t.iid];
    tapCard(st, c, ctx);
    for (const m of t.bundle) P.pool[m]++;
    names.push(nameFor(st, c, ctx));
    if (t.pain) pains.push(c);
  }
  for (const c of conv) tapCard(st, c, ctx);
  // Tierras de dolor y talismanes: el maná de color te hace daño (como al girarlas a mano)
  for (const c of pains) {
    const t = plan.taps.find((x) => x.iid === c.iid);
    const ab = activatedAbilities(ctx.getDef(c.def), c.face)[t.idx];
    const fx = (ab?.fx || []).filter((e) => e.t !== 'mana' && manaPain(e));
    if (fx.length) applyFx(st, { ctrl: P.id, src: c.iid, srcName: nameFor(st, c, ctx), fx, rest: [] }, ctx);
  }
  const r = allocate(P.pool, cost);
  P.pool = r.pool;
  const life = r.left.phy.length * 2;
  if (life) P.life -= life;
  const shown = costText(base) || '{0}';
  const how = [names.length ? `girando ${names.join(', ')}` : '', conv.length ? `convocando con ${conv.map((c) => nameFor(st, c, ctx)).join(', ')}` : ''].filter(Boolean).join(' y ');
  return { ok: true, txt: `paga ${shown}${how ? ` ${how}` : ' con su reserva'}${life ? ` y ${life} vidas` : ''}` };
}

// Añade maná a la reserva: opt elige entre «{R} or {G}», «cualquier color»...
function addMana(st, P, manaText, opt, ctx) {
  const opts = manaOptions(manaText, ctx ? commanderIdentity(st, P.id, ctx.getDef) : null);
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
  // Al resolverse se vuelve a mirar si los objetivos siguen siendo legales (p. ej. han ganado antimaleficio).
  // Si ya no lo es ninguno, no se resuelve; si lo son algunos, hace lo que pueda.
  const src = sourceOf(st, srcCard, ctx.getDef, it.ctrl);
  const bad = new Set();
  if (from === 0 && !it.forced) {
    const sts = fieldStatics(st, ctx.getDef);
    let targeted = 0;
    it.fx.forEach((e, i) => {
      if (!e.ref || e.ref.s) return;
      targeted++;
      const r = canTarget(st, src, e.ref, ctx.getDef, sts);
      if (r.ok) return;
      warn(`${refName(st, e.ref, ctx)} ${r.why}: ya no es un objetivo legal${rulesOn(st.settings) ? '' : ' (se aplica igualmente)'}.`);
      if (rulesOn(st.settings)) bad.add(i);
    });
    if (targeted && bad.size === targeted) {
      log(st, `${srcName} no se resuelve: sus objetivos ya no son legales.`, { k: 'stack' });
      return;
    }
  }
  for (let i = from; i < it.fx.length; i++) {
    const e = it.fx[i];
    if (bad.has(i)) continue;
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
        for (const p of list) say(`${p.name} roba ${drawN(st, p.id, e.n, ctx)}`);
        break;
      case 'damage': {
        const notes = [];
        const hit = (to) => dealDamage(st, srcCard, to, e.n, ctx, { ctrl: P.id, notes });
        if (e.ref?.c) {
          const n = hit({ c: tg });
          say(n ? `${n} de daño a ${nameFor(st, tg, ctx)}` : `no hace daño a ${nameFor(st, tg, ctx)}`);
        }
        if (e.all) {
          const cs = permsFor(st, e.all, P, srcCard, ctx);
          const got = cs.filter((c) => hit({ c }) > 0).length;
          say(`${e.n} de daño a ${got} criatura${got === 1 ? '' : 's'}`);
        }
        for (const p of list) {
          const n = hit({ p });
          say(n ? `${p.name} recibe ${n} de daño (vidas: ${p.life}${p.poison ? `, veneno: ${p.poison}` : ''})` : `${p.name} no recibe daño`);
        }
        if (notes.length) say(notes.join(', '));
        break;
      }
      case 'gain':
      case 'lose':
        for (const p of list) {
          p.life += e.t === 'gain' ? e.n : -e.n;
          say(`${p.name} ${e.t === 'gain' ? 'gana' : 'pierde'} ${e.n === 1 ? '1 vida' : `${e.n} vidas`} (vidas: ${p.life})`);
          if (e.t === 'gain' && e.n > 0) raise(st, { type: 'gain', pid: p.id }, ctx);
        }
        break;
      case 'destroy':
      case 'exile':
      case 'bounce': {
        const verb = { destroy: 'destruye', exile: 'exilia', bounce: 'devuelve a la mano' }[e.t];
        const cs = e.all ? permsFor(st, e.all, P, srcCard, ctx) : [tg];
        const names = cs.map((c) => destroyCard(st, c, ctx, e.t)).filter(Boolean);
        // «Exiliada con» el permanente que lo hace (Duplicant, Banisher Priest...): queda enlazada a él
        if (e.t === 'exile' && it.kind !== 'spell' && srcCard?.z === 'battlefield') for (const c of cs) if (c.z === 'exile') linkExile(st, c, srcCard);
        say(names.length ? `${verb} ${names.length > 4 ? names.length + ' permanentes' : names.join(', ')}` : `no ${verb} nada`);
        break;
      }
      case 'counter': {
        const nm = refName(st, e.ref, ctx);
        if (it.counterOk === false) {
          say(`no contrarresta ${nm} (${P.name} ha decidido no hacerlo)`);
          break;
        }
        if (e.unless) {
          warn(`si su controlador no paga ${e.unless}, retirad ${nm} de la pila (tócalo en la pila).`);
          break;
        }
        st.stack = st.stack.filter((x) => x !== tg);
        if (tg.kind === 'spell') spellAway(st, tg, 'graveyard', ctx);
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
          // Ficha de texto (sin imagen): el anfitrión busca la de la colección de la carta que la crea y la cambia
          if (d.custom && srcCard?.def) {
            c.tokFrom = srcCard.def;
            c.tokSpec = { name: e.name, pt: e.pt || null, colors: e.colors || [] };
          }
          moveTo(st, c, 'battlefield', ctx, { ctrl: P.id });
          if (e.tapped) c.tapped = true;
        }
        statCount(st, P.id, 'tokens', e.n);
        say(`crea ${e.n === 1 ? 'una ficha' : e.n + ' fichas'} de ${d.name}`);
        break;
      }
      case 'counters': {
        const one = e.it ? st.cards[it.obj] || srcCard : srcCard;
        const cs = e.self || e.it ? (one?.z === 'battlefield' ? [one] : []) : e.all ? permsFor(st, e.all, P, srcCard, ctx) : [tg];
        for (const c of cs) c.ctr[e.k] = (c.ctr[e.k] || 0) + e.n;
        if (!cs.length) {
          warn('la carta ya no está en el campo: no se ponen los contadores.');
          break;
        }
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
      // Tripular: el vehículo es una criatura artefacto hasta el final del turno (junto a quien lo tripula)
      case 'crew': {
        if (srcCard?.z !== 'battlefield') {
          warn('el vehículo ya no está en el campo.');
          break;
        }
        srcCard.crew = { by: (e.by || []).filter((i) => st.cards[i]?.z === 'battlefield'), n: st.turn.n };
        say(`${nameFor(st, srcCard, ctx)} está tripulado: es una criatura hasta el final del turno`);
        break;
      }
      case 'pump':
      case 'grant': {
        const val = (v) => (v.endsWith('x') ? (v[0] === '-' ? -e.x : e.x) : parseInt(v, 10) || 0);
        const one = e.it ? st.cards[it.obj] || srcCard : srcCard;
        const cs = e.self || e.it ? (one?.z === 'battlefield' ? [one] : []) : e.all ? permsFor(st, e.all, P, srcCard, ctx) : [tg];
        for (const c of cs) {
          if (e.t === 'pump') c.pump = { p: (c.pump?.p || 0) + val(e.p), t: (c.pump?.t || 0) + val(e.tt) };
          if (e.kw?.length) c.gain = [...new Set([...(c.gain || []), ...e.kw])];
        }
        const who = cs.length === 1 ? nameFor(st, cs[0], ctx) : `${cs.length} permanentes`;
        const gains = e.kw?.length ? `gana${cs.length === 1 ? '' : 'n'} ${e.kw.map(kwName).join(', ')}` : '';
        const pt = e.t === 'pump' ? `obtiene${cs.length === 1 ? '' : 'n'} ${e.p.replace('x', e.x)}/${e.tt.replace('x', e.x)}` : '';
        say(`${who} ${[pt, gains].filter(Boolean).join(' y ')} hasta el final del turno`);
        break;
      }
      case 'extraLand':
        P.extraLands = (P.extraLands || 0) + e.n;
        say(`${P.name} puede jugar ${e.n === 1 ? 'una tierra más' : `${e.n} tierras más`} este turno`);
        break;
      case 'fog':
        st.fog = st.turn.n;
        say('se previene todo el daño de combate de este turno');
        break;
      case 'shield': {
        const to = e.self ? (srcCard?.z === 'battlefield' ? { c: srcCard.iid } : null) : e.who === 'you' ? { p: P.id } : e.ref?.p ? { p: e.ref.p } : e.ref?.c ? { c: e.ref.c } : null;
        if (!to) break;
        (st.shields ||= []).push({ ...to, left: e.n === 'all' ? 9999 : e.n });
        say(`${e.n === 'all' ? 'se previene todo el daño' : `se previenen los próximos ${e.n} de daño`} que se haría a ${to.p ? pname(st, to.p) : nameFor(st, st.cards[to.c], ctx)} este turno`);
        break;
      }
      case 'sacrifice':
        if (srcCard?.z === 'battlefield') {
          const nm = nameFor(st, srcCard, ctx);
          moveTo(st, srcCard, 'graveyard', ctx);
          say(`${P.name} sacrifica ${nm}`);
        }
        break;
      case 'attach': {
        // Equipar: el equipo se anexa a la criatura (solo a una tuya)
        if (srcCard?.z !== 'battlefield') {
          warn('el equipo ya no está en el campo.');
          break;
        }
        if (!creatureNow(ctx.getDef(tg.def), tg) || (tg.ctrl !== P.id && rulesOn(st.settings))) {
          warn(`no puede equipar a ${nameFor(st, tg, ctx)} (tiene que ser una criatura tuya).`);
          break;
        }
        srcCard.attach = tg.iid;
        say(`${nameFor(st, srcCard, ctx)} equipa a ${nameFor(st, tg, ctx)}`);
        break;
      }
      case 'mana': {
        const got = addMana(st, P, e.mana, 0, ctx);
        if (got) say(`añade ${got} a la reserva de ${P.name}${manaOptions(e.mana, commanderIdentity(st, P.id, ctx.getDef)).length > 1 ? ' (si querías otro color, cámbialo en tu reserva)' : ''}`);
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
  if (from === 0 || !st.pendingFx) for (const r of it.rest || []) warn(`hazlo a mano: «${short(r.replace(/~/g, srcName))}»`);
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
      delete c.gain;
      delete c.dtouch;
      delete c.crew; // la tripulación dura hasta el final del turno
      delete c.dbl;
    }
  st.fog = null;
  st.shields = [];
  const next = nextAlive(st, st.turn.active);
  st.turn.n++;
  st.turn.active = next;
  statTurn(st, st.turn.n, next);
  st.turn.prio = null;
  st.turn.passed = [];
  for (const p of st.players) {
    p.lands = 0;
    p.extraLands = 0;
  }
  for (const iid of st.zones[next].battlefield) {
    const c = st.cards[iid];
    c.tapped = false;
    c.sick = false;
  }
  st.turn.phase = 1; // el paso de enderezar se hace automáticamente
  log(st, `Turno ${st.turn.n}: ${pname(st, next)}. Endereza sus permanentes.`, { k: 'turn', by: next });
  raise(st, { type: 'phase', phase: 'upkeep' }, ctx);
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
    if (skip) log(st, `${pname(st, act)} no roba en su primer turno (partida a dos).`, { k: 'nodraw', by: act });
    else {
      const got = drawN(st, act, 1, ctx);
      log(st, got ? `${pname(st, act)} roba por el turno.` : `${pname(st, act)} no puede robar: su biblioteca está vacía.`, { k: got ? '' : 'warn' });
    }
  }
  if (['upkeep', 'draw', 'main1', 'combat', 'end'].includes(k)) raise(st, { type: 'phase', phase: k }, ctx);
  if (k === 'block') {
    startBlocks(st, ctx);
    // Si nadie tiene que decidir, se pasa directamente al daño
    if (st.combat && !blocksPending(st, ctx)) return advance(st, ctx);
  }
  if (k === 'damage') {
    if (autoOn(st.settings)) combatDamage(st, ctx);
    else if (attackers(st).length) log(st, 'Daño de combate: hacedlo a mano (modo manual).', { k: 'combat' });
  }
  if (k === 'endcombat') clearCombat(st);
  if (k === 'cleanup') cleanupHand(st, ctx);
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
  // Cartas reveladas: a quien deba verlas le llega SOLO esa carta (qué carta es y su sitio en la mano), con un
  // identificador del revelado (no el de la carta); el dueño sabe cuáles tiene reveladas y a quién
  for (const r of liveShown(st)) {
    const c = st.cards[r.iid];
    if (r.owner === pid) (zones[pid].myShown ||= []).push({ iid: r.iid, to: r.to, until: r.until });
    else if (r.to === 'all' || r.to.includes(pid)) (zones[r.owner].shown ||= []).push({ rid: r.rid, pos: st.zones[r.owner].hand.indexOf(r.iid), def: c.def, face: c.face || 0 });
  }
  return {
    v: st.v,
    me: pid,
    settings: st.settings,
    players: st.players,
    zones,
    cards,
    stack: st.stack,
    turn: st.turn,
    combat: st.combat || null,
    stats: st.stats || null,
    fog: st.fog ?? null, // niebla de este turno (para la vista previa de los bloqueos)
    shields: (st.shields || []).filter((x) => x.left > 0), // daño que se previene este turno (escudos): público
    combatFx: st.combatFx || null, // golpes del último combate (animación)
    dmgSplit: st.dmgSplit || null, // daño de combate por repartir (público: todos ven quién reparte)
    shuf: { ...(st.shuf || {}) }, // cuántas veces ha barajado cada jugador (animación; sin el orden)
    cmdIn: st.cmdIn || null, // el último comandante que ha entrado en el campo (sonido)
    died: st.died || [], // últimas criaturas muertas por daño (animación)
    pendingTrig: st.pendingTrig || [],
    gid: st.gid,
    // Elecciones pendientes (regla de leyendas, descartarse): del descarte no se envía qué cartas hay
    pendingChoice: (st.pendingChoice || []).map((x) => (x.kind === 'discard' ? { id: x.id, kind: x.kind, pid: x.pid, n: x.n, max: x.max } : x)),
    log: st.log.filter((e) => !e.to || e.to.includes(pid)).slice(-120),
    reveal: st.reveal,
    over: st.over,
  };
}

export function defIdsInView(view) {
  const s = new Set();
  for (const c of Object.values(view.cards)) if (c.def) s.add(c.def);
  if (view.reveal) for (const r of view.reveal.list) s.add(r.def);
  for (const z of Object.values(view.zones || {})) for (const r of z.shown || []) s.add(r.def);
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

const GFX_OPS = ['destroy', 'exile', 'hand', 'shuffle', 'tap', 'untap', 'counters', 'uncounters', 'pump', 'damage'];
const ACTIONS = {
  // Efecto global sobre el campo («destruir todas las criaturas», «+1/+1 a mis criaturas»…), en UNA sola acción (y un
  // solo «Deshacer»). La interfaz elige los permanentes (a.iids) y qué hacer (a.op); aquí solo se toca el campo de
  // batalla, que es público: nunca manos ni bibliotecas. Las criaturas que se queden con resistencia 0 o daño letal
  // van al cementerio con las acciones basadas en estado (checkState, tras la acción).
  globalFx(st, P, a, ctx) {
    const op = String(a.op || '');
    if (!GFX_OPS.includes(op)) return err('Efecto desconocido');
    const cs = [...new Set(Array.isArray(a.iids) ? a.iids.slice(0, 300) : [])].map((i) => st.cards[i]).filter((c) => c && c.z === 'battlefield');
    if (!cs.length) return err('No hay ningún permanente al que aplicarlo');
    const n = clampInt(a.n, 1, 0, 99);
    const x = clampInt(a.x, 0, -99, 99);
    const k = String(a.k || '+1/+1').trim().slice(0, 24) || '+1/+1';
    const label = String(a.label || '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'efecto global';
    const others = new Set(cs.filter((c) => c.ctrl !== P.id).map((c) => c.ctrl));
    const libs = new Set();
    for (const c of cs) {
      if (op === 'destroy') moveTo(st, c, 'graveyard', ctx);
      else if (op === 'exile') moveTo(st, c, 'exile', ctx);
      else if (op === 'hand') moveTo(st, c, 'hand', ctx);
      else if (op === 'shuffle') {
        if (!c.tok) libs.add(c.owner);
        moveTo(st, c, 'library', ctx);
      } else if (op === 'tap') tapCard(st, c, ctx);
      else if (op === 'untap') {
        c.tapped = false;
        delete c.manaGot;
      } else if (op === 'counters') c.ctr[k] = (c.ctr[k] || 0) + n;
      else if (op === 'uncounters') {
        const v = Math.max(0, (c.ctr[k] || 0) - n);
        if (v) c.ctr[k] = v;
        else delete c.ctr[k];
      } else if (op === 'pump') c.pump = { p: (c.pump?.p || 0) + x, t: (c.pump?.t || 0) + x };
      else if (op === 'damage' && n) damageCard(st, c, n, ctx);
    }
    for (const pid of libs) {
      shuf(st.zones[pid].library, ctx.rng);
      shuffled(st, pid);
    }
    const msg = `${P.name}: ${label} (${cs.length})`;
    // Todos reciben una notificación (gfx); si toca permanentes de otros, además se avisa (no se bloquea)
    log(st, `${msg}.`, { k: 'stack', by: P.id, gfx: msg });
    if (others.size) log(st, `Aviso: el efecto global de ${P.name} afecta a permanentes de ${[...others].map((pid) => pname(st, pid)).join(', ')}.`, { k: 'warn', by: P.id });
  },
  // Ajustes de la sala durante la partida (solo el anfitrión): avisos de acciones fuera de fase
  roomSet(st, P, a, ctx) {
    const e = roomSetting(st, P, a, ctx);
    if (e) return err(e);
  },
  chat(st, P, a) {
    const t = String(a.text || '').slice(0, 200).trim();
    if (!t) return err('Mensaje vacío');
    log(st, `${P.name}: ${t}`, { k: 'chat', by: P.id });
  },

  draw(st, P, a, ctx) {
    const n = clampInt(a.n, 1, 1, 60);
    // Robar a mano: en tu paso de robar (si una carta te hace robar, se fuerza y se avisa a todos)
    const outOfStep = !(st.turn.active === P.id && PHASES[st.turn.phase].k === 'draw');
    if (outOfStep) {
      // Puede ser legal por el efecto de una carta: solo se informa (y las cartas se cuentan, nunca se nombran)
      const stop = ruleCheck(st, P, a, [{ code: 'phase', me: st.turn.active === P.id ? 'Solo se roba en tu paso de robar' : 'No es tu turno: solo se roba en tu paso de robar', all: `roba fuera de su paso de robar` }], `ha robado ${n === 1 ? '1 carta' : `${n} cartas`} fuera de la fase de robo`);
      if (stop) return err(stop);
    }
    const k = drawN(st, P.id, n, ctx);
    log(st, `${P.name} roba ${k === 1 ? '1 carta' : k + ' cartas'}.`, { by: P.id });
    if (k < n) log(st, `${P.name} intentó robar con la biblioteca vacía.`, { k: 'warn', by: P.id });
  },

  shuffle(st, P, a, ctx) {
    shuf(st.zones[P.id].library, ctx.rng);
    shuffled(st, P.id);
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
    if (a.to === 'library' && a.shuffle) {
      shuf(st.zones[c.owner].library, ctx.rng);
      shuffled(st, c.owner);
    }
  },

  // Jugar una tierra desde la mano
  play(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'hand' || c.zp !== P.id) return err('La tierra tiene que estar en tu mano');
    // Una tierra por turno (más las que permitan sus cartas), en tu fase principal y con la pila vacía
    const lnm = nameFor(st, { ...c, down: false }, ctx);
    const stop = ruleCheck(st, P, a, landIssues(st, P.id, ctx.getDef, PHASES[st.turn.phase].k), (ps) => {
      const why = [whyText(ps), ps.some((p) => p.code === 'count') ? `después de haber jugado ${P.lands === 1 ? 'otra tierra' : `${P.lands} tierras`} este turno` : ''].filter(Boolean).join(' y ');
      return why ? `ha jugado ${lnm} ${why}` : null;
    });
    if (stop) return err(stop);
    moveTo(st, c, 'battlefield', ctx, { ctrl: P.id });
    c.sick = false;
    P.lands++;
    log(st, `${P.name} juega ${nameFor(st, c, ctx)}${c.tapped ? ' (entra girada: no da maná este turno)' : ''}.`, { by: P.id });
  },

  cast(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (!['hand', 'command', 'graveyard', 'exile', 'library'].includes(c.z)) return err('No se puede lanzar desde ahí');
    const d = ctx.getDef(c.def);
    const t = typeNow(d, c);
    if (isLand(d, c.face) && !/\b(Creature|Artifact|Enchantment|Instant|Sorcery|Planeswalker|Battle)\b/.test(t))
      return err('Las tierras no se lanzan: usa «Jugar tierra»');
    const from = c.z;
    const owner = player(st, c.owner);
    const nm0 = nameFor(st, c, ctx);
    // Efectos del hechizo con los objetivos elegidos (antes de ponerlo en la pila: no puede apuntarse a sí mismo)
    const parsed = a.auto === false || !autoOn(st.settings) ? null : castEffects(d, c.face);
    const bound = parsed && (parsed.fx.length || parsed.rest.length) ? bindFx(st, parsed, a, ctx) : null;
    // Reglas: prioridad y objetivos protegidos (antimaleficio, velo, protección). Guarda: se paga con el coste.
    const problems = [];
    if (st.stack.length && st.turn.prio !== P.id) problems.push({ me: 'No tienes la prioridad: espera a que te la pasen', all: `lanza ${nm0} sin tener la prioridad` });
    // Momento: lo que no es instantáneo ni tiene destello, en tu turno, en tu fase principal y con la pila vacía
    problems.push(...castTiming(st, P.id, c, ctx.getDef, PHASES[st.turn.phase].k));
    const wards = bound ? targetProblems(st, bound.fx, { ctrl: P.id, colors: colorsOf(d), typeLine: t }, ctx, problems) : [];
    // Fuera de su momento (lo que no es instantáneo ni tiene destello): se avisa a todos con el nombre del hechizo
    const stop = ruleCheck(st, P, a, problems, (ps) => (whyText(ps) ? `ha lanzado ${nm0} ${whyText(ps)}` : null));
    if (stop) return err(stop);
    // Coste: el de maná o el alternativo (retrospectiva, evocar), más estímulo e impuesto de comandante,
    // menos afinidad y lo que abaratan tus permanentes; excavar y convocar ayudan a pagarlo.
    const tax = from === 'command' && c.cmd && owner ? (owner.cmdTax[c.iid] || 0) * 2 : 0;
    const sc = spellCost(st, P.id, c, ctx.getDef, { from, kick: !!a.kick, evoke: !!a.evoke, tax });
    const wardMana = wards.map((w) => w.mana || '').join('');
    let payTxt = '';
    if (manaOn(st) && !a.free) {
      const gy = st.zones[P.id].graveyard;
      const delve = sc.opts.delve && Array.isArray(a.delve) ? [...new Set(a.delve)].filter((i) => i !== c.iid && gy.includes(i)).slice(0, 40) : [];
      const nDelve = Math.min(delve.length, parseCost(sc.str + wardMana, clampInt(a.x, 0, 0, 99), sc.extra, sc.reduce).generic);
      const conv = sc.opts.convoke && Array.isArray(a.convoke) ? [...new Set(a.convoke)].map((i) => st.cards[i]).filter((x) => x && x.z === 'battlefield' && x.ctrl === P.id && !x.tapped && !x.down && creatureNow(ctx.getDef(x.def), x)) : [];
      const pay = payMana(st, P, sc.str + wardMana, { x: a.x, extra: sc.extra, reduce: sc.reduce + nDelve, convoke: conv }, ctx);
      if (!pay.ok) return err(`No tienes maná suficiente para ${nm0}: te falta ${pay.missing}${wardMana ? ` (contando la guarda de ${wards.filter((w) => w.mana).map((w) => w.name).join(', ')})` : ''}`);
      const gone = delve.slice(0, nDelve).map((i) => (moveTo(st, st.cards[i], 'exile', ctx), nameFor(st, st.cards[i], ctx)));
      payTxt = [pay.txt, gone.length ? `excava ${gone.join(', ')}` : ''].filter(Boolean).join(', ');
    } else if (manaOn(st)) log(st, `Aviso: ${P.name} lanza ${nm0} sin pagar su coste de maná${wardMana ? ' ni la guarda' : ''}.`, { k: 'warn', by: P.id });
    else if (wardMana) log(st, `${nm0}: hay que pagar la guarda ${wardMana} (a mano) o se contrarresta.`, { k: 'warn' });
    payWards(st, P, wards, nm0);
    for (const m of sc.manual) log(st, `${nm0}: hazlo a mano: «${short(m)}».`, { k: 'warn' });
    moveTo(st, c, 'stack', ctx);
    c.ctrl = P.id;
    const it = { sid: 's' + st.nid++, kind: 'spell', iid: c.iid, ctrl: P.id, from };
    if (bound) Object.assign(it, { fx: bound.fx, rest: bound.rest, fxText: bound.text });
    // «If this spell was kicked, ...»: solo hay que hacerlo (a mano) si se pagó el estímulo
    if (it.rest && !sc.kicked) it.rest = it.rest.filter((r) => !/^if ~ was kicked\b/i.test(r));
    it.x = clampInt(a.x, 0, 0, 99);
    if (sc.alt === 'flashback') it.flashback = true;
    if (sc.evoked) it.evoked = true;
    if (sc.kicked) it.kicked = true;
    if (a.force && problems.length) it.forced = true;
    // Criatura 0/0: quien la lanza ha elegido si se queda en el campo o va al cementerio al resolverse
    if (a.zero === 'field' || a.zero === 'grave') it.zero = a.zero;
    st.stack.push(it);
    raise(st, { type: 'cast', pid: P.id, card: c, typeLine: typeNow(d, c) }, ctx);
    let extra = '';
    if (from === 'command' && c.cmd && owner) {
      owner.cmdTax[c.iid] = (owner.cmdTax[c.iid] || 0) + 1;
      const tax = (owner.cmdTax[c.iid] - 1) * 2;
      extra = tax ? ` desde la zona de mando (impuesto de comandante: +${tax})` : ' desde la zona de mando';
    } else if (from !== 'hand') extra = ` desde ${from === 'library' ? 'la biblioteca' : 'el ' + ZONE_NAMES[from]}`;
    const how = sc.notes.filter((n) => !/^impuesto/.test(n));
    log(st, `${P.name} lanza ${nameFor(st, c, ctx)}${extra}${how.length ? ` con ${how.join(', ')}` : ''}${payTxt ? ` (${payTxt})` : ''}${it.fxText ? `: ${it.fxText}` : ''}.`, { k: 'stack', by: P.id, ...(c.down ? {} : { cast: { def: c.def, face: c.face || 0, iid: c.iid } }) });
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
    // Reglas: prioridad (las de maná no la necesitan) y objetivos protegidos; la guarda se paga con el coste
    // En modo manual la habilidad va a la pila solo con su texto: se resuelve a mano
    const bound = ab.mana ? null : autoOn(st.settings) ? bindFx(st, ab, a, ctx) : { fx: [], rest: [], text: '' };
    const problems = [];
    if (!ab.mana && st.stack.length && st.turn.prio !== P.id) problems.push({ me: 'No tienes la prioridad: espera a que te la pasen', all: `activa ${nm} sin tener la prioridad` });
    problems.push(...abilityTiming(st, P.id, ab, PHASES[st.turn.phase].k, nm));
    if (c.ctrl === P.id) problems.push(...tapIssues(st, c, ab, ctx.getDef)); // girada o con mareo
    const wards = bound ? targetProblems(st, bound.fx, sourceOf(st, c, ctx.getDef, P.id), ctx, problems) : [];
    const stop = ruleCheck(st, P, a, problems);
    if (stop) return err(stop);
    const manaStr = (ab.cost.mana || '') + wards.map((w) => w.mana || '').join('');
    // El maná del coste se paga primero: si no llega, no se activa (la propia carta no paga si se gira)
    if (manaStr && manaOn(st) && !a.free) {
      const pay = payMana(st, P, manaStr, { x: a.x, skip: ab.cost.tap ? c.iid : null }, ctx);
      if (!pay.ok) return err(`No tienes maná suficiente para activar ${nm}: te falta ${pay.missing}${manaStr !== (ab.cost.mana || '') ? ' (contando la guarda)' : ''}`);
      paid.push(pay.txt);
    } else if (manaStr) {
      paid.push(`${manaStr} sin pagar`);
      if (manaOn(st)) warns.push(`${P.name} activa ${nm} sin pagar su coste de maná`);
    }
    payWards(st, P, wards, nm);
    if (c.ctrl !== P.id) warns.push(`no controlas ${nm}`);
    if (ab.cost.tap) {
      tapCard(st, c, ctx);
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
    for (const w of warns) log(st, `Aviso: ${w}.`, { k: 'warn', by: P.id });
    const costTxt = paid.length ? ` (${paid.join(', ')})` : '';
    if (ab.mana) {
      // Habilidad de maná: no usa la pila; el maná va a la reserva
      const before = { ...(P.pool || emptyPool()) };
      const got = manaOn(st) ? addMana(st, P, ab.fx.find((x) => x.t === 'mana').mana, a.opt, ctx) : '';
      // Se recuerda qué maná dio (y en qué paso) por si el jugador se arrepiente y lo recupera («unmana»)
      const bundle = Object.keys(P.pool).flatMap((m) => Array(Math.max(0, P.pool[m] - (before[m] || 0))).fill(m));
      if (bundle.length && ab.cost.tap && !ab.cost.sacSelf) c.manaGot = { m: bundle, at: manaStamp(st) };
      log(st, `${P.name} activa ${nm}${costTxt}: ${got ? `añade ${got}` : ab.fx.filter((x) => x.t === 'mana').map((x) => describe(x)).join(', ')}.`, { by: P.id });
      // «Cuando ese maná se gaste en…» (Path of Ancestry): depende de en qué se gaste, se recuerda y se hace a mano
      const later = ab.side && ab.rest.find((r) => /when(?:ever)? that mana is spent/i.test(r));
      if (later) log(st, `${nm}: si ese maná se gasta como dice la carta, hazlo a mano: «${later.replace(/~/g, nm)}»`, { by: P.id });
      // Lo demás que haga (tierras de dolor y talismanes: daño) se aplica al momento
      else if (ab.side && autoOn(st.settings)) {
        const sideFx = bindFx(st, { fx: ab.fx.filter((x) => x.t !== 'mana'), rest: ab.rest }, {}, ctx);
        applyFx(st, { ctrl: P.id, src: c.iid, srcName: nm, fx: sideFx.fx, rest: sideFx.rest }, ctx);
      }
      if (ab.cost.sacSelf) moveTo(st, c, 'graveyard', ctx);
      return;
    }
    st.stack.push({ sid: 's' + st.nid++, kind: 'ability', src: c.iid, srcName: nm, ctrl: P.id, text: ab.text, fx: bound.fx, rest: bound.rest, fxText: bound.text, ...(a.force && problems.length ? { forced: true } : {}) });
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
    // Los disparos no necesitan la prioridad; las habilidades activadas sí
    if (!a.trigger && st.stack.length && st.turn.prio !== P.id) {
      const stop = ruleCheck(st, P, a, [{ me: 'No tienes la prioridad: espera a que te la pasen', all: `pone una habilidad en la pila sin tener la prioridad` }]);
      if (stop) return err(stop);
    }
    st.stack.push({ sid: 's' + st.nid++, kind, src: a.iid || null, srcName: srcName || 'efecto', ctrl: P.id, text });
    log(st, `${P.name} pone en la pila ${kind === 'trigger' ? 'un disparo' : 'una habilidad'} de ${srcName || 'un efecto'}: ${short(text)}`, { k: 'stack', by: P.id });
    afterStackAdd(st, P.id, ctx);
  },

  // «Acciones» de un instantáneo o conjuro ya lanzado: quien lo lanzó aplica a mano lo que hace la carta (daño a un
  // jugador o a una criatura, destruir, exiliar o devolver un permanente, ganar o perder vidas, robar). Pasa por los
  // mismos efectos que la resolución automática, así que cuenta para las estadísticas (daño, quién elimina a quién…).
  spellFx(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.owner !== P.id && c.ctrl !== P.id) return err('Solo quien la lanzó puede usar sus acciones');
    const t = String(a.t || '');
    const KIND = { damage: 'pc', destroy: 'c', exile: 'c', bounce: 'c', gain: 'p', lose: 'p', draw: 'p', grant: 'c', pump: 'c', shield: 'pc' };
    if (!KIND[t]) return err('Acción no válida');
    const ref = a.ref && (a.ref.p ? { p: String(a.ref.p) } : a.ref.c ? { c: String(a.ref.c) } : null);
    if (!ref || !KIND[t].includes(ref.p ? 'p' : 'c')) return err('Elige a quién afecta');
    const tg = ref.p ? player(st, ref.p) : st.cards[ref.c];
    if (!tg || (ref.p && tg.out) || (ref.c && tg.z !== 'battlefield')) return err('Ese objetivo ya no está');
    const n = ['destroy', 'exile', 'bounce', 'grant', 'pump', 'shield'].includes(t) ? 1 : clampInt(a.n, 0, 1, 99);
    if (!n) return err('Escribe cuánto');
    // Habilidades hasta el final del turno (lo que entiende la app: se ven sobre la carta y cuentan en las reglas)
    const kw = t === 'grant' ? [...new Set((Array.isArray(a.kw) ? a.kw : []).map(String))].filter((k) => GRANT_KW.includes(k)) : [];
    if (t === 'grant' && !kw.length) return err('Elige qué habilidad gana');
    const pp = clampInt(a.p, 0, -20, 20);
    const tt = clampInt(a.tt, 0, -20, 20);
    if (t === 'pump' && !pp && !tt) return err('Escribe cuánto cambia la fuerza o la resistencia');
    if (['grant', 'pump'].includes(t) && !creatureNow(ctx.getDef(tg.def), tg)) return err('Solo a criaturas');
    if (t === 'damage' && ref.c && !creatureNow(ctx.getDef(tg.def), tg) && !/\b(Planeswalker|Battle)\b/.test(typeNow(ctx.getDef(tg.def), tg))) return err('Solo se hace daño a criaturas, planeswalkers y batallas');
    const wasOn = ref.c ? tg.z : null;
    const e2 = t === 'grant' ? { kw } : t === 'pump' ? { p: (pp < 0 ? '' : '+') + pp, tt: (tt < 0 ? '' : '+') + tt } : t === 'shield' ? { n: 'all' } : { n };
    applyFx(st, { ctrl: P.id, src: c.iid, kind: 'spell', forced: true, fx: [{ t, tg: true, ref, ...e2 }] }, ctx);
    if (ref.p && t === 'lose' && tg.id !== P.id) statDamage(st, P.id, { p: tg }, n);
    if (ref.p && t === 'gain') statHeal(st, P.id, tg.id, n);
    if (ref.c && wasOn === 'battlefield' && tg.z !== 'battlefield' && ['destroy', 'exile', 'bounce'].includes(t)) {
      statCount(st, P.id, 'removed');
      if (st.stats && tg.ctrl !== P.id) {
        const s = (st.stats.p[P.id].rem ||= {});
        s[tg.ctrl] = (s[tg.ctrl] || 0) + 1;
      }
    }
    checkState(st, ctx);
  },

  // Decidir un disparo pendiente: objetivos, X, efectos marcados... o no usarlo (skip)
  trigger(st, P, a, ctx) {
    const list = st.pendingTrig || [];
    const i = list.findIndex((t) => t.id === a.id);
    if (i < 0) return err('Ese disparo ya no está pendiente');
    const pt = list[i];
    if (pt.pid !== P.id && !(ctx.isHost(P.id) && a.skip)) return err('Ese disparo es de otro jugador');
    const t = triggeredAbilities(ctx.getDef(pt.def), pt.face)[pt.tidx];
    if (!a.skip && t) {
      // Objetivos protegidos: se comprueban igual que al lanzar (la guarda de los disparos se avisa)
      const problems = [];
      const b = bindFx(st, t, a, ctx);
      const src = sourceOf(st, st.cards[pt.src] || { def: pt.def, face: pt.face, z: 'graveyard' }, ctx.getDef, pt.pid);
      const wards = targetProblems(st, b.fx, src, ctx, problems);
      const stop = ruleCheck(st, P, a, problems);
      if (stop) return err(stop);
      for (const w of wards) log(st, `Disparo de ${pt.srcName}: ${w.name} tiene guarda (${w.mana || (w.life ? `${w.life} vidas` : w.other)}). Si no se paga, se contrarresta: hacedlo a mano.`, { k: 'warn' });
    }
    list.splice(i, 1);
    if (a.skip || !t) return log(st, `Disparo de ${pt.srcName}: ${P.name} no lo usa${t && !t.optional ? ' (lo hace a mano)' : ''}.`, { k: 'stack', by: P.id });
    pushTrigger(st, { ...pt, ctrl: pt.pid }, t, a, ctx);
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
    // Si alguien tenía que decidir si contrarresta, se contrarresta
    const top = st.stack[st.stack.length - 1];
    const ch = (st.pendingChoice || []).find((x) => x.kind === 'counter' && x.sid === top.sid);
    if (ch) st.pendingChoice = st.pendingChoice.filter((x) => x !== ch);
    if (top.counterOk === undefined) top.counterOk = true;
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
        const r = spellAway(st, it, to, ctx);
        const dest = r?.z || to;
        log(st, `${P.name} retira ${nm} de la pila${r ? ` (va a${dest === 'hand' ? ' la mano' : dest === 'library' ? ' la biblioteca' : 'l ' + ZONE_NAMES[dest]}${it.flashback ? ': retrospectiva' : ''})` : ''}.`, { k: 'stack', by: P.id });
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
    autoKeep(st, P, ctx);
    if (st.dmgSplit) return err(`Esperando a que ${splitPendingNames(st)} reparta el daño de combate`);
    if (blocksPending(st, ctx)) {
      if (!a.force) return err(`Esperando a que ${pendingNames(st, ctx)} decida los bloqueos`);
      log(st, `${P.name} sigue sin esperar los bloqueos de ${pendingNames(st, ctx)}.`, { k: 'warn', by: P.id });
    }
    const tp = trigPending(st, ctx);
    if (tp.length) {
      if (!a.force) return err(`Falta que ${[...new Set(tp.map((t) => pname(st, t.pid)))].join(', ')} decida sus disparos`);
      log(st, `${P.name} sigue sin esperar los disparos pendientes (se descartan).`, { k: 'warn', by: P.id });
      st.pendingTrig = [];
    }
    const e2 = settleChoices(st, P, a, ctx);
    if (e2) return err(e2);
    advance(st, ctx);
  },

  // Saltar a una fase posterior del mismo turno
  phase(st, P, a, ctx) {
    const e = canDriveTurn(st, P, ctx);
    if (e) return err(e);
    autoKeep(st, P, ctx);
    const target = clampInt(a.to, -1, 0, PHASES.length - 1);
    if (target <= st.turn.phase) return err('Solo puedes avanzar a una fase posterior');
    const n = st.turn.n;
    if (st.dmgSplit) return err(`Esperando a que ${splitPendingNames(st)} reparta el daño de combate`);
    if (blocksPending(st, ctx)) return err(`Esperando a que ${pendingNames(st, ctx)} decida los bloqueos`);
    if (trigPending(st, ctx).length) return err('Antes hay que decidir los disparos pendientes');
    const e2 = settleChoices(st, P, a, ctx);
    if (e2) return err(e2);
    // Se para si alguien tiene que decidir bloqueos, si un disparo va a la pila o si hay que elegir algo
    while (st.turn.phase < target && st.turn.n === n && !blocksPending(st, ctx) && !st.dmgSplit) {
      advance(st, ctx);
      flushTriggers(st, ctx);
      legendRule(st, ctx);
      if (st.stack.length || trigPending(st, ctx).length || choicesPending(st, ctx).length) break;
    }
  },

  endTurn(st, P, a, ctx) {
    const e = canDriveTurn(st, P, ctx);
    if (e) return err(e);
    autoKeep(st, P, ctx);
    const n = st.turn.n;
    if (st.dmgSplit) return err(`Esperando a que ${splitPendingNames(st)} reparta el daño de combate`);
    if (blocksPending(st, ctx)) return err(`Esperando a que ${pendingNames(st, ctx)} decida los bloqueos`);
    if (trigPending(st, ctx).length) return err('Antes hay que decidir los disparos pendientes');
    const e2 = settleChoices(st, P, a, ctx);
    if (e2) return err(e2);
    while (st.turn.n === n && !blocksPending(st, ctx) && !st.dmgSplit) {
      advance(st, ctx);
      flushTriggers(st, ctx);
      legendRule(st, ctx);
      if (st.stack.length || trigPending(st, ctx).length || choicesPending(st, ctx).length) break;
    }
  },

  untapAll(st, P, a, ctx) {
    // Con las reglas, las tierras que han entrado giradas este turno siguen giradas
    const keep = rulesOn(st.settings) ? st.zones[P.id].battlefield.filter((i) => enteredTapped(st, st.cards[i], ctx)) : [];
    const was = st.zones[P.id].battlefield.filter((i) => st.cards[i].tapped && !keep.includes(i)).length;
    for (const iid of st.zones[P.id].battlefield) if (!keep.includes(iid)) st.cards[iid].tapped = false;
    if (was && PHASES[st.turn.phase].k !== 'untap') offPhase(st, P, `ha enderezado ${was === 1 ? '1 permanente' : `${was} permanentes`} fuera del paso de enderezar`);
    log(st, `${P.name} endereza todos sus permanentes${keep.length ? ` (menos ${keep.map((i) => nameFor(st, st.cards[i], ctx)).join(', ')}, que ha${keep.length > 1 ? 'n' : ''} entrado girada${keep.length > 1 ? 's' : ''} este turno)` : ''}.`, { by: P.id });
  },

  // Sacrificar un permanente tuyo: va al cementerio de su dueño (las fichas dejan de existir) y dispara lo que
  // tenga que disparar al morir o al dejar el campo
  sacrifice(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield') return err('Esa carta ya no está en el campo');
    if (c.ctrl !== P.id) return err('Solo puedes sacrificar tus permanentes');
    const nm = nameFor(st, c, ctx);
    moveTo(st, c, 'graveyard', ctx);
    log(st, `${P.name} sacrifica ${nm}.`, { by: P.id });
  },

  // Hacer daño a mano a una criatura o un planeswalker (lo demás lo deciden las reglas: si es letal, muere)
  hurt(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield') return err('Esa carta ya no está en el campo');
    const n = clampInt(a.n, 0, 1, 999);
    if (!n) return err('Escribe cuánto daño');
    const d = ctx.getDef(c.def);
    const pw = /\bPlaneswalker\b/.test(typeNow(d, c));
    if (!creatureNow(d, c) && !pw) return err('Solo se hace daño a criaturas y planeswalkers');
    damageCard(st, c, n, ctx);
    statDamage(st, P.id, { c }, n);
    log(st, `${P.name} hace ${n} de daño a ${nameFor(st, c, ctx)}${pw ? ` (queda con ${c.ctr.loyalty || 0} de lealtad)` : ''}.`, { by: P.id, k: 'combat' });
  },

  // Exiliar una carta «con» un permanente tuyo (Duplicant, Oblivion Ring, Banisher Priest...)
  exileWith(st, P, a, ctx) {
    const [src, e1] = cardFor(st, P, a.by);
    if (!src) return err(e1);
    if (src.z !== 'battlefield' || src.ctrl !== P.id) return err('Tiene que ser un permanente tuyo del campo');
    const [c, e2] = cardFor(st, P, a.iid);
    if (!c) return err(e2);
    if (c.iid === src.iid) return err('No puede exiliarse a sí misma');
    if (!['battlefield', 'graveyard'].includes(c.z)) return err('Solo se exilian cartas del campo o de un cementerio');
    const nm = nameFor(st, c, ctx);
    const from = c.z;
    moveTo(st, c, 'exile', ctx);
    if (!st.cards[c.iid]) {
      log(st, `${P.name} exilia ${nm} con ${nameFor(st, src, ctx)} (era una ficha: desaparece).`, { by: P.id });
      return;
    }
    linkExile(st, c, src);
    log(st, `${P.name} exilia ${nm}${from === 'graveyard' ? ' del cementerio' : ''} con ${nameFor(st, src, ctx)}.`, { by: P.id });
  },

  // Devolver al campo una carta exiliada (bajo el control de su dueño), p. ej. al irse Oblivion Ring
  unexile(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'exile') return err('Esa carta ya no está en el exilio');
    const by = st.cards[c.exBy || c.exWas];
    if (c.owner !== P.id && by?.ctrl !== P.id && by?.owner !== P.id) return err('Solo puedes devolver tus cartas o las que exilió un permanente tuyo');
    const nm = nameFor(st, c, ctx);
    moveTo(st, c, 'battlefield', ctx, { ctrl: c.owner });
    delete c.exWas;
    log(st, `${P.name} devuelve ${nm} del exilio al campo de ${pname(st, c.owner)}.`, { by: P.id });
  },

  // Tripular un vehículo (Crew N): se giran criaturas tuyas con fuerza total N o más y la habilidad va a la pila
  crew(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    const d = ctx.getDef(c.def);
    const nm = nameFor(st, c, ctx);
    if (c.z !== 'battlefield' || c.ctrl !== P.id || c.down) return err('Solo puedes tripular tus vehículos del campo');
    const n = crewOf(d, c.face);
    if (n == null) return err(`${nm} no tiene «Tripular»`);
    const ids = [...new Set(Array.isArray(a.crew) ? a.crew.slice(0, 30) : [])];
    const cs = ids.map((i) => st.cards[i]).filter((x) => x && x.z === 'battlefield' && x.ctrl === P.id && x.iid !== c.iid && !x.down && creatureNow(ctx.getDef(x.def), x));
    if (!cs.length) return err('Elige qué criaturas lo tripulan');
    const sts = fieldStatics(st, ctx.getDef);
    const power = cs.reduce((s, x) => s + Math.max(0, charsOf(st, x, ctx.getDef, sts).pn), 0);
    const problems = [];
    if (a.prio !== false && st.stack.length && st.turn.prio !== P.id) problems.push({ me: 'No tienes la prioridad', all: `tripula ${nm} sin tener la prioridad` });
    const tapped = cs.filter((x) => x.tapped);
    if (tapped.length) problems.push({ me: `${tapped.map((x) => nameFor(st, x, ctx)).join(', ')} ya está${tapped.length === 1 ? '' : 'n'} girada${tapped.length === 1 ? '' : 's'}`, all: `tripula ${nm} con criaturas ya giradas` });
    if (power < n) problems.push({ me: `Para tripular ${nm} hace falta fuerza ${n} y las elegidas suman ${power}`, all: `tripula ${nm} con fuerza ${power} (necesita ${n})` });
    const stop = ruleCheck(st, P, a, problems);
    if (stop) return err(stop);
    for (const x of cs) tapCard(st, x, ctx);
    const names = cs.map((x) => nameFor(st, x, ctx)).join(', ');
    st.stack.push({ sid: 's' + st.nid++, kind: 'ability', src: c.iid, srcName: nm, ctrl: P.id, text: `Crew ${n}`, fx: [{ t: 'crew', by: cs.map((x) => x.iid) }], rest: [], fxText: `tripulado por ${names}`, ...(a.force && problems.length ? { forced: true } : {}) });
    log(st, `${P.name} tripula ${nm} (tripular ${n}) girando ${names}.`, { k: 'stack', by: P.id });
    afterStackAdd(st, P.id, ctx);
  },

  tap(st, P, a, ctx) {
    const ids = Array.isArray(a.iids) ? a.iids.slice(0, 100) : [a.iid];
    const cs = ids.map((i) => st.cards[i]).filter((c) => c && c.z === 'battlefield');
    if (!cs.length) return err('Solo se pueden girar permanentes');
    const val = typeof a.tapped === 'boolean' ? a.tapped : !cs[0].tapped;
    // Una tierra que ha entrado girada este turno no se endereza a mano (no da maná hasta su paso de enderezar)
    if (!val) {
      const early = cs.filter((c) => c.tapped && enteredTapped(st, c, ctx));
      const stop = ruleCheck(st, P, a, early.map((c) => ({ me: `${nameFor(st, c, ctx)} ha entrado girada este turno: no se endereza ni da maná hasta tu próximo paso de enderezar`, all: `endereza ${nameFor(st, c, ctx)}, que entró girada este turno` })));
      if (stop) return err(stop);
    }
    const untapped = val ? [] : cs.filter((c) => c.tapped);
    for (const c of cs) {
      if (val) tapCard(st, c, ctx);
      else {
        c.tapped = false;
        delete c.manaGot;
      }
    }
    if (untapped.length && PHASES[st.turn.phase].k !== 'untap') offPhase(st, P, `ha enderezado ${untapped.map((c) => nameFor(st, c, ctx)).join(', ')} fuera del paso de enderezar`);
    const foreign = cs.filter((c) => c.ctrl !== P.id);
    if (foreign.length) log(st, `${P.name} ${val ? 'gira' : 'endereza'} ${foreign.map((c) => nameFor(st, c, ctx)).join(', ')}.`, { by: P.id });
  },

  // Duplicar a mano el daño que haga una carta hasta el final del turno (o dejar de duplicarlo)
  double(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield') return err('Solo las cartas del campo');
    if (c.dbl) delete c.dbl;
    else c.dbl = true;
    log(st, c.dbl ? `${P.name}: ${nameFor(st, c, ctx)} hace el doble de daño hasta el final del turno.` : `${P.name}: ${nameFor(st, c, ctx)} ya no duplica su daño.`, { by: P.id });
  },

  // Repetir el daño de combate que ha hecho una criatura este turno (un efecto que la app no ha aplicado:
  // duplicar su daño, golpear otra vez...). Va a los mismos sitios, si siguen ahí.
  redamage(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    const fx = st.combatFx;
    const hits = fx && fx.turn === st.turn.n ? fx.hits.filter((h) => h.s === c.iid && h.n > 0) : [];
    if (!hits.length) return err('Esta criatura no ha hecho daño de combate este turno');
    const nm = nameFor(st, c, ctx);
    st.combatFx = { id: st.nid++, hits: [], turn: st.turn.n };
    const lines = [];
    for (const h of hits) {
      const T = h.p ? player(st, h.p) : null;
      const tc = h.c ? st.cards[h.c] : null;
      if (T ? T.out : tc?.z !== 'battlefield') continue;
      const n = dealDamage(st, c, T ? { p: T } : { c: tc }, h.n, ctx, { combat: true, raw: true });
      st.combatFx.hits.push({ ...h, n });
      lines.push(`${n} a ${T ? T.name : nameFor(st, tc, ctx)}`);
    }
    log(st, lines.length ? `${P.name} repite el daño de ${nm}: ${lines.join(', ')}.` : `${P.name} quiere repetir el daño de ${nm}, pero ya no está a quien lo hizo.`, { k: 'combat', by: P.id });
    stateChecks(st, ctx);
  },

  // Recuperar el maná: endereza una carta girada para maná y quita de la reserva lo que añadió
  unmana(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.ctrl !== P.id) return err('Solo puedes recuperar el maná de tus cartas');
    const m = manaBack(st, c);
    if (!m) return err('Su maná ya no está en tu reserva (se ha gastado o ha cambiado el paso)');
    for (const x of m) P.pool[x]--;
    c.tapped = false;
    delete c.manaGot;
    log(st, `${P.name} endereza ${nameFor(st, c, ctx)} y quita ${m.map((x) => `{${x}}`).join('')} de su reserva.`, { by: P.id });
  },

  // Atacar (o retirar del ataque). a.to: {p: jugador} | {c: planeswalker o batalla}
  attack(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield' || c.ctrl !== P.id) return err('Solo puedes atacar con tus criaturas');
    const nm = nameFor(st, c, ctx);
    if (!c.att) {
      const to = attackTarget(st, P, a.to, ctx);
      if (!to) return err('No hay nadie a quien atacar');
      // Reglas: en tu turno, al declarar atacantes, y la criatura sin girar, sin mareo, sin defensor...
      const ch = charsOf(st, c, ctx.getDef);
      const stop = ruleCheck(st, P, a, attackIssues(st, P.id, c, ctx.getDef, PHASES[st.turn.phase].k), (ps) =>
        ps.some((p) => p.code === 'turn') ? `ha atacado con ${nameFor(st, c, ctx)} en el turno de otro jugador` : ps.some((p) => p.code === 'phase') ? `ha declarado a ${nameFor(st, c, ctx)} como atacante fuera del paso de declarar atacantes` : null
      );
      if (stop) return err(stop);
      c.att = true;
      c.attTo = to;
      if (!ch.kw.has('vigilance') && !c.tapped) {
        tapCard(st, c, ctx);
        c.attT = true;
      }
      log(st, `${P.name} ataca a ${targetName(st, to, ctx)} con ${nm}.`, { k: 'combat', by: P.id });
      raise(st, { type: 'attack', card: c }, ctx);
    } else {
      c.att = false;
      delete c.attTo;
      delete c.blocked;
      if (c.attT) {
        c.tapped = false;
        c.attT = false;
      }
      for (const b of blockersOf(st, c)) {
        b.blk = false;
        delete b.blkOf;
      }
      log(st, `${P.name} retira del ataque a ${nm}.`, { k: 'combat', by: P.id });
    }
  },

  // Bloquear con una criatura (o dejar de bloquear). a.of: el atacante
  block(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield' || c.ctrl !== P.id) return err('Solo puedes bloquear con tus criaturas');
    if (c.blk) {
      const at = st.cards[c.blkOf];
      c.blk = false;
      delete c.blkOf;
      if (at && !blockersOf(st, at).length) delete at.blocked;
      return log(st, `${P.name} deja de bloquear con ${nameFor(st, c, ctx)}.`, { k: 'combat', by: P.id });
    }
    const atts = attackers(st);
    const at = (a.of && st.cards[a.of]?.att ? st.cards[a.of] : null) || atts.find((x) => defenderOf(st, x) === P.id) || atts[0];
    if (!at) return err('No hay ninguna criatura atacando');
    // Bloqueo a bloqueo no se puede saber si al final serán dos (amenaza): se comprueba el resto
    const stop = ruleCheck(st, P, a, blockProblems(st, [[c, at]], ctx).filter((p) => !/amenaza/.test(p.me)));
    if (stop) return err(stop);
    if (PHASES[st.turn.phase].k !== 'block') offPhase(st, P, `ha bloqueado con ${nameFor(st, c, ctx)} fuera del paso de declarar bloqueadores`);
    const lines = [];
    doBlock(st, P, c, at, ctx, lines);
    log(st, `${P.name} bloquea a ${lines[0]}.`, { k: 'combat', by: P.id });
    if (KW(st, at, ctx, 'Menace') && blockersOf(st, at).length === 1) log(st, `${nameFor(st, at, ctx)} tiene amenaza: hace falta otra criatura para bloquearla.`, { k: 'warn', by: P.id });
  },

  // El defensor decide todos sus bloqueos a la vez. assign: { bloqueador: atacante } (vacío: recibe el daño)
  blocks(st, P, a, ctx) {
    const assign = a.assign && typeof a.assign === 'object' ? a.assign : {};
    const pairs = [];
    for (const [bi, ai] of Object.entries(assign).slice(0, 60)) {
      const b = st.cards[bi];
      const at = st.cards[ai];
      if (!b || b.z !== 'battlefield' || b.ctrl !== P.id || !at?.att) continue;
      pairs.push([b, at]);
    }
    // Bloqueos ilegales (volar, alcance, amenaza, protección...): no se dejan salvo que se fuerce
    const stop = ruleCheck(st, P, a, blockProblems(st, pairs, ctx));
    if (stop) return err(stop);
    if (pairs.length && PHASES[st.turn.phase].k !== 'block') offPhase(st, P, `ha declarado bloqueadores fuera del paso de declarar bloqueadores`);
    for (const iid of st.zones[P.id].battlefield) {
      const c = st.cards[iid];
      if (c.blk) {
        c.blk = false;
        delete c.blkOf;
      }
    }
    for (const at of attackers(st)) if (defenderOf(st, at) === P.id) delete at.blocked;
    const lines = [];
    for (const [b, at] of pairs) doBlock(st, P, b, at, ctx, lines);
    log(st, lines.length ? `${P.name} bloquea: ${lines.join('; ')}.` : `${P.name} no bloquea: recibe el daño.`, { k: 'combat', by: P.id });
    if (st.combat && !st.combat.done.includes(P.id)) st.combat.done.push(P.id);
    // Cuando han decidido todos, el daño se hace solo
    if (PHASES[st.turn.phase].k === 'block' && !blocksPending(st, ctx) && !st.stack.length) advance(st, ctx);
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
    // Para otro jugador (p. ej. un hechizo que da una ficha al jugador que recibe el efecto): suya desde que entra
    const F = a.for && a.for !== P.id ? player(st, a.for) : null;
    if (a.for && a.for !== P.id && (!F || F.out)) return err('Ese jugador ya no está en la partida');
    if (F) {
      for (let i = 0; i < n; i++) {
        const c = mk(st, d.id, F.id, 'battlefield');
        c.tok = true;
        c.z = 'stackgone';
        moveTo(st, c, 'battlefield', ctx, { ctrl: F.id });
        if (a.tapped) c.tapped = true;
      }
      statCount(st, P.id, 'tokens', n);
      const pt = d.power != null && d.toughness != null ? ` ${d.power}/${d.toughness}` : '';
      log(st, `${P.name} crea ${n === 1 ? 'una ficha' : n + ' fichas'} de ${d.name}${pt} para ${F.name}${a.tapped ? (n === 1 ? ' (girada)' : ' (giradas)') : ''}.`, { by: P.id });
      return;
    }
    // «Entra atacando»: solo en el combate de tu turno (no se declaran: ni se giran ni disparan «al atacar»)
    const combat = ['combat', 'attack', 'block', 'damage'].includes(PHASES[st.turn.phase]?.k) && st.turn.active === P.id;
    const to = a.attacking && combat ? attackTarget(st, P, a.to, ctx) : null;
    for (let i = 0; i < n; i++) {
      const c = mk(st, d.id, P.id, 'battlefield');
      c.tok = true;
      c.z = 'stackgone';
      moveTo(st, c, 'battlefield', ctx, { ctrl: P.id });
      if (a.tapped) c.tapped = true;
      if (to && creatureNow(d, c)) {
        c.att = true;
        c.attTo = to;
      }
    }
    statCount(st, P.id, 'tokens', n);
    const pt = d.power != null && d.toughness != null ? ` ${d.power}/${d.toughness}` : '';
    const how = [a.tapped ? (n === 1 ? 'girada' : 'giradas') : '', to ? `atacando a ${targetName(st, to, ctx)}` : ''].filter(Boolean);
    log(st, `${P.name} crea ${n === 1 ? 'una ficha' : n + ' fichas'} de ${d.name}${pt}${how.length ? ` (${how.join(', ')})` : ''}.`, { by: P.id });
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
    const n = clampInt(a.n, 1, 1, 20);
    for (let i = 0; i < n; i++) {
      const t = mk(st, c.def, P.id, 'battlefield');
      t.tok = true;
      t.face = c.face;
      t.z = 'stackgone';
      moveTo(st, t, 'battlefield', ctx, { ctrl: P.id });
      if (a.tapped) t.tapped = true;
    }
    log(st, `${P.name} crea ${n === 1 ? 'una ficha copia' : `${n} fichas copia`} de ${nm}.`, { by: P.id });
  },

  // Repartir el daño de combate de una atacante entre sus bloqueadores (y el defensor si arrolla).
  // a.assign: { c: { iid: n }, def: n }. Con a.auto, el reparto automático (el anfitrión puede hacerlo por otro).
  split(st, P, a, ctx) {
    const ds = st.dmgSplit;
    if (!ds) return err('Ahora no hay daño que repartir');
    const todo = ds.need.filter((x) => !ds.plans[x.src] && (a.iid ? x.src === a.iid : true));
    const mine = todo.filter((x) => x.ctrl === P.id);
    const list = a.auto && ctx.isHost(P.id) ? todo : mine;
    if (!list.length) return err(todo.length ? 'Ese daño lo reparte su controlador' : 'Ese daño ya está repartido');
    for (const e of a.auto ? list : list.slice(0, 1)) {
      const plan = a.auto ? autoSplit(e.power, e.rows, e.trample) : cleanPlan(e.rows, a.assign || {}, e.trample);
      ds.plans[e.src] = plan;
      const src = st.cards[e.src];
      const nm = (iid) => (st.cards[iid] ? nameFor(st, st.cards[iid], ctx) : '—');
      const parts = e.rows.filter((r) => plan.c[r.c] > 0).map((r) => `${plan.c[r.c]} a ${nm(r.c)}`);
      if (plan.def > 0) parts.push(`${plan.def} a ${e.to?.p ? pname(st, e.to.p) : nm(e.to?.c)}`);
      const who = e.ctrl === P.id ? P.name : `${P.name} (por ${pname(st, e.ctrl)})`;
      log(st, `${who} reparte ${splitTotal(plan)} de daño de ${src ? nameFor(st, src, ctx) : '—'}: ${parts.join(', ') || 'nada'}${a.auto ? ' (automático)' : ''}.`, { k: 'combat', by: P.id });
      // Avisos: se aplica igualmente
      for (const w of a.auto ? [] : splitWarnings(e.power, e.rows, plan, e.trample)) log(st, `Aviso: ${P.name}: ${w.charAt(0).toLowerCase()}${w.slice(1)}.`, { k: 'warn', by: P.id });
    }
    runDamage(st, ctx);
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
    // Quién se lo hace (opcional, para las estadísticas): un jugador de la partida, o él mismo
    const S = a.src ? player(st, a.src) : null;
    if (S && d < 0) statDamage(st, S.id, { p: T }, -d);
    if (S && d > 0) statHeal(st, S.id, T.id, d);
    const why = S ? (S.id === T.id ? ' (a sí mismo)' : d < 0 ? ` (daño de ${S.name})` : ` (le cura ${S.name})`) : '';
    log(st, '', { by: P.id, merge: `life:${P.id}:${T.id}:${S?.id || ''}`, d, fmt: (s) => `${T.name}: ${s > 0 ? '+' : ''}${s} vidas${why} (queda en ${T.life})${P.id !== T.id ? ` — ${P.name}` : ''}.` });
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

  // Revelar cartas de tu mano a todos o a un jugador, hasta que las ocultes, hasta el final del turno o mientras
  // sigan en tu mano. Solo esas cartas viajan (y solo a quien deben verlas); el resto de la mano, como dorsos.
  show(st, P, a, ctx) {
    const hand = st.zones[P.id].hand;
    const iids = a.all ? [...hand] : hand.includes(a.iid) ? [a.iid] : [];
    if (!iids.length) return err(a.all ? 'No tienes cartas en la mano' : 'Esa carta no está en tu mano');
    let to = 'all';
    if (a.to && a.to !== 'all') {
      const T = st.players.find((p) => p.id === a.to && p.id !== P.id);
      if (!T) return err('Ese jugador no está en la partida');
      to = [T.id];
    }
    const until = ['hide', 'eot', 'hand'].includes(a.until) ? a.until : 'hide';
    st.shown = (st.shown || []).filter((r) => !iids.includes(r.iid));
    for (const iid of iids) st.shown.push({ rid: st.nid++, iid, owner: P.id, to, until, turn: st.turn.n });
    const names = iids.map((i) => nameFor(st, st.cards[i], ctx));
    const who = to === 'all' ? null : [P.id, ...to];
    const whom = to === 'all' ? '' : ` a ${st.players.find((p) => p.id === to[0]).name}`;
    // El registro, solo para quienes la han visto
    log(st, a.all ? `${P.name} revela su mano${whom}: ${names.join(', ')}.` : `${P.name} revela ${names[0]}${whom}.`, { k: 'show', by: P.id, to: who });
  },
  unshow(st, P, a) {
    const before = (st.shown || []).length;
    st.shown = (st.shown || []).filter((r) => r.owner !== P.id || (!a.all && r.iid !== a.iid));
    if (st.shown.length === before) return err('No había nada revelado');
  },

  roll(st, P, a, ctx) {
    const sides = [2, 6, 20].includes(a.sides) ? a.sides : 6;
    const r = 1 + Math.floor(ctx.rng() * sides);
    const m = sides === 2 ? `${P.name} lanza una moneda: ${r === 1 ? 'cara' : 'cruz'}.` : `${P.name} tira un dado de ${sides}: ${r}.`;
    log(st, m, { k: 'roll', by: P.id });
  },

  concede(st, P, a, ctx) {
    if (P.out) return;
    eliminate(st, [[P, null]], ctx);
  },

  // Decidir una elección pendiente: con qué leyenda se queda (keep) o de qué cartas se descarta (iids)
  choose(st, P, a, ctx) {
    const ch = (st.pendingChoice || []).find((x) => x.id === a.id);
    if (!ch) return err('Esa elección ya no está pendiente');
    if (ch.pid !== P.id) return err('Esa elección es de otro jugador');
    if (ch.kind === 'counter') {
      st.pendingChoice = st.pendingChoice.filter((x) => x !== ch);
      return counterDecided(st, ch, a.yes !== false, ctx);
    }
    if (ch.kind === 'legend') {
      if (!ch.iids.includes(a.keep)) return err('Elige con cuál de tus leyendas te quedas');
      st.pendingChoice = st.pendingChoice.filter((x) => x !== ch);
      return keepLegend(st, P.id, ch.iids, a.keep, ctx);
    }
    const ids = Array.isArray(a.iids) ? [...new Set(a.iids)] : [];
    const hand = st.zones[P.id].hand;
    if (ids.length !== ch.n || !ids.every((i) => hand.includes(i))) return err(`Elige ${ch.n === 1 ? 'una carta' : `${ch.n} cartas`} de tu mano`);
    st.pendingChoice = st.pendingChoice.filter((x) => x !== ch);
    discard(st, P, ids, ctx);
    // Descartado en la limpieza: empieza el turno siguiente
    if (PHASES[st.turn.phase].k === 'cleanup' && st.turn.active === P.id && !st.stack.length && !choicesPending(st, ctx).length) advance(st, ctx);
  },

  // Hacer solas las elecciones pendientes de otro jugador que no responde (el jugador activo o el anfitrión)
  settle(st, P, a, ctx) {
    if (st.turn.active !== P.id && !ctx.isHost(P.id)) return err('Solo el jugador activo o el anfitrión pueden seguir sin esperar');
    if (!(st.pendingChoice || []).length) return err('No hay nada pendiente');
    settleChoices(st, P, { force: true }, ctx);
    if (PHASES[st.turn.phase].k === 'cleanup' && !st.stack.length) advance(st, ctx);
  },

  // Anexar a mano un aura o un equipo a otro permanente (o soltarlo: to vacío)
  attach(st, P, a, ctx) {
    const [c, e] = cardFor(st, P, a.iid);
    if (!c) return err(e);
    if (c.z !== 'battlefield') return err('Solo se anexan permanentes del campo');
    const nm = nameFor(st, c, ctx);
    if (!a.to) {
      delete c.attach;
      delete c.attachP;
      return log(st, `${P.name} desanexa ${nm}.`, { by: P.id });
    }
    const host = st.cards[a.to];
    if (!host || host.z !== 'battlefield' || host.iid === c.iid) return err('Tiene que ser otro permanente del campo');
    delete c.attachP;
    c.attach = host.iid;
    log(st, `${P.name} anexa ${nm} a ${nameFor(st, host, ctx)}.`, { by: P.id });
  },

  // El anfitrión devuelve a la partida a quien ha perdido por las reglas (p. ej. por un error al contar vidas)
  revive(st, P, a, ctx) {
    if (!ctx.isHost(P.id)) return err('Solo el anfitrión puede devolver a alguien a la partida');
    const T = player(st, a.pid);
    if (!T || !T.out || !T.lost) return err('Ese jugador no ha perdido por las reglas');
    T.out = false;
    delete T.lost;
    delete T.lossWarned;
    T.drewEmpty = false;
    T.life = Math.max(1, T.life);
    T.poison = Math.min(9, T.poison);
    for (const k of Object.keys(T.cmdDmg)) T.cmdDmg[k] = Math.min(20, T.cmdDmg[k]);
    st.over = null;
    statRevive(st, T.id);
    log(st, `${P.name} devuelve a ${T.name} a la partida (con ${T.life} vida${T.life === 1 ? '' : 's'}). Corregid a mano lo que haga falta.`, { k: 'warn', by: P.id });
  },
};

// Antes de avanzar de fase: las elecciones de quien no está conectado se hacen solas; las demás se esperan
// (si se fuerza, también se hacen solas)
function settleChoices(st, P, a, ctx) {
  for (const ch of [...(st.pendingChoice || [])]) if (!isConnected(ctx, ch.pid)) autoChoice(st, ch, ctx);
  const left = st.pendingChoice || [];
  if (!left.length) return null;
  if (!a.force) {
    const ch = left[0];
    return `Falta que ${pname(st, ch.pid)} ${ch.kind === 'discard' ? `se descarte hasta quedarse con ${ch.max} cartas` : ch.kind === 'counter' ? `decida si contrarresta ${ch.name}` : `elija con qué ${ch.name} se queda`}`;
  }
  log(st, `${P.name} sigue sin esperar: las elecciones pendientes se hacen solas.`, { k: 'warn', by: P.id });
  for (const ch of [...left]) autoChoice(st, ch, ctx);
  return null;
}

// Quien avanza el turno sin haber decidido el mulligan se queda la mano. Si le tocaba poner cartas en el
// fondo (tras un mulligan), se ponen las últimas de su mano y el registro solo dice cuántas (no cuáles).
function autoKeep(st, P, ctx) {
  if (P.kept || P.out) return;
  const free = st.settings.freeMull === 'always' || st.players.length > 2 ? 1 : 0;
  const need = Math.max(0, P.mull - free);
  const z = st.zones[P.id];
  const bottom = need ? z.hand.slice(-need) : [];
  for (const iid of bottom) moveTo(st, st.cards[iid], 'library', ctx, { pos: 'bottom' });
  P.kept = true;
  log(st, `${P.name} cambia de fase sin decidir el mulligan: se queda con ${z.hand.length} cartas${need ? ` (pone ${need} en el fondo de la biblioteca)` : ''}.`, { by: P.id, k: 'warn' });
}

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
  if (P.out && !(a.type === 'chat' || (a.type === 'revive' && ctx.isHost(pid)))) return { ok: false, err: P.lost ? 'Has perdido la partida' : 'Has abandonado la partida' };
  ctx.priv = []; // mensajes privados que generan los efectos al resolverse (adivinar, buscar...)
  // Si el jugador tenía un efecto a medias (p. ej. no colocó las cartas al adivinar), se termina antes
  if (st.pendingFx?.pid === pid && a.type !== 'arrange') runPending(st, ctx);
  const lifeB = lifeSnap(st);
  const res = ACTIONS[a.type](st, P, a, ctx) || {};
  if (res.err) {
    st.trigQ = [];
    return { ok: false, err: res.err, priv: ctx.priv };
  }
  checkState(st, ctx);
  pruneShown(st);
  if (a.type === 'cast') statCount(st, P.id, 'spells');
  if (a.type === 'play') statCount(st, P.id, 'lands');
  // En solitario no hay a quién pasar la prioridad, y sin prioridad no se espera a nadie: lo que haya en la pila se
  // resuelve solo (si su dueño tiene que decidir algo, como contrarrestar, se espera a que lo decida)
  if (alive(st).length === 1 || !prioOn(st))
    for (let g = 0; g < 50 && st.stack.length; g++) {
      const n = st.stack.length;
      resolveTop(st, ctx);
      checkState(st, ctx);
      if (st.stack.length === n && (st.pendingChoice || []).some((x) => x.kind === 'counter')) break;
    }
  if (!st.stack.length) {
    st.turn.prio = null;
    st.turn.passed = [];
  } else if (!st.turn.prio) givePrioTo(st, st.turn.active, ctx);
  statLife(st, lifeB);
  st.v++;
  return { ok: true, priv: [...(res.priv || []), ...ctx.priv] };
}

// Revelados que ya no valen: la carta salió de la mano de su dueño, o era «hasta el final del turno» y el turno acabó
function liveShown(st) {
  return (st.shown || []).filter((r) => {
    const c = st.cards[r.iid];
    return c && c.z === 'hand' && st.zones[r.owner]?.hand.includes(r.iid) && (r.until !== 'eot' || r.turn === st.turn?.n);
  });
}
function pruneShown(st) {
  if (st.shown?.length) st.shown = liveShown(st);
}

// Tras cada acción: acciones basadas en estado (criaturas, auras, leyendas, quién ha perdido) y disparos
function checkState(st, ctx) {
  for (let g = 0; g < 5; g++) {
    stateChecks(st, ctx);
    legendRule(st, ctx);
    lossCheck(st, ctx);
    if (!st.trigQ?.length) break;
    flushTriggers(st, ctx);
  }
}

// Cuando un jugador se desconecta con la prioridad, se pasa automáticamente
export function onDisconnect(st, pid, ctx) {
  if (st.stack.length && st.turn.prio === pid) {
    st.turn.passed.push(pid);
    giveNext(st, pid, ctx);
    checkState(st, ctx);
    if (st.stack.length && !st.turn.prio) givePrioTo(st, st.turn.active, ctx);
    st.v++;
  }
}
