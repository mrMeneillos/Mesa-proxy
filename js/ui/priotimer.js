// Temporizador de la prioridad: si quien tiene la prioridad (con algo en la pila) tarda más de 10 s, aparece una
// cuenta atrás de otros 10 s y, al llegar a 0, pasa solo. Lo hace el móvil de ese jugador; los demás ven cuánto
// le queda. Mientras tiene abierta una hoja o un diálogo (está respondiendo), su cuenta se pausa.
import { S, afterRender, topSheet, toast } from './core.js';
import * as store from '../store.js';

export const WAIT_MS = 10000; // sin aviso
export const COUNT_MS = 10000; // cuenta atrás visible

let key = ''; // quién tiene la prioridad y sobre qué (cambia con cada pase o cosa nueva en la pila)
let used = 0; // tiempo de prioridad consumido (sin contar las pausas)
let last = 0; // último instante contado
let sent = '';
let box = null;
let timer = null;

const view = () => S.room?.view;
const busy = () => !!topSheet() || document.getElementById('dialog')?.className === 'open';

// Se puede quitar en Ajustes. (Las pruebas acortan los tiempos con window.__prioTimes = [espera, cuenta].)
const times = () => (Array.isArray(window.__prioTimes) ? window.__prioTimes : [WAIT_MS, COUNT_MS]);

function current() {
  const v = view();
  if (store.settings().prioTimer === false) return null;
  if (S.screen !== 'game' || !v || v.over || !v.stack?.length || !v.turn?.prio) return null;
  return { v, k: `${v.turn.prio}|${v.stack.length}|${v.stack[v.stack.length - 1]?.sid}|${(v.turn.passed || []).join(',')}`, mine: v.turn.prio === v.me };
}

function el() {
  if (box?.isConnected) return box;
  box = document.createElement('div');
  box.id = 'prioTimer';
  box.setAttribute('role', 'status');
  box.innerHTML = '<span class="pt-txt"></span><span class="pt-bar"><i></i></span>';
  document.body.appendChild(box);
  return box;
}
function hide() {
  box?.remove();
  box = null;
}

function tick() {
  const c = current();
  if (!c) {
    key = '';
    hide();
    return;
  }
  const now = Date.now();
  if (c.k !== key) {
    key = c.k;
    used = 0;
    last = now;
  }
  // Pausa: el que tiene la prioridad está respondiendo (hoja o diálogo abiertos)
  const paused = c.mine && busy();
  if (!paused) used += now - last;
  last = now;
  const [wait, count] = times();
  if (used < wait) return hide();
  const left = Math.max(0, count - (used - wait));
  const secs = Math.ceil(left / 1000);
  const who = c.v.players.find((p) => p.id === c.v.turn.prio)?.name || 'el otro jugador';
  const b = el();
  b.classList.toggle('mine', c.mine);
  b.classList.toggle('paused', paused);
  b.querySelector('.pt-txt').textContent = c.mine ? (paused ? `En pausa mientras respondes · ${secs} s` : `Pasas la prioridad en ${secs} s`) : left ? `${who} pasa la prioridad en ${secs} s` : `Esperando a ${who}…`;
  b.querySelector('.pt-bar i').style.width = `${(left / count) * 100}%`;
  if (c.mine && !left && sent !== key) {
    sent = key;
    S.room?.do({ type: 'pass' });
    toast('Se ha pasado tu prioridad: se acabó el tiempo');
  }
}

afterRender.push(() => {
  if (!timer) timer = setInterval(tick, 200);
  tick();
});
