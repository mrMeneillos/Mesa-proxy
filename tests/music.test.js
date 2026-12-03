import test from 'node:test';
import assert from 'node:assert/strict';
import { parseYouTube, DEFAULT_MUSIC, videoId, addTrack, normList, defaultList, pickFromList, pickTrack, MAX_TRACKS, TRACKS } from '../js/youtube.js';

test('el enlace de la mezcla del usuario da el vídeo y descarta la lista RD', () => {
  assert.deepEqual(parseYouTube('https://www.youtube.com/watch?v=B_OB2ExizMM&list=RDB_OB2ExizMM&start_radio=1'), { id: 'B_OB2ExizMM', list: null });
  assert.deepEqual(parseYouTube(DEFAULT_MUSIC), { id: 'B_OB2ExizMM', list: null });
});

test('formatos de enlace de YouTube', () => {
  assert.equal(parseYouTube('https://youtu.be/dQw4w9WgXcQ?si=abc').id, 'dQw4w9WgXcQ');
  assert.equal(parseYouTube('youtube.com/shorts/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(parseYouTube('https://m.youtube.com/watch?v=dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(parseYouTube('https://music.youtube.com/watch?v=dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(parseYouTube('https://www.youtube.com/embed/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(parseYouTube('dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
});

test('las listas normales se conservan', () => {
  assert.deepEqual(parseYouTube('https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG'), { id: null, list: 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG' });
  assert.equal(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG').list, 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG');
});

test('enlaces que no son de YouTube', () => {
  for (const s of ['', 'hola', 'https://vimeo.com/123', 'https://www.youtube.com/', 'https://evil.com/watch?v=dQw4w9WgXcQ', null]) assert.equal(parseYouTube(s), null, String(s));
});

// ---------- lista de música editable (Ajustes > Sonido) ----------
const ID = 'dQw4w9WgXcQ';

test('lista: el id de 11 caracteres sale de todos los formatos de enlace de vídeo', () => {
  for (const url of [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG&index=3`,
    `https://www.youtube.com/watch?v=${ID}&list=RD${ID}&start_radio=1`,
    `https://m.youtube.com/watch?v=${ID}&t=42s`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=AbCdEf&t=10`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}?start=5`,
    `https://music.youtube.com/watch?v=${ID}&list=RDAMVM${ID}`,
    `youtube.com/watch?v=${ID}`,
    `  https://youtu.be/${ID}  `,
  ])
    assert.equal(videoId(url), ID, url);
});

test('lista: enlaces que no son de un vídeo no valen', () => {
  for (const url of [
    '',
    null,
    'hola',
    'https://www.youtube.com/',
    'https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG', // solo una lista
    'https://www.youtube.com/watch?v=corto',
    `https://vimeo.com/${ID}`,
    `https://evil.com/watch?v=${ID}`,
    `https://youtube.com.evil.com/watch?v=${ID}`,
  ])
    assert.equal(videoId(url), null, String(url));
});

test('lista: añadir un enlace válido, rechazar los no válidos, los repetidos y pasar de 50', () => {
  const base = defaultList();
  assert.equal(base.length, 7, 'la de siempre y las 6 pistas');
  assert.deepEqual(base[0], { id: 'B_OB2ExizMM', name: 'Nu metal de los 2000' });
  const r = addTrack(base, `https://youtu.be/${ID}?si=x`);
  assert.equal(r.id, ID);
  assert.equal(r.list.length, 8);
  assert.equal(r.list.at(-1).name, 'Pista 8', 'sin título: «Pista N»');
  assert.equal(base.length, 7, 'no cambia la lista de entrada');
  assert.deepEqual(addTrack(r.list, `https://www.youtube.com/watch?v=${ID}&list=RD${ID}`), { error: 'dup', id: ID });
  assert.deepEqual(addTrack(r.list, 'https://www.youtube.com/watch?v=B_OB2ExizMM'), { error: 'dup', id: 'B_OB2ExizMM' });
  assert.deepEqual(addTrack(r.list, 'https://example.com'), { error: 'invalid' });
  assert.deepEqual(addTrack(r.list, ''), { error: 'invalid' });
  const full = Array.from({ length: MAX_TRACKS }, (_, i) => ({ id: `v${String(i).padStart(10, '0')}`, name: `P${i}` }));
  assert.deepEqual(addTrack(full, `https://youtu.be/${ID}`), { error: 'full' });
});

test('lista: al guardar se limpian ids no válidos, repetidos y lo que pase de 50', () => {
  const dirty = [{ id: ID, name: 'Uno' }, { id: ID, name: 'Repetido' }, { id: 'malo', name: 'X' }, { id: 'B_OB2ExizMM', name: '' }, null];
  assert.deepEqual(normList(dirty), [{ id: ID, name: 'Uno' }, { id: 'B_OB2ExizMM', name: 'Pista 2' }]);
  assert.equal(normList(Array.from({ length: 70 }, (_, i) => ({ id: `v${String(i).padStart(10, '0')}`, name: 'p' }))).length, MAX_TRACKS);
  assert.deepEqual(normList('basura'), defaultList(), 'si lo guardado no es una lista, la de siempre');
  assert.deepEqual(normList([{ id: ID, name: 'Rota', bad: 'no existe' }]), [{ id: ID, name: 'Rota', bad: 'no existe' }]);
});

test('pista aleatoria: nunca repite la anterior', () => {
  const list = defaultList();
  for (const t of list) {
    for (let k = 0; k < 50; k++) {
      const r = k / 50;
      const got = pickFromList(list, t.id, () => r);
      assert.notEqual(got, t.id, `tras ${t.id} (rnd ${r})`);
      assert.ok(list.some((x) => x.id === got));
    }
  }
  // Con Math.random de verdad, muchas veces seguidas
  let last = null;
  for (let k = 0; k < 500; k++) {
    const got = pickFromList(list, last);
    assert.notEqual(got, last);
    last = got;
  }
  // Aunque el azar devuelva justo 1 (no debería), no se sale de la lista
  assert.ok(list.some((x) => x.id === pickFromList(list, null, () => 0.9999999999)));
  assert.ok(TRACKS.some((x) => x.id === pickTrack('B_OB2ExizMM', () => 0.99)));
});

test('pista aleatoria: con la lista vacía no hay música; con una sola, esa', () => {
  assert.equal(pickFromList([], null), null);
  assert.equal(pickFromList([], 'B_OB2ExizMM'), null);
  assert.equal(pickFromList([{ id: ID, name: 'Sola' }], ID), ID);
});

test('pista aleatoria: se saltan las que no se pueden reproducir (si quedan otras)', () => {
  const list = [
    { id: ID, name: 'Rota', bad: 'no existe' },
    { id: 'B_OB2ExizMM', name: 'Buena' },
    { id: 'h_8jNDjVG8E', name: 'Otra buena' },
  ];
  for (let k = 0; k < 20; k++) assert.notEqual(pickFromList(list, null, () => k / 20), ID);
  assert.equal(pickFromList(list, 'B_OB2ExizMM', () => 0.5), 'h_8jNDjVG8E');
  // Si están todas marcadas, se intenta igualmente con ellas
  assert.equal(pickFromList([{ id: ID, name: 'Rota', bad: 'x' }], null), ID);
});
