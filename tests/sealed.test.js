import test from 'node:test';
import assert from 'node:assert/strict';
import { makePool, openPack, openPacks, boosterKind, suggestLands } from '../js/sealed.js';

let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function fakeSet({ mythics = 15, basics = true } = {}) {
  const cards = [];
  const mk = (r, n, extra = {}) => {
    for (let i = 0; i < n; i++) cards.push({ id: `${r}${i}`, name: `${r} ${i}`, rarity: r, type_line: 'Creature — Test', ...extra });
  };
  mk('common', 90);
  mk('uncommon', 80);
  mk('rare', 60);
  mk('mythic', mythics);
  cards.push({ id: 'cland', name: 'Common Land', rarity: 'common', type_line: 'Land' });
  if (basics) for (const n of ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']) cards.push({ id: n, name: n, rarity: 'common', type_line: `Basic Land — ${n}` });
  cards.push({ id: 'dup', name: 'common 3', rarity: 'common', type_line: 'Creature' }); // otra versión de la misma carta
  return cards;
}

test('la colección separa rarezas y básicas, sin repetir versiones', () => {
  const p = makePool(fakeSet());
  assert.equal(p.basic.length, 5);
  assert.equal(p.common.length, 91);
  assert.equal(p.commonLand.length, 1);
  assert.ok(!p.common.some((c) => c.id === 'dup'));
});

test('Play Booster: 14 cartas, 1 foil, 1 rara o mítica fija, comunes sin repetir', () => {
  const pool = makePool(fakeSet());
  for (let k = 0; k < 200; k++) {
    const pk = openPack(pool, 'play', rng);
    assert.equal(pk.length, 14);
    assert.equal(pk.filter((x) => x.foil).length, 1);
    assert.equal(pk.filter((x) => x.slot === 'common').length, 7);
    assert.equal(pk.filter((x) => x.slot === 'uncommon').length, 3);
    assert.equal(pk.at(-1).slot, 'rare');
    assert.match(pk.at(-1).id, /^(rare|mythic)/);
    const cu = pk.filter((x) => x.slot === 'common' || x.slot === 'uncommon').map((x) => x.id);
    assert.equal(new Set(cu).size, cu.length);
    assert.ok(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].includes(pk.find((x) => x.slot === 'land').id));
  }
});

test('Draft Booster antiguo: 15 cartas sin comodines', () => {
  const pk = openPack(makePool(fakeSet()), 'draft', rng);
  assert.equal(pk.length, 15);
  assert.equal(pk.filter((x) => x.foil).length, 0);
  assert.equal(boosterKind('2023-11-17'), 'draft');
  assert.equal(boosterKind('2024-02-09'), 'play');
});

test('una mítica de cada ocho sobres, aproximadamente', () => {
  const packs = openPacks(makePool(fakeSet()), 'draft', 4000, rng);
  const rate = packs.filter((p) => p.at(-1).id.startsWith('mythic')).length / 4000;
  assert.ok(rate > 0.09 && rate < 0.16, String(rate));
});

test('ediciones sin míticas ni básicas', () => {
  const pk = openPack(makePool(fakeSet({ mythics: 0, basics: false })), 'draft', rng);
  assert.match(pk.at(-1).id, /^rare/);
  assert.equal(pk.find((x) => x.slot === 'land').id, 'cland');
});

test('sugerir tierras según los símbolos de maná', () => {
  const defs = [
    ...Array(10).fill({ mana_cost: '{1}{R}' }),
    ...Array(5).fill({ mana_cost: '{G}{G}' }),
    { mana_cost: '{R/G}' },
  ];
  const l = suggestLands(defs, 17);
  assert.equal(Object.values(l).reduce((a, b) => a + b, 0), 17);
  assert.ok(l.R > l.G && l.G > 0 && l.W === 0);
  assert.equal(Object.values(suggestLands([{ mana_cost: '{3}', colors: [] }], 17)).reduce((a, b) => a + b, 0), 17);
});

test('lista de ediciones con sobres para Sellado', async () => {
  const { readFileSync } = await import('node:fs');
  const wl = JSON.parse(readFileSync(new URL('../data/booster-sets.json', import.meta.url), 'utf8')).sets;
  assert.equal(wl.fin, 'play');
  assert.equal(wl.m19, 'draft');
  assert.equal(wl.lea, 'classic');
  for (const no of ['acr', 'jmp', 'who', 'pip', 'sld', 'clu', 'fic']) assert.equal(wl[no], undefined, no);
});
