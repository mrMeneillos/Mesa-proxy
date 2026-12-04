// Criaturas 0/0: al lanzarlas, quien las lanza elige si al resolverse se quedan en el campo o van al cementerio
// (hay criaturas 0/0 que se juegan igualmente). Sin elegir, las reglas de siempre: muere por resistencia 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex } from '../js/engine.js';

const D = {
  zero: { id: 'zero', name: 'Shapeless Thing', type_line: 'Creature — Shapeshifter', power: '0', toughness: '0', oracle_text: '' },
  endless: { id: 'endless', name: 'Endless One', type_line: 'Creature — Eldrazi', power: '0', toughness: '0', oracle_text: 'Endless One enters with X +1/+1 counters on it.' },
  bear: { id: 'bear', name: 'Grizzly Bears', type_line: 'Creature — Bear', power: '2', toughness: '2' },
  mtn: { id: 'mtn', name: 'Mountain', type_line: 'Basic Land — Mountain' },
};
let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ctx = { getDef: (id) => D[id], addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);

function setup() {
  const deck = { main: [{ id: 'zero', n: 4 }, { id: 'endless', n: 2 }, { id: 'bear', n: 4 }, { id: 'mtn', n: 30 }] };
  const st = createGame({ settings: { life: 20, mana: false }, seats: ['a', 'b'].map((id) => ({ id, name: id.toUpperCase(), deck })), getDef: (id) => D[id], rng });
  st.turn.phase = phaseIndex('main1');
  const p = st.turn.active;
  const take = (def) => {
    const iid = [...st.zones[p].library, ...st.zones[p].hand].find((i) => st.cards[i].def === def && st.cards[i].z !== 'hand') ?? st.zones[p].hand.find((i) => st.cards[i].def === def);
    if (st.cards[iid].z !== 'hand') ok(apply(st, p, { type: 'move', iid, to: 'hand' }, ctx));
    return iid;
  };
  // Pasan la prioridad quienes la tengan hasta que se vacía la pila
  const resolve = () => {
    for (let i = 0; i < 6 && st.stack.length; i++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
    assert.equal(st.stack.length, 0);
  };
  return { st, p, take, resolve };
}

test('0/0 al campo: se queda aunque tenga resistencia 0', () => {
  const { st, p, take, resolve } = setup();
  const z = take('zero');
  ok(apply(st, p, { type: 'cast', iid: z, zero: 'field' }, ctx));
  resolve();
  assert.equal(st.cards[z].z, 'battlefield');
  assert.ok(st.log.some((l) => /0\/0: se queda en el campo, como ha elegido/.test(l.m)));
  // Otra acción cualquiera (las acciones basadas en estado se vuelven a mirar): sigue ahí
  ok(apply(st, p, { type: 'tap', iid: z }, ctx));
  assert.equal(st.cards[z].z, 'battlefield');
  // Con un contador +1/+1 ya tiene resistencia: desde entonces, las reglas de siempre
  ok(apply(st, p, { type: 'counter', iid: z, k: '+1/+1', d: 1 }, ctx));
  assert.equal(st.cards[z].keep0, undefined);
  ok(apply(st, p, { type: 'counter', iid: z, k: '+1/+1', d: -1 }, ctx));
  assert.equal(st.cards[z].z, 'graveyard', 'vuelve a 0/0 y ahora sí muere');
});

test('0/0 al cementerio, o sin elegir: muere al resolverse', () => {
  for (const zero of ['grave', undefined]) {
    const { st, p, take, resolve } = setup();
    const z = take('zero');
    ok(apply(st, p, { type: 'cast', iid: z, ...(zero ? { zero } : {}) }, ctx));
    resolve();
    assert.equal(st.cards[z].z, 'graveyard', String(zero));
    assert.equal(st.cards[z].die0, undefined, 'la marca no se queda en el cementerio');
  }
});

test('0/0 al campo con contadores -1/-1: con resistencia negativa sí muere', () => {
  const { st, p, take, resolve } = setup();
  const z = take('zero');
  ok(apply(st, p, { type: 'cast', iid: z, zero: 'field' }, ctx));
  resolve();
  ok(apply(st, p, { type: 'counter', iid: z, k: '-1/-1', d: 1 }, ctx));
  assert.equal(st.cards[z].z, 'graveyard');
});

test('0/0 que entra con X contadores +1/+1: con X = 2 vive sin preguntar', () => {
  const { st, p, take, resolve } = setup();
  const e = take('endless');
  ok(apply(st, p, { type: 'cast', iid: e, x: 2 }, ctx));
  resolve();
  assert.equal(st.cards[e].z, 'battlefield');
  assert.equal(st.cards[e].ctr['+1/+1'], 2);
});

test('la elección solo vale para criaturas que se lanzan; un valor raro se ignora', () => {
  const { st, p, take, resolve } = setup();
  const z = take('zero');
  ok(apply(st, p, { type: 'cast', iid: z, zero: '<b>' }, ctx));
  resolve();
  assert.equal(st.cards[z].z, 'graveyard');
});
