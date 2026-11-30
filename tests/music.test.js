import test from 'node:test';
import assert from 'node:assert/strict';
import { parseYouTube, DEFAULT_MUSIC } from '../js/youtube.js';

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
