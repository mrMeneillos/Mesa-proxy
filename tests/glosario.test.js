// Traducción de una carta: las tres fuentes (impresión oficial en castellano, traducción automática y glosario sin
// conexión), con fetch simulado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glossaryText, glossaryCard, trType } from '../js/glosario.js';
import { spanishFor } from '../js/scryfall.js';

const BOLT = { name: 'Lightning Bolt', oracle_id: 'o-bolt', type_line: 'Instant', oracle_text: 'Lightning Bolt deals 3 damage to any target.' };
const BEAR = { name: 'Serra Angel', oracle_id: 'o-angel', type_line: 'Creature — Angel', oracle_text: 'Flying, vigilance' };

test('glosario: frases y palabras clave habituales', () => {
  assert.equal(glossaryText(BOLT.oracle_text, BOLT.name), 'Lightning Bolt hace 3 puntos de daño a cualquier objetivo.');
  assert.equal(glossaryText('Flying, vigilance'), 'Vuela, vigilancia');
  assert.equal(glossaryText('Draw a card.'), 'Roba una carta.');
  assert.equal(glossaryText('When Elvish Visionary enters the battlefield, draw a card.', 'Elvish Visionary'), 'Cuando Elvish Visionary entre al campo de batalla, roba una carta.');
  assert.equal(glossaryText('Counter target spell.'), 'Contrarresta el hechizo objetivo.');
  assert.equal(glossaryText('{T}: Add {G}.'), '{T}: Agrega {G}.');
  assert.equal(trType('Legendary Creature — Goblin Warrior'), 'legendaria Criatura — Trasgo Guerrero');
  // Lo que no conoce se queda como está
  assert.equal(glossaryText('Proliferate.'), 'Proliferate.');
});

test('glosario: todas las caras de una carta', () => {
  const r = glossaryCard({ name: 'Delver', faces: [{ name: 'Delver of Secrets', type_line: 'Creature — Human Wizard', oracle_text: 'At the beginning of your upkeep, look at the top card of your library.' }, { name: 'Insectile Aberration', type_line: 'Creature — Human Insect', oracle_text: 'Flying' }] });
  assert.equal(r.src, 'glosario');
  assert.equal(r.faces.length, 2);
  assert.match(r.faces[0].text, /^Al comienzo de tu mantenimiento,/);
  assert.equal(r.faces[1].text, 'Vuela');
});

function withFetch(fn, impl) {
  const prev = globalThis.fetch;
  globalThis.fetch = impl;
  return fn().finally(() => (globalThis.fetch = prev));
}
const json = (obj, status = 200) => ({ ok: status < 300, status, json: async () => obj });

test('traducción: impresión oficial en castellano si existe', () =>
  withFetch(async () => {
    const r = await spanishFor(BOLT);
    assert.equal(r.src, 'oficial');
    assert.equal(r.faces[0].name, 'Rayo');
    assert.match(r.faces[0].text, /3 puntos de daño/);
  }, async (url) => (String(url).includes('scryfall') ? json({ data: [{ lang: 'es', name: 'Lightning Bolt', printed_name: 'Rayo', printed_type_line: 'Instantáneo', printed_text: 'Rayo hace 3 puntos de daño a cualquier objetivo.' }] }) : json({}, 500))));

test('traducción: automática si no hay impresión en castellano', () =>
  withFetch(async () => {
    const r = await spanishFor({ ...BEAR, oracle_id: 'o-angel-auto' });
    assert.equal(r.src, 'auto');
    assert.equal(r.faces[0].text, '[ES] Flying, vigilance');
    assert.equal(r.faces[0].type, 'Criatura — Ángel');
  }, async (url) => (String(url).includes('scryfall') ? json({ details: 'no' }, 404) : json({ responseData: { translatedText: '[ES] ' + new URL(url).searchParams.get('q') } }))));

test('traducción: el glosario sin conexión', () =>
  withFetch(async () => {
    const r = await spanishFor({ ...BEAR, oracle_id: 'o-angel-off' });
    assert.equal(r.src, 'glosario');
    assert.equal(r.faces[0].text, 'Vuela, vigilancia');
  }, async () => {
    throw new TypeError('Failed to fetch');
  }));

test('traducción: el glosario si el traductor automático llega a su límite', () =>
  withFetch(async () => {
    const r = await spanishFor({ ...BEAR, oracle_id: 'o-angel-quota' });
    assert.equal(r.src, 'glosario');
  }, async (url) => (String(url).includes('scryfall') ? json({ details: 'no' }, 404) : json({ quotaFinished: true, responseStatus: 403, responseData: { translatedText: 'MYMEMORY WARNING' } }))));
