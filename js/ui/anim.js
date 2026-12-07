// Animaciones de la mesa. Antes de cada pintado se apunta dónde está cada carta; después se compara la partida
// con la anterior y se anima lo que ha cambiado, venga de quien venga (tu jugada, la de un rival, deshacer...).
// Son solo visuales: trabajan con copias de las cartas encima de la mesa y, si se cortan, la partida no cambia.
//  · una carta cambia de zona (técnica FLIP): se mide dónde estaba antes de pintar, se pinta la mesa nueva, se mide
//    dónde ha quedado y se anima la diferencia con la Web Animations API. Vuela en arco (sube un poco hacia ti a
//    mitad de camino) y aterriza en la cima de la pila con su giro y un pequeño rebote. Si para ti estaba oculta
//    (biblioteca, mano de un rival), vuela boca abajo y se da la vuelta al llegar a una zona pública. Si llegan
//    varias a la vez (descartes, molienda), salen con 80 ms de diferencia. Lo de un rival que no se ve sale de (o
//    va a) su ficha.
//  · barajar: la biblioteca se parte en dos mitades que se intercalan dos veces (en la ficha del rival, en pequeño).
//    El motor solo avisa de que se ha barajado; el orden de las cartas nunca sale del anfitrión.
//  · combate: cada atacante (y cada bloqueador) va hasta su objetivo y da un golpe por cada punto de daño; en
//    cada golpe baja su fuerza y la resistencia del objetivo (o las vidas del jugador). Después, lo que muere.
//  · del campo al cementerio: si es una criatura, su resistencia baja hasta 0 y se desvanece; si no, solo se
//    desvanece. Del campo al exilio: un portal se la lleva.
//  · una carta se gira o se endereza: el giro entero, levantándose un poco.
//  · daño a una criatura que sobrevive: su F/R baja poco a poco y la carta tiembla.
//  · vidas: el número baja (rojo) o sube (verde) poco a poco, con «−3» o «+2» flotando.
// Se pueden quitar en Ajustes y no se hacen si el móvil pide reducir el movimiento.
import { S, afterRender, beforeRender } from './core.js';
import * as store from '../store.js';
import { charsOf, fieldStatics } from '../rules.js';
import { creatureNow, imgOf } from '../cardinfo.js';
import { cardTilt } from '../layout.js';
import { colorIndex } from '../colors.js';
import { backCls } from './backs.js';

// Color del reverso de un jugador (el de su asiento)
const backOf = (pid) => `back p${colorIndex(S.room?.view?.players?.find((p) => p.id === pid)?.color ?? 0)} ${backCls(pid)}`;

const STAGGER = 60; // ms entre cartas que llegan a la vez (destruir todas las criaturas…)
const FLY_MS = 650; // como en los planos de la interfaz (docs/planos)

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
  hideEl.textContent = [...flying].map((i) => `#app [data-i="${esc(i)}"]:not(.hzoom), #app [data-card="${esc(i)}"] img, #app [data-top="${esc(i)}"] { visibility: hidden !important; }`).join('\n');
}

let slots = {}; // dónde estaba cada carta de tu mano (su hueco en el abanico) antes de pintar
beforeRender.push(() => {
  rects = {};
  slots = {};
  if (S.screen !== 'game') return;
  for (const el of document.querySelectorAll('#app .hand .hslot[data-hs]')) slots[el.dataset.hs] = el.getBoundingClientRect();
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
    const o = { z: c.z, tapped: !!c.tapped, dmg: c.dmg || 0, owner: c.owner, ctrl: c.ctrl, def: c.def || null, face: c.face || 0, known: !!c.def && !c.down, tok: !!c.tok };
    const d = c.z === 'battlefield' && c.def && !c.down ? getDef(c.def) : null;
    if (d && creatureNow(d, c)) {
      const ch = charsOf(v, c, getDef, sts);
      Object.assign(o, { cre: true, p: ch.p, t: ch.tn });
    }
    cards[c.iid] = o;
  }
  const sizes = Object.fromEntries(Object.entries(v.zones || {}).map(([pid, z]) => [pid, { lib: z.lib, hand: z.handN }]));
  return { gid: v.gid, cards, sizes, libs: Object.fromEntries(Object.entries(sizes).map(([pid, x]) => [pid, x.lib])), shuf: { ...(v.shuf || {}) }, lives: Object.fromEntries((v.players || []).map((p) => [p.id, p.life])), out: Object.fromEntries((v.players || []).map((p) => [p.id, !!p.out])), combat: v.combatFx?.id ?? null };
}

afterRender.push(() => {
  const v = S.room?.view;
  if (S.screen !== 'game' || !v) {
    prev = null;
    return;
  }
  const R = rects; // dónde estaba cada carta antes de este pintado (para lo que se anima más tarde)
  const SL = slots;
  document.body.classList.toggle('no-anim', !on());
  const now = snap(v);
  const old = prev;
  prev = now;
  if (!old || old.gid !== now.gid || !on()) return;
  try {
    diffAnim(v, old, now, R);
    refan(SL);
  } catch (e) {
    console.warn('animación', e); // solo es visual: la partida sigue igual
  }
});

// El abanico de la mano se recoloca suavemente cuando entra o sale una carta: cada hueco va de donde estaba a su
// sitio nuevo (FLIP con la propiedad translate, que se suma al giro del abanico)
function refan(SL) {
  for (const el of document.querySelectorAll('#app .hand .hslot[data-hs]')) {
    const was = SL[el.dataset.hs];
    if (!was) continue;
    const r = el.getBoundingClientRect();
    const dx = was.left - r.left;
    const dy = was.top - r.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.3,.7,.3,1)' });
  }
}

function diffAnim(v, old, now, R) {
  // Barajar: el contador de ese jugador ha subido
  for (const [pid, k] of Object.entries(now.shuf)) if (old.shuf[pid] != null && k > old.shuf[pid]) riffle(pid);
  // Eliminado por veneno: una calavera verde humeante sobre su recuadro
  for (const [pid, o] of Object.entries(now.out)) if (o && !old.out?.[pid] && v.stats?.elim?.[pid]?.how === 'veneno') skullAnim(pid);
  const fx = v.combatFx;
  const combat = fx && fx.id !== old.combat && fx.hits.some((h) => h.n > 0) ? fx : null;
  const inCombat = new Set(combat ? combat.hits.flatMap((h) => [h.s, h.c].filter(Boolean)) : []);
  const hitPlayers = new Set(combat ? combat.hits.filter((h) => h.p && h.n > 0).map((h) => h.p) : []);
  const later = [];
  let k = 0; // cartas que salen a la vez: cada una, un poco después
  const delay = () => Math.min(k++, 15) * STAGGER;
  for (const [pid, n] of Object.entries(now.lives)) if (old.lives[pid] != null && old.lives[pid] !== n && !hitPlayers.has(pid)) lifeAnim(pid, old.lives[pid], n);
  // ¿Se acaba de lanzar algo desde la mano (a la pila o al campo)?
  const castNow = Object.entries(now.cards).some(([iid, c]) => old.cards[iid]?.z === 'hand' && ['stack', 'battlefield'].includes(c.z));
  // Las que entran en la vista sin estar antes (robar: estaban en tu biblioteca, que no se envía)
  for (const [iid, c] of Object.entries(now.cards)) {
    if (old.cards[iid] || c.z !== 'hand' || c.owner !== v.me || !libWas(old, c.owner, now)) continue;
    moveAnim(iid, { z: 'library', owner: c.owner, ctrl: c.owner, known: false }, c, R, false, delay());
  }
  for (const [iid, c] of Object.entries(now.cards)) {
    const o = old.cards[iid];
    if (!o) continue;
    if (o.z !== c.z) {
      if (inCombat.has(iid)) later.push(() => moveAnim(iid, o, c, R, true));
      else moveAnim(iid, o, c, R, false, delay());
    }
    else if (c.z === 'battlefield') {
      // Al lanzar desde la mano, las fuentes con las que se paga se giran cuando la carta llega
      if (o.tapped !== c.tapped) tapAnim(iid, c.tapped, c.tapped && castNow ? FLY_MS : 0);
      if (c.cre && c.dmg > o.dmg && !inCombat.has(iid)) hitAnim(iid, o, c);
    }
  }
  // Fichas nuevas (y lo que entra en el campo sin venir de ninguna zona a la vista): aparecen una tras otra
  let pops = 0;
  for (const [iid, c] of Object.entries(now.cards)) if (!old.cards[iid] && c.z === 'battlefield' && c.tok) popAnim(iid, Math.min(pops++, 12) * 90);
  // Cartas que se van de la vista: fichas que dejan de existir, o cartas que pasan a una zona oculta (a una
  // biblioteca, a la mano de un rival): vuelan hasta allí y se dan la vuelta al llegar
  for (const [iid, o] of Object.entries(old.cards)) {
    if (now.cards[iid]) continue;
    const gone = hiddenDest(o, now, old);
    if (o.z === 'battlefield' && !gone) {
      if (inCombat.has(iid)) later.push(() => moveAnim(iid, o, null, R, true));
      else moveAnim(iid, o, null, R, false, delay());
    } else if (gone) moveAnim(iid, o, gone, R, false, delay());
  }
  if (combat) combatSeq(combat, old, R).finally(() => later.forEach((f) => f()));
}

// Una ficha que acaba de crearse: crece desde el centro con un pequeño rebote
function popAnim(iid, delay) {
  const el = cardEl('battlefield', iid);
  el?.animate?.([{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'scale(1.08)', offset: 0.7 }, { opacity: 1, transform: 'scale(1)' }], { duration: 420, delay, easing: 'ease-out', fill: 'backwards' });
}

// ¿Ha bajado la biblioteca de pid? (para saber que una carta nueva en tu mano viene de robar)
function libWas(old, pid, now) {
  const a = S.room?.view?.zones?.[pid]?.lib;
  return old.libs ? old.libs[pid] > a : true;
}
// Una carta que ya no se ve: ¿a qué zona oculta ha ido? (crece la biblioteca o la mano de su dueño)
function hiddenDest(o, now, old) {
  const z = S.room?.view?.zones?.[o.owner];
  if (!z || !old.sizes?.[o.owner]) return null;
  const was = old.sizes[o.owner];
  if (z.lib > was.lib) return { z: 'library', owner: o.owner, ctrl: o.owner, known: false };
  if (z.handN > was.hand && o.owner !== S.room?.view?.me) return { z: 'hand', owner: o.owner, ctrl: o.owner, known: false };
  return null;
}

// ---------- dónde está cada cosa ----------
function cardEl(z, iid) {
  if (z === 'battlefield') return q(`#app .board .cd[data-i="${esc(iid)}"]`);
  if (z === 'hand') return q(`#app .hand .hcard[data-i="${esc(iid)}"]`);
  if (z === 'stack') return q(`#app [data-card="${esc(iid)}"] img`) || q(`#app [data-card="${esc(iid)}"]`);
  return null;
}
// La pila de esa zona (si se ve) o, si no, la ficha del jugador (rivales sin ampliar, su mano, su campo)
function zoneEl(z, pid) {
  return (
    q(`#app .zone[data-z="${z}"][data-id="${esc(pid)}"]`) ||
    (z === 'library' ? q(`#app .zone.lib[data-id="${esc(pid)}"]`) : null) ||
    (z === 'stack' ? q('#app .zone.z-stack') || q('#app .pbar .stk') || q('#app .stackp') : null) ||
    q(`#app .pchip[data-id="${esc(pid)}"]`) ||
    q(`#app .omini[data-id="${esc(pid)}"] .om-h`)
  );
}
const zpid = (z, c) => (z === 'battlefield' ? c.ctrl || c.owner : c.owner);
const PUBLIC = new Set(['battlefield', 'graveyard', 'exile', 'command', 'stack']);

// Una carta para volar cuando no se veía: boca arriba si la conoces, si no, boca abajo
function cardNode(defId, face, up, owner) {
  const d = up && defId ? S.room?.getDef?.(defId) : null;
  const src = d && imgOf(d, face || 0, 'small');
  const n = document.createElement('div');
  n.className = 'cd';
  n.innerHTML = src ? `<img src="${src.replace(/"/g, '&quot;')}" alt="">` : `<span class="${backOf(owner)}"></span>`;
  return n;
}

function moveAnim(iid, o, c, R = rects, afterCombat = false, wait0 = 0) {
  const to = c ? cardEl(c.z, iid) : null;
  const dest = to || (c ? zoneEl(c.z, zpid(c.z, c)) : zoneEl('graveyard', o.owner));
  let from = R[iid]?.rect;
  let proto = R[iid]?.node || null;
  if (!from) {
    // No se veía (la mano de un rival, una biblioteca, dentro de una pila): sale de su pila o de su ficha
    const src = zoneEl(o.z, zpid(o.z, o));
    if (!src) return;
    from = pileTop(src).getBoundingClientRect();
  }
  if (!dest) return;
  // Al cementerio desde el campo: la resistencia baja a 0 (si es criatura) y vuela a la pila
  if (o.z === 'battlefield' && R[iid] && (!c || c.z === 'graveyard')) return deathAnim(iid, from, proto, c ? dest : null, o, !afterCombat, wait0);
  if (o.z === 'battlefield' && R[iid] && c?.z === 'exile') return portalAnim(from, proto, wait0);
  // Boca arriba o boca abajo: como se veía al salir y como se verá al llegar
  const wasUp = proto ? !proto.querySelector?.('.back') || !!proto.querySelector?.('img') : !!o.known;
  const nowUp = !!c?.known && (PUBLIC.has(c.z) || c.owner === S.room?.view?.me);
  if (!proto) proto = cardNode(o.def || c?.def, o.face, wasUp && o.known, o.owner);
  const flipTo = wasUp !== nowUp ? cardNode(c?.def || o.def, c?.face ?? o.face, nowUp, o.owner) : null;
  const pile = !to && dest.classList.contains('zpile');
  const land = (pile ? pileTop(dest) : dest).getBoundingClientRect();
  // En la ficha de un rival no hay sitio: la carta llega pequeña, centrada en ella
  const chip = !to && !pile;
  const rect = chip ? shrink(land, from) : land;
  // Hacia un rival que no se está viendo: la carta vuela a su pestaña, que hace un pequeño destello al llegar
  if (chip && dest.classList.contains('tab')) setTimeout(() => {
    dest.classList.remove('flash');
    void dest.offsetWidth;
    dest.classList.add('flash');
    setTimeout(() => dest.classList.remove('flash'), 700);
  }, 560 + wait0);
  const rot = pile && ['graveyard', 'exile'].includes(c?.z) ? cardTilt(iid) : 0;
  fly(iid, from, proto, rect, !!to || pile, { rot, flipTo, delay: wait0, fade: chip });
}
// La carta de arriba de una pila (donde aterriza lo que llega); si está vacía, su hueco
const pileTop = (el) => el.querySelector('.pl:last-child') || el.querySelector('.pstack') || el;
// Caja del tamaño de una carta pequeña en el centro de r (para llegar a una ficha)
function shrink(r, like) {
  const w = Math.min(r.width * 0.5, 34);
  const h = w * ((like.height || 1.4) / (like.width || 1));
  return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - h / 2, width: w, height: h, right: 0, bottom: 0 };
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

// Vuelo en arco de una carta: sube hacia ti a mitad de camino, aterriza con su giro (rot) y rebota un poco.
// flipTo: lo que se ve al darle la vuelta al llegar (de boca abajo a boca arriba o al revés).
function fly(iid, from, proto, to, hideTarget, { rot = 0, flipTo = null, delay = 0, fade = false } = {}) {
  const box = cloneBox(from, proto);
  if (hideTarget) {
    flying.add(iid);
    hideSync();
  }
  const { dx, dy, s } = delta(from, to);
  const lift = Math.min(140, 50 + Math.hypot(dx, dy) / 4);
  const dur = flipTo ? FLY_MS - 140 : FLY_MS;
  const at = (x, y, sc, r, extra = '') => `translate(${x}px, ${y}px) scale(${sc}) rotate(${r}deg)${extra}`;
  const a = box.animate(
    [
      { transform: at(0, 0, 1, 0), opacity: 1 },
      { transform: at(dx / 2, dy / 2 - lift, ((1 + s) / 2) * 1.15, rot ? rot / 2 : dx >= 0 ? 7 : -7), offset: 0.5 },
      { transform: at(dx, dy, s * 1.05, rot), offset: 0.84 },
      { transform: at(dx, dy - 5, s * 1.02, rot), offset: 0.93 },
      { transform: at(dx, dy, s, rot), opacity: fade ? 0.25 : 1 },
    ],
    { duration: dur, delay, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' }
  );
  const end = () => {
    box.remove();
    flying.delete(iid);
    hideSync();
  };
  a.oncancel = end;
  a.onfinish = () => {
    if (!flipTo) return end();
    // Se da la vuelta al llegar: media vuelta, cambia la cara y termina de girar
    const base = at(dx, dy, s, rot);
    box.animate([{ transform: `${base} rotateY(0deg)` }, { transform: `${base} rotateY(90deg)` }], { duration: 70, fill: 'forwards' }).onfinish = () => {
      box.replaceChildren(flipTo);
      const b = box.animate([{ transform: `${base} rotateY(-90deg)` }, { transform: `${base} rotateY(0deg)` }], { duration: 70, fill: 'forwards' });
      b.onfinish = end;
      b.oncancel = end;
    };
  };
}

// ---------- barajar ----------
// Las cartas de la biblioteca se separan a un lado y a otro (las pares y las impares), suben un poco hacia ti, se
// cruzan y vuelven a la pila, dos veces seguidas, en un segundo. Se anima cada capa de la pila de verdad. Si el
// tablero de ese jugador no se ve, una pila pequeña hace lo mismo sobre su ficha.
const RIFFLE_MS = 1000;
function riffleKeys(base, s) {
  const out = (dx, z, r) => `${base} translate3d(${s * dx}px, 0, ${z}px) rotateZ(${s * r}deg)`;
  return [
    { transform: base },
    { transform: out(36, 18, 10), offset: 0.15 },
    { transform: out(-14, 30, -4), offset: 0.3 },
    { transform: base, offset: 0.5 },
    { transform: out(36, 18, 10), offset: 0.65 },
    { transform: out(-14, 30, -4), offset: 0.8 },
    { transform: base },
  ];
}
function riffle(pid) {
  const at = zoneEl('library', pid);
  if (!at) return;
  if (at.classList.contains('zpile')) {
    const L = [...at.querySelectorAll('.pl')];
    L.forEach((c, i) => {
      const base = c.style.transform || 'none';
      c.animate(riffleKeys(base === 'none' ? '' : base, i % 2 ? 1 : -1), { duration: RIFFLE_MS, easing: 'ease-in-out', delay: (L.length - i) * 6 });
    });
    return;
  }
  // Sobre la ficha del rival
  const r = at.getBoundingClientRect();
  if (!r.width) return;
  const w = 22;
  const h = w * 1.396;
  const box = document.createElement('div');
  box.className = 'riffle';
  Object.assign(box.style, { left: `${r.left + r.width / 2 - w / 2}px`, top: `${r.top + r.height / 2 - h / 2}px`, width: `${w}px`, height: `${h}px` });
  const N = 8;
  const anims = [];
  for (let i = 0; i < N; i++) {
    const c = document.createElement('span');
    c.className = backOf(pid);
    const base = `translate3d(0, ${-i * 0.5}px, ${i * 0.8}px)`;
    c.style.transform = base;
    box.appendChild(c);
    anims.push(c.animate(riffleKeys(base, i % 2 ? 1 : -1), { duration: RIFFLE_MS, easing: 'ease-in-out', delay: (N - i) * 6, fill: 'both' }));
  }
  document.body.appendChild(box);
  Promise.all(anims.map((a) => a.finished))
    .catch(() => {})
    .finally(() => box.remove());
}

// Del campo al cementerio: si es una criatura, su resistencia baja hasta 0 mientras tiembla (salvo que ya se
// haya visto bajar en el combate) y después se desvanece camino del cementerio. Si no es una criatura, solo se
// desvanece. (Si era una ficha, se desvanece donde está.)
async function deathAnim(iid, from, proto, dest, o, countdown, wait0 = 0) {
  const box = cloneBox(from, proto, `fade ${o.cre ? 'dying' : ''}`);
  const pile = dest?.classList.contains('zpile');
  if (pile) {
    flying.add(iid);
    hideSync();
  }
  try {
    if (wait0) await wait(wait0);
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
    // Se apaga...
    await box.animate([{ filter: 'none', opacity: 1 }, { filter: 'grayscale(1) brightness(.55)', opacity: 0.95 }], { duration: 380, fill: 'forwards' }).finished;
    // ...y vuela al cementerio: aterriza en la cima de la pila con su giro (o se desvanece donde está, si era una
    // ficha; si el cementerio no se ve, se desvanece camino de la ficha de su dueño)
    const to = dest?.isConnected ? (pile ? pileTop(dest) : dest).getBoundingClientRect() : null;
    const { dx, dy, s } = to ? delta(from, to) : { dx: 0, dy: 0, s: 1 };
    const rot = cardTilt(iid);
    await box.animate(
      to && pile
        ? [
            { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 0.95, filter: 'grayscale(1) brightness(.55)' },
            { transform: `translate(${dx / 2}px, ${dy / 2 - 40}px) scale(${((1 + s) / 2) * 1.12}) rotate(${dx >= 0 ? 6 : -6}deg)`, opacity: 0.9, filter: 'grayscale(.6) brightness(.75)', offset: 0.5 },
            { transform: `translate(${dx}px, ${dy}px) scale(${s * 1.05}) rotate(${rot}deg)`, opacity: 1, filter: 'none', offset: 0.85 },
            { transform: `translate(${dx}px, ${dy - 4}px) scale(${s * 1.02}) rotate(${rot}deg)`, opacity: 1, filter: 'none', offset: 0.93 },
            { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(${rot}deg)`, opacity: 1, filter: 'none' },
          ]
        : to
        ? [
            { transform: 'translate(0,0) scale(1)', opacity: 0.95, filter: 'grayscale(1) brightness(.55)' },
            { transform: `translate(${dx / 2}px, ${dy / 2 - 40}px) scale(${(1 + s) / 2})`, opacity: 0.6, filter: 'grayscale(1) brightness(.55)', offset: 0.5 },
            { transform: `translate(${dx}px, ${dy}px) scale(${s * 0.8})`, opacity: 0, filter: 'grayscale(1) brightness(.55)' },
          ]
        : [{ transform: 'scale(1)', opacity: 0.95, filter: 'grayscale(1) brightness(.55)' }, { transform: 'scale(.85)', opacity: 0, filter: 'grayscale(1) brightness(.55)' }],
      { duration: FLY_MS, easing: 'cubic-bezier(.4,.1,.4,1)', fill: 'forwards' }
    ).finished;
  } catch {}
  box.remove();
  flying.delete(iid);
  hideSync();
}

// Del campo al exilio: se abre un portal y la carta se va girando a otra dimensión
async function portalAnim(from, proto, wait0 = 0) {
  const box = cloneBox(from, proto, 'exiling');
  if (wait0) await wait(wait0);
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
function tapAnim(iid, tapped, wait = 0) {
  const el = cardEl('battlefield', iid);
  if (!el) return;
  el.classList.remove('anim-tap', 'anim-untap');
  void el.offsetWidth; // reinicia la animación
  // Con espera, se ve sin girar hasta que empieza (animation-fill-mode: backwards)
  el.style.animationDelay = wait ? `${wait}ms` : '';
  el.classList.add(tapped ? 'anim-tap' : 'anim-untap');
  setTimeout(() => {
    const x = cardEl('battlefield', iid);
    x?.classList.remove('anim-tap', 'anim-untap');
    if (x) x.style.animationDelay = '';
  }, 650 + wait);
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
