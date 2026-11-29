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
