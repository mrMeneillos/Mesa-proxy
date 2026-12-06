// Gestos sobre las cartas de la mano (al estilo de MTG Arena):
//  · con el dedo: el primer toque, si la puedes pagar, la eleva (1,4×) e ilumina las fuentes de maná que la pagarían
//    («Toca otra vez o arrastra para lanzar»); el segundo toque la lanza. Si no la puedes pagar, no se eleva y sale
//    «Puede que no tengas maná suficiente» (arrastrándola se puede lanzar igualmente: las reglas se avisan). Con
//    «Lanzar con: un toque» (Ajustes > Juego), el primer toque ya la lanza. Mantenerla pulsada la enseña en grande;
//  · con ratón: un clic abre su información y sus acciones (game.js: otro clic en la misma o fuera, las cierra); doble clic, «Lanzar»; clic derecho,
//    sus acciones (core.js, data-lp);
//  · arrastrarla hacia el campo de batalla (hacia arriba, o mantenerla pulsada y moverla): al soltarla en el campo,
//    «Lanzar» igual que con el doble toque.
import { S, A, lastPointer } from './core.js';
import * as store from '../store.js';
import { isLand, creatureNow } from '../cardinfo.js';

const DOUBLE_MS = 280; // tiempo para el segundo toque
const HOLD_MS = 320; // mantener pulsada para arrastrar en cualquier dirección

let tap = null; // { iid, t: temporizador del primer toque }
let press = null; // { iid, el, x, y, t0, id, drag, ghost }
let swallow = 0; // ignorar el clic que llega justo después de soltar un arrastre

const handCard = (target) => target?.closest?.('#app .hand .hcard[data-i]');

// Lo principal de una carta de la mano: jugar la tierra o lanzar el hechizo
function play(iid) {
  const v = S.room?.view;
  const c = v?.cards[iid];
  const d = c?.def && S.room?.getDef?.(c.def);
  if (!c || c.z !== 'hand') return;
  if (d && isLand(d, c.face || 0) && !creatureNow(d, c)) A.gPlay({ i: iid });
  else A.gCast({ i: iid });
}

// ---------- toque y doble toque (antes que el manejador general de clics) ----------
window.addEventListener(
  'click',
  (e) => {
    const el = handCard(e.target);
    if (!el) return;
    e.stopPropagation();
    e.preventDefault();
    if (Date.now() < swallow) return;
    // Pulsación larga: ya ha abierto el menú el manejador general (data-lp)
    if (press?.long) return;
    const iid = el.dataset.i;
    // Con el dedo: primer toque, seleccionar (si se puede pagar); segundo toque en la misma, lanzarla
    if (lastPointer() !== 'mouse') {
      if (S.handSel === iid) {
        A.handSelect?.(null);
        A.handHint?.('');
        navigator.vibrate?.(10);
        play(iid);
        return;
      }
      // Primer toque: la carta se eleva y se ve su información (si no se puede pagar, el panel lo avisa y no se
      // ilumina nada; aun así, el segundo toque o arrastrarla la lanzan: las reglas se avisan, no se bloquean)
      if (store.settings().oneTap && (!A.handPayable || A.handPayable(iid))) {
        navigator.vibrate?.(10);
        play(iid);
        return;
      }
      A.handHint?.('');
      A.handSelect?.(iid);
      return;
    }
    if (tap && tap.iid === iid) {
      clearTimeout(tap.t);
      tap = null;
      navigator.vibrate?.(10);
      play(iid);
      return;
    }
    if (tap) clearTimeout(tap.t);
    tap = { iid, t: setTimeout(() => ((tap = null), A.cardZoom({ i: iid })), DOUBLE_MS) };
  },
  true
);

// ---------- arrastrar al campo ----------
function board() {
  // Tu campo de batalla: la zona de la mesa por encima de tu mano (sin la barra de abajo). En el ordenador se ven
  // dos campos (el del rival arriba): vale tu mitad entera
  return document.querySelector('#app .game .half.mine') || document.querySelector('#app .game .board.me') || document.querySelector('#app .board');
}
function overBoard(x, y) {
  const b = board();
  const h = document.querySelector('#app .hand');
  if (!b) return false;
  const r = b.getBoundingClientRect();
  const hr = h?.getBoundingClientRect();
  if (hr && y >= hr.top - 4) return false;
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

window.addEventListener(
  'pointerdown',
  (e) => {
    const el = handCard(e.target);
    if (!el || e.button !== 0) return;
    const hand = el.closest('.hand');
    press = { iid: el.dataset.i, el, x: e.clientX, y: e.clientY, t0: Date.now(), id: e.pointerId, mouse: e.pointerType === 'mouse', drag: false, long: false };
    // ¿Se puede desplazar la mano de lado? Si cabe entera, la carta se arrastra en cualquier dirección
    press.hand = hand;
    press.sl = hand?.scrollLeft || 0;
    press.scrolls = !!hand && hand.scrollWidth > hand.clientWidth + 2;
    if (!press.mouse) press.lt = setTimeout(() => press && !press.drag && !press.scroll && (press.long = true), 450);
  },
  true
);

window.addEventListener(
  'pointermove',
  (e) => {
    if (!press || e.pointerId !== press.id || press.long) return;
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    // Con el dedo de lado sobre una carta, la mano la desplaza la app (el navegador no: ver el touchmove de abajo)
    if (press.scroll) {
      // Si el dedo acaba saliendo de la mano por arriba, era arrastrar la carta (una diagonal muy tumbada)
      if (e.clientY >= press.hand.getBoundingClientRect().top - 4) {
        press.hand.scrollLeft = press.sl - dx;
        return;
      }
      press.scroll = false;
      press.hand.style.scrollSnapType = '';
      startDrag(e);
      moveGhost(e.clientX, e.clientY);
      return;
    }
    if (!press.drag) {
      const held = Date.now() - press.t0 >= HOLD_MS;
      const far = Math.hypot(dx, dy) > 10;
      if (!far) return;
      // Hacia arriba, aunque sea en diagonal, arrastra la carta; de lado, desplaza la mano (si no cabe entera)
      const up = dy < 0 && Math.abs(dy) > Math.abs(dx) * 0.4;
      if (!(up || held || press.mouse || !press.scrolls)) {
        press.scroll = true;
        clearTimeout(press.lt);
        press.hand.style.scrollSnapType = 'none'; // si no, el imán de la mano la devolvería a su sitio
        press.hand.scrollLeft = press.sl - dx;
        return;
      }
      startDrag(e);
    }
    moveGhost(e.clientX, e.clientY);
    e.preventDefault();
  },
  { capture: true, passive: false }
);
// Con el dedo sobre una carta de la mano el navegador no desplaza nada (ni la mano ni la página): si lo hiciera en
// cuanto el dedo se mueve un poco de lado, cancelaría el gesto (pointercancel) antes de saber si es arrastrar la
// carta. Por eso las cartas llevan touch-action: none y aquí se cancela el touchmove; la mano la mueve la app
window.addEventListener(
  'touchmove',
  (e) => {
    if (press && !press.mouse && e.cancelable) e.preventDefault();
  },
  { capture: true, passive: false }
);

function startDrag(e) {
  press.drag = true;
  clearTimeout(press.lt);
  press.long = false;
  if (tap) {
    clearTimeout(tap.t);
    tap = null;
  }
  try {
    press.el.setPointerCapture?.(e.pointerId);
  } catch {}
  const r = press.el.getBoundingClientRect();
  const g = document.createElement('div');
  g.className = 'drag-ghost';
  Object.assign(g.style, { width: `${r.width}px`, height: `${r.height}px` });
  const img = press.el.querySelector('img');
  if (img) g.appendChild(img.cloneNode(true));
  else g.textContent = press.el.textContent;
  document.body.appendChild(g);
  press.ghost = g;
  S.handSel = press.iid;
  A.payHint?.(press.iid, { drag: true }); // se iluminan las fuentes que pagarían la carta (o se avisa si no llega)
  press.el.classList.add('dragging');
  document.body.classList.add('hand-drag');
  navigator.vibrate?.(10);
}

function moveGhost(x, y) {
  const g = press?.ghost;
  if (!g) return;
  g.style.transform = `translate(${x - g.offsetWidth / 2}px, ${y - g.offsetHeight * 0.75}px) rotate(-4deg) scale(1.08)`;
  const ok = overBoard(x, y);
  g.classList.toggle('ok', ok);
  board()?.classList.toggle('drop-hot', ok);
}

function endPress(e, cancelled) {
  if (!press || (e && e.pointerId !== press.id)) return;
  const p = press;
  press = null;
  clearTimeout(p.lt);
  if (p.scroll) {
    p.hand.style.scrollSnapType = '';
    swallow = Date.now() + 400; // el clic que llega al soltar no selecciona la carta
    return;
  }
  if (!p.drag) {
    // Pulsación larga sin arrastrar: el menú ya lo abre el manejador general; el clic que sigue se ignora
    if (p.long) swallow = Date.now() + 400;
    return;
  }
  swallow = Date.now() + 400;
  S.handSel = null;
  A.payHint?.(null);
  p.el.classList.remove('dragging');
  document.body.classList.remove('hand-drag');
  board()?.classList.remove('drop-hot');
  const dropped = !cancelled && e && overBoard(e.clientX, e.clientY);
  const g = p.ghost;
  if (g) {
    if (dropped) g.remove();
    else {
      // Vuelve a la mano
      const r = p.el.getBoundingClientRect();
      g.animate([{ transform: g.style.transform }, { transform: `translate(${r.left}px, ${r.top}px) rotate(0) scale(1)` }], { duration: 200, easing: 'ease-in' }).onfinish = () => g.remove();
    }
  }
  if (dropped) play(p.iid);
}
window.addEventListener('pointerup', (e) => endPress(e, false), true);
// Con ratón, el navegador intentaría arrastrar la imagen de la carta (y cancelaría el gesto): se impide
window.addEventListener('dragstart', (e) => handCard(e.target) && e.preventDefault(), true);
window.addEventListener('pointercancel', (e) => endPress(e, true), true);
