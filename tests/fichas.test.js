// Punto 18: crear fichas y contadores rápidos (motor y ayudas sin DOM)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex } from '../js/engine.js';
import { FREQ, localToken, matchesFreq, pushRecent, RECENT_MAX } from '../js/fichas.js';

const D = {
  mtn: { id: 'mtn', name: 'Mountain', type_line: 'Basic Land — Mountain', oracle_text: '', kw: [], mana_cost: '' },
  bear: { id: 'bear', name: 'Grizzly Bears', type_line: 'Creature — Bear', oracle_text: '', kw: [], mana_cost: '{1}{G}', power: '2', toughness: '2' },
};
const ctx = { getDef: (id) => D[id], addDef: (d) => (D[d.id] ||= d), rng: Math.random, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);
const soldier = localToken({ name: 'Soldier', type: 'Token Creature — Soldier', pt: '1/1', colors: ['W'] }, 'tok-soldier');

function setup() {
  const deck = { main: [{ id: 'mtn', n: 20 }] };
  const seats = [{ id: 'a', name: 'Toni', deck }, { id: 'b', name: 'Luis', deck }];
  const st = createGame({ settings: { life: 20, mana: false }, seats, getDef: (id) => D[id], rng: Math.random });
  for (const s of seats) ok(apply(st, s.id, { type: 'keep', bottom: [] }, ctx));
  st.turn.active = st.turn.prio = 'a';
  st.turn.phase = phaseIndex('main1');
  return st;
}
const toks = (st, pid) => st.zones[pid].battlefield.filter((i) => st.cards[i].tok);

test('crear N fichas: en el campo de quien las crea, con F/R en el historial', () => {
  const st = setup();
  ok(apply(st, 'a', { type: 'token', def: soldier, n: 3 }, ctx));
  assert.equal(toks(st, 'a').length, 3);
  assert.equal(toks(st, 'b').length, 0);
  assert.ok(toks(st, 'a').every((i) => st.cards[i].ctrl === 'a' && !st.cards[i].tapped && !st.cards[i].att));
  assert.match(st.log.at(-1).m, /^Toni crea 3 fichas de Soldier 1\/1\.$/);
  // Giradas
  ok(apply(st, 'a', { type: 'token', def: soldier, n: 2, tapped: true }, ctx));
  assert.equal(toks(st, 'a').filter((i) => st.cards[i].tapped).length, 2);
  assert.match(st.log.at(-1).m, /\(giradas\)/);
});

test('«entra atacando» solo en tu combate', () => {
  const st = setup();
  ok(apply(st, 'a', { type: 'token', def: soldier, n: 1, attacking: true }, ctx));
  assert.equal(st.cards[toks(st, 'a')[0]].att, false, 'fuera del combate no entra atacando');
  st.turn.phase = phaseIndex('attack');
  ok(apply(st, 'a', { type: 'token', def: soldier, n: 2, attacking: true }, ctx));
  const att = toks(st, 'a').filter((i) => st.cards[i].att);
  assert.equal(att.length, 2);
  assert.deepEqual(st.cards[att[0]].attTo, { p: 'b' });
  assert.equal(st.cards[att[0]].tapped, false, 'no se declara: no se gira');
  assert.match(st.log.at(-1).m, /atacando a Luis/);
});

test('una ficha que sale del campo deja de existir (no va al cementerio)', () => {
  const st = setup();
  ok(apply(st, 'a', { type: 'token', def: soldier, n: 2 }, ctx));
  const [t1, t2] = toks(st, 'a');
  const grave = st.zones.a.graveyard.length;
  ok(apply(st, 'a', { type: 'move', iid: t1, to: 'graveyard' }, ctx));
  ok(apply(st, 'a', { type: 'move', iid: t2, to: 'hand' }, ctx));
  assert.equal(st.cards[t1], undefined);
  assert.equal(st.cards[t2], undefined);
  assert.equal(st.zones.a.graveyard.length, grave);
  assert.ok(!st.zones.a.hand.includes(t2));
});

test('copias: N fichas copia de un permanente, giradas si se pide', () => {
  const st = setup();
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def: 'bear', owner: 'b', ctrl: 'b', z: 'battlefield', zp: 'b', tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '' };
  st.zones.b.battlefield.push(iid);
  ok(apply(st, 'a', { type: 'copy', iid, n: 2, tapped: true }, ctx));
  const cs = toks(st, 'a').map((i) => st.cards[i]);
  assert.equal(cs.length, 2);
  assert.ok(cs.every((c) => c.def === 'bear' && c.tapped));
  assert.match(st.log.at(-1).m, /crea 2 fichas copia de Grizzly Bears/);
});

test('contadores de jugador: veneno, energía y experiencia (nunca por debajo de 0)', () => {
  const st = setup();
  ok(apply(st, 'a', { type: 'stat', to: 'b', k: 'poison', d: 1 }, ctx));
  ok(apply(st, 'a', { type: 'stat', to: 'b', k: 'poison', d: 1 }, ctx));
  ok(apply(st, 'a', { type: 'stat', to: 'a', k: 'energy', d: 3 }, ctx));
  ok(apply(st, 'a', { type: 'stat', to: 'a', k: 'exp', d: -2 }, ctx));
  const P = (id) => st.players.find((p) => p.id === id);
  assert.equal(P('b').poison, 2);
  assert.equal(P('a').energy, 3);
  assert.equal(P('a').exp, 0);
  // Las pulsaciones seguidas sobre el mismo contador van en una sola entrada del historial
  assert.equal(st.log.filter((e) => /Luis: veneno/.test(e.m)).length, 1);
  assert.equal(apply(st, 'a', { type: 'stat', to: 'b', k: 'lifeX', d: 1 }, ctx).ok, false);
});

test('fichas frecuentes, ficha de texto y recientes', () => {
  assert.equal(FREQ.length, 11); // más «Copia», que va aparte
  assert.deepEqual(
    FREQ.map((f) => f.n),
    ['Tesoro', 'Pista', 'Comida', 'Sangre', 'Soldado 1/1', 'Zombi 2/2', 'Espíritu 1/1 vuela', 'Goblin 1/1', 'Elfo guerrero 1/1', 'Bestia 3/3', 'Ángel 4/4 vuela']
  );
  const spirit = FREQ.find((f) => f.k === 'spirit');
  assert.ok(matchesFreq({ name: 'Spirit', type_line: 'Token Creature — Spirit', power: '1', toughness: '1', colors: ['W'], oracle_text: 'Flying' }, spirit));
  assert.ok(!matchesFreq({ name: 'Spirit', type_line: 'Token Creature — Spirit', power: '1', toughness: '1', colors: ['W'], oracle_text: '' }, spirit), 'sin volar no vale');
  assert.ok(!matchesFreq({ name: 'Spirit', type_line: 'Token Creature — Spirit', power: '1', toughness: '1', colors: ['B'], oracle_text: 'Flying' }, spirit), 'otro color no vale');
  const t = localToken({ name: 'Ángel', pt: '4/4', colors: ['W'], text: 'Flying' });
  assert.equal(t.type_line, 'Token Creature — Ángel');
  assert.deepEqual([t.power, t.toughness, t.kw], ['4', '4', ['Flying']]);
  assert.ok(t.custom && t.id.startsWith('custom-'));
  const art = localToken({ name: 'Reliquia', pt: '' });
  assert.equal(art.power, undefined);
  let list = [];
  for (let i = 0; i < 8; i++) list = pushRecent(list, { id: `t${i}`, name: `T${i}` });
  assert.equal(list.length, RECENT_MAX);
  assert.equal(list[0].id, 't7');
  list = pushRecent(list, { id: 't5', name: 'T5' });
  assert.deepEqual(list.slice(0, 2).map((x) => x.id), ['t5', 't7'], 'sin repetir: sube arriba');
});
