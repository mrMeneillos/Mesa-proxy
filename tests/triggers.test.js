import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex } from '../js/engine.js';
import { ptOf } from '../js/cardinfo.js';

const C = (id, name, type_line, oracle_text, extra = {}) => ({ id, name, type_line, oracle_text, kw: [], mana_cost: '', ...extra });
const cr = (id, name, p, t, text, extra = {}) => C(id, name, 'Creature — Human', text, { power: String(p), toughness: String(t), ...extra });
const D = {
  mtn: C('mtn', 'Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)'),
  bear: cr('bear', 'Grizzly Bears', 2, 2, ''),
  visionary: cr('visionary', 'Elvish Visionary', 1, 1, 'When this creature enters, draw a card.'),
  warden: cr('warden', 'Soul Warden', 1, 1, 'Whenever another creature enters the battlefield, you gain 1 life.'),
  traveler: cr('traveler', 'Doomed Traveler', 1, 1, 'When Doomed Traveler dies, create a 1/1 white Spirit creature token with flying.'),
  kavu: cr('kavu', 'Flametongue Kavu', 4, 2, 'When Flametongue Kavu enters the battlefield, it deals 4 damage to target creature.'),
  pridemate: cr('pridemate', "Ajani's Pridemate", 2, 2, "Whenever you gain life, you may put a +1/+1 counter on Ajani's Pridemate."),
  raider: cr('raider', 'Raging Raider', 2, 2, 'Whenever this creature attacks, put a +1/+1 counter on it.'),
  ninja: cr('ninja', 'Ninja', 1, 1, 'Whenever this creature deals combat damage to a player, draw a card.'),
  arena: C('arena', 'Phyrexian Arena', 'Enchantment', 'At the beginning of your upkeep, you draw a card and you lose 1 life.'),
  pyro: cr('pyro', 'Young Pyromancer', 2, 1, 'Whenever you cast an instant or sorcery spell, create a 1/1 red Elemental creature token.'),
  artist: cr('artist', 'Blood Artist', 0, 1, 'Whenever Blood Artist or another creature dies, target player loses 1 life and you gain 1 life.'),
  walker: C('walker', 'Hangarback Walker', 'Artifact Creature — Construct', 'This creature enters with X +1/+1 counters on it.', { power: '0', toughness: '0', mana_cost: '{X}{X}' }),
  shrine: C('shrine', 'Jungle Shrine', 'Land', 'This land enters tapped.\n{T}: Add {R}, {G}, or {W}.'),
  scute: C('scute', 'Scute Swarm', 'Creature — Insect', 'Landfall — Whenever a land you control enters, you gain 1 life.', { power: '1', toughness: '1' }),
  guide: cr('guide', 'Goblin Guide', 2, 2, "Whenever Goblin Guide attacks, defending player reveals the top card of their library. If it's a land card, that player puts it into their hand."),
  bolt: C('bolt', 'Lightning Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.'),
  wither: C('wither', 'Wither Spell', 'Sorcery', 'Put two -1/-1 counters on target creature.'),
  growth: C('growth', 'Growth Spell', 'Sorcery', 'Put three +1/+1 counters on target creature.'),
  murder: C('murder', 'Murder', 'Instant', 'Destroy target creature.'),
  scribe: cr('scribe', 'Lifegain Scribe', 1, 3, 'Whenever you draw a card, you gain 1 life.'),
};
let seed = 5;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ctx = { getDef: (id) => D[id], addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);

function setup(players = 2) {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const seats = [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }].slice(0, players);
  const st = createGame({ settings: { life: 20, mana: false }, seats, getDef: (id) => D[id], rng });
  for (const s of seats) ok(apply(st, s.id, { type: 'keep', bottom: [] }, ctx));
  return toMain(st);
}
// La partida empieza en la fase principal 1 de Ana: así se puede lanzar de todo (el momento se prueba en rules.test.js)
function toMain(st, pid = 'a') {
  st.turn.active = pid;
  st.turn.prio = pid;
  st.turn.phase = phaseIndex('main1');
  return st;
}
const P = (st, id) => st.players.find((x) => x.id === id);
function give(st, pid, def, zone = 'battlefield', extra = {}) {
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: zone, zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '', ...extra };
  st.zones[pid][zone].push(iid);
  return iid;
}
const passAll = (st) => {
  for (let k = 0; k < 12 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
};

test('entrar: robar al entrar y «otra criatura entra» (Soul Warden)', () => {
  const st = setup();
  give(st, 'a', 'warden');
  const hand = st.zones.a.hand.length;
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'visionary', 'hand') }, ctx));
  passAll(st); // se resuelve la criatura y después sus dos disparos
  assert.equal(st.zones.a.hand.length, hand + 1); // le dimos la carta, la jugó y robó una
  assert.equal(P(st, 'a').life, 21);
  assert.ok(st.log.some((e) => /Disparo de Elvish Visionary/.test(e.m)));
});

test('morir: Doomed Traveler deja una ficha y Blood Artist pide objetivo', () => {
  const st = setup();
  const trav = give(st, 'a', 'traveler');
  give(st, 'a', 'artist');
  ok(apply(st, 'b', { type: 'cast', iid: give(st, 'b', 'murder', 'hand'), targets: [{ c: trav }] }, ctx));
  passAll(st);
  // Blood Artist tiene objetivo: queda pendiente para Ana
  assert.equal(st.pendingTrig.length, 1);
  assert.equal(st.pendingTrig[0].pid, 'a');
  ok(apply(st, 'a', { type: 'trigger', id: st.pendingTrig[0].id, targets: [{ p: 'b' }] }, ctx));
  passAll(st);
  assert.equal(P(st, 'b').life, 19);
  assert.equal(P(st, 'a').life, 21);
  assert.equal(st.zones.a.battlefield.filter((i) => st.cards[i].tok).length, 1); // el espíritu
});

test('disparo con objetivo: Flametongue Kavu', () => {
  const st = setup();
  const bear = give(st, 'b', 'bear');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'kavu', 'hand') }, ctx));
  passAll(st);
  const pt = st.pendingTrig.find((t) => t.pid === 'a');
  assert.ok(pt);
  // mientras hay un disparo pendiente, el turno no avanza
  if (st.turn.active === 'a') assert.equal(apply(st, 'a', { type: 'next' }, ctx).ok, false);
  ok(apply(st, 'a', { type: 'trigger', id: pt.id, targets: [{ c: bear }] }, ctx));
  passAll(st);
  assert.equal(st.cards[bear].z, 'graveyard');
});

test('opcional: Ajani’s Pridemate al ganar vidas (se puede no usar)', () => {
  const st = setup();
  const pm = give(st, 'a', 'pridemate');
  give(st, 'a', 'warden');
  ok(apply(st, 'a', { type: 'move', iid: give(st, 'a', 'bear', 'hand'), to: 'battlefield' }, ctx));
  passAll(st); // Soul Warden: +1 vida → Pridemate pregunta
  const pt = st.pendingTrig.find((t) => t.pid === 'a');
  assert.ok(pt, 'Pridemate pregunta');
  ok(apply(st, 'a', { type: 'trigger', id: pt.id }, ctx));
  passAll(st);
  assert.equal(st.cards[pm].ctr['+1/+1'], 1);
  assert.equal(ptOf(st.cards[pm], D.pridemate).p, '3');
});

test('atacar: contador en la criatura que ataca y suma al daño; daño de combate roba', () => {
  const st = setup();
  const act = st.turn.active;
  const opp = act === 'a' ? 'b' : 'a';
  const raider = give(st, act, 'raider');
  const ninja = give(st, act, 'ninja');
  ok(apply(st, act, { type: 'phase', to: phaseIndex('attack') }, ctx));
  ok(apply(st, act, { type: 'attack', iid: raider }, ctx));
  ok(apply(st, act, { type: 'attack', iid: ninja }, ctx));
  passAll(st); // el disparo del atacante
  assert.equal(st.cards[raider].ctr['+1/+1'], 1);
  const hand = st.zones[act].hand.length;
  ok(apply(st, act, { type: 'next' }, ctx)); // bloqueos → daño (Luis no tiene criaturas)
  passAll(st); // disparo del ninja
  assert.equal(P(st, opp).life, 20 - 3 - 1);
  assert.equal(st.zones[act].hand.length, hand + 1);
});

test('mantenimiento, lanzar instantáneo y tierras: Arena, Pyromancer, Scute Swarm', () => {
  const st = setup();
  st.turn.phase = phaseIndex('upkeep');
  const act = st.turn.active;
  const opp = act === 'a' ? 'b' : 'a';
  give(st, opp, 'arena');
  give(st, act, 'pyro');
  give(st, act, 'scute');
  ok(apply(st, act, { type: 'cast', iid: give(st, act, 'bolt', 'hand'), targets: [{ p: opp }] }, ctx));
  passAll(st);
  assert.equal(st.zones[act].battlefield.filter((i) => st.cards[i].tok).length, 1); // elemental
  const mtn = give(st, act, 'mtn', 'hand');
  ok(apply(st, act, { type: 'phase', to: phaseIndex('main1') }, ctx)); // las tierras, en la fase principal
  ok(apply(st, act, { type: 'play', iid: mtn }, ctx));
  passAll(st);
  assert.equal(P(st, act).life, 21);
  // Turno del rival: Phyrexian Arena en su mantenimiento
  const hand = st.zones[opp].hand.length;
  const life = P(st, opp).life;
  ok(apply(st, act, { type: 'endTurn' }, ctx));
  passAll(st);
  assert.equal(st.turn.active, opp);
  assert.equal(st.zones[opp].hand.length, hand + 1);
  assert.equal(P(st, opp).life, life - 1);
});

test('entra con contadores (X) y entra girada; +1/+1 y -1/-1 se anulan', () => {
  const st = setup();
  const w = give(st, 'a', 'walker', 'hand');
  ok(apply(st, 'a', { type: 'cast', iid: w, x: 3 }, ctx));
  passAll(st);
  assert.equal(st.cards[w].ctr['+1/+1'], 3);
  assert.equal(ptOf(st.cards[w], D.walker).p, '3');
  const sh = give(st, 'a', 'shrine', 'hand');
  ok(apply(st, 'a', { type: 'play', iid: sh, force: true }, ctx)); // aquí no importa el momento
  assert.ok(st.cards[sh].tapped);
  const bear = give(st, 'b', 'bear');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'growth', 'hand'), targets: [{ c: bear }] }, ctx));
  passAll(st);
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'wither', 'hand'), targets: [{ c: bear }] }, ctx));
  passAll(st);
  assert.deepEqual(st.cards[bear].ctr, { '+1/+1': 1 });
  assert.equal(ptOf(st.cards[bear], D.bear).t, '3');
});

test('disparos que la app no entiende: se avisa para hacerlo a mano', () => {
  const st = setup();
  const act = st.turn.active;
  const g = give(st, act, 'guide');
  ok(apply(st, act, { type: 'phase', to: phaseIndex('attack') }, ctx));
  ok(apply(st, act, { type: 'attack', iid: g }, ctx));
  assert.equal(st.stack.length, 0);
  assert.ok(st.log.some((e) => e.k === 'warn' && /Disparo de Goblin Guide.*hazlo a mano/.test(e.m)));
});

test('en solitario los disparos se resuelven solos', () => {
  const st = setup(1);
  give(st, 'a', 'warden');
  ok(apply(st, 'a', { type: 'move', iid: give(st, 'a', 'bear', 'hand'), to: 'battlefield' }, ctx));
  assert.equal(st.stack.length, 0);
  assert.equal(P(st, 'a').life, 21);
});

test('robar a mano activa «whenever you draw a card»', () => {
  const st = setup();
  give(st, 'a', 'scribe');
  ok(apply(st, 'a', { type: 'draw', n: 2, force: true }, ctx));
  passAll(st);
  assert.equal(P(st, 'a').life, 22);
});

// ---------- modo manual (Automatizaciones desactivadas) ----------
test('modo manual: sin efectos, sin disparos y sin daño de combate automático', () => {
  const st = setup();
  st.settings.auto = false;
  const act = st.turn.active;
  const opp = act === 'a' ? 'b' : 'a';
  // Un hechizo con objetivo se lanza y se resuelve sin aplicar su texto
  const bear = give(st, opp, 'bear');
  const bolt = give(st, act, 'bolt', 'hand');
  ok(apply(st, act, { type: 'cast', iid: bolt, tg: [{ c: bear }] }, ctx));
  passAll(st);
  assert.equal(st.cards[bear].z, 'battlefield');
  assert.equal(st.cards[bear].dmg || 0, 0);
  assert.equal(st.cards[bolt].z, 'graveyard');
  // Una criatura con «al entrar, roba» no dispara nada
  const vis = give(st, act, 'visionary', 'hand');
  const hand = st.zones[act].hand.length;
  ok(apply(st, act, { type: 'cast', iid: vis }, ctx));
  passAll(st);
  assert.equal(st.cards[vis].z, 'battlefield');
  assert.equal(st.zones[act].hand.length, hand - 1);
  // El daño de combate no se hace solo
  const raider = give(st, act, 'raider');
  ok(apply(st, act, { type: 'phase', to: phaseIndex('attack') }, ctx));
  ok(apply(st, act, { type: 'attack', iid: raider }, ctx));
  assert.equal(st.stack.length, 0); // sin disparo de ataque
  ok(apply(st, act, { type: 'next' }, ctx)); // bloqueos
  ok(apply(st, opp, { type: 'blocks', assign: {} }, ctx));
  ok(apply(st, act, { type: 'next' }, ctx));
  assert.equal(P(st, opp).life, 20);
  assert.ok(st.log.some((e) => /hacedlo a mano/.test(e.m)));
});

test('modo manual: el daño marcado no mata y el anfitrión lo cambia en la partida', () => {
  const st = setup();
  const act = st.turn.active;
  assert.equal(apply(st, 'b', { type: 'roomSet', auto: false }, ctx).ok, false); // solo el anfitrión
  ok(apply(st, 'a', { type: 'roomSet', auto: false }, ctx));
  assert.equal(st.settings.auto, false);
  const bear = give(st, act, 'bear');
  ok(apply(st, act, { type: 'hurt', iid: bear, n: 5 }, ctx));
  assert.equal(st.cards[bear].z, 'battlefield');
  ok(apply(st, 'a', { type: 'roomSet', auto: true }, ctx));
  assert.equal(st.cards[bear].z, 'graveyard'); // al volver, las acciones basadas en estado se aplican
});
