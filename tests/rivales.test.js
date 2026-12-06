// Un solo rival enfrente: qué rival se ve en cada momento (js/layout.js, viewRule)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewRule, shownOpponent } from '../js/layout.js';

const players = [{ id: 'yo' }, { id: 'ana' }, { id: 'luis' }, { id: 'marta' }];
const view = (n, active, cards = {}) => ({ me: 'yo', players, turn: { n, active }, cards });
const atk = (iid, ctrl, attTo) => ({ iid, z: 'battlefield', ctrl, att: true, attTo });

test('al empezar el turno de un rival se le enseña, aunque se estuviera viendo a otro', () => {
  let r = viewRule(null, view(1, 'ana'));
  assert.equal(r.want, 'ana');
  r = viewRule(r.track, view(1, 'ana'));
  assert.equal(r.want, null, 'durante el mismo turno no vuelve a cambiar (se puede mirar a otro)');
  r = viewRule(r.track, view(2, 'luis'));
  assert.equal(r.want, 'luis');
});

test('en tu turno, el último rival que te atacó; si nadie te ha atacado, se queda el que veías', () => {
  let r = viewRule(null, view(1, 'yo'));
  assert.equal(r.want, null);
  r = viewRule(r.track, view(2, 'luis'));
  r = viewRule(r.track, view(2, 'luis', { a: atk('a', 'luis', { p: 'yo' }) }));
  assert.equal(r.want, 'luis', 'te declara atacantes: se le enseña');
  assert.equal(r.track.lastAtk, 'luis');
  r = viewRule(r.track, view(3, 'marta'));
  assert.equal(r.want, 'marta');
  r = viewRule(r.track, view(4, 'yo'));
  assert.equal(r.want, 'luis', 'tu turno: el último que te atacó');
});

test('atacar a otro jugador no cuenta; atacar a tus planeswalkers sí', () => {
  let r = viewRule(null, view(1, 'ana', { a: atk('a', 'ana', { p: 'luis' }) }));
  assert.equal(r.track.lastAtk, null);
  const pw = { iid: 'pw', z: 'battlefield', ctrl: 'yo' };
  r = viewRule(r.track, view(2, 'marta', { pw, b: atk('b', 'marta', { c: 'pw' }) }));
  assert.equal(r.track.lastAtk, 'marta');
  assert.equal(r.want, 'marta');
});

test('con un rival declarando atacantes en mitad de su turno, la vista pasa a él una sola vez', () => {
  let r = viewRule(null, view(5, 'ana'));
  r = viewRule(r.track, view(5, 'ana', { a: atk('a', 'ana', { p: 'yo' }) }));
  assert.equal(r.want, 'ana');
  r = viewRule(r.track, view(5, 'ana', { a: atk('a', 'ana', { p: 'yo' }), b: atk('b', 'ana', { p: 'yo' }) }));
  assert.equal(r.want, null, 'más atacantes en el mismo combate: no vuelve a cambiar');
});

test('el rival por defecto es el siguiente en el orden de turno que sigue jugando', () => {
  assert.equal(shownOpponent(players, 'yo', null), 'ana');
  assert.equal(shownOpponent(players, 'yo', 'luis'), 'luis');
  assert.equal(shownOpponent([{ id: 'yo' }, { id: 'ana', out: true }, { id: 'luis' }], 'yo', null), 'luis');
});
