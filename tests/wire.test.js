import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, Joiner, PIECE } from '../js/wire.js';

const LIMIT = 16300; // PeerJS descarta los mensajes JSON de este tamaño o más
const bytes = (m) => new TextEncoder().encode(JSON.stringify(m)).length;

test('los mensajes pequeños se envían tal cual', () => {
  const m = { t: 'act', a: { type: 'draw', n: 1 } };
  const out = pack(m);
  assert.equal(out.length, 1);
  assert.equal(out[0], m);
  assert.equal(new Joiner().push(out[0]), m);
});

test('un mensaje grande se trocea por debajo del límite y se recompone igual', () => {
  // Biblioteca de Commander con textos en castellano, comillas, barras y emojis
  const defs = Array.from({ length: 120 }, (_, i) => ({
    id: 'id-' + i,
    name: `Carta «${i}» con eñes y acentos: áéíóú 🐉`,
    oracle_text: 'Destruye el permanente objetivo. "Comillas" y \\barras\\ y saltos\nde línea. '.repeat(6),
    img: `https://cards.scryfall.io/normal/front/a/b/${i}.jpg?123`,
  }));
  const m = { t: 'priv', msg: { kind: 'search', iids: defs.map((d) => d.id), defs } };
  assert.ok(bytes(m) > LIMIT);
  const out = pack(m);
  assert.ok(out.length > 1);
  for (const p of out) assert.ok(bytes(p) < LIMIT, `trozo de ${bytes(p)} bytes`);
  const j = new Joiner();
  let res = null;
  for (const p of out) res = j.push(JSON.parse(JSON.stringify(p))); // como por la red
  assert.deepEqual(res, m);
});

test('el peor caso (todo caracteres de 3 bytes) cabe en el límite', () => {
  const m = { t: 'x', s: '€'.repeat(PIECE * 3) };
  for (const p of pack(m)) assert.ok(bytes(p) < LIMIT, `trozo de ${bytes(p)} bytes`);
});

test('no se parte un emoji entre dos trozos', () => {
  const m = { s: '🐉'.repeat(PIECE) };
  const out = pack(m);
  for (const p of out) assert.ok(!/[\ud800-\udbff]$/.test(p.d));
  const j = new Joiner();
  let res;
  for (const p of out) res = j.push(p);
  assert.deepEqual(res, m);
});

test('trozos desordenados, repetidos o falsos se descartan sin romper nada', () => {
  const out = pack({ s: 'x'.repeat(PIECE * 3) });
  const j = new Joiner();
  assert.equal(j.push(out[1]), null); // empieza por la mitad
  assert.equal(j.push(out[0]), null);
  assert.equal(j.push(out[0]), null); // repetido: se descarta el mensaje
  assert.equal(j.push(out[2]), null);
  assert.equal(j.push({ t: 'part', id: 'a', i: 0, n: 99999, d: 'x' }), null);
  assert.equal(j.push({ t: 'part', id: 'a', i: 0, n: 2, d: 5 }), null);
  // después de basura, un mensaje correcto se recompone bien
  let res;
  for (const p of out) res = j.push(p);
  assert.equal(res.s.length, PIECE * 3);
});
