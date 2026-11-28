import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDecklist } from '../js/parser.js';

const data = JSON.parse(readFileSync(new URL('../data/precons.json', import.meta.url), 'utf8'));

test('cada precon tiene 100 cartas contando su comandante (o pareja de comandantes)', () => {
  assert.ok(data.decks.length >= 10);
  const ids = new Set();
  for (const p of data.decks) {
    assert.ok(!ids.has(p.id), `id repetido ${p.id}`);
    ids.add(p.id);
    const r = parseDecklist(p.text);
    const cmd = r.entries.filter((e) => e.section === 'commander');
    const main = r.entries.filter((e) => e.section === 'main');
    assert.ok(cmd.length >= 1 && cmd.length <= 2, p.name);
    assert.deepEqual(cmd.map((e) => e.name), p.commanders, p.name);
    assert.equal(main.reduce((s, e) => s + e.qty, 0) + cmd.length, 100, p.name);
    assert.equal(r.entries.filter((e) => e.section === 'side').length, 0, p.name);
    assert.equal(r.ignored.length, 0, p.name);
    for (const e of r.entries) assert.ok(!/[()[\]]/.test(e.name), `${p.name}: nombre raro «${e.name}»`);
  }
});

test('cada edición de Universes Beyond tiene sus cuatro mazos', () => {
  for (const g of ['ff', 'marvel', '40k', 'lotr', 'who', 'fallout']) assert.equal(data.decks.filter((p) => p.group === g).length, 4, g);
});
