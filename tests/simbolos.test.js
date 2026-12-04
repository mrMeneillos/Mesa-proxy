// Punto 15: símbolos de contadores y estados, y contadores +1/+1 y -1/-1 que se anulan
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex } from '../js/engine.js';
import { ctrInfo, ctrOrder, ctrBadges, ptTrend, logIcon, LEGEND } from '../js/ui/simbolos.js';
import { hasIcon } from '../js/ui/iconos.js';

const D = {
  mtn: { id: 'mtn', name: 'Mountain', type_line: 'Basic Land — Mountain', oracle_text: '', kw: [], mana_cost: '' },
  bear: { id: 'bear', name: 'Grizzly Bears', type_line: 'Creature — Bear', oracle_text: '', kw: [], mana_cost: '{1}{G}', power: '2', toughness: '2' },
};
const ctx = { getDef: (id) => D[id], addDef: (d) => (D[d.id] = d), rng: Math.random, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);

function setup() {
  const deck = { main: [{ id: 'mtn', n: 20 }] };
  const seats = [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }];
  const st = createGame({ settings: { life: 20, mana: false }, seats, getDef: (id) => D[id], rng: Math.random });
  for (const s of seats) ok(apply(st, s.id, { type: 'keep', bottom: [] }, ctx));
  st.turn.active = st.turn.prio = 'a';
  st.turn.phase = phaseIndex('main1');
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def: 'bear', owner: 'a', ctrl: 'a', z: 'battlefield', zp: 'a', tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '' };
  st.zones.a.battlefield.push(iid);
  return [st, iid];
}

test('contadores: +1/+1 y -1/-1 se anulan al ponerlos desde las marcas', () => {
  const [st, bear] = setup();
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '+1/+1', d: 1 }, ctx));
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '+1/+1', d: 1 }, ctx));
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '-1/-1', d: 1 }, ctx));
  assert.deepEqual(st.cards[bear].ctr, { '+1/+1': 1 });
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '-1/-1', d: 2 }, ctx));
  assert.deepEqual(st.cards[bear].ctr, { '-1/-1': 1 }); // queda 1/1
  // Quitar hasta 0: la marca desaparece
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '-1/-1', d: -1 }, ctx));
  assert.deepEqual(st.cards[bear].ctr, {});
});

test('símbolos: cada contador conocido tiene dibujo, color y nombre', () => {
  for (const k of ['+1/+1', '-1/-1', 'loyalty', 'poison', 'energy', 'exp', 'charge', 'carga', 'time', 'tiempo', 'shield', 'escudo']) {
    const i = ctrInfo(k);
    assert.ok(i.ic && hasIcon(i.ic), `${k} sin icono`);
    assert.ok(i.cls && i.name, k);
  }
  assert.equal(ctrInfo('+1/+1').cls, 'mas');
  assert.equal(ctrInfo('-1/-1').cls, 'menos');
  assert.equal(ctrInfo('carga').ic, ctrInfo('charge').ic);
  // Desconocidos: sus iniciales; +1/+0 y compañía, el texto en verde o rojo
  assert.deepEqual([ctrInfo('ingenio').ic, ctrInfo('ingenio').txt], [null, 'I']);
  assert.equal(ctrInfo('mal de ojo').txt, 'MD');
  assert.equal(ctrInfo('+1/+0').cls, 'mas');
  assert.equal(ctrInfo('-0/-1').cls, 'menos');
  for (const [k] of LEGEND) assert.ok(!k || k === 'zZ' || hasIcon(k), `leyenda: ${k}`);
});

test('marcas: orden, agrupación «+N» a partir de 4 tipos y acciones al tocar', () => {
  assert.deepEqual(ctrOrder({ carga: 1, '+1/+1': 2, ingenio: 5 }).map(([k]) => k), ['+1/+1', 'ingenio', 'carga']);
  const three = ctrBadges({ '+1/+1': 2, carga: 1, tiempo: 3 });
  assert.equal((three.match(/class="cb /g) || []).length, 3);
  assert.ok(!three.includes('cb more'));
  const four = ctrBadges({ '+1/+1': 2, carga: 1, tiempo: 3, ingenio: 1 }, { attrs: (k) => `data-a="ctrUp" data-k="${k}"`, moreAttrs: 'data-a="ctrSheet"' });
  assert.equal((four.match(/data-a="ctrUp"/g) || []).length, 2);
  assert.match(four, /cb more" data-a="ctrSheet"[^>]*>\+2</);
  assert.equal(ctrBadges({}), '');
});

test('F/R en verde o en rojo y símbolos del historial', () => {
  assert.equal(ptTrend({ p: '3', t: '3' }, { p: '2', t: '2' }), 'up');
  assert.equal(ptTrend({ p: '1', t: '1' }, { p: '2', t: '2' }), 'down');
  assert.equal(ptTrend({ p: '3', t: '1' }, { p: '2', t: '2' }), 'down');
  assert.equal(ptTrend({ p: '2', t: '2' }, { p: '2', t: '2' }), '');
  assert.equal(ptTrend({ p: '*', t: '2' }, { p: '*', t: '2' }), '');
  assert.equal(logIcon({ m: 'Grizzly Bears: contadores +1/+1 = 2' }), 'arrowUp');
  assert.equal(logIcon({ m: 'Ana ataca a Luis con Grizzly Bears.', k: 'combat' }), 'swords');
  assert.equal(logIcon({ m: 'Luis bloquea a Grizzly Bears con Llanowar Elves.', k: 'combat' }), 'shield');
  assert.equal(logIcon({ m: 'Aviso: Ana lanza X', k: 'warn' }), 'alert');
  assert.equal(logIcon({ m: 'Disparo de Mulldrifter: roba dos cartas.', trig: 'a' }), 'bolt');
  assert.equal(logIcon({ m: 'Luis: veneno 3.' }), 'droplet');
  assert.equal(logIcon({ m: 'Ana crea 3 fichas de Soldado.' }), 'coin');
});
