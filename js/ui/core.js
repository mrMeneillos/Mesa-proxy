// Núcleo de la interfaz: estado, renderizado, eventos, hojas (paneles inferiores), avisos y diálogos.
import { esc } from '../util.js';
import { symbolUrl, shownText } from '../cardinfo.js';
import { layoutFor } from '../layout.js';
import { refreshArrows } from './arrows.js';
import { P as TI, ico } from './iconos.js';

export const S = {
  screen: 'home',
  p: {},
  room: null,
  sheets: [], // pila de hojas abiertas [{type, ...}]
  toasts: [],
  viewPid: null,
  lastLogSeen: 0,
  layout: 'tall', // tall | wide | split (ver layout.js)
};

export const SCREENS = {};
export const SHEETS = {};
export const A = {}; // manejadores de acciones de la interfaz (data-a / data-in / data-lp)

const $ = (s) => document.querySelector(s);

export function go(screen, p = {}) {
  S.screen = screen;
  S.p = p;
  S.sheets = [];
  if (location.hash !== '#' + screen && ['home', 'decks', 'search', 'settings'].includes(screen)) history.replaceState(null, '', '#' + screen);
  render();
  window.scrollTo(0, 0);
}

// ---------- hojas ----------
export function openSheet(type, data = {}) {
  S.sheets.push({ type, ...data });
  renderSheet();
}
export function closeSheet(all = false) {
  if (all) S.sheets = [];
  else S.sheets.pop();
  renderSheet();
}
export const topSheet = () => S.sheets[S.sheets.length - 1];

// ---------- renderizado ----------
function keepScroll(root, fn) {
  const saved = {};
  root.querySelectorAll('[data-keep]').forEach((el) => (saved[el.dataset.keep] = [el.scrollLeft, el.scrollTop]));
  fn();
  root.querySelectorAll('[data-keep]').forEach((el) => {
    const s = saved[el.dataset.keep];
    if (s) {
      el.scrollLeft = s[0];
      el.scrollTop = s[1];
    }
  });
}

export const layoutNow = () => layoutFor(innerWidth, innerHeight);

// Otros módulos (p. ej. la música) se enganchan aquí para actuar tras cada pintado (pantalla u hoja), sin importarse en bucle
export const afterRender = [];
export const beforeRender = []; // antes de cambiar el DOM (p. ej. para apuntar dónde estaban las cartas)

// En la partida, si hay un dedo (o el ratón) pulsado, el repintado espera a que se suelte (como mucho 0,6 s): si no,
// un estado que llega justo entre pulsar y soltar sustituye el botón pulsado y el toque se pierde.
let pressing = false;
let pending = null;
let pressT = 0;
function flushPress() {
  pressing = false;
  clearTimeout(pressT);
  if (!pending) return;
  const o = pending;
  pending = null;
  render(o);
}
document.addEventListener(
  'pointerdown',
  () => {
    pressing = true;
    clearTimeout(pressT);
    pressT = setTimeout(flushPress, 600);
  },
  true
);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => setTimeout(flushPress, 0), true);

export function render(opts = {}) {
  if (pressing && S.screen === 'game' && document.body.dataset.screen === 'game') {
    pending = { ...(pending || {}), ...opts };
    return;
  }
  pending = null;
  for (const h of beforeRender) h();
  const scr = SCREENS[S.screen] || SCREENS.home;
  const app = $('#app');
  S.layout = layoutNow();
  document.body.dataset.layout = S.layout;
  keepScroll(app, () => {
    app.innerHTML = scr.html();
  });
  document.body.dataset.screen = S.screen;
  scr.after?.();
  renderSheet(opts);
  refreshArrows();
}

export function renderSheet(opts = {}) {
  paintSheet(opts);
  for (const h of afterRender) h();
}
function paintSheet(opts) {
  const box = $('#sheet');
  const sh = topSheet();
  if (!sh) {
    box.innerHTML = '';
    box.className = '';
    return;
  }
  const def = SHEETS[sh.type];
  if (!def) return;
  // Si la hoja tiene campos de texto y la actualización viene de la red, no la redibujamos
  if (opts.fromNet && def.form && box.dataset.type === sh.type && box.firstChild) return;
  keepScroll(box, () => {
    box.innerHTML = `<div class="scrim" data-a="sheetClose"></div><section class="sheet ${def.wide ? 'wide' : ''} ${(typeof def.cls === 'function' ? def.cls(sh) : def.cls) || ''}" role="dialog" aria-modal="${sh.pin ? 'false' : 'true'}">
      <header class="sheet-h"><h2>${def.title ? esc(def.title(sh)) : ''}</h2><button class="icon-btn" data-a="sheetClose" aria-label="Cerrar">${icon('x')}</button></header>
      <div class="sheet-b" data-keep="sheet-${sh.type}">${def.html(sh)}</div></section>`;
  });
  // pin: una ventana que no tapa la mesa (sin capa oscura; el clic fuera la cierra, ver game.js)
  box.className = sh.pin ? 'open pin' : 'open';
  box.dataset.type = sh.type;
  def.after?.(sh);
}

// ---------- avisos ----------
// pid: el aviso es de un rival; tocarlo enseña su tapete
export function toast(msg, kind = '', { pid = null } = {}) {
  const t = { id: Math.random(), msg, kind, pid };
  S.toasts.push(t);
  if (S.toasts.length > 3) S.toasts.shift();
  renderToasts();
  setTimeout(() => {
    S.toasts = S.toasts.filter((x) => x !== t);
    renderToasts();
  }, kind === 'err' || kind === 'ow' ? 4000 : kind === 'trig' ? 4500 : 2800);
}
function renderToasts() {
  // Cada aviso con su símbolo: disparo (rayo), aviso de reglas (triángulo), error (aspa)
  const sym = { trig: 'bolt', warn: 'alert', ow: 'alert', err: 'x', split: 'swords' };
  $('#toasts').innerHTML = S.toasts.map((t) => `<div class="toast ${t.kind} ${t.pid ? 'to-p' : ''}" ${t.pid ? `data-a="viewP" data-id="${esc(t.pid)}" role="button" tabindex="0"` : ''}>${sym[t.kind] ? ico(sym[t.kind], 'tsym') : ''}${t.kind === 'trig' ? '<b>Disparo</b> ' : ''}${esc(t.msg)}</div>`).join('');
}

// ---------- diálogos (sustituyen a prompt/confirm) ----------
// fields: [{k, label, type:'text'|'number', value, placeholder}]
export function ask({ title, text = '', fields = [], ok = 'Aceptar', cancel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const box = $('#dialog');
    box.innerHTML = `<div class="scrim"></div><form class="dialog" novalidate>
      <h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      ${fields
        .map(
          (f, i) => `<label class="field"><span>${esc(f.label)}</span>
        ${f.type === 'textarea' ? `<textarea name="${esc(f.k)}" rows="4" placeholder="${esc(f.placeholder || '')}">${esc(f.value ?? '')}</textarea>` : `<input name="${esc(f.k)}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}" ${f.type === 'number' ? 'inputmode="numeric"' : ''} autocomplete="off" ${i === 0 ? 'autofocus' : ''}>`}</label>`
        )
        .join('')}
      <div class="row end">${cancel ? `<button type="button" class="btn ghost" data-x="0">${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'danger' : 'primary'}" data-x="1">${esc(ok)}</button></div></form>`;
    box.className = 'open';
    const form = box.querySelector('form');
    const done = (v) => {
      box.className = '';
      box.innerHTML = '';
      resolve(v);
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const out = {};
      for (const f of fields) out[f.k] = form.elements[f.k].value;
      done(fields.length ? out : true);
    };
    box.querySelector('[data-x="0"]')?.addEventListener('click', () => done(null));
    box.querySelector('.scrim').addEventListener('click', () => done(null));
    setTimeout(() => form.querySelector('input,textarea')?.focus(), 50);
  });
}
export const confirmDlg = (title, text, ok = 'Sí', danger = false) => ask({ title, text, ok, danger });

// Elegir una de varias opciones: options [{v, label, primary}]. Devuelve la v elegida o null (Cancelar o tocar fuera).
export function choose({ title, text = '', options = [], cancel = 'Cancelar' }) {
  return new Promise((resolve) => {
    const box = $('#dialog');
    box.innerHTML = `<div class="scrim"></div><div class="dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      <div class="row end wrap">${cancel ? `<button type="button" class="btn ghost" data-x="">${esc(cancel)}</button>` : ''}${options.map((o, i) => `<button type="button" class="btn ${o.primary ? 'primary' : ''}" data-x="${i}">${esc(o.label)}</button>`).join('')}</div></div>`;
    box.className = 'open';
    const done = (v) => {
      box.className = '';
      box.innerHTML = '';
      resolve(v);
    };
    box.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => done(b.dataset.x === '' ? null : options[+b.dataset.x].v)));
    box.querySelector('.scrim').addEventListener('click', () => done(null));
    setTimeout(() => box.querySelector('.btn.primary')?.focus(), 50);
  });
}

// ---------- eventos ----------
let suppressClick = false;
// Con qué se tocó lo último: 'mouse' (ordenador) o 'touch'/'pen' (móvil): un clic y un toque hacen cosas distintas
let lastPtr = 'touch';
export const lastPointer = () => lastPtr;
// El clic que llega justo después de una pulsación larga no debe activar el botón (ver tips.js)
let suppressT = 0;
export function swallowClick(ms = 600) {
  suppressClick = true;
  clearTimeout(suppressT);
  suppressT = setTimeout(() => (suppressClick = false), ms);
}
let lp = null;
// Una pulsación larga ya ha hecho lo suyo (abrir el menú o la carta en grande): el clic que llega al levantar el dedo,
// por mucho que se haya mantenido, no cuenta (si no, tocaría lo que haya aparecido debajo, como «Lanzar»)
let lpFired = false;

export function initEvents() {
  // El clic que hay que ignorar se para antes que nada (en la captura): también el de los paneles con su propio
  // manejador de clic (la carta ampliada se cierra al tocar fuera)
  window.addEventListener(
    'click',
    (e) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-a]');
    if (!el || el.disabled) return;
    const fn = A[el.dataset.a];
    if (fn) {
      e.preventDefault();
      fn(el.dataset, el, e);
    }
  });
  const onInput = (e) => {
    const el = e.target.closest('[data-in]');
    if (!el) return;
    const fn = A[el.dataset.in];
    if (fn) fn(el.value, el, e);
  };
  document.addEventListener('input', onInput);
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-ch]');
    if (el && A[el.dataset.ch]) A[el.dataset.ch](el.type === 'checkbox' ? el.checked : el.value, el, e);
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-submit]');
    if (f) {
      e.preventDefault();
      A[f.dataset.submit]?.(f, e);
    }
  });
  // Pulsación larga (data-lp): abre el menú completo de una carta. Con ratón, también el clic derecho.
  document.addEventListener('pointerdown', (e) => {
    lastPtr = e.pointerType;
    lpFired = false;
    // Con ratón el menú sale con el clic derecho: mantener pulsado y mover tiene que arrastrar, no abrir el menú
    if (e.button !== 0 || e.pointerType === 'mouse') return;
    const el = e.target.closest('[data-lp]');
    if (!el) return;
    const x = e.clientX;
    const y = e.clientY;
    lp = {
      x,
      y,
      t: setTimeout(() => {
        lp = null;
        lpFired = true;
        suppressClick = true;
        clearTimeout(suppressT);
        navigator.vibrate?.(15);
        A[el.dataset.lp]?.(el.dataset, el);
      }, 450),
    };
  });
  const cancelLp = () => {
    if (lp) clearTimeout(lp.t);
    lp = null;
  };
  document.addEventListener('pointerup', () => {
    cancelLp();
    if (lpFired) swallowClick(500);
    lpFired = false;
  });
  document.addEventListener('pointercancel', () => {
    cancelLp();
    if (lpFired) swallowClick(500);
    lpFired = false;
  });
  document.addEventListener('pointermove', (e) => {
    if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) cancelLp();
  });
  document.addEventListener('contextmenu', (e) => {
    const el = e.target.closest('[data-lp]');
    if (el && lastPtr === 'mouse' && A[el.dataset.lp]) {
      e.preventDefault();
      cancelLp();
      A[el.dataset.lp](el.dataset, el);
      return;
    }
    if (e.target.closest('[data-lp], .cd, .card-img')) e.preventDefault();
  });
  // Al girar el móvil o cambiar el tamaño de la ventana se recoloca la pantalla (sin tocar formularios abiertos)
  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      const scr = SCREENS[S.screen];
      if (layoutNow() !== S.layout) {
        if (scr?.relayout) render({ fromNet: true });
        else document.body.dataset.layout = S.layout = layoutNow();
      }
      scr?.resized?.();
    }, 120);
  });
  // Esc cierra una sola cosa cada vez, por este orden: la carta ampliada, las hojas y los ajustes, el panel de ayuda,
  // el de la música y el menú ☰ (cada módulo se apunta en escClosers con su prioridad)
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('#dialog').className === 'open') return;
    for (const c of [...escClosers].sort((a, b) => a.p - b.p)) {
      if (c.fn()) {
        e.preventDefault();
        return;
      }
    }
  });
}

A.sheetClose = () => closeSheet();
// p: 1 carta ampliada · 2 hojas y ajustes · 3 ayuda de la fase · 4 música · 5 menú ☰
export const escClosers = [{ p: 2, fn: () => (topSheet() ? (closeSheet(), true) : false) }];
A.go = (ds) => go(ds.to, ds.id ? { id: ds.id } : {});

// ---------- piezas comunes ----------
const ICONS = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  hand: '<path d="M7 11V6.5a1.5 1.5 0 013 0V11m0-5.5V5a1.5 1.5 0 013 0v6m0-4.5a1.5 1.5 0 013 0V12m0-3a1.5 1.5 0 013 0v5a7 7 0 01-7 7h-1a6 6 0 01-5-2.7L4 15a1.6 1.6 0 012.6-1.8L8 15"/>',
  lib: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 7h6"/>',
  grave: '<path d="M7 21V10a5 5 0 0110 0v11M5 21h14M10 13h4M12 11v5"/>',
  exile: '<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6M12 17h.01"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" stroke-width="3"/>',
  crown: '<path d="M4 18h16l-1.5-9-4.5 4-2-6-2 6-4.5-4z"/>',
  share: '<path d="M12 4v11M8 8l4-4 4 4M5 14v5h14v-5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  stack: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
  dot: '<circle cx="12" cy="12" r="4" fill="currentColor"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/>',
};
// Los de la partida y la portada son los mismos dibujos que js/ui/iconos.js (Tabler Icons)
Object.assign(ICONS, { menu: TI.menu, undo: TI.undo, gear: TI.gear, cap: TI.school, expand: TI.maximize, shrink: TI.minimize, help: TI.help, history: TI.history, x: TI.x });
export const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

// Texto con símbolos de maná {R}{2} como imágenes
export function symText(s) {
  return esc(s || '')
    .replace(/\{([^}]{1,6})\}/g, (m, x) => `<img class="sym" src="${symbolUrl(x)}" alt="{${esc(x)}}" loading="lazy">`)
    .replace(/\n/g, '<br>');
}

// Nombre, coste, tipo y texto de una cara de carta. Si está en castellano se enseña lo impreso
// y, plegado, el texto oficial en inglés (el que usa la app para las reglas).
export function faceHtml(f) {
  const t = shownText(f);
  return `<p class="tl"><b>${esc(t.name)}</b><span class="mana">${symText(f.mana_cost || '')}</span></p><p class="ty">${esc(t.type)}</p><p class="ot">${symText(t.text)}</p>${
    t.oracle ? `<details class="oracle"><summary>Texto oficial en inglés</summary><p class="ot">${symText(t.oracle)}</p></details>` : ''
  }`;
}

export function backBar(title, to = 'home', extra = '') {
  return `<header class="topbar"><button class="icon-btn" data-a="go" data-to="${to}" aria-label="Volver">${icon('back')}</button><h1>${esc(title)}</h1>${extra}</header>`;
}
