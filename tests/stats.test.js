import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex, viewFor } from '../js/engine.js';
import { summary } from '../js/stats.js';

const C = (id, name, type_line, oracle_text, extra = {}) => ({ id, name, type_line, oracle_text, kw: [], mana_cost: '', colors: [], ...extra });
const D = {
  mtn: C('mtn', 'Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)'),
  bolt: C('bolt', 'Lightning Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.', { mana_cost: '{R}', colors: ['R'] }),
  link: C('link', 'Vampire Nighthawk', 'Creature — Vampire Shaman', 'Lifelink', { power: '2', toughness: '3', kw: ['Lifelink'] }),
  shock: C('shock', 'Self Shock', 'Instant', 'Self Shock deals 2 damage to you.'),
};
let seed = 5;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const getDef = (id) => D[id];
const ctx = { getDef, rng, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);
function setup() {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const st = createGame({ settings: { life: 20, mana: false, rules: true }, seats: [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }], getDef, rng, first: 'a' });
  for (const p of ['a', 'b']) ok(apply(st, p, { type: 'keep', bottom: [] }, ctx));
  st.turn.phase = phaseIndex('main1');
  return st;
}
function give(st, pid, def, zone) {
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: zone, zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '' };
  st.zones[pid][zone].push(iid);
  return iid;
}
const passAll = (st) => {
  for (let k = 0; k < 12 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
};

test('estadísticas: daño hecho y recibido, hechizos, vidas, turnos y quién elimina a quién', () => {
  const st = setup();
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  passAll(st);
  const T = st.stats;
  assert.equal(T.p.a.dmg, 3);
  assert.deepEqual(T.p.a.to, { b: 3 });
  assert.equal(T.p.b.taken, 3);
  assert.equal(T.p.b.lost, 3);
  assert.equal(T.p.a.spells, 1);
  // Daño a uno mismo: no cuenta como daño hecho
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'shock', 'hand') }, ctx));
  passAll(st);
  assert.equal(T.p.a.self, 2);
  assert.equal(T.p.a.dmg, 3);
  // Ganar vidas (a mano también cuenta)
  ok(apply(st, 'a', { type: 'life', pid: 'a', d: 4 }, ctx));
  assert.equal(T.p.a.gained, 4);
  // Turnos: al pasar se apunta el turno y las vidas del siguiente
  ok(apply(st, 'a', { type: 'endTurn' }, ctx));
  assert.equal(T.turns.length, 1);
  assert.equal(T.turns[0].pid, 'a');
  assert.deepEqual(T.life.at(-1).l, { a: 22, b: 17 });
  // Luis se queda a 3 y Ana le remata con otro rayo: eliminado por vidas, por Ana
  st.players[1].life = 3;
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }], force: true }, ctx));
  passAll(st);
  assert.ok(st.over);
  assert.deepEqual(T.elim.b, { n: 2, by: 'a', how: 'vidas', order: 1 });
  assert.equal(T.p.a.kills, 1);
  assert.ok(T.t1 && !T.cur);
  // Resumen para la pantalla: el ganador primero, con su archienemigo
  const v = viewFor(st, 'b');
  const s = summary(v);
  assert.equal(s.rows[0].name, 'Ana');
  assert.ok(s.rows[0].win);
  assert.deepEqual(s.rows[0].foe, { id: 'b', n: 6 });
  assert.deepEqual(s.rows[1].nemesis, { id: 'a', n: 6 });
  assert.equal(s.rows[1].out.how, 'vidas');
  assert.equal(s.turns, 2);
});

test('estadísticas: rendirse y vínculo vital', () => {
  const st = setup();
  const hawk = give(st, 'a', 'link', 'battlefield');
  st.turn.phase = phaseIndex('attack');
  ok(apply(st, 'a', { type: 'attack', iid: hawk, to: { p: 'b' } }, ctx));
  ok(apply(st, 'a', { type: 'phase', to: phaseIndex('damage') }, ctx));
  assert.equal(st.stats.p.a.dmg, 2);
  assert.equal(st.stats.p.a.gained, 2);
  ok(apply(st, 'b', { type: 'concede' }, ctx));
  assert.equal(st.stats.elim.b.how, 'abandona');
  assert.equal(st.stats.elim.b.by, null);
  assert.equal(st.stats.p.a.kills, 0);
});
