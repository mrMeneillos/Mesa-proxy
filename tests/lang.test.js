// Cartas en castellano: definiciones con textos impresos, búsqueda de la versión en castellano
// (con un Scryfall simulado en memoria), cambio de ids en los mazos, nombres y validación.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compact, sanitizeDef, translateDefs, remapDeck, themeSets, alignToSets } from '../js/scryfall.js';
import { nameOf, enName, shownText } from '../js/cardinfo.js';
import { validateDeck } from '../js/formats.js';

const img = (id) => ({ normal: `https://cards.scryfall.io/normal/${id}.jpg`, small: `https://cards.scryfall.io/small/${id}.jpg` });
const card = (id, name, extra = {}) => ({
  object: 'card', id, name, lang: 'en', set: 'tst', collector_number: '1', type_line: 'Instant', oracle_text: '', mana_cost: '{R}', cmc: 1,
  legalities: { modern: 'legal' }, image_uris: img(id), released_at: '2020-01-01', ...extra,
});
const BOLT = card('bolt', 'Lightning Bolt', { set: 'm10', collector_number: '146', oracle_text: 'Lightning Bolt deals 3 damage to any target.' });
const BOLT_ES_M10 = card('bolt-es-m10', 'Lightning Bolt', { lang: 'es', set: 'm10', collector_number: '146', printed_name: 'Rayo', printed_type_line: 'Instantáneo', printed_text: 'El Rayo hace 3 puntos de daño a cualquier objetivo.', oracle_text: BOLT.oracle_text, released_at: '2009-07-17' });
const BOLT_ES_NEW = { ...BOLT_ES_M10, id: 'bolt-es-2xm', set: '2xm', collector_number: '129', released_at: '2020-08-07', image_uris: img('bolt-es-2xm') };
const ELF = card('elf', 'Llanowar Elves', { type_line: 'Creature — Elf Druid', set: 'dom', collector_number: '168' });
const ELF_ES_NOIMG = card('elf-es', 'Llanowar Elves', { lang: 'es', printed_name: 'Elfos de Llanowar', image_status: 'missing', type_line: ELF.type_line });
const MTN = card('mtn', 'Mountain', { type_line: 'Basic Land — Mountain', set: 'm21', collector_number: '270' });
const MTN_ES = card('mtn-es', 'Mountain', { lang: 'es', printed_name: 'Montaña', type_line: MTN.type_line, set: 'fdn', collector_number: '279', released_at: '2024-11-15' });
const DELVER = {
  ...card('delver', 'Delver of Secrets // Insectile Aberration', { layout: 'transform', set: 'isd', collector_number: '51', type_line: 'Creature — Human Wizard // Creature — Human Insect' }),
  image_uris: undefined,
  card_faces: [
    { name: 'Delver of Secrets', type_line: 'Creature — Human Wizard', oracle_text: 'At the beginning of your upkeep...', image_uris: img('delver-f') },
    { name: 'Insectile Aberration', type_line: 'Creature — Human Insect', oracle_text: 'Flying', image_uris: img('delver-b') },
  ],
};
const DELVER_ES = {
  ...DELVER, id: 'delver-es', lang: 'es',
  card_faces: [
    { ...DELVER.card_faces[0], printed_name: 'Merodeador de secretos', printed_type_line: 'Criatura — Hechicero humano', printed_text: 'Al comienzo de tu mantenimiento...', image_uris: img('delver-es-f') },
    { ...DELVER.card_faces[1], printed_name: 'Aberración insectil', printed_type_line: 'Criatura — Insecto humano', printed_text: 'Vuela.', image_uris: img('delver-es-b') },
  ],
};
// Mazo temático: Sol Ring tiene impresión de la temática solo en inglés y otra en castellano en otra colección
const RING = card('ring-c21', 'Sol Ring', { type_line: 'Artifact', set: 'c21', collector_number: '263' });
const RING_FIC = card('ring-fic', 'Sol Ring', { type_line: 'Artifact', set: 'fic', collector_number: '357' });
const RING_ES_CMM = card('ring-es-cmm', 'Sol Ring', { lang: 'es', printed_name: 'Anillo solar', type_line: 'Artifact', set: 'cmm', collector_number: '410', released_at: '2023-08-04' });
const FF = Array.from({ length: 7 }, (_, i) => card(`ff${i}`, `Personaje FF ${i}`, { type_line: 'Legendary Creature — Human', set: 'fic', collector_number: String(i + 1) }));
const ALL = [BOLT, BOLT_ES_M10, BOLT_ES_NEW, ELF, ELF_ES_NOIMG, MTN, MTN_ES, DELVER, DELVER_ES, RING, RING_FIC, RING_ES_CMM, ...FF];

// Scryfall simulado: entiende «lang:es ((set:x cn:"y") or ...)» y «lang:es (!"A" or !"B")»
const calls = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  calls.push(u.pathname + u.search);
  const json = (obj, status = 200) => ({ ok: status < 400, status, json: async () => obj });
  if (u.pathname === '/cards/search') {
    const q = u.searchParams.get('q');
    const lang = q.match(/^lang:(\w+)/)?.[1];
    const sets = q.match(/^\(((?:set:\w+(?: or )?)+)\)/)?.[1].split(' or ').map((x) => x.slice(4));
    const prints = [...q.matchAll(/\(set:(\w+) cn:"([^"]+)"\)/g)].map((m) => [m[1], m[2]]);
    const names = [...q.matchAll(/!"([^"]+)"/g)].map((m) => m[1].toLowerCase());
    // Como el Scryfall real: más de 20 condiciones anidadas da error 400
    if (prints.length * 2 + names.length > 20) return json({ object: 'error', code: 'bad_request' }, 400);
    if (q.includes('FALLA')) return json({ object: 'error', code: 'bad_request' }, 400);
    if (sets) {
      const d = ALL.filter((c) => sets.includes(c.set) && names.includes(c.name.toLowerCase()));
      return d.length ? json({ object: 'list', has_more: false, data: d }) : json({ object: 'error' }, 404);
    }
    const data = ALL.filter((c) => c.lang === lang && (prints.some(([s, n]) => c.set === s && c.collector_number === n) || names.includes(c.name.toLowerCase())));
    return data.length ? json({ object: 'list', has_more: false, data }) : json({ object: 'error', details: 'No cards found' }, 404);
  }
  if (u.pathname === '/cards/collection') {
    const ids = JSON.parse(opts.body).identifiers;
    const data = [];
    for (const i of ids) {
      const c = ALL.find((x) => x.lang === 'en' && (i.collector_number ? x.set === i.set && x.collector_number === i.collector_number : x.name.toLowerCase() === i.name.toLowerCase()));
      if (c) data.push(c);
    }
    return json({ object: 'list', data, not_found: [] });
  }
  return json({ object: 'error' }, 404);
};

test('compact y sanitizeDef: guardan el nombre, el tipo y el texto impresos (solo si no está en inglés)', () => {
  const es = compact(BOLT_ES_M10);
  assert.equal(es.name, 'Lightning Bolt');
  assert.equal(es.oracle_text, BOLT.oracle_text, 'las reglas se leen del oracle en inglés');
  assert.equal(es.printed, 'Rayo');
  assert.equal(es.ptype, 'Instantáneo');
  assert.equal(es.lang, 'es');
  const s = sanitizeDef(JSON.parse(JSON.stringify(es)));
  assert.equal(s.printed, 'Rayo');
  assert.equal(s.ptext, BOLT_ES_M10.printed_text);
  assert.equal(s.lang, 'es');
  const en = compact({ ...BOLT, printed_name: 'Algo' });
  assert.equal(en.printed, undefined);
  assert.equal(en.lang, undefined);
  const dfc = compact(DELVER_ES);
  assert.equal(dfc.faces[1].printed, 'Aberración insectil');
  assert.equal(sanitizeDef(dfc).faces[0].ptext, 'Al comienzo de tu mantenimiento...');
});

test('nombres: se enseña el impreso; para las reglas cuenta el inglés', () => {
  const es = compact(BOLT_ES_M10);
  assert.equal(nameOf(es), 'Rayo');
  assert.equal(enName(es), 'Lightning Bolt');
  const dfc = compact(DELVER_ES);
  assert.equal(nameOf(dfc, 1), 'Aberración insectil');
  assert.equal(enName(dfc, 1), 'Insectile Aberration');
  assert.equal(nameOf(compact(BOLT)), 'Lightning Bolt');
  const t = shownText(es);
  assert.equal(t.text, BOLT_ES_M10.printed_text);
  assert.equal(t.oracle, BOLT.oracle_text);
  assert.equal(shownText(compact(BOLT)).oracle, '', 'en inglés no se repite el texto');
});

test('translateDefs: misma edición y número primero; si no, la impresión más reciente; sin imagen no vale', async () => {
  calls.length = 0;
  const bolt = compact(BOLT);
  const boltOther = { ...compact(BOLT), id: 'bolt-other', set: 'a25', cn: '141' };
  const map = await translateDefs([bolt, boltOther, compact(ELF), compact(MTN), compact(DELVER), { id: 'tok-x', name: 'Goblin', custom: true }], 'es');
  assert.equal(map.get('bolt').id, 'bolt-es-m10', 'misma edición y número');
  assert.equal(map.get('bolt-other').id, 'bolt-es-2xm', 'la más reciente en castellano');
  assert.equal(map.has('elf'), false, 'la de castellano no tiene imagen: se queda en inglés');
  assert.equal(map.get('mtn').printed, 'Montaña');
  assert.equal(map.get('delver').faces[0].printed, 'Merodeador de secretos');
  assert.equal(map.has('tok-x'), false);
  // Pocas peticiones: una por edición y número, una para básicas y otra para el resto
  assert.ok(calls.length <= 3, calls.join('\n'));
  assert.ok(calls.every((c) => c.includes('lang%3Aes')));
  // Lo que ya está en castellano no se vuelve a buscar
  calls.length = 0;
  const again = await translateDefs([map.get('bolt')], 'es');
  assert.equal(again.size, 0);
  assert.equal(calls.length, 0);
});

test('translateDefs al inglés y remapDeck: junta las copias que acaban siendo la misma carta', async () => {
  const esA = compact(BOLT_ES_M10);
  const esB = compact(BOLT_ES_NEW);
  const map = await translateDefs([esA, esB], 'en');
  assert.equal(map.get('bolt-es-m10').id, 'bolt');
  const deck = { main: [{ id: 'bolt-es-m10', n: 2 }, { id: 'bolt-es-2xm', n: 2 }, { id: 'mtn', n: 20 }], side: [], commanders: ['bolt-es-m10'] };
  remapDeck(deck, map);
  const boltE = deck.main.find((e) => e.id === 'bolt');
  assert.ok(boltE, JSON.stringify(deck.main));
  assert.equal(map.get('bolt-es-2xm').id, 'bolt');
  assert.equal(boltE.n, 4);
  assert.deepEqual(deck.commanders, ['bolt']);
  assert.equal(deck.main.find((e) => e.id === 'mtn').n, 20);
});

test('validación del mazo: las copias se cuentan por el nombre oficial y se enseña el impreso', () => {
  const defs = { bolt: compact(BOLT), es: compact(BOLT_ES_M10) };
  const deck = { main: [{ id: 'bolt', n: 3 }, { id: 'es', n: 3 }], side: [], commanders: [] };
  const v = validateDeck(deck, 'modern', (id) => defs[id]);
  assert.ok(v.errors.some((e) => /: 6 copias \(máximo 4\)/.test(e)), v.errors.join(' | '));
});

test('un mazo grande se busca en lotes de menos de 20 condiciones y un lote fallido no corta el resto', async () => {
  const many = Array.from({ length: 40 }, (_, i) => sanitizeDef(compact(card(`x${i}`, i === 3 ? 'FALLA' : `Carta ${i}`, { set: 'zzz', collector_number: String(i + 1) }))));
  const defs = [...many, sanitizeDef(compact(BOLT))];
  calls.length = 0;
  const map = await translateDefs(defs, 'es');
  assert.equal(map.get('bolt')?.printed, 'Rayo');
  const searches = calls.filter((c) => c.startsWith('/cards/search'));
  assert.ok(searches.length > 4);
});

test('mazo temático: detecta la temática y deja sus cartas en ella aunque solo estén en inglés', async () => {
  const defs = [...FF.map((c) => sanitizeDef(compact(c))), sanitizeDef(compact(RING)), sanitizeDef(compact(BOLT))];
  const theme = themeSets(defs, [{ set: 'FIC' }, { set: 'fic' }]);
  assert.deepEqual(theme, ['fic']);
  // Un mazo sin temática no tiene ninguna
  assert.deepEqual(themeSets([sanitizeDef(compact(BOLT)), sanitizeDef(compact(ELF))]), []);
  // Sol Ring pasa a la impresión de la temática (en inglés: en castellano no existe en ella)
  const al = await alignToSets(defs, theme, 'es');
  assert.equal(al.get('ring-c21').id, 'ring-fic');
  assert.equal(al.get('bolt'), undefined, 'el Rayo no está en la temática: no cambia');
  const after = defs.map((d) => al.get(d.id) || d);
  // Al pasar al castellano, la de la temática no se cambia por la de otra colección; el Rayo sí
  const map = await translateDefs(after, 'es', () => {}, { keepSets: theme });
  assert.equal(map.get('ring-fic'), undefined);
  assert.equal(map.get('bolt')?.printed, 'Rayo');
  // Sin la temática, Sol Ring sí cambiaría a la de otra colección en castellano
  const free = await translateDefs([sanitizeDef(compact(RING))], 'es');
  assert.equal(free.get('ring-c21')?.id, 'ring-es-cmm');
});
