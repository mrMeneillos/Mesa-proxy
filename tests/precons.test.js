import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDecklist } from '../js/parser.js';

const data = JSON.parse(readFileSync(new URL('../data/precons.json', import.meta.url), 'utf8'));

test('cada precon tiene un comandante y 99 cartas más', () => {
  assert.ok(data.decks.length >= 10);
  const ids = new Set();
  for (const p of data.decks) {
    assert.ok(!ids.has(p.id), `id repetido ${p.id}`);
    ids.add(p.id);
    const r = parseDecklist(p.text);
    const cmd = r.entries.filter((e) => e.section === 'commander');
    const main = r.entries.filter((e) => e.section === 'main');
    assert.equal(cmd.length, 1, p.name);
    assert.equal(cmd[0].name, p.commander, p.name);
    assert.equal(main.reduce((s, e) => s + e.qty, 0), 99, p.name);
    assert.equal(r.entries.filter((e) => e.section === 'side').length, 0, p.name);
    assert.equal(r.ignored.length, 0, p.name);
    for (const e of r.entries) assert.ok(!/[()[\]]/.test(e.name), `${p.name}: nombre raro «${e.name}»`);
  }
});
