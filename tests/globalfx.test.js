// Efectos globales sobre el campo: una sola acción del anfitrión (y un solo «Deshacer»), las fichas desaparecen, las
// criaturas sin resistencia mueren y nunca se tocan manos ni bibliotecas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, viewFor } from '../js/engine.js';

globalThis.location ||= { href: 'http://localhost/', origin: 'http://localhost' };
const { HostRoom } = await import('../js/net.js');

const C = (id, name, type_line, oracle_text, extra = {}) => ({ id, name, type_line, oracle_text, kw: [], mana_cost: '', colors: [], ...extra });
const cr = (id, name, p, t, text = '', extra = {}) => C(id, name, 'Creature — Bear', text, { power: String(p), toughness: String(t), ...extra });
const D = {
  mtn: C('mtn', 'Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)'),
  bear: cr('bear', 'Grizzly Bears', 2, 2),
  ogre: cr('ogre', 'Hill Giant', 3, 3),
  ind: cr('ind', 'Darksteel Myr', 0, 1, 'Indestructible', { kw: ['Indestructible'] }),
  soldier: cr('soldier', 'Soldier', 1, 1, '', { type_line: 'Token Creature — Soldier' }),
  ench: C('ench', 'Glorious Anthem', 'Enchantment', 'Creatures you control get +1/+1.'),
};
let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const getDef = (id) => D[id];
const ctx = { getDef, addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);

function setup() {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const seats = [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }, { id: 'c', name: 'Marta', deck }];
  seed = 7;
  const st = createGame({ settings: { life: 20, mana: false, rules: false }, seats, getDef, rng });
  for (const s of seats) ok(apply(st, s.id, { type: 'keep', bottom: [] }, ctx));
  st.turn.active = 'a';
  return st;
}
function give(st, pid, def, extra = {}) {
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: 'battlefield', zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '', ...extra };
  st.zones[pid].battlefield.push(iid);
  return iid;
}
const creatures = (st) => Object.values(st.cards).filter((c) => c.z === 'battlefield' && /Creature/.test(D[c.def].type_line));

test('destruir todas las criaturas: van al cementerio de su dueño, las fichas desaparecen y las desmarcadas se quedan', () => {
  const st = setup();
  const b1 = give(st, 'a', 'bear');
  const b2 = give(st, 'b', 'ogre');
  const tok = give(st, 'c', 'soldier', { tok: true });
  const ind = give(st, 'b', 'ind');
  give(st, 'a', 'ench');
  const hands = Object.fromEntries(['a', 'b', 'c'].map((p) => [p, [...st.zones[p].hand]]));
  const libs = Object.fromEntries(['a', 'b', 'c'].map((p) => [p, [...st.zones[p].library]]));
  // La interfaz manda las criaturas marcadas: la indestructible viene desmarcada
  ok(apply(st, 'a', { type: 'globalFx', op: 'destroy', iids: [b1, b2, tok], label: 'destruir todas las criaturas' }, ctx));
  assert.equal(st.cards[b1].z, 'graveyard');
  assert.ok(st.zones.a.graveyard.includes(b1));
  assert.ok(st.zones.b.graveyard.includes(b2));
  assert.equal(st.cards[tok], undefined, 'la ficha deja de existir');
  assert.equal(st.cards[ind].z, 'battlefield');
  assert.equal(creatures(st).length, 1);
  // Una sola entrada en el registro, con la notificación para todos
  const e = st.log.filter((x) => x.gfx);
  assert.equal(e.length, 1);
  assert.equal(e[0].gfx, 'Ana: destruir todas las criaturas (3)');
  for (const p of ['a', 'b', 'c']) assert.ok(viewFor(st, p, ctx).log.some((x) => x.gfx), `${p} recibe la notificación`);
  // Afecta a permanentes de otros: se avisa, pero se hace
  assert.ok(st.log.some((x) => x.k === 'warn' && /afecta a permanentes de Luis, Marta/.test(x.m)));
  // Manos y bibliotecas intactas
  for (const p of ['a', 'b', 'c']) {
    assert.deepEqual(st.zones[p].hand, hands[p]);
    assert.deepEqual(st.zones[p].library, libs[p]);
  }
});

test('+1/+1 a mis criaturas (contadores)', () => {
  const st = setup();
  const b1 = give(st, 'a', 'bear');
  const b2 = give(st, 'a', 'ogre');
  const other = give(st, 'b', 'bear');
  ok(apply(st, 'a', { type: 'globalFx', op: 'counters', k: '+1/+1', n: 1, iids: [b1, b2], label: '+1/+1 a mis criaturas' }, ctx));
  assert.equal(st.cards[b1].ctr['+1/+1'], 1);
  assert.equal(st.cards[b2].ctr['+1/+1'], 1);
  assert.equal(st.cards[other].ctr['+1/+1'], undefined);
  assert.ok(!st.log.some((x) => x.k === 'warn' && /afecta a permanentes/.test(x.m)), 'solo las suyas: sin aviso');
});

test('−2/−2 hasta el final del turno: mueren las de resistencia 2 (acción basada en estado)', () => {
  const st = setup();
  const bear = give(st, 'b', 'bear');
  const ogre = give(st, 'c', 'ogre');
  ok(apply(st, 'a', { type: 'globalFx', op: 'pump', x: -2, iids: [bear, ogre], label: '−2/−2 a todas las criaturas' }, ctx));
  assert.equal(st.cards[bear].z, 'graveyard');
  assert.equal(st.cards[ogre].z, 'battlefield');
  assert.deepEqual(st.cards[ogre].pump, { p: -2, t: -2 });
});

test('daño a cada una, girar, enderezar y quitar contadores', () => {
  const st = setup();
  const bear = give(st, 'a', 'bear');
  const ogre = give(st, 'b', 'ogre', { ctr: { '+1/+1': 2 } });
  ok(apply(st, 'a', { type: 'globalFx', op: 'damage', n: 2, iids: [bear, ogre], label: 'hacer 2 de daño a cada criatura' }, ctx));
  assert.equal(st.cards[bear].z, 'graveyard');
  assert.equal(st.cards[ogre].dmg, 2);
  ok(apply(st, 'a', { type: 'globalFx', op: 'tap', iids: [ogre], label: 'girar' }, ctx));
  assert.equal(st.cards[ogre].tapped, true);
  ok(apply(st, 'a', { type: 'globalFx', op: 'untap', iids: [ogre], label: 'enderezar' }, ctx));
  assert.equal(st.cards[ogre].tapped, false);
  ok(apply(st, 'a', { type: 'globalFx', op: 'uncounters', k: '+1/+1', n: 5, iids: [ogre], label: 'quitar contadores' }, ctx));
  assert.equal(st.cards[ogre].ctr['+1/+1'], undefined);
});

test('solo toca el campo: lo que no está en el campo (o no existe) se ignora', () => {
  const st = setup();
  const inHand = st.zones.b.hand[0];
  assert.equal(apply(st, 'a', { type: 'globalFx', op: 'destroy', iids: [inHand, 'nada'] }, ctx).ok, false);
  assert.equal(st.cards[inHand].z, 'hand');
  assert.equal(apply(st, 'a', { type: 'globalFx', op: 'robar', iids: [give(st, 'a', 'bear')] }, ctx).ok, false);
});

test('un solo «Deshacer» lo revierte todo', () => {
  const st = setup();
  const ids = [give(st, 'a', 'bear'), give(st, 'b', 'ogre'), give(st, 'c', 'soldier', { tok: true })];
  const defs = Object.values(D);
  const seats = st.players.map((p, i) => ({ id: p.id, name: p.name, host: i === 0, connected: true }));
  const host = new HostRoom({ restore: { code: 'ABCDEF', lobby: { code: 'ABCDEF', settings: { life: 20 }, seats }, game: st, defs } });
  host.save = () => {};
  host.act('a', { type: 'globalFx', op: 'destroy', iids: ids, label: 'destruir todas las criaturas' });
  assert.equal(host.game.zones.a.battlefield.length + host.game.zones.b.battlefield.length + host.game.zones.c.battlefield.length, 0);
  assert.equal(host.undoFor('a'), 'Ana: destruir todas las criaturas (3).');
  host.act('a', { type: 'undo' });
  for (const iid of ids) assert.equal(host.game.cards[iid].z, 'battlefield');
  assert.equal(host.undoFor('a'), null);
});
