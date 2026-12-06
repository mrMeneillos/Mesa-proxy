// Chat de voz, chat de texto y Discord del grupo en la interfaz.
//   · Barra de arriba (junto al circulito de la música): auriculares (unirse / salir del chat de voz), micrófono
//     (abierto o tachado en rojo; con «Pulsar para hablar», se habla mientras se mantiene) y bocadillo del chat con
//     los mensajes sin leer. En el móvil en vertical, por espacio, al unirte el micrófono ocupa el sitio de los
//     auriculares (se sale desde Menú › Voz).
//   · Fichas de los jugadores: auriculares (está en la voz), micrófono tachado (silenciado), aviso si no hay conexión
//     de voz con él y un aro que se ilumina mientras habla.
//   · Menú ☰ (y Menú en vertical) › Voz: quién está en la voz, volumen de 0 a 100 % y silenciar solo para ti (se
//     recuerda por nombre en el móvil) y el botón del Discord del grupo.
//   · Chat de texto: panel flotante (en el móvil, una hoja desde abajo que no tapa la mano). Los mensajes se pintan
//     siempre con textContent (nunca como HTML) y los enlaces no se pueden tocar. Solo duran lo que dura la sala.
import { S, A, toast, afterRender, escClosers } from './core.js';
import { esc } from '../util.js';
import { ico, iconBtn } from './iconos.js';
import * as store from '../store.js';
import * as voz from '../voz.js';
import { CHAT_MAX, CHAT_GAP, CHAT_KEEP, VOZ_MAX, limpiarDiscord } from '../charla.js';
import { PALETTE, colorIndex } from '../colors.js';
import { sfxVol } from './sfx.js';

const C = { list: [], unread: 0, open: false, room: null, lastSent: 0, offs: [] };
const hayCom = () => !!S.room && !S.room.offline;
const me = () => S.room?.me;
function nombre(pid) {
  const r = S.room;
  return r?.view?.players?.find((p) => p.id === pid)?.name || (r?.lobbyView || r?.lobby)?.seats?.find((s) => s.id === pid)?.name || 'Jugador';
}
const touch = () => matchMedia('(pointer: coarse)').matches;

// ---------- la sala ----------
// Al entrar en una sala (room.js): el chat empieza vacío
export function conectarSala(room) {
  for (const f of C.offs) f();
  C.list = [];
  C.unread = 0;
  C.room = room;
  cerrarChat();
  C.offs = [room.on('chat', recibir), room.on('voces', pintar), room.on('error', () => room.closed && voz.salirDeSala(room))];
}
// Al salir de la sala: fuera de la voz (se para el micrófono) y el chat se olvida
export function dejarSala(room) {
  voz.salirDeSala(room);
  if (room && C.room !== room) return;
  for (const f of C.offs) f();
  C.offs = [];
  C.list = [];
  C.unread = 0;
  C.room = null;
  cerrarChat();
  document.getElementById('chatNote')?.remove();
}

voz.on('cambio', () => pintar());
voz.on('habla', () => aros());
voz.on('aviso', (m, k) => toast(m, k || 'warn'));

// ---------- botones de la barra de arriba ----------
function micBtn() {
  const m = voz.muteado();
  const nomic = voz.sinMic();
  const p = voz.ptt() && !nomic;
  const label = nomic ? 'Sin micrófono: solo escuchas' : p ? (m ? 'Mantén pulsado para hablar' : 'Hablando…') : m ? 'Activar el micrófono' : 'Silenciar el micrófono';
  return iconBtn(m ? 'micOff' : 'mic', label, `data-a="vozMic" ${p ? 'data-ptt="1"' : ''}`, { cls: `vz-mic ${m ? 'muted' : ''} ${nomic ? 'nomic' : ''}` });
}
function botones(where) {
  if (!hayCom()) return '';
  const on = voz.activo();
  const out = [];
  if (!(on && where === 'top')) out.push(iconBtn(on ? 'headphonesOff' : 'headphones', on ? 'Salir del chat de voz' : 'Unirse al chat de voz', 'data-a="vozToggle"', { cls: `vz-join ${on ? 'on' : ''} ${voz.uniendo() ? 'busy' : ''}` }));
  if (on) out.push(micBtn());
  out.push(iconBtn('msg', C.unread ? `Chat (${C.unread} sin leer)` : 'Chat', 'data-a="chatOpen"', { cls: `chat-btn ${C.open ? 'on' : ''}`, badge: C.unread || '' }));
  return out.join('');
}
// where: 'hud' (móvil girado y PC), 'top' (móvil en vertical) o 'lobby' (sala de espera)
export const comHtml = (where) => (hayCom() ? `<span class="com-btns w-${where}" data-where="${where}">${botones(where)}</span>` : '');

// Marcas de voz en la ficha de un jugador (se actualizan sin repintar la pantalla)
function marcas(pid) {
  const r = S.room;
  const v = r?.voces?.[pid];
  if (!v) return '';
  const est = pid !== r.me && voz.activo() ? voz.estadoDe(pid) : '';
  const n = esc(nombre(pid));
  return `<i class="vzi" role="img" aria-label="${n} está en el chat de voz" title="En el chat de voz">${ico('headphones')}</i>${
    v.mute || v.nomic ? `<i class="vzi off" role="img" aria-label="${v.nomic ? 'Sin micrófono' : 'Micrófono silenciado'}" title="${v.nomic ? 'Sin micrófono' : 'Micrófono silenciado'}">${ico('micOff')}</i>` : ''
  }${est === 'fallo' || est === 'reintentando' ? `<i class="vzi warn" role="img" aria-label="Sin conexión de voz" title="Sin conexión de voz${est === 'fallo' ? ' (puede que su red necesite un servidor TURN)' : ': reintentando…'}">${ico('alert')}</i>` : ''}`;
}
export const vozMarca = (pid) => (hayCom() ? `<span class="vz" data-vz="${esc(pid)}">${marcas(pid)}</span>` : '');

// ---------- menú › Voz ----------
function fila(pid) {
  const n = nombre(pid);
  const est = voz.estadoDe(pid);
  const off = voz.silenciado(pid);
  const v = voz.volumen(pid);
  const state = est === 'fallo' ? `<button type="button" class="btn small" data-a="vozRetry" data-id="${esc(pid)}">Reintentar</button>` : est !== 'ok' ? '<small class="pulse">conectando…</small>' : '';
  return `<li class="vm-row ${off ? 'off' : ''}" data-pid="${esc(pid)}"><span class="vm-n"><b>${esc(n)}</b>${vozMarca(pid)}${state}</span>
    <div class="stepper">${iconBtn('minus', `Bajar el volumen de ${n}`, `data-a="vozVol" data-id="${esc(pid)}" data-d="-1"`)}<output aria-label="Volumen de ${esc(n)}">${v} %</output>${iconBtn('plus', `Subir el volumen de ${n}`, `data-a="vozVol" data-id="${esc(pid)}" data-d="1"`)}${iconBtn(off ? 'volumeOff' : 'volume', off ? `Volver a oír a ${n}` : `Silenciar a ${n} (solo para ti)`, `data-a="vozOff" data-id="${esc(pid)}" aria-pressed="${off}"`, { cls: off ? 'on' : '' })}</div></li>`;
}
function menuInner() {
  const r = S.room;
  const vs = r.voces || {};
  const on = voz.activo();
  const others = Object.keys(vs).filter((id) => id !== r.me);
  const list = on
    ? others.length
      ? `<ul class="vm-list">${others.map(fila).join('')}</ul>`
      : '<p class="hint">Aún no hay nadie más en la voz.</p>'
    : `<p class="hint">${others.length ? `En la voz: ${others.map((id) => esc(nombre(id))).join(', ')}.` : 'Nadie está en la voz todavía.'} El micrófono solo se pide al unirte.</p>`;
  return `<h3 class="vm-h">${ico('headphones')} Voz <small>${Object.keys(vs).length}/${VOZ_MAX}</small></h3>
    ${list}
    ${on && voz.sinMic() ? '<p class="hint">Sin micrófono: oyes a los demás, pero ellos no te oyen.</p>' : ''}
    <button type="button" class="btn block" data-a="vozToggle">${ico(on ? 'headphonesOff' : 'headphones')} ${on ? 'Salir del chat de voz' : 'Unirse al chat de voz'}</button>
    ${discordBlock()}`;
}
export const vozMenuHtml = () => (hayCom() ? `<section class="voz-menu" data-voz-menu>${menuInner()}</section>` : '');

// ---------- Discord del grupo ----------
// El tuyo (Ajustes › Partida) o, si no has puesto ninguno, el del anfitrión de la sala
export const discordUrl = () => limpiarDiscord(store.settings().discord) || limpiarDiscord(S.room?.lobbyView?.discord || '');
export const discordBtn = (cls = '') => iconBtn('discord', 'Abrir el Discord del grupo', 'data-a="discordOpen"', { cls: `dc-btn ${cls}` });
function discordBlock() {
  return discordUrl()
    ? `<button type="button" class="btn block dc-block" data-a="discordOpen">${ico('discord')} Abrir el Discord del grupo</button>`
    : '<p class="hint">Para tener aquí el botón del Discord del grupo, pon su enlace en Ajustes › Partida.</p>';
}
A.discordOpen = () => {
  const u = discordUrl();
  if (!u) {
    toast('Pon el enlace del Discord del grupo en Ajustes › Partida', 'warn');
    return A.openSettings?.({ tab: 'partida' });
  }
  window.open(u, '_blank', 'noopener,noreferrer');
};

// ---------- acciones ----------
A.vozToggle = () => {
  if (voz.activo()) voz.salir();
  else voz.unirse(S.room); // en el mismo toque (el iPhone lo exige para el micrófono)
};
A.vozMic = (ds) => {
  if (ds.ptt || voz.sinMic()) {
    if (voz.sinMic()) toast('No se ha podido usar el micrófono: revisa el permiso del navegador', 'warn');
    return;
  }
  voz.silenciarme(!voz.silenciadoPorMi());
};
A.vozVol = (ds, el) => {
  const v = voz.volumenDe(ds.id, voz.volumen(ds.id) + parseInt(ds.d, 10));
  const o = el.closest('.stepper')?.querySelector('output');
  if (o) o.textContent = `${v} %`;
};
A.vozOff = (ds) => voz.silenciarA(ds.id);
A.vozRetry = (ds) => voz.reintentar(ds.id);

// Pulsar para hablar: mantener el botón del micrófono (móvil) o la tecla V (PC)
let held = null;
document.addEventListener(
  'pointerdown',
  (e) => {
    const b = e.target.closest?.('[data-a=vozMic][data-ptt]');
    if (!b || e.button !== 0) return;
    held = e.pointerId;
    voz.hablar(true);
  },
  true
);
const suelta = (e) => {
  if (held == null || e.pointerId !== held) return;
  held = null;
  voz.hablar(false);
};
document.addEventListener('pointerup', suelta, true);
document.addEventListener('pointercancel', suelta, true);
let keyV = false;
const editable = (t) => !!t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable=true]');
window.addEventListener('keydown', (e) => {
  if ((e.key !== 'v' && e.key !== 'V') || e.repeat || e.ctrlKey || e.metaKey || e.altKey || editable(e.target)) return;
  if (!voz.activo() || !voz.ptt()) return;
  e.preventDefault();
  keyV = true;
  voz.hablar(true);
});
window.addEventListener('keyup', (e) => {
  if ((e.key !== 'v' && e.key !== 'V') || !keyV) return;
  keyV = false;
  voz.hablar(false);
});
window.addEventListener('blur', () => {
  held = null;
  keyV = false;
  voz.hablar(false);
});

// ---------- repintar lo de la voz sin repintar la pantalla ----------
function pintar() {
  document.querySelectorAll('.com-btns').forEach((el) => {
    const html = botones(el.dataset.where);
    if (el._html === html) return;
    el._html = html;
    // Mismos botones: se cambian en su sitio (si no, el botón que se mantiene pulsado desaparecería bajo el dedo)
    const t = document.createElement('span');
    t.innerHTML = html;
    const a = [...el.children];
    const b = [...t.children];
    if (a.length === b.length && a.every((x, i) => x.dataset.a === b[i].dataset.a)) {
      a.forEach((x, i) => {
        for (const at of ['class', 'aria-label', 'data-tip']) x.setAttribute(at, b[i].getAttribute(at) || '');
        x.toggleAttribute('data-ptt', b[i].hasAttribute('data-ptt'));
        if (b[i].hasAttribute('data-ptt')) x.dataset.ptt = '1';
        x.innerHTML = b[i].innerHTML;
      });
    } else el.replaceChildren(...b);
  });
  document.querySelectorAll('[data-vz]').forEach((el) => (el.innerHTML = marcas(el.dataset.vz)));
  if (hayCom()) document.querySelectorAll('[data-voz-menu]').forEach((el) => (el.innerHTML = menuInner()));
  aros();
}

// El aro de quien habla: alrededor de su ficha (y de su vida en el tapete y de su nombre en la sala de espera)
function aros() {
  const on = new Set(hayCom() ? Object.keys(S.room.voces || {}).filter((pid) => voz.hablando(pid)) : []);
  document.querySelectorAll('#app .habla').forEach((el) => {
    const id = el.dataset.id || el.closest('[data-id]')?.dataset.id;
    if (!on.has(id)) el.classList.remove('habla');
  });
  for (const pid of on) {
    const q = CSS.escape(pid);
    document.querySelectorAll(`#app .pchip[data-id="${q}"], #app .side[data-id="${q}"] .avatar, #app .por[data-id="${q}"], #app .seats li[data-id="${q}"]`).forEach((el) => el.classList.add('habla'));
  }
}

// ---------- chat de texto ----------
function panel() {
  let el = document.getElementById('chatPanel');
  if (el) return el;
  el = document.createElement('section');
  el.id = 'chatPanel';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Chat de la sala');
  el.innerHTML = `<header class="cp-h"><b>${ico('msg')} Chat</b><span class="cp-dc"></span><button type="button" class="rbtn sm" data-a="chatClose" aria-label="Cerrar el chat" data-tip="Cerrar el chat">${ico('x')}</button></header>
    <ol class="cp-list" aria-live="polite"></ol>
    <p class="cp-empty hint">Los mensajes solo duran lo que dura la sala.</p>
    <form class="cp-form" data-submit="chatSend" novalidate>
      <input name="t" type="text" maxlength="${CHAT_MAX}" autocomplete="off" enterkeyhint="send" placeholder="Escribe un mensaje" aria-label="Mensaje">
      <button class="rbtn cp-send" aria-label="Enviar" data-tip="Enviar">${ico('send')}</button>
    </form>`;
  document.body.appendChild(el);
  return el;
}
const hora = (t) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
// Un mensaje: todo con textContent (nunca HTML)
function itemEl(m) {
  const li = document.createElement('li');
  li.className = `cp-m ${m.pid === me() ? 'mine' : ''}`;
  const t = document.createElement('time');
  t.textContent = hora(m.at);
  const b = document.createElement('b');
  b.textContent = m.pid === me() ? 'Tú' : m.name;
  b.style.color = PALETTE[colorIndex(m.color)].c;
  const sp = document.createElement('span');
  sp.className = 'cp-t';
  sp.textContent = m.txt;
  li.append(t, b, sp);
  return li;
}
function pintarLista() {
  const el = panel();
  const ol = el.querySelector('.cp-list');
  ol.replaceChildren(...C.list.map(itemEl));
  el.querySelector('.cp-empty').hidden = C.list.length > 0;
  ol.scrollTop = ol.scrollHeight;
}

export function abrirChat() {
  if (!hayCom()) return;
  const el = panel();
  C.open = true;
  C.unread = 0;
  el.hidden = false;
  el.querySelector('.cp-dc').innerHTML = discordUrl() ? discordBtn('sm') : '';
  pintarLista();
  colocar();
  document.getElementById('chatNote')?.remove();
  if (!touch()) setTimeout(() => el.querySelector('input')?.focus(), 30);
  pintar();
}
export function cerrarChat() {
  const el = document.getElementById('chatPanel');
  const was = C.open;
  C.open = false;
  if (el) {
    el.hidden = true;
    if (el.contains(document.activeElement)) document.activeElement.blur();
  }
  if (was) pintar();
}
A.chatOpen = () => (C.open ? cerrarChat() : abrirChat());
A.chatClose = () => cerrarChat();
A.chatSend = (f) => {
  const inp = f.elements.t;
  const txt = inp.value.trim();
  if (!txt || !S.room) return;
  const hint = (m) => {
    toast(m, 'warn');
  };
  if (txt.length > CHAT_MAX) return hint(`Como mucho ${CHAT_MAX} caracteres`);
  if (Date.now() - C.lastSent < CHAT_GAP) return hint('Espera un segundo entre mensaje y mensaje');
  C.lastSent = Date.now();
  S.room.decir(txt);
  inp.value = '';
};
escClosers.push({ p: 1.5, fn: () => (C.open ? (cerrarChat(), true) : false) });

function recibir(m) {
  C.list.push(m);
  if (C.list.length > CHAT_KEEP) C.list.shift();
  if (C.open) {
    const el = panel();
    const ol = el.querySelector('.cp-list');
    ol.appendChild(itemEl(m));
    while (ol.children.length > CHAT_KEEP) ol.firstChild.remove();
    el.querySelector('.cp-empty').hidden = true;
    ol.scrollTop = ol.scrollHeight;
    return;
  }
  if (m.pid === me()) return;
  C.unread++;
  nota(m);
  pitido();
  pintar();
}

// Aviso breve arriba: nombre y principio del mensaje (tocarlo abre el chat)
function nota(m) {
  document.getElementById('chatNote')?.remove();
  const el = document.createElement('button');
  el.id = 'chatNote';
  el.type = 'button';
  el.dataset.a = 'chatOpen';
  el.setAttribute('aria-label', `Mensaje de ${m.name}. Abrir el chat`);
  el.innerHTML = ico('msg');
  const b = document.createElement('b');
  b.textContent = `${m.name}:`;
  b.style.color = PALETTE[colorIndex(m.color)].c;
  const sp = document.createElement('span');
  sp.textContent = m.txt.length > 60 ? `${m.txt.slice(0, 58)}…` : m.txt;
  el.append(b, sp);
  el.style.top = `${barraAbajo() + 6}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

// Sonido corto al recibir un mensaje (Ajustes › Sonido; con el volumen de los efectos)
let actx = null;
function pitido() {
  if (store.settings().chatSound === false) return;
  const vol = sfxVol();
  if (!vol) return;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator();
    const g = actx.createGain();
    const t = actx.currentTime;
    o.type = 'sine';
    o.frequency.setValueAtTime(880, t);
    o.frequency.setValueAtTime(1175, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12 * (vol / 100) + 0.0001, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + 0.25);
  } catch {}
}

// ---------- dónde va el panel ----------
// Debajo de la barra de arriba y por encima de la mano (no la tapa). En el PC, flotando a la derecha, junto al panel
// derecho; en el móvil, una hoja desde abajo. Si no hay sitio (teclado abierto), ocupa hasta abajo.
function barraAbajo() {
  let b = 0;
  for (const el of document.querySelectorAll('#app :is(.hud, .hud-r, .g-top, .topbar)')) b = Math.max(b, el.getBoundingClientRect().bottom);
  return b;
}
function colocar() {
  const el = document.getElementById('chatPanel');
  if (!el || el.hidden) return;
  const vv = window.visualViewport;
  const H = vv ? Math.min(innerHeight, vv.height + vv.offsetTop) : innerHeight;
  const top = barraAbajo() + 6;
  let bottom = H - 6;
  const slots = [...document.querySelectorAll('#app .hand .hslot')].map((s) => s.getBoundingClientRect().top).filter((y) => y > top);
  if (slots.length) bottom = Math.min(bottom, Math.min(...slots) - 6);
  if (bottom - top < 170) bottom = H - 4;
  const sheet = touch() || innerWidth < 700;
  el.classList.toggle('as-sheet', sheet);
  el.classList.toggle('as-float', !sheet);
  if (sheet) {
    el.style.top = 'auto';
    el.style.right = '';
    el.style.bottom = `${Math.max(0, innerHeight - bottom)}px`;
    el.style.maxHeight = `${Math.max(150, bottom - top)}px`;
  } else {
    const rp = document.querySelector('#app .game.arena .rp')?.getBoundingClientRect();
    el.style.top = `${top}px`;
    el.style.bottom = 'auto';
    el.style.right = `${rp && rp.width ? Math.max(8, innerWidth - rp.left + 8) : 8}px`;
    el.style.maxHeight = `${Math.max(150, Math.min(520, bottom - top))}px`;
  }
}
addEventListener('resize', () => requestAnimationFrame(colocar));
window.visualViewport?.addEventListener('resize', () => requestAnimationFrame(colocar));

afterRender.push(() => {
  // Fuera de la sala y de la partida no hay chat
  if (!hayCom() || !['game', 'lobby'].includes(S.screen)) {
    if (C.open) cerrarChat();
  } else colocar();
  aros();
});

// Para las pruebas en Chrome (tests/e2e/charla.py)
if (typeof window !== 'undefined') window.__voz = { debug: voz.debug, chat: () => ({ open: C.open, unread: C.unread, n: C.list.length }) };
