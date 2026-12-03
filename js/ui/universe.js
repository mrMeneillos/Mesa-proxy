// Universo alrededor del campo de batalla: negro azulado, estrellas de varios tamaños y alguna nebulosa suave.
// Sin imágenes: las nebulosas son degradados CSS y las estrellas, dos capas de canvas que solo se dibujan al
// cambiar el tamaño de la pantalla (nunca en cada fotograma). El parpadeo es la opacidad de una capa y el
// desplazamiento, un transform muy lento (CSS). Con la pestaña oculta se pausa; con «reducir movimiento» o las
// animaciones quitadas en Ajustes, queda quieto.
import { S, afterRender } from './core.js';
import * as store from '../store.js';

export const MAX_STARS = 200;
const LAYERS = [
  { n: 140, cls: 'still' }, // la mayoría, quietas
  { n: 55, cls: 'twinkle' }, // estas parpadean
];

let box = null;
let size = '';

function build() {
  box = document.createElement('div');
  box.id = 'universe';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = LAYERS.map((l) => `<canvas class="${l.cls}"></canvas>`).join('');
  document.body.prepend(box);
}

// Estrellas con un azar fijo (siempre las mismas en el mismo sitio)
function draw() {
  const w = innerWidth;
  const h = innerHeight;
  const key = `${w}x${h}`;
  if (key === size) return;
  size = key;
  const dpr = Math.min(2, devicePixelRatio || 1);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  box.querySelectorAll('canvas').forEach((cv, k) => {
    // Un poco más grande que la pantalla, para el desplazamiento lento
    cv.width = Math.round(w * 1.1 * dpr);
    cv.height = Math.round(h * 1.1 * dpr);
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    for (let i = 0; i < LAYERS[k].n; i++) {
      const x = rnd() * w * 1.1;
      const y = rnd() * h * 1.1;
      const big = rnd();
      const r = big > 0.96 ? 1.6 : big > 0.8 ? 1.05 : 0.6;
      const tint = rnd();
      g.fillStyle = tint > 0.85 ? 'rgba(180, 205, 255, 0.95)' : tint > 0.75 ? 'rgba(255, 228, 196, 0.9)' : 'rgba(255, 255, 255, 0.85)';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      if (r > 1.2) {
        g.fillStyle = 'rgba(160, 190, 255, 0.18)';
        g.beginPath();
        g.arc(x, y, r * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

function sync() {
  const on = S.screen === 'game';
  if (!on) {
    if (box) box.hidden = true;
    return;
  }
  if (!box) build();
  // Ajustes > Mesa > Fondo «Liso»: sin estrellas ni nebulosas
  box.hidden = store.settings().bg === 'plain';
  if (box.hidden) return;
  const still = store.settings().anim === false || matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.classList.toggle('still', still);
  draw();
}

afterRender.push(sync);
let rt = 0;
addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => box && !box.hidden && draw(), 200);
});
// Pestaña oculta: todo en pausa
document.addEventListener('visibilitychange', () => box?.classList.toggle('paused', document.hidden));
