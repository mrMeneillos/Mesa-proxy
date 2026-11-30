// Animaciones de la mesa. Antes de cada pintado se apunta dónde está cada carta; después se compara la partida
// con la anterior y se anima lo que ha cambiado, venga de quien venga (tu jugada, la de un rival, deshacer...):
//  · una carta cambia de zona: vuela de donde estaba a donde va (de tu mano al campo o a la pila; de la pila al
//    campo; al cementerio...). La de un rival sale de su recuadro de jugador (su mano no se ve).
//  · combate: cada atacante (y cada bloqueador) va hasta su objetivo y da un golpe por cada punto de daño; en
//    cada golpe baja su fuerza y la resistencia del objetivo (o las vidas del jugador). Después, lo que muere.
//  · del campo al cementerio: la carta se quema y se desvanece (si es una criatura que muere por daño, antes
//    baja su resistencia a 0) y el cementerio se ilumina. Del campo al exilio: un portal se la lleva.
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
  return { gid: v.gid, cards, lives: Object.fromEntries((v.players || []).map((p) => [p.id, p.life])), out: Object.fromEntries((v.players || []).map((p) => [p.id, !!p.out])), combat: v.combatFx?.id ?? null };
}

afterRender.push(() => {
  const v = S.room?.view;
  if (S.screen !== 'game' || !v) {
    prev = null;
    return;
  }
  const R = rects; // dónde estaba cada carta antes de este pintado (para lo que se anima más tarde)
  const now = snap(v);
  const old = prev;
  prev = now;
  if (!old || old.gid !== now.gid || !on()) return;
  // Eliminado por veneno: una calavera verde humeante sobre su recuadro
  for (const [pid, o] of Object.entries(now.out)) if (o && !old.out?.[pid] && v.stats?.elim?.[pid]?.how === 'veneno') skullAnim(pid);
  const fx = v.combatFx;
  const combat = fx && fx.id !== old.combat && fx.hits.some((h) => h.n > 0) ? fx : null;
  const inCombat = new Set(combat ? combat.hits.flatMap((h) => [h.s, h.c].filter(Boolean)) : []);
  const hitPlayers = new Set(combat ? combat.hits.filter((h) => h.p && h.n > 0).map((h) => h.p) : []);
  const later = [];
  for (const [pid, n] of Object.entries(now.lives)) if (old.lives[pid] != null && old.lives[pid] !== n && !hitPlayers.has(pid)) lifeAnim(pid, old.lives[pid], n);
  for (const [iid, c] of Object.entries(now.cards)) {
    const o = old.cards[iid];
    if (!o) continue;
    if (o.z !== c.z) {
      if (inCombat.has(iid)) later.push(() => moveAnim(iid, o, c, R, true));
      else moveAnim(iid, o, c, R);
    }
    else if (c.z === 'battlefield') {
      if (o.tapped !== c.tapped) tapAnim(iid, c.tapped);
      if (c.cre && c.dmg > o.dmg && !inCombat.has(iid)) hitAnim(iid, o, c);
    }
  }
  // Fichas que se van del campo (dejan de existir)
  for (const [iid, o] of Object.entries(old.cards)) {
    if (now.cards[iid] || o.z !== 'battlefield') continue;
    if (inCombat.has(iid)) later.push(() => moveAnim(iid, o, null, R, true));
    else moveAnim(iid, o, null, R);
  }
  if (combat) combatSeq(combat, old, R).finally(() => later.forEach((f) => f()));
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

function moveAnim(iid, o, c, R = rects, afterCombat = false) {
  const to = c ? cardEl(c.z, iid) : null;
  const dest = to || (c ? zoneEl(c.z, c.owner) : zoneEl('graveyard', o.owner));
  let from = R[iid]?.rect;
  if (!from) {
    // No se veía (la mano de un rival, la biblioteca): sale de su biblioteca o del recuadro del jugador
    const src = o.z === 'library' ? zoneEl('library', o.owner) : q(`#app .pchip[data-id="${esc(o.ctrl || o.owner)}"]`);
    if (!src || !to) return;
    from = src.getBoundingClientRect();
  }
  const proto = R[iid]?.node || to;
  if (!proto || !dest) return;
  // La cuenta atrás de la resistencia solo si muere por daño (no al sacrificarla o mandarla a mano al cementerio)
  const byDamage = (S.room?.view?.died || []).includes(iid);
  if (o.z === 'battlefield' && (!c || c.z === 'graveyard')) return burnAnim(from, proto, c ? dest : null, o, !afterCombat && o.cre && byDamage);
  if (o.z === 'battlefield' && c.z === 'exile') return portalAnim(from, proto);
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

// Del campo al cementerio: si es una criatura que muere, su resistencia baja hasta 0 mientras tiembla; luego se
// quema (de arriba abajo, con la línea de brasas) y el cementerio se ilumina. Si era una ficha, solo se quema.
async function burnAnim(from, proto, dest, o, countdown) {
  const box = cloneBox(from, proto, `burn ${o.cre ? 'dying' : ''}`);
  try {
    if (countdown && o.cre) {
      const t0 = Math.max(0, (o.t ?? 1) - (o.dmg || 0));
      const pt = document.createElement('b');
      pt.className = 'anim-pt';
      pt.textContent = `${o.p ?? '?'}/${t0}`;
      box.appendChild(pt);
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
    }
    // Una pequeña explosión roja y después las brasas: unas chispas que suben
    const boom = document.createElement('div');
    boom.className = 'boom';
    Object.assign(boom.style, { left: `${from.left + from.width / 2}px`, top: `${from.top + from.height / 2}px` });
    document.body.appendChild(boom);
    boom.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], { duration: 450, easing: 'ease-out' }).onfinish = () => boom.remove();
    const ember = document.createElement('i');
    ember.className = 'ember';
    box.appendChild(ember);
    for (let k = 0; k < 7; k++) {
      const sp = document.createElement('i');
      sp.className = 'spark';
      sp.style.left = `${8 + Math.random() * 84}%`;
      sp.style.animationDelay = `${Math.random() * 600}ms`;
      box.appendChild(sp);
    }
    box.classList.add('burning');
    await wait(1050);
    if (dest) {
      const z = dest.isConnected ? dest : null;
      z?.classList.add('gy-glow');
      setTimeout(() => z?.classList.remove('gy-glow'), 900);
    }
  } catch {}
  box.remove();
}

// Del campo al exilio: se abre un portal y la carta se va girando a otra dimensión
async function portalAnim(from, proto) {
  const box = cloneBox(from, proto, 'exiling');
  const size = Math.max(from.width, from.height) * 1.5;
  const portal = document.createElement('div');
  portal.className = 'portal';
  Object.assign(portal.style, { left: `${from.left + from.width / 2 - size / 2}px`, top: `${from.top + from.height / 2 - size / 2}px`, width: `${size}px`, height: `${size}px` });
  document.body.insertBefore(portal, box);
  try {
    // Se inclina mientras se abre el portal...
    await box.animate([{ transform: 'rotate(0deg) translateY(0)' }, { transform: 'rotate(-14deg) translateY(-6px) scale(1.04)' }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished;
    // ...y el vórtice la succiona girando
    await box.animate(
      [
        { transform: 'rotate(-14deg) translateY(-6px) scale(1.04)', opacity: 1, filter: 'none' },
        { transform: 'scale(.7) rotate(200deg)', opacity: 0.9, filter: 'hue-rotate(90deg) brightness(1.4)', offset: 0.5 },
        { transform: 'scale(0) rotate(540deg)', opacity: 0, filter: 'hue-rotate(180deg) brightness(2)' },
      ],
      { duration: 800, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' }
    ).finished;
    portal.classList.add('closing');
    await wait(320);
  } catch {}
  box.remove();
  portal.remove();
}

// ---------- combate ----------
// Cada golpe del último combate: el atacante va hasta su objetivo y da un golpe por cada punto de daño. En cada
// golpe baja su fuerza (⚔) y la resistencia del objetivo (o las vidas del jugador). Al acabar, vuelve.
async function combatSeq(fx, old, R) {
  const hits = fx.hits.filter((h) => h.n > 0 && old.cards[h.s]);
  if (!hits.length) return;
  const total = hits.reduce((a, h) => a + strikes(h.n), 0);
  const per = Math.max(110, Math.min(240, 2800 / total));
  const tLeft = {};
  const life = {};
  for (const h of hits) {
    if (h.c && old.cards[h.c] && tLeft[h.c] == null) tLeft[h.c] = Math.max(0, (old.cards[h.c].t ?? 0) - (old.cards[h.c].dmg || 0));
    if (h.p && life[h.p] == null) life[h.p] = old.lives[h.p];
  }
  for (const h of hits) await strike(h, old, R, per, tLeft, life);
  // Vidas: al final, las de verdad
  setTimeout(() => {
    for (const pid of Object.keys(life))
      for (const el of document.querySelectorAll(`#app .life[data-id="${esc(pid)}"]`)) {
        el.classList.remove('life-down');
        const real = S.room?.view?.players.find((p) => p.id === pid)?.life;
        if (real != null) el.textContent = String(real);
      }
  }, 500);
}

function rectOf(el) {
  return el?.isConnected ? el.getBoundingClientRect() : null;
}

async function strike(h, old, R, per, tLeft, life) {
  const so = old.cards[h.s];
  const from = R[h.s]?.rect || rectOf(cardEl('battlefield', h.s)) || rectOf(q(`#app .pchip[data-id="${esc(so.ctrl)}"]`));
  const proto = R[h.s]?.node || cardEl('battlefield', h.s);
  let to;
  if (h.c) to = R[h.c]?.rect || rectOf(cardEl('battlefield', h.c)) || rectOf(q(`#app .pchip[data-id="${esc(old.cards[h.c]?.ctrl)}"]`));
  else to = rectOf(q(`#app .life[data-id="${esc(h.p)}"]`)) || rectOf(q(`#app .pchip[data-id="${esc(h.p)}"]`));
  if (!from || !proto || !to) return;
  flying.add(h.s);
  hideSync();
  const box = cloneBox(from, proto, 'striker');
  const atk = document.createElement('b');
  atk.className = 'anim-pt atk';
  atk.textContent = `⚔ ${h.n}`;
  box.appendChild(atk);
  // Lo que se resta en el objetivo: su F/R (si es una criatura que se ve) o sus vidas
  let tb = null;
  const tc = h.c && old.cards[h.c];
  if (tc) {
    tb = document.createElement('b');
    tb.className = 'anim-pt target';
    tb.textContent = `${tc.p ?? '?'}/${tLeft[h.c]}`;
    Object.assign(tb.style, { left: `${to.right - 48}px`, top: `${to.bottom - 28}px` });
    document.body.appendChild(tb);
  }
  const { dx, dy } = delta(from, to);
  const ax = dx * 0.72;
  const ay = dy * 0.72;
  try {
    await box.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${ax}px, ${ay}px) scale(1.08)` }], { duration: 320, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }).finished;
    const n = strikes(h.n);
    const chunk = Math.ceil(h.n / n);
    let left = h.n;
    const len = Math.hypot(dx, dy) || 1;
    const ux = (dx / len) * 22;
    const uy = (dy / len) * 22;
    for (let k = 0; k < n; k++) {
      const d = Math.min(chunk, left);
      left -= d;
      const hit = box.animate(
        [
          { transform: `translate(${ax}px, ${ay}px) scale(1.08)` },
          { transform: `translate(${ax + ux}px, ${ay + uy}px) scale(1.12) rotate(${k % 2 ? 4 : -4}deg)`, offset: 0.45 },
          { transform: `translate(${ax}px, ${ay}px) scale(1.08)` },
        ],
        { duration: per, easing: 'ease-out' }
      );
      await wait(per * 0.45);
      impact(to, d);
      atk.textContent = `⚔ ${left}`;
      if (tb) {
        tLeft[h.c] = tLeft[h.c] - d;
        tb.textContent = `${tc.p ?? '?'}/${tLeft[h.c]}`;
        tb.classList.toggle('neg', tLeft[h.c] <= 0);
      }
      if (h.p && life[h.p] != null) {
        life[h.p] -= d;
        for (const el of document.querySelectorAll(`#app .life[data-id="${esc(h.p)}"]`)) {
          el.textContent = String(life[h.p]);
          el.classList.add('life-down');
        }
      }
      await hit.finished;
    }
    await box.animate([{ transform: `translate(${ax}px, ${ay}px) scale(1.08)` }, { transform: 'translate(0,0) scale(1)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' }).finished;
  } catch {}
  box.remove();
  if (tb) setTimeout(() => tb.remove(), 350);
  flying.delete(h.s);
  hideSync();
}
const strikes = (n) => Math.min(n, 10);

// Destello del golpe sobre el objetivo, con «−1» flotando
function impact(r, d) {
  const f = document.createElement('div');
  f.className = 'impact';
  Object.assign(f.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
  document.body.appendChild(f);
  f.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.4)', opacity: 0 }], { duration: 320, easing: 'ease-out' }).onfinish = () => f.remove();
  const t = document.createElement('div');
  t.className = 'life-float life-down';
  t.textContent = `−${d}`;
  Object.assign(t.style, { left: `${r.left + r.width / 2 + (Math.random() * 30 - 15)}px`, top: `${r.top + r.height / 3}px` });
  document.body.appendChild(t);
  t.animate([{ transform: 'translate(-50%, 0)', opacity: 1 }, { transform: 'translate(-50%, -30px)', opacity: 0 }], { duration: 800, easing: 'ease-out' }).onfinish = () => t.remove();
}

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

function skullAnim(pid) {
  const at = q(`#app .pchip[data-id="${esc(pid)}"]`) || q(`#app .life[data-id="${esc(pid)}"]`);
  if (!at) return;
  const r = at.getBoundingClientRect();
  const s = document.createElement('div');
  s.className = 'skull';
  s.textContent = '☠';
  Object.assign(s.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
  document.body.appendChild(s);
  s.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
      { transform: 'translate(-50%,-60%) scale(1.3)', opacity: 1, offset: 0.25 },
      { transform: 'translate(-50%,-70%) scale(1.2)', opacity: 1, offset: 0.7 },
      { transform: 'translate(-50%,-110%) scale(1.4)', opacity: 0 },
    ],
    { duration: 2200, easing: 'ease-out' }
  ).onfinish = () => s.remove();
}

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
