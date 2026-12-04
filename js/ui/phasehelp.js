// Botón de ayuda de la fase (?): arriba a la derecha, junto al del panel derecho. Despliega debajo un panel con el
// paso del turno (con su icono y de quién es el turno), qué puedes hacer ahora en 2 o 3 líneas y el siguiente paso con
// el botón que lleva a él. Los textos están en data/ayuda-fases.json (editable; si no carga, los de js/guide.js).
// Se cierra con el mismo botón, tocando fuera o con Esc. Si cambia el paso con el panel abierto, se actualiza solo.
// Con el modo Aprendiz, se abre solo unos segundos al empezar cada paso de tu turno.
import { S, A, afterRender, escClosers } from './core.js';
import * as store from '../store.js';
import { esc } from '../util.js';
import { PHASES } from '../engine.js';
import { PHASE_HELP } from '../guide.js';
import { ico, phaseIco, PHASE_UI } from './iconos.js';

let TEXTS = null;
fetch('data/ayuda-fases.json')
  .then((r) => (r.ok ? r.json() : null))
  .then((j) => {
    if (j && typeof j === 'object') TEXTS = j;
    if (box) paint();
  })
  .catch(() => {});
const textFor = (k, mine) => {
  const t = TEXTS?.[k];
  if (t && (mine ? t.tuyo : t.otro)) return { name: t.nombre || PHASE_UI[k]?.name || '', text: mine ? t.tuyo : t.otro };
  const h = PHASE_HELP[k] || {};
  return { name: PHASES.find((p) => p.k === k)?.n || '', text: (mine ? h.mine : h.theirs) || '' };
};

let box = null;
let autoT = 0;
let seen = ''; // último paso visto (para abrirse solo con el modo Aprendiz)

function paint() {
  const v = S.room?.view;
  if (!box || !v) return;
  const ph = PHASES[v.turn.phase];
  const mine = v.turn.active === v.me;
  const who = v.players.find((p) => p.id === v.turn.active)?.name || 'otro jugador';
  const t = textFor(ph.k, mine);
  const next = PHASES[v.turn.phase + 1];
  const nu = next ? PHASE_UI[next.k] : null;
  const nextName = next ? textFor(next.k, mine).name : 'Fin del turno';
  const goBtn = mine
    ? `<span class="ph-go"><span class="ib primary sm" aria-hidden="true">${nu ? phaseIco(next.k) : ico('untap')}<span class="ch">›</span></span><span>Pulsa «${esc(nu ? nu.go : 'Fin de turno')}»</span></span>`
    : `<span class="ph-go mu">Lo pasa ${esc(who)}</span>`;
  box.innerHTML = `<header><span class="pi">${phaseIco(ph.k)}</span><span><b>${esc(t.name)}</b><small>${mine ? 'Tu turno' : `Turno de ${esc(who)}`} · T${v.turn.n}</small></span></header>
    <p class="ph-t">${esc(t.text.replace(/\{nombre\}/g, who))}</p>
    <p class="ph-n"><small>Siguiente paso: ${esc(nextName)}</small></p>${goBtn}
    <button class="ph-sym" data-a="symHelp">${ico('circlePlus')}<span>Qué significa cada símbolo</span></button>`;
  place();
}
function place() {
  const b = document.querySelector('#app [data-a=phaseHelp]')?.getBoundingClientRect();
  if (!box || !b) return;
  box.style.top = `${Math.round(b.bottom + 8)}px`;
  const w = box.offsetWidth;
  box.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, b.right - w)))}px`;
}
function open(auto = false) {
  clearTimeout(autoT);
  if (!box) {
    box = document.createElement('div');
    box.id = 'phaseHelp';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Ayuda de la fase');
    document.body.appendChild(box);
  }
  box.classList.toggle('auto', auto);
  paint();
  document.querySelectorAll('#app [data-a=phaseHelp]').forEach((b) => b.setAttribute('aria-expanded', 'true'));
  if (auto) autoT = setTimeout(close, 4500);
}
export function close() {
  clearTimeout(autoT);
  if (!box) return false;
  box.remove();
  box = null;
  document.querySelectorAll('#app [data-a=phaseHelp]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  return true;
}
export const phaseHelpOpen = () => !!box;
// Leyenda de los símbolos (contadores y estados), en la ayuda general
A.symHelp = () => {
  close();
  A.help({ open: 'symbols' });
};
A.phaseHelp = () => (box && !box.classList.contains('auto') ? close() : open(false));

document.addEventListener(
  'pointerdown',
  (e) => {
    // El botón de avanzar no lo cierra: así se ve cómo cambia el texto al pasar de paso
    if (box && !e.target.closest?.('#phaseHelp, [data-a=phaseHelp], [data-a=nextPhase], [data-a=passPrio]')) close();
  },
  true
);
escClosers.push({ p: 3, fn: close });
addEventListener('resize', () => requestAnimationFrame(place));

afterRender.push(() => {
  const v = S.room?.view;
  if (S.screen !== 'game' || !v) return close();
  const key = `${v.gid}:${v.turn.n}:${v.turn.phase}`;
  const changed = seen && seen !== key;
  seen = key;
  if (box) paint();
  // Modo Aprendiz: al empezar cada paso de tu turno, el panel se abre solo unos segundos
  if (changed && store.settings().learn && v.turn.active === v.me && !v.over && !box) open(true);
});
