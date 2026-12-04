// Nombres de los botones de icono: en el PC salen como tooltip al pasar el ratón (CSS, [data-tip]:hover); en el
// móvil, al mantener pulsado el botón unos 450 ms, sin activarlo.
import { swallowClick } from './core.js';

let lp = null;
let fired = false; // ya ha salido el nombre: el clic que llega al soltar no activa el botón
function show(el) {
  document.querySelectorAll('.tipon').forEach((x) => x.classList.remove('tipon'));
  el.classList.add('tipon');
  clearTimeout(el._tipT);
  el._tipT = setTimeout(() => el.classList.remove('tipon'), 1400);
}
document.addEventListener(
  'pointerdown',
  (e) => {
    fired = false;
    if (e.pointerType === 'mouse' || e.button !== 0) return;
    const el = e.target.closest?.('[data-tip]');
    // El micrófono con «Pulsar para hablar» se mantiene pulsado para hablar: ahí no sale el nombre
    if (!el || el.closest('.hand') || el.hasAttribute('data-ptt')) return;
    lp = {
      x: e.clientX,
      y: e.clientY,
      t: setTimeout(() => {
        lp = null;
        fired = true;
        show(el);
        navigator.vibrate?.(10);
      }, 450),
    };
  },
  true
);
const cancel = () => {
  if (lp) clearTimeout(lp.t);
  lp = null;
};
// Al soltar después de que haya salido el nombre (aunque se mantenga pulsado mucho rato), el clic no cuenta
document.addEventListener(
  'pointerup',
  () => {
    cancel();
    if (fired) swallowClick(500);
    fired = false;
  },
  true
);
document.addEventListener(
  'pointercancel',
  () => {
    cancel();
    fired = false;
  },
  true
);
document.addEventListener(
  'pointermove',
  (e) => {
    if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) cancel();
  },
  true
);
// Sin el menú del navegador al mantener pulsado un botón de icono
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest?.('[data-tip]') && e.pointerType !== 'mouse') e.preventDefault();
});
