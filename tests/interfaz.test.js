// Piezas del rediseño de la interfaz que se pueden probar sin navegador: los textos de la ayuda de cada fase y el
// mensaje del reverso personalizado (que no debe llevar nunca datos de una carta).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PHASES } from '../js/engine.js';
import { cleanBack, BACK_DESIGNS, BACK_MAX_CHARS } from '../js/reversos.js';

test('ayuda de las fases: un texto para cada paso, en tu turno y en el de otro', () => {
  const d = JSON.parse(readFileSync(new URL('../data/ayuda-fases.json', import.meta.url), 'utf8'));
  assert.equal(PHASES.length, 12);
  for (const ph of PHASES) {
    const t = d[ph.k];
    assert.ok(t, `falta ${ph.k}`);
    for (const k of ['nombre', 'tuyo', 'otro']) assert.ok(typeof t[k] === 'string' && t[k].trim().length > (k === 'nombre' ? 2 : 20), `${ph.k}.${k}`);
    assert.ok(t.tuyo.length < 320 && t.otro.length < 320, `${ph.k}: 2 o 3 líneas sencillas`);
  }
  assert.match(d.main1.tuyo, /una tierra \(solo una por turno\)/);
  assert.match(d.main1.otro, /instantáneos, cartas con destello/);
});

test('reverso: solo un diseño incluido (por su id) o una imagen; nada más viaja', () => {
  assert.equal(BACK_DESIGNS.length, 5);
  assert.ok(!BACK_DESIGNS.some((b) => /magic|oficial|wizards/i.test(`${b.id} ${b.name}`)), 'sin el dorso oficial de Magic');
  assert.deepEqual(cleanBack({ k: 'd', id: 'runas', iid: 'c12', name: 'Sol Ring', def: 'sol-ring' }), { k: 'd', id: 'runas' });
  const img = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
  assert.deepEqual(cleanBack({ k: 'img', data: img, card: { name: 'Sol Ring' } }), { k: 'img', data: img });
  for (const bad of [null, 'runas', { k: 'd', id: 'dorso-oficial' }, { k: 'img', data: 'https://evil.com/x.png' }, { k: 'img', data: `data:image/webp;base64,${'A'.repeat(BACK_MAX_CHARS)}` }, { k: 'img', data: 'data:text/html;base64,PHNjcmlwdD4=' }, { k: 'card', iid: 'c1' }])
    assert.equal(cleanBack(bad), null, JSON.stringify(bad)?.slice(0, 80));
});

test('reverso: el mensaje es el mismo para todas las cartas del jugador', () => {
  // El reverso se manda por jugador ({ t: 'back', back }), nunca por carta: limpio, no queda nada de la carta
  const a = cleanBack({ k: 'd', id: 'vidriera', iid: 'c1' });
  const b = cleanBack({ k: 'd', id: 'vidriera', iid: 'c99', def: 'otra' });
  assert.deepEqual(a, b);
  assert.equal(Object.keys(a).sort().join(), 'id,k');
});
