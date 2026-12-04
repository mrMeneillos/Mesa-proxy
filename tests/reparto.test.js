// Punto 16: repartir el daño de combate entre varios bloqueadores (arrollar, toque mortal, dañar primero)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex } from '../js/engine.js';
import { lethalOf, autoSplit, splitWarnings, cleanPlan, splitTotal } from '../js/reparto.js';

const C = (id, name, p, t, kw = []) => ({ id, name, type_line: 'Creature — Beast', oracle_text: kw.join(', '), power: String(p), toughness: String(t), kw, mana_cost: '' });
const D = {
  mtn: { id: 'mtn', name: 'Mountain', type_line: 'Basic Land — Mountain', oracle_text: '' },
  big: C('big', 'Big Beast', 5, 5),
  trampler: C('trampler', 'Trampler', 6, 6, ['Trample']),
  snake: C('snake', 'Deathtouch Hydra', 3, 3, ['Deathtouch']),
  dbl: C('dbl', 'Double Striker', 3, 3, ['Double strike']),
  bear: C('bear', 'Oso', 2, 2),
  ogre: C('ogre', 'Ogro', 3, 3),
  wall: C('wall', 'Muro', 0, 4),
  elf: C('elf', 'Elfo', 1, 1),
};
const ctx = { getDef: (id) => D[id], addDef: (d) => (D[d.id] = d), rng: Math.random, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);

// Partida a dos: ataca Luis (no es el anfitrión) y bloquea Ana
function combat(att, blockers) {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const st = createGame({ settings: { life: 20, mana: false }, seats: [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }], getDef: (id) => D[id], rng: Math.random });
  for (const p of ['a', 'b']) ok(apply(st, p, { type: 'keep', bottom: [] }, ctx));
  st.turn.active = 'b';
  st.turn.phase = phaseIndex('main1');
  const give = (pid, def) => {
    const iid = 'c' + st.nid++;
    st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: 'battlefield', zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '' };
    st.zones[pid].battlefield.push(iid);
    return iid;
  };
  const a = give('b', att);
  const bl = blockers.map((d) => give('a', d));
  ok(apply(st, 'b', { type: 'phase', to: phaseIndex('attack') }, ctx));
  ok(apply(st, 'b', { type: 'attack', iid: a }, ctx));
  ok(apply(st, 'b', { type: 'next' }, ctx));
  ok(apply(st, 'a', { type: 'blocks', assign: Object.fromEntries(bl.map((b) => [b, a])) }, ctx));
  return { st, a, bl, pl: (id) => st.players.find((x) => x.id === id), z: (iid) => st.cards[iid]?.z };
}

test('5/5 bloqueada por 2/2 y 3/3: la partida espera a que su controlador reparta; 2 y 3 matan a los dos', () => {
  const { st, a, bl, z } = combat('big', ['bear', 'ogre']);
  assert.equal(st.turn.phase, phaseIndex('damage'));
  assert.ok(st.dmgSplit, 'espera el reparto');
  const need = st.dmgSplit.need[0];
  assert.equal(need.power, 5);
  assert.deepEqual(need.rows.map((r) => r.lethal), [2, 3]);
  assert.equal(z(bl[0]), 'battlefield', 'aún no se ha hecho daño');
  // Mientras, no se puede seguir; y solo reparte su controlador
  assert.match(apply(st, 'b', { type: 'next' }, ctx).err, /reparta el daño/);
  assert.equal(apply(st, 'a', { type: 'split', iid: a, assign: { c: { [bl[0]]: 5 } } }, ctx).ok, false);
  ok(apply(st, 'b', { type: 'split', iid: a, assign: { c: { [bl[0]]: 2, [bl[1]]: 3 } } }, ctx));
  assert.equal(st.dmgSplit, null);
  assert.equal(z(bl[0]), 'graveyard');
  assert.equal(z(bl[1]), 'graveyard');
  assert.ok(st.log.some((e) => /^Luis reparte 5 de daño de Big Beast: 2 a Oso, 3 a Ogro\.$/.test(e.m)), st.log.slice(-4).map((e) => e.m));
  // El atacante recibe el daño de los dos (2 + 3) y muere
  assert.equal(z(a), 'graveyard');
  ok(apply(st, 'b', { type: 'next' }, ctx));
});

test('reparto que no cuadra: se aplica igualmente y se avisa', () => {
  const { st, a, bl, z } = combat('big', ['bear', 'ogre']);
  ok(apply(st, 'b', { type: 'split', iid: a, assign: { c: { [bl[0]]: 1, [bl[1]]: 1 } } }, ctx));
  assert.equal(z(bl[0]), 'battlefield');
  assert.equal(st.cards[bl[0]].dmg, 1);
  assert.ok(st.log.some((e) => e.k === 'warn' && /faltan 3 puntos/.test(e.m)));
});

test('arrollar 6/6 contra 2/2 y 0/4: letal a cada uno y el resto al jugador; avisa si no hay letal antes', () => {
  let c = combat('trampler', ['bear', 'wall']);
  assert.ok(c.st.dmgSplit.need[0].trample);
  assert.deepEqual(c.st.dmgSplit.need[0].to, { p: 'a' });
  ok(apply(c.st, 'b', { type: 'split', iid: c.a, auto: false, assign: { c: { [c.bl[0]]: 2, [c.bl[1]]: 4 }, def: 0 } }, ctx));
  assert.equal(c.pl('a').life, 20);
  c = combat('trampler', ['bear']);
  ok(apply(c.st, 'b', { type: 'split', iid: c.a, assign: { c: { [c.bl[0]]: 2 }, def: 4 } }, ctx));
  assert.equal(c.pl('a').life, 16);
  assert.equal(c.z(c.bl[0]), 'graveyard');
  c = combat('trampler', ['ogre']);
  ok(apply(c.st, 'b', { type: 'split', iid: c.a, assign: { c: { [c.bl[0]]: 1 }, def: 5 } }, ctx));
  assert.equal(c.pl('a').life, 15, 'se aplica tal cual');
  assert.ok(c.st.log.some((e) => e.k === 'warn' && /arrollar/.test(e.m)));
});

test('toque mortal: 1 punto es letal; el anfitrión puede repartir automáticamente por quien no responde', () => {
  const c = combat('snake', ['bear', 'ogre', 'wall']);
  assert.deepEqual(c.st.dmgSplit.need[0].rows.map((r) => r.lethal), [1, 1, 1]);
  assert.equal(apply(c.st, 'b', { type: 'split', iid: c.a, auto: true }, ctx).ok, true, 'su controlador también puede pedir el automático');
  for (const b of c.bl) assert.equal(c.z(b), 'graveyard');
  // Otra vez, ahora sin responder: el anfitrión (Ana) lo hace por Luis
  const d = combat('snake', ['bear', 'ogre']);
  ok(apply(d.st, 'a', { type: 'split', auto: true }, ctx));
  assert.ok(d.st.log.some((e) => /Ana \(por Luis\) reparte 3 de daño de Deathtouch Hydra: 1 a Oso, 2 a Ogro \(automático\)/.test(e.m)), d.st.log.slice(-3).map((e) => e.m));
});

test('dañar dos veces: se reparte en cada paso de daño', () => {
  const c = combat('dbl', ['elf', 'wall']);
  assert.equal(c.st.dmgSplit.step, 'first');
  ok(apply(c.st, 'b', { type: 'split', iid: c.a, assign: { c: { [c.bl[0]]: 1, [c.bl[1]]: 2 } } }, ctx));
  // El elfo muere en el primer paso; en el segundo solo queda el muro: con un solo bloqueador y sin arrollar no hay
  // que repartir
  assert.equal(c.z(c.bl[0]), 'graveyard');
  assert.equal(c.st.dmgSplit, null);
  assert.equal(c.z(c.bl[1]), 'graveyard', '2 + 3 de daño al muro 0/4');
  const d = combat('dbl', ['elf', 'wall', 'wall']);
  ok(apply(d.st, 'b', { type: 'split', iid: d.a, assign: { c: { [d.bl[0]]: 1, [d.bl[1]]: 1, [d.bl[2]]: 1 } } }, ctx));
  assert.equal(d.st.dmgSplit.step, 'normal', 'quedan dos muros: se vuelve a repartir');
  ok(apply(d.st, 'b', { type: 'split', iid: d.a, assign: { c: { [d.bl[1]]: 3, [d.bl[2]]: 0 } } }, ctx));
  assert.equal(d.z(d.bl[1]), 'graveyard');
  assert.equal(d.st.cards[d.bl[2]].dmg, 1);
});

test('ayudas del reparto: letal, automático, avisos y limpieza', () => {
  assert.equal(lethalOf('3', 1), 2);
  assert.equal(lethalOf('3', 0, true), 1);
  assert.equal(lethalOf('*'), 1);
  const rows = [{ c: 'x', lethal: 2 }, { c: 'y', lethal: 3 }];
  assert.deepEqual(autoSplit(6, rows), { c: { x: 2, y: 4 }, def: 0 });
  assert.deepEqual(autoSplit(6, rows, true), { c: { x: 2, y: 3 }, def: 1 });
  assert.deepEqual(autoSplit(1, rows), { c: { x: 1, y: 0 }, def: 0 });
  assert.deepEqual(splitWarnings(5, rows, { c: { x: 2, y: 3 } }), []);
  assert.match(splitWarnings(5, rows, { c: { x: 2, y: 1 } })[0], /Faltan 2 puntos/);
  assert.match(splitWarnings(5, rows, { c: { x: 4, y: 3 } })[0], /Sobran 2/);
  assert.match(splitWarnings(5, rows, { c: { x: 2, y: 1 }, def: 2 }, true).at(-1), /arrollar/);
  assert.deepEqual(cleanPlan(rows, { c: { x: '3', y: -2, z: 9 }, def: 4 }), { c: { x: 3, y: 0 }, def: 0 });
  assert.equal(splitTotal({ c: { x: 3, y: 1 }, def: 2 }), 6);
});
