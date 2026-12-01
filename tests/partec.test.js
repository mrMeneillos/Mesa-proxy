// Parte C: música elegible y tapetes al azar
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, pickTrack, trackFor, RANDOM, NO_MUSIC, parseYouTube } from '../js/youtube.js';

// Sin location en node: matUrl no se usa aquí
globalThis.location ||= { href: 'http://localhost/' };
const { MATS, resolveMat, isMat } = await import('../js/mats.js');

test('las pistas: siete, solo el id del vídeo y con título en castellano', () => {
  assert.equal(TRACKS.length, 7);
  assert.equal(TRACKS[0].id, 'B_OB2ExizMM', 'la de siempre sigue en la lista');
  for (const t of TRACKS) {
    assert.match(t.id, /^[\w-]{11}$/);
    assert.equal(parseYouTube(`https://www.youtube.com/watch?v=${t.id}&list=RD${t.id}&start_radio=1&index=2`).id, t.id);
    assert.ok(t.name && !/^Pista \d/.test(t.name), t.name);
  }
});

test('«Aleatoria» nunca repite la pista anterior', () => {
  for (const last of TRACKS.map((t) => t.id)) {
    for (let i = 0; i < 200; i++) {
      const r = pickTrack(last);
      assert.notEqual(r, last);
      assert.ok(TRACKS.some((t) => t.id === r));
    }
  }
  // Con el azar en los extremos, tampoco
  assert.notEqual(pickTrack('B_OB2ExizMM', () => 0), 'B_OB2ExizMM');
  assert.notEqual(pickTrack('7_-ePcoRgHs', () => 0.9999), '7_-ePcoRgHs');
  // Con una sola pista, esa
  assert.equal(pickTrack('a', Math.random, ['a']), 'a');
  // Lo que suena: la elegida, al azar o nada
  assert.equal(trackFor('h_8jNDjVG8E', 'h_8jNDjVG8E'), 'h_8jNDjVG8E');
  assert.equal(trackFor(NO_MUSIC, null), null);
  assert.notEqual(trackFor(RANDOM, 'h_8jNDjVG8E'), 'h_8jNDjVG8E');
  const odd = trackFor('lo-que-sea', null);
  assert.ok(TRACKS.some((t) => t.id === odd), 'algo raro guardado: al azar');
});

test('tapete «Aleatorio»: siempre uno de los incluidos', () => {
  assert.ok(MATS.length >= 5);
  for (let i = 0; i < 300; i++) assert.ok(isMat(resolveMat('random')));
  for (const r of [0, 0.5, 0.99999]) assert.ok(isMat(resolveMat('random', () => r)));
  // Una imagen subida no viaja: los demás ven uno incluido al azar
  assert.ok(isMat(resolveMat('upload')));
  assert.ok(isMat(resolveMat(undefined)));
  // El que se eligió, se respeta
  assert.equal(resolveMat(MATS[2].id), MATS[2].id);
});
