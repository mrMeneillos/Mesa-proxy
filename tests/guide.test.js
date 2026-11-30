import test from 'node:test';
import assert from 'node:assert/strict';
import { guideTips, cardHelp, PHASE_HELP } from '../js/guide.js';
import { PHASES } from '../js/engine.js';

const base = {
  over: false, out: false, mull: false, myTurn: true, phase: 'main1', activeName: 'Ana', stackN: 0, prioMine: false, prioName: '',
  decide: false, blockMine: false, landNow: false, landPlayed: false, landInHand: false, castNow: [], instantsNow: [], attackers: [], attacking: 0, handN: 5, handMax: 7,
};
const f = (o) => ({ ...base, ...o });
const all = (g) => [g.title, g.text, ...g.tips].join(' ');

test('todas las fases del turno tienen explicación', () => {
  for (const p of PHASES) {
    assert.ok(PHASE_HELP[p.k]?.mine, p.k);
    assert.ok(PHASE_HELP[p.k]?.theirs, p.k);
  }
});

test('sin partida o terminada no hay consejos', () => {
  assert.equal(guideTips(null), null);
  assert.equal(guideTips(f({ over: true })), null);
  assert.equal(guideTips(f({ out: true })), null);
});

test('mano inicial: explica el mulligan', () => {
  const g = guideTips(f({ mull: true }));
  assert.match(all(g), /Mulligan/);
});

test('fase principal: tierra, qué lanzar y combate', () => {
  const g = guideTips(f({ landNow: true, landInHand: true, castNow: ['Elfos de Llanowar'], attackers: ['Oso gris'] }));
  assert.equal(g.title, 'Tu turno');
  assert.match(all(g), /Juega una tierra/);
  assert.match(all(g), /Elfos de Llanowar/);
  assert.match(all(g), /pueden atacar Oso gris/);
});

test('fase principal sin nada que hacer', () => {
  const g = guideTips(f({ landPlayed: true, landInHand: true }));
  assert.match(all(g), /No te queda nada/);
  assert.match(all(g), /Ninguna criatura/);
});

test('combate: atacantes y mareo de invocación', () => {
  assert.match(all(guideTips(f({ phase: 'attack', attackers: ['Oso gris', 'Lobo'] }))), /Oso gris y Lobo/);
  assert.match(all(guideTips(f({ phase: 'attack' }))), /mareo de invocación/);
});

test('bloqueos, pila y decisiones van antes que la fase', () => {
  assert.equal(guideTips(f({ myTurn: false, phase: 'block', blockMine: true })).title, '¡Te atacan!');
  assert.match(all(guideTips(f({ stackN: 1, prioMine: true, instantsNow: ['Choque'] }))), /responder con Choque/);
  assert.match(all(guideTips(f({ stackN: 1, prioName: 'Luis' }))), /Luis/);
  assert.equal(guideTips(f({ decide: true, stackN: 1 })).title, 'Te toca decidir');
});

test('turno rival: instantáneos', () => {
  const g = guideTips(f({ myTurn: false, instantsNow: ['Contrahechizo'] }));
  assert.equal(g.title, 'Turno de Ana');
  assert.match(all(g), /Contrahechizo/);
});

test('listas largas se recortan', () => {
  const g = guideTips(f({ castNow: ['A', 'B', 'C', 'D', 'E', 'F'] }));
  assert.match(all(g), /A, B, C, D y 2 más/);
});

test('limpieza con demasiadas cartas', () => {
  assert.match(all(guideTips(f({ phase: 'cleanup', handN: 9 }))), /descartarte hasta 7/);
});

test('explicación de una carta: tipos y palabras clave', () => {
  const d = { name: 'Serra Angel', type_line: 'Creature — Angel', oracle_text: 'Flying, vigilance', kw: ['Flying', 'Vigilance'] };
  const h = cardHelp(d);
  assert.deepEqual(h.types.map((x) => x.name), ['Criatura']);
  assert.deepEqual(h.kws.map((x) => x.name), ['Volar', 'Vigilancia']);
  const aura = { name: 'Aura', type_line: 'Legendary Enchantment — Aura', oracle_text: 'Enchant creature\nEnchanted creature has protection from red.', kw: ['Enchant'] };
  const a = cardHelp(aura, 0, ['haste']);
  assert.deepEqual(a.types.map((x) => x.name), ['Encantamiento', 'Aura', 'Legendaria']);
  assert.deepEqual(a.kws.map((x) => x.name), ['Encantar', 'Prisa', 'Protección']);
  assert.deepEqual(cardHelp(null), { types: [], kws: [] });
});

test('con el combate visual la guía dice que se toca la carta (sin botón «Atacar»)', () => {
  const base = { myTurn: true, phase: 'attack', attackers: ['Goblin Guide'], attacking: 0, castNow: [], instantsNow: [] };
  assert.match(guideTips({ ...base, fx: true }).tips.join(' '), /brillan en naranja/);
  assert.doesNotMatch(guideTips({ ...base, fx: true }).tips.join(' '), /«Atacar»/);
  assert.match(guideTips({ ...base, fx: false }).tips.join(' '), /«Atacar»/);
  assert.match(guideTips({ blockMine: true, fx: true }).tips.join(' '), /luego al atacante/);
  assert.match(guideTips({ blockMine: true, fx: false }).tips.join(' '), /Decidir bloqueos/);
});
