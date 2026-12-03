// Avisos de acciones fuera de fase: el anfitrión avisa a todos (entrada del registro con «ow»), sin bloquear la
// acción, sin nombrar cartas ocultas, y sin avisar de lo que puede ser legal (destello, instantáneos, habilidades).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex, viewFor } from '../js/engine.js';

const C = (id, name, type_line, oracle_text, extra = {}) => ({ id, name, type_line, oracle_text, kw: [], mana_cost: '', colors: [], ...extra });
const D = {
  mtn: C('mtn', 'Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)'),
  bear: C('bear', 'Grizzly Bears', 'Creature — Bear', '', { power: '2', toughness: '2', mana_cost: '{1}{G}', colors: ['G'] }),
  bolt: C('bolt', 'Lightning Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.', { mana_cost: '{R}', colors: ['R'] }),
  div: C('div', 'Divination', 'Sorcery', 'Draw two cards.', { mana_cost: '{2}{U}', colors: ['U'] }),
  viper: C('viper', 'Ambush Viper', 'Creature — Snake', 'Flash\nDeathtouch', { power: '2', toughness: '1', kw: ['Flash', 'Deathtouch'], mana_cost: '{1}{G}', colors: ['G'] }),
  elves: C('elves', 'Llanowar Elves', 'Creature — Elf Druid', '{T}: Add {G}.', { power: '1', toughness: '1', mana_cost: '{G}', colors: ['G'] }),
  secret: C('secret', 'Carta Secreta', 'Sorcery', 'Draw a card.'),
};
let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const getDef = (id) => D[id];
const ctx = { getDef, addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);

// Sin «Aplicar las reglas» (todo se deja y se avisa); con ellas, se avisa al forzarlo
function setup({ rules = false, players = 3, offWarn } = {}) {
  const deck = { main: [{ id: 'secret', n: 30 }] };
  const seats = [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }, { id: 'c', name: 'Marta', deck }].slice(0, players);
  seed = 7;
  const st = createGame({ settings: { life: 20, mana: false, rules, ...(offWarn === false ? { offWarn: false } : {}) }, seats, getDef, rng });
  for (const s of seats) ok(apply(st, s.id, { type: 'keep', bottom: [] }, ctx));
  st.turn.active = 'a';
  st.turn.first = 'a';
  return st;
}
function give(st, pid, def, zone = 'battlefield', extra = {}) {
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: zone, zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '', ...extra };
  st.zones[pid][zone].push(iid);
  return iid;
}
const ows = (st) => st.log.filter((e) => e.ow).map((e) => e.ow);
const toMain = (st) => ((st.turn.phase = phaseIndex('main1')), st);

test('tierra en el turno de otro: avisa con el nombre de la tierra y no se bloquea', () => {
  const st = toMain(setup());
  const l = give(st, 'b', 'mtn', 'hand');
  ok(apply(st, 'b', { type: 'play', iid: l }, ctx));
  assert.equal(st.cards[l].z, 'battlefield');
  assert.deepEqual(ows(st), ['Luis ha jugado Mountain en el turno de otro jugador']);
  // Todos lo ven en su registro (es público), marcado como aviso
  for (const pid of ['a', 'b', 'c']) assert.ok(viewFor(st, pid, ctx).log.some((e) => e.ow && e.k === 'warn'));
});

test('tierra fuera de la fase principal, con la pila llena o la segunda del turno', () => {
  const st = setup();
  st.turn.phase = phaseIndex('upkeep');
  ok(apply(st, 'a', { type: 'play', iid: give(st, 'a', 'mtn', 'hand') }, ctx));
  assert.match(ows(st).at(-1), /Ana ha jugado Mountain fuera de su fase principal/);
  toMain(st);
  ok(apply(st, 'a', { type: 'play', iid: give(st, 'a', 'mtn', 'hand') }, ctx));
  assert.match(ows(st).at(-1), /después de haber jugado otra tierra este turno/);
  const st2 = toMain(setup());
  ok(apply(st2, 'a', { type: 'cast', iid: give(st2, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  ok(apply(st2, 'a', { type: 'play', iid: give(st2, 'a', 'mtn', 'hand') }, ctx));
  assert.match(ows(st2).at(-1), /Ana ha jugado Mountain con la pila no vacía/);
});

test('conjuro o criatura fuera de su momento: avisa nombrando el hechizo (ya es público)', () => {
  const st = toMain(setup());
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'div', 'hand') }, ctx));
  assert.deepEqual(ows(st), ['Ana ha lanzado Divination con la pila no vacía']);
  const st2 = toMain(setup());
  ok(apply(st2, 'b', { type: 'cast', iid: give(st2, 'b', 'bear', 'hand') }, ctx));
  assert.deepEqual(ows(st2), ['Luis ha lanzado Grizzly Bears en el turno de otro jugador']);
  const st3 = setup();
  st3.turn.phase = phaseIndex('attack');
  ok(apply(st3, 'a', { type: 'cast', iid: give(st3, 'a', 'bear', 'hand') }, ctx));
  assert.deepEqual(ows(st3), ['Ana ha lanzado Grizzly Bears fuera de su fase principal']);
});

test('no avisan: instantáneos, destello y habilidades activadas', () => {
  const st = toMain(setup());
  ok(apply(st, 'b', { type: 'cast', iid: give(st, 'b', 'bolt', 'hand'), targets: [{ p: 'a' }] }, ctx));
  ok(apply(st, 'c', { type: 'cast', iid: give(st, 'c', 'viper', 'hand') }, ctx));
  const elves = give(st, 'b', 'elves');
  ok(apply(st, 'b', { type: 'activate', iid: elves, idx: 0 }, ctx));
  assert.deepEqual(ows(st), []);
});

test('atacantes fuera de su paso y bloqueadores fuera del suyo', () => {
  const st = toMain(setup());
  const bear = give(st, 'a', 'bear');
  ok(apply(st, 'a', { type: 'attack', iid: bear, to: { p: 'b' } }, ctx));
  assert.match(ows(st).at(-1), /Ana ha declarado a Grizzly Bears como atacante fuera del paso de declarar atacantes/);
  const st2 = setup();
  const att = give(st2, 'a', 'bear');
  st2.turn.phase = phaseIndex('attack');
  ok(apply(st2, 'a', { type: 'attack', iid: att, to: { p: 'b' } }, ctx));
  assert.deepEqual(ows(st2), []);
  const blk = give(st2, 'b', 'bear');
  ok(apply(st2, 'b', { type: 'blocks', assign: { [blk]: att } }, ctx));
  assert.match(ows(st2).at(-1), /Luis ha declarado bloqueadores fuera del paso de declarar bloqueadores/);
});

test('robar fuera del paso de robar: se cuentan las cartas, nunca se nombran', () => {
  const st = toMain(setup());
  ok(apply(st, 'b', { type: 'draw', n: 2 }, ctx));
  assert.deepEqual(ows(st), ['Luis ha robado 2 cartas fuera de la fase de robo']);
  assert.ok(!st.log.some((e) => /Carta Secreta/.test(e.m)), 'el registro no nombra las cartas robadas');
  // En su paso de robar, no
  const st2 = setup();
  st2.turn.phase = phaseIndex('draw');
  ok(apply(st2, 'a', { type: 'draw', n: 1 }, ctx));
  assert.deepEqual(ows(st2), []);
});

test('enderezar fuera del paso de enderezar', () => {
  const st = toMain(setup());
  const bear = give(st, 'a', 'bear', 'battlefield', { tapped: true });
  ok(apply(st, 'a', { type: 'tap', iid: bear, tapped: false }, ctx));
  assert.deepEqual(ows(st), ['Ana ha enderezado Grizzly Bears fuera del paso de enderezar']);
  give(st, 'a', 'bear', 'battlefield', { tapped: true });
  ok(apply(st, 'a', { type: 'untapAll' }, ctx));
  assert.match(ows(st).at(-1), /Ana ha enderezado 1 permanente fuera del paso de enderezar/);
});

test('con «Aplicar las reglas»: sin forzar se bloquea (sin aviso); forzándolo, se hace y se avisa', () => {
  const st = toMain(setup({ rules: true }));
  const l = give(st, 'b', 'mtn', 'hand');
  assert.equal(apply(st, 'b', { type: 'play', iid: l }, ctx).ok, false);
  assert.deepEqual(ows(st), []);
  ok(apply(st, 'b', { type: 'play', iid: l, force: true }, ctx));
  assert.deepEqual(ows(st), ['Luis ha jugado Mountain en el turno de otro jugador']);
});

test('el anfitrión los quita para toda la sala; en solitario no hay avisos', () => {
  const st = toMain(setup());
  assert.equal(apply(st, 'b', { type: 'roomSet', offWarn: false }, ctx).ok, false, 'solo el anfitrión');
  ok(apply(st, 'a', { type: 'roomSet', offWarn: false }, ctx));
  ok(apply(st, 'b', { type: 'play', iid: give(st, 'b', 'mtn', 'hand') }, ctx));
  assert.deepEqual(ows(st), []);
  const solo = toMain(setup({ players: 1 }));
  solo.turn.phase = phaseIndex('upkeep');
  ok(apply(solo, 'a', { type: 'play', iid: give(solo, 'a', 'mtn', 'hand') }, ctx));
  assert.deepEqual(ows(solo), []);
});

test('la acción avisada se puede deshacer (el anfitrión guarda la partida de antes, como con cualquier acción)', () => {
  const st = toMain(setup());
  const l = give(st, 'b', 'mtn', 'hand');
  const snap = JSON.stringify(st);
  ok(apply(st, 'b', { type: 'play', iid: l }, ctx));
  const back = JSON.parse(snap);
  assert.equal(back.cards[l].z, 'hand');
  assert.deepEqual(ows(back), []);
});
