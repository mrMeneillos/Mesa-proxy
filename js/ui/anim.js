// Animaciones de la mesa. Antes de cada pintado se apunta dónde está cada carta; después se compara la partida
// con la anterior y se anima lo que ha cambiado, venga de quien venga (tu jugada, la de un rival, deshacer...):
//  · una carta cambia de zona: vuela de donde estaba a donde va (de tu mano al campo o a la pila; de la pila al
//    campo; al cementerio...). La de un rival sale de su recuadro de jugador (su mano no se ve).
//  · una criatura muere: su resistencia baja hasta 0, se apaga y viaja al cementerio.
//  · una carta se gira o se endereza: el giro entero, levantándose un poco.
//  · daño a una criatura que sobrevive: su F/R baja poco a poco y la carta tiembla.
//  · vidas: el número baja (rojo) o sube (verde) poco a poco, con «−3» o «+2» flotando.
// Se pueden quitar en Ajustes y no se hacen si el móvil pide reducir el movimiento.
import { S, afterRender, beforeRender } from './core.js';
import * as store from '../store.js';
import { charsOf, fieldStatics } from '../rules.js';
import { creatureNow } from '../cardinfo.js';

const on = () => store.settings().anim !== false && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const q = (sel) => document.querySelector(sel);
const esc = (s) => (window.CSS?.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'));

let prev = null; // estado de la última vista: { gid, cards: { iid: {...} }, lives: { pid: n } }
let rects = {}; // dónde estaba cada carta antes de pintar: { iid: { rect, node } }
const flying = new Set(); // cartas en vuelo: su sitio de destino se oculta hasta que llegan
let hideEl = null;
const lifeTok = {};

function hideSync() {
  if (!hideEl) {
    hideEl = document.createElement('style');
    hideEl.id = 'flyHide';
    document.head.appendChild(hideEl);
  }
  hideEl.textContent = [...flying].map((i) => `#app [data-i="${esc(i)}"], #app [data-card="${esc(i)}"] img { visibility: hidden !important; }`).join('\n');
}

beforeRender.push(() => {
  rects = {};
  if (S.screen !== 'game') return;
  for (const el of document.querySelectorAll('#app .cd[data-i], #app .hcard[data-i], #app [data-card]')) {
    const iid = el.dataset.i || el.dataset.card;
    if (rects[iid]) continue;
    const node = el.dataset.card ? el.querySelector('img') || el : el;
    const r = node.getBoundingClientRect();
    if (r.width) rects[iid] = { rect: r, node };
  }
});

function snap(v) {
  const getDef = (id) => S.room?.getDef?.(id);
  const sts = fieldStatics(v, getDef);
  const cards = {};
  for (const c of Object.values(v.cards || {})) {
    const o = { z: c.z, tapped: !!c.tapped, dmg: c.dmg || 0, owner: c.owner, ctrl: c.ctrl };
    const d = c.z === 'battlefield' && c.def && !c.down ? getDef(c.def) : null;
    if (d && creatureNow(d, c)) {
      const ch = charsOf(v, c, getDef, sts);
      Object.assign(o, { cre: true, p: ch.p, t: ch.tn });
    }
    cards[c.iid] = o;
  }
  return { gid: v.gid, cards, lives: Object.fromEntries((v.players || []).map((p) => [p.id, p.life])) };
}

afterRender.push(() => {
  const v = S.room?.view;
  if (S.screen !== 'game' || !v) {
    prev = null;
    return;
  }
  const now = snap(v);
  const old = prev;
  prev = now;
  if (!old || old.gid !== now.gid || !on()) return;
  for (const [pid, n] of Object.entries(now.lives)) if (old.lives[pid] != null && old.lives[pid] !== n) lifeAnim(pid, old.lives[pid], n);
  for (const [iid, c] of Object.entries(now.cards)) {
    const o = old.cards[iid];
    if (!o) continue;
    if (o.z !== c.z) moveAnim(iid, o, c);
    else if (c.z === 'battlefield') {
      if (o.tapped !== c.tapped) tapAnim(iid, c.tapped);
      if (c.cre && c.dmg > o.dmg) hitAnim(iid, o, c);
    }
  }
  // Fichas que se van del campo (dejan de existir)
  for (const [iid, o] of Object.entries(old.cards)) if (!now.cards[iid] && o.z === 'battlefield') moveAnim(iid, o, null);
});

// ---------- dónde está cada cosa ----------
function cardEl(z, iid) {
  if (z === 'battlefield') return q(`#app .board .cd[data-i="${esc(iid)}"]`);
  if (z === 'hand') return q(`#app .hand .hcard[data-i="${esc(iid)}"]`);
  if (z === 'stack') return q(`#app [data-card="${esc(iid)}"] img`) || q(`#app [data-card="${esc(iid)}"]`);
  return null;
}
function zoneEl(z, pid) {
  return q(`#app .zone[data-z="${z}"][data-id="${esc(pid)}"]`) || (z === 'library' ? q(`#app .zone.lib[data-id="${esc(pid)}"]`) : null) || q(`#app .pchip[data-id="${esc(pid)}"]`);
}

function moveAnim(iid, o, c) {
  const to = c ? cardEl(c.z, iid) : null;
  const dest = to || (c ? zoneEl(c.z, c.owner) : zoneEl('graveyard', o.owner));
  let from = rects[iid]?.rect;
  if (!from) {
    // No se veía (la mano de un rival, la biblioteca): sale de su biblioteca o del recuadro del jugador
    const src = o.z === 'library' ? zoneEl('library', o.owner) : q(`#app .pchip[data-id="${esc(o.ctrl || o.owner)}"]`);
    if (!src || !to) return;
    from = src.getBoundingClientRect();
  }
  const proto = rects[iid]?.node || to;
  if (!proto || !dest) return;
  if (o.z === 'battlefield' && o.cre && (!c || c.z === 'graveyard')) return deathAnim(iid, from, proto, dest, o, !c);
  fly(iid, from, proto, dest.getBoundingClientRect(), !!to);
}

function cloneBox(from, proto, extra = '') {
  const box = document.createElement('div');
  box.className = `fly ${extra}`.trim();
  Object.assign(box.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  const cl = proto.cloneNode(true);
  for (const x of [cl, ...cl.querySelectorAll('[data-a],[data-i],[data-card]')]) {
    x.removeAttribute('data-a');
    x.removeAttribute('data-i');
    x.removeAttribute('data-card');
    x.removeAttribute('id');
  }
  box.appendChild(cl);
  document.body.appendChild(box);
  return box;
}

const delta = (from, to) => ({ dx: to.left + to.width / 2 - (from.left + from.width / 2), dy: to.top + to.height / 2 - (from.top + from.height / 2), s: Math.max(0.15, Math.min(2.5, to.width / (from.width || 1))) });

// Vuelo en arco de una carta
function fly(iid, from, proto, to, hideTarget) {
  const box = cloneBox(from, proto);
  if (hideTarget) {
    flying.add(iid);
    hideSync();
  }
  const { dx, dy, s } = delta(from, to);
  const lift = Math.min(140, 50 + Math.hypot(dx, dy) / 4);
  const a = box.animate(
    [
      { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
      { transform: `translate(${dx / 2}px, ${dy / 2 - lift}px) scale(${((1 + s) / 2) * 1.15}) rotate(${dx >= 0 ? 7 : -7}deg)`, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(0deg)` },
    ],
    { duration: 650, easing: 'cubic-bezier(.3,.7,.3,1)' }
  );
  const end = () => {
    box.remove();
    flying.delete(iid);
    hideSync();
  };
  a.onfinish = end;
  a.oncancel = end;
}

// Muerte: la resistencia baja a 0, la carta se apaga y viaja al cementerio (o desaparece si era una ficha)
async function deathAnim(iid, from, proto, dest, o, vanish) {
  const box = cloneBox(from, proto, 'dying');
  const t0 = Math.max(0, (o.t ?? 1) - (o.dmg || 0));
  const pt = document.createElement('b');
  pt.className = 'anim-pt';
  pt.textContent = `${o.p ?? '?'}/${t0}`;
  box.appendChild(pt);
  try {
    // 1) la resistencia baja hasta 0 mientras tiembla
    const steps = Math.max(1, t0);
    const shake = box.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px) rotate(-2deg)' }, { transform: 'translateX(5px) rotate(2deg)' }, { transform: 'translateX(0)' }],
      { duration: 160, iterations: Math.max(3, Math.min(6, steps + 2)) }
    );
    for (let k = 1; k <= steps; k++) {
      await wait(Math.min(170, 520 / steps));
      pt.textContent = `${o.p ?? '?'}/${Math.max(0, t0 - k)}`;
    }
    await shake.finished;
    // 2) muere: se apaga
    box.classList.add('dead');
    await box.animate([{ filter: 'none', opacity: 1 }, { filter: 'grayscale(1) brightness(.55)', opacity: 0.95 }], { duration: 380, fill: 'forwards' }).finished;
    // 3) al cementerio (o se desvanece)
    const to = dest.getBoundingClientRect();
    const { dx, dy, s } = delta(from, to);
    await box.animate(
      vanish
        ? [{ transform: 'scale(1)', opacity: 0.95 }, { transform: 'scale(.6)', opacity: 0 }]
        : [
            { transform: 'translate(0,0) scale(1)', opacity: 0.95, filter: 'grayscale(1) brightness(.55)' },
            { transform: `translate(${dx / 2}px, ${dy / 2 - 40}px) scale(${(1 + s) / 2}) rotate(-8deg)`, opacity: 0.9, filter: 'grayscale(1) brightness(.55)', offset: 0.5 },
            { transform: `translate(${dx}px, ${dy}px) scale(${s * 0.8})`, opacity: 0.3, filter: 'grayscale(1) brightness(.55)' },
          ],
      { duration: 600, easing: 'cubic-bezier(.4,.1,.4,1)', fill: 'forwards' }
    ).finished;
  } catch {}
  box.remove();
}

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Giro de una carta (girar o enderezar)
function tapAnim(iid, tapped) {
  const el = cardEl('battlefield', iid);
  if (!el) return;
  el.classList.remove('anim-tap', 'anim-untap');
  void el.offsetWidth; // reinicia la animación
  el.classList.add(tapped ? 'anim-tap' : 'anim-untap');
  setTimeout(() => cardEl('battlefield', iid)?.classList.remove('anim-tap', 'anim-untap'), 650);
}

// Daño a una criatura que sigue viva: su resistencia baja poco a poco y tiembla
function hitAnim(iid, o, c) {
  const a = Math.max(0, (o.t ?? 0) - (o.dmg || 0));
  const b = Math.max(0, (c.t ?? 0) - (c.dmg || 0));
  const start = performance.now();
  const dur = Math.min(900, 250 + (a - b) * 120);
  const tick = () => {
    const t = Math.min(1, (performance.now() - start) / dur);
    const el = cardEl('battlefield', iid);
    if (el) {
      el.classList.add('anim-hit');
      const badge = el.querySelector('.pt');
      if (badge) badge.textContent = `${c.p}/${Math.round(a + (b - a) * t)}`;
    }
    if (t < 1) requestAnimationFrame(tick);
    else setTimeout(() => cardEl('battlefield', iid)?.classList.remove('anim-hit'), 250);
  };
  requestAnimationFrame(tick);
}

// Vidas: el número baja (rojo) o sube (verde) poco a poco
function lifeAnim(pid, a, b) {
  const tok = (lifeTok[pid] = {});
  const down = b < a;
  const cls = down ? 'life-down' : 'life-up';
  const start = performance.now();
  const dur = Math.min(1400, 300 + Math.abs(b - a) * 90);
  const els = () => document.querySelectorAll(`#app .life[data-id="${esc(pid)}"]`);
  const first = els()[0];
  if (first) {
    const r = first.getBoundingClientRect();
    const f = document.createElement('div');
    f.className = `life-float ${cls}`;
    f.textContent = `${down ? '−' : '+'}${Math.abs(b - a)}`;
    Object.assign(f.style, { left: `${r.left + r.width / 2}px`, top: `${r.top}px` });
    document.body.appendChild(f);
    f.animate([{ transform: 'translate(-50%, 0)', opacity: 1 }, { transform: 'translate(-50%, -34px)', opacity: 0 }], { duration: 1300, easing: 'ease-out' }).onfinish = () => f.remove();
  }
  const tick = () => {
    if (lifeTok[pid] !== tok) return;
    const t = Math.min(1, (performance.now() - start) / dur);
    for (const el of els()) {
      el.textContent = String(Math.round(a + (b - a) * t));
      el.classList.add(cls);
    }
    if (t < 1) return requestAnimationFrame(tick);
    setTimeout(() => {
      if (lifeTok[pid] !== tok) return;
      const real = S.room?.view?.players.find((p) => p.id === pid)?.life;
      for (const el of els()) {
        el.classList.remove(cls);
        if (real != null) el.textContent = String(real);
      }
    }, 700);
  };
  requestAnimationFrame(tick);
}
