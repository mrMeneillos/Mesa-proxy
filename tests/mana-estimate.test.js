// Estimación de la mano (js/mana.js · payEstimate): si una carta se puede pagar con lo que hay en tu campo y en tu
// reserva, y con qué fuentes. Es lo que eleva la carta y enciende sus fuentes al pasar el ratón o tocarla.
import test from 'node:test';
import assert from 'node:assert/strict';
import { payEstimate, castFaces, manaSources, emptyPool } from '../js/mana.js';

const C = (id, name, type_line, oracle_text, mana_cost = '', extra = {}) => ({ id, name, type_line, oracle_text, mana_cost, kw: [], ...extra });
const D = {
  mtn: C('mtn', 'Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)'),
  isl: C('isl', 'Island', 'Basic Land — Island', '({T}: Add {U}.)'),
  frst: C('frst', 'Forest', 'Basic Land — Forest', '({T}: Add {G}.)'),
  plains: C('plains', 'Plains', 'Basic Land — Plains', '({T}: Add {W}.)'),
  taiga: C('taiga', 'Taiga', 'Land — Mountain Forest', '({T}: Add {R} or {G}.)'),
  city: C('city', 'City of Brass', 'Land', 'Whenever City of Brass becomes tapped, it deals 1 damage to you.\n{T}: Add one mana of any color.'),
  waste: C('waste', 'Wastes', 'Basic Land', '{T}: Add {C}.'),
  ring: C('ring', 'Sol Ring', 'Artifact', '{T}: Add {C}{C}.', '{1}'),
};
const get = (id) => D[id];
const field = (...defs) => defs.map((d, i) => ({ iid: `${d}${i}`, def: d, z: 'battlefield', ctrl: 'p' }));
const src = (...defs) => manaSources(field(...defs), get, 'p');
const card = (mana_cost, extra = {}) => C('x', 'Carta', 'Instant', '', mana_cost, extra);
const est = (cost, sources, opt = {}) => payEstimate(typeof cost === 'string' ? card(cost) : cost, { sources, ...opt });
const tapped = (r) => r.taps.map((t) => t.iid).sort();

test('pagable y no pagable', () => {
  assert.ok(est('{1}{R}', src('mtn', 'isl')).ok);
  assert.ok(!est('{R}{R}', src('mtn', 'isl')).ok, 'falta un rojo');
  assert.ok(!est('{3}', src('mtn', 'isl')).ok, 'falta maná');
  // Sin fuentes ni reserva, solo lo que cuesta {0}
  assert.ok(est('{0}', []).ok);
  assert.ok(!est('{G}', []).ok);
  // Las fuentes que se usarían son justo las necesarias
  assert.deepEqual(tapped(est('{R}', src('mtn', 'isl'))), ['mtn0']);
});

test('maná flotante: se gasta primero', () => {
  const pool = { ...emptyPool(), R: 1 };
  const r = est('{R}', src('mtn'), { pool });
  assert.ok(r.ok);
  assert.deepEqual(r.taps, [], 'con la reserva basta: no se gira nada');
  const r2 = est('{1}{R}', src('mtn', 'isl'), { pool });
  assert.equal(r2.taps.length, 1, 'el rojo de la reserva y una tierra para el genérico');
  // Solo con la reserva (sin campo)
  assert.ok(est('{2}', [], { pool: { ...emptyPool(), U: 1, C: 1 } }).ok);
  assert.ok(!est('{2}', [], { pool: { ...emptyPool(), U: 1 } }).ok);
});

test('fuentes multicolor: se dejan libres si basta con las de un color', () => {
  // {R}: hay Montaña y Taiga; se gira la Montaña y la Taiga queda libre
  assert.deepEqual(tapped(est('{R}', src('taiga', 'mtn'))), ['mtn1']);
  // {1}: igual con la City of Brass (cualquier color) y una Isla
  assert.deepEqual(tapped(est('{1}', src('city', 'isl'))), ['isl1']);
  // {R}{G}: la Taiga da el que falte
  const r = est('{R}{G}', src('taiga', 'mtn'));
  assert.ok(r.ok);
  assert.deepEqual(tapped(r), ['mtn1', 'taiga0']);
  // La City of Brass paga cualquier color
  assert.ok(est('{W}{U}', src('city', 'isl')).ok);
});

test('incoloro {C}: solo con fuentes incoloras', () => {
  assert.ok(!est('{C}', src('mtn', 'isl')).ok);
  assert.ok(est('{C}', src('waste')).ok);
  assert.ok(est('{C}{C}', src('ring')).ok, 'Sol Ring da dos');
  assert.ok(est('{2}{C}', src('ring', 'mtn')).ok);
  // El genérico prefiere lo incoloro y deja la tierra de color libre
  assert.deepEqual(tapped(est('{2}', src('mtn', 'ring'))), ['ring1']);
});

test('híbrido: cualquiera de los dos colores; {2/W}: el color o dos genéricos', () => {
  assert.ok(est('{R/G}', src('frst')).ok);
  assert.ok(est('{R/G}', src('mtn')).ok);
  assert.ok(!est('{R/G}', src('isl')).ok);
  assert.ok(est('{R/G}{R/G}', src('mtn', 'frst')).ok);
  assert.ok(est('{2/W}', src('plains')).ok, 'con el blanco');
  assert.ok(est('{2/W}', src('mtn', 'isl')).ok, 'o con dos de otro color');
  assert.ok(!est('{2/W}', src('mtn')).ok);
});

test('pirexiano: con su color o con 2 vidas (si te llegan)', () => {
  const r = est('{R/P}', src('isl'), { life: 20 });
  assert.ok(r.ok);
  assert.equal(r.life, 2, 'se paga con vidas');
  assert.equal(est('{R/P}', src('mtn'), { life: 20 }).life, 0, 'con la Montaña no hacen falta vidas');
  assert.ok(est('{G/P}{G/P}', [], { life: 4 }).ok);
  assert.ok(!est('{G/P}{G/P}', [], { life: 3 }).ok, 'no llegan las vidas para los dos');
  assert.ok(!est('{G/P}', [], { life: 1 }).ok);
});

test('X vale 0', () => {
  assert.ok(est('{X}{R}', src('mtn')).ok);
  assert.ok(est('{X}{X}{G}', src('frst')).ok);
  assert.ok(!est('{X}{R}', src('isl')).ok);
});

test('cartas de dos caras: la modal se puede pagar por cualquier cara; la que se transforma, solo por delante', () => {
  const faces = [
    { name: 'Delante', mana_cost: '{3}{U}{U}', type_line: 'Sorcery' },
    { name: 'Detrás', mana_cost: '{R}', type_line: 'Instant' },
  ];
  const mdfc = card('{3}{U}{U}', { layout: 'modal_dfc', faces });
  const tdfc = card('{3}{U}{U}', { layout: 'transform', faces });
  assert.deepEqual(castFaces(mdfc), [0, 1]);
  assert.deepEqual(castFaces(tdfc), [0]);
  const r = est(mdfc, src('mtn'));
  assert.ok(r.ok);
  assert.equal(r.face, 1, 'se paga por la cara de detrás');
  assert.ok(!est(tdfc, src('mtn')).ok);
  // Las partidas y las aventuras, por cualquiera de sus mitades
  assert.deepEqual(castFaces(card('{1}{R}', { layout: 'adventure', faces })), [0, 1]);
  assert.deepEqual(castFaces(card('{1}{R}', { layout: 'split', faces })), [0, 1]);
  assert.deepEqual(castFaces(card('{1}{R}')), [0]);
});

test('impuesto de comandante (extra) y fuentes giradas', () => {
  assert.ok(!est('{R}', src('mtn'), { extra: 2 }).ok);
  assert.ok(est('{R}', src('mtn', 'isl', 'isl'), { extra: 2 }).ok);
  const girada = manaSources([{ iid: 'g', def: 'mtn', z: 'battlefield', ctrl: 'p', tapped: true }], get, 'p');
  assert.ok(!est('{R}', girada).ok, 'una tierra girada no cuenta');
});
