import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutFor, shownOpponent } from '../js/layout.js';

test('móviles en vertical y ventanas estrechas: una columna', () => {
  assert.equal(layoutFor(390, 844), 'tall');
  assert.equal(layoutFor(360, 740), 'tall');
  assert.equal(layoutFor(820, 1180), 'tall'); // tableta en vertical
  assert.equal(layoutFor(600, 400), 'tall'); // demasiado estrecha
  assert.equal(layoutFor(900, 880), 'tall'); // casi cuadrada
});

test('móviles en horizontal: tres columnas con un campo', () => {
  assert.equal(layoutFor(844, 390), 'wide');
  assert.equal(layoutFor(740, 360), 'wide');
  assert.equal(layoutFor(667, 375), 'wide');
  assert.equal(layoutFor(915, 412), 'wide');
});

test('PC y tabletas en horizontal: los dos campos a la vez', () => {
  assert.equal(layoutFor(1280, 720), 'split');
  assert.equal(layoutFor(1366, 630), 'split');
  assert.equal(layoutFor(1920, 1080), 'split');
  assert.equal(layoutFor(1024, 768), 'split');
});

test('rival que se ve arriba', () => {
  const ps = [{ id: 'a' }, { id: 'b' }, { id: 'c', out: true }, { id: 'd' }];
  assert.equal(shownOpponent(ps, 'a', 'a'), 'b'); // el siguiente
  assert.equal(shownOpponent(ps, 'b', 'b'), 'd'); // se salta al que ha perdido
  assert.equal(shownOpponent(ps, 'd', null), 'a'); // da la vuelta a la mesa
  assert.equal(shownOpponent(ps, 'a', 'c'), 'c'); // el que has tocado, aunque haya perdido
  assert.equal(shownOpponent([{ id: 'a' }], 'a', 'a'), null); // solitario
});

import { opponentsInOrder, seatPlan, cardTilt, pileLayers, cmdLevel, teamGroups } from '../js/layout.js';

test('rivales en el orden de turno, empezando por el siguiente', () => {
  const ps = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  assert.deepEqual(opponentsInOrder(ps, 'c').map((p) => p.id), ['d', 'a', 'b']);
  assert.deepEqual(opponentsInOrder(ps, 'a').map((p) => p.id), ['b', 'c', 'd']);
});

test('asientos en horizontal: 1 enfrente, 2 a los lados, 3 alrededor, más repartidos', () => {
  assert.deepEqual(seatPlan(['b']), { left: [], top: ['b'], right: [] });
  assert.deepEqual(seatPlan(['b', 'c']), { left: ['b'], top: [], right: ['c'] });
  assert.deepEqual(seatPlan(['b', 'c', 'd']), { left: ['b'], top: ['c'], right: ['d'] });
  assert.deepEqual(seatPlan(['b', 'c', 'd', 'e']), { left: ['b'], top: ['c', 'd'], right: ['e'] });
  // con 5: dos a cada lado (el siguiente, abajo a la izquierda) y uno enfrente
  assert.deepEqual(seatPlan(['b', 'c', 'd', 'e', 'f']), { left: ['c', 'b'], top: ['d'], right: ['e', 'f'] });
  for (let n = 0; n <= 7; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const s = seatPlan(ids);
    assert.deepEqual([...s.left, ...s.top, ...s.right].sort(), [...ids].sort(), `todos sentados con ${n}`);
  }
});

test('giro de las cartas en las pilas: estable y pequeño', () => {
  for (const id of ['c1', 'c22', 'xyz', 'c1000']) {
    const t = cardTilt(id);
    assert.ok(t >= -7 && t <= 7, t);
    assert.equal(cardTilt(id), t);
  }
  assert.notEqual(cardTilt('c1'), cardTilt('c2'));
});

test('grosor de las pilas, aviso de comandante y equipos', () => {
  assert.equal(pileLayers(0), 0);
  assert.equal(pileLayers(12), 12);
  assert.equal(pileLayers(99), 40);
  assert.deepEqual([cmdLevel(0), cmdLevel(14), cmdLevel(15), cmdLevel(20), cmdLevel(21)], ['', '', 'warn', 'warn', 'lethal']);
  const g = teamGroups([{ id: 'b', team: 2 }, { id: 'c', team: 1 }, { id: 'd', team: 2 }, { id: 'e' }]);
  assert.deepEqual(g.map((x) => x.ids), [['b', 'd'], ['c'], ['e']]);
  assert.deepEqual(teamGroups([{ id: 'b' }, { id: 'c' }]).map((x) => x.ids), [['b'], ['c']]);
});

import { PALETTE, freeColor, contrast } from '../js/colors.js';

test('colores de los jugadores: seis distintos, con su símbolo y legibles', () => {
  assert.equal(PALETTE.length, 6);
  assert.equal(new Set(PALETTE.map((p) => p.c)).size, 6);
  assert.equal(new Set(PALETTE.map((p) => p.sym)).size, 6, 'cada uno con su símbolo (no solo el tono)');
  // Claros sobre el reverso oscuro y sobre la mesa (contraste de al menos 4,5)
  for (const p of PALETTE) assert.ok(contrast(p.c, '#0d111b') >= 4.5, `${p.name}: ${contrast(p.c, '#0d111b').toFixed(2)}`);
  // El primer color libre, por orden de asiento
  assert.equal(freeColor([]), 0);
  assert.equal(freeColor([0, 1]), 2);
  assert.equal(freeColor([0, 2]), 1, 'el hueco que dejó quien se fue');
  assert.equal(freeColor([0, 1, 2, 3, 4, 5]), 0, 'con más de seis, se repiten');
});
