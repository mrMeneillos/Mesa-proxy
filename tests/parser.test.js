import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDecklist } from '../js/parser.js';
import { validateDeck } from '../js/formats.js';

test('formato Arena con encabezados', () => {
  const r = parseDecklist(`Commander
1 Atraxa, Praetors' Voice (2X2) 190

Deck
1 Sol Ring (C21) 263
4x Forest
2 Lightning Bolt [M10]
1 Delver of Secrets / Insectile Aberration

Sideboard
2 Duress`);
  const by = (s) => r.entries.filter((e) => e.section === s);
  assert.equal(by('commander').length, 1);
  assert.equal(by('commander')[0].set, '2x2');
  assert.equal(by('commander')[0].cn, '190');
  assert.equal(by('main').length, 4);
  assert.deepEqual(by('main').map((e) => e.qty), [1, 4, 2, 1]);
  assert.equal(by('main')[2].set, 'm10');
  assert.equal(by('main')[3].name, 'Delver of Secrets // Insectile Aberration');
  assert.equal(by('side')[0].name, 'Duress');
});

test('MTGO: línea en blanco = banquillo, SB:, repetidas se suman', () => {
  const r = parseDecklist(`4 Lightning Bolt\n2 Lightning Bolt\n20 Mountain\n\n3 Smash to Smithereens\nSB: 1 Duress`);
  const main = r.entries.filter((e) => e.section === 'main');
  const side = r.entries.filter((e) => e.section === 'side');
  assert.equal(main.find((e) => e.name === 'Lightning Bolt').qty, 6);
  assert.equal(side.length, 2);
});

test('comandante separado por línea en blanco al principio', () => {
  const lines = ['1 Atraxa, Praetors\' Voice', ''];
  for (let i = 0; i < 60; i++) lines.push(`1 Card ${i}`);
  const r = parseDecklist(lines.join('\n'));
  assert.equal(r.entries.filter((e) => e.section === 'commander').length, 1);
  assert.equal(r.entries.filter((e) => e.section === 'main').length, 60);
});

test('etiquetas y comentarios', () => {
  const r = parseDecklist(`// Mi mazo\n1 Sol Ring (C21) 263 *F* #Ramp\n1 Arcane Signet ^Ramp,#0a0^\n1 Kenrith, the Returned King *CMDR*\nMaybeboard\n1 Mana Crypt`);
  assert.equal(r.entries.length, 3);
  assert.equal(r.entries[0].name, 'Sol Ring');
  assert.equal(r.entries[1].name, 'Arcane Signet');
  assert.equal(r.entries[2].section, 'commander');
});

const defs = {
  bolt: { id: 'bolt', name: 'Lightning Bolt', type_line: 'Instant', ci: ['R'], legal: { modern: 'l', standard: 'n', commander: 'l', vintage: 'l' } },
  mtn: { id: 'mtn', name: 'Mountain', type_line: 'Basic Land — Mountain', ci: [], legal: { modern: 'l', commander: 'l' } },
  rats: { id: 'rats', name: 'Relentless Rats', type_line: 'Creature — Rat', oracle_text: 'A deck can have any number of cards named Relentless Rats.', ci: ['B'], legal: { modern: 'l', commander: 'l' } },
  krenko: { id: 'krenko', name: 'Krenko, Mob Boss', type_line: 'Legendary Creature — Goblin Warrior', ci: ['R'], legal: { commander: 'l' } },
  ring: { id: 'ring', name: 'Sol Ring', type_line: 'Artifact', ci: [], legal: { commander: 'l', vintage: 'r', modern: 'n' } },
};
const g = (id) => defs[id];

test('validación Modern', () => {
  const deck = { main: [{ id: 'bolt', n: 5 }, { id: 'mtn', n: 30 }, { id: 'rats', n: 20 }, { id: 'ring', n: 1 }], side: [], commanders: [] };
  const v = validateDeck(deck, 'modern', g);
  assert.ok(v.errors.some((e) => e.includes('Lightning Bolt: 5 copias')));
  assert.ok(v.errors.some((e) => e.includes('Sol Ring no es legal')));
  assert.ok(!v.errors.some((e) => e.includes('Rats')));
  assert.ok(v.errors.some((e) => e.includes('al menos 60')));
});

test('validación Commander: identidad de color y singleton', () => {
  const deck = { main: [{ id: 'mtn', n: 97 }, { id: 'rats', n: 1 }, { id: 'ring', n: 1 }], side: [], commanders: ['krenko'] };
  const v = validateDeck(deck, 'commander', g);
  assert.equal(v.counts.total, 100);
  assert.ok(v.errors.some((e) => e.includes('identidad de color') && e.includes('Relentless Rats')));
  assert.ok(!v.errors.some((e) => e.includes('exactamente')));
});

test('Vintage: restringida', () => {
  const v = validateDeck({ main: [{ id: 'ring', n: 2 }, { id: 'mtn', n: 58 }], side: [], commanders: [] }, 'vintage', g);
  assert.ok(v.errors.some((e) => e.includes('restringida')));
});

test('parejas de comandantes: Doctor y acompañante, Partner with', () => {
  const D = {
    doc: { id: 'doc', name: 'The Tenth Doctor', type_line: 'Legendary Creature — Time Lord Doctor', ci: ['R', 'G', 'U'], kw: [] },
    rose: { id: 'rose', name: 'Rose Tyler', type_line: 'Legendary Creature — Human', ci: ['W'], kw: ["Doctor's companion"] },
    frodo: { id: 'frodo', name: 'Frodo', type_line: 'Legendary Creature — Halfling', ci: ['W'], kw: ['Partner with'] },
    sam: { id: 'sam', name: 'Sam', type_line: 'Legendary Creature — Halfling', ci: ['G'], kw: ['Partner with'] },
    bear: { id: 'bear', name: 'Some Legend', type_line: 'Legendary Creature — Bear', ci: ['G'], kw: [] },
  };
  const g = (id) => D[id];
  const deck = (c) => ({ main: [], side: [], commanders: c });
  const warn = (c) => validateDeck(deck(c), 'commander', g).warnings.some((w) => w.includes('Dos comandantes'));
  assert.equal(warn(['doc', 'rose']), false);
  assert.equal(warn(['frodo', 'sam']), false);
  assert.equal(warn(['bear', 'rose']), true);
});
