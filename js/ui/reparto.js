// Panel «Repartir daño» (punto 16). Cuando una atacante tuya está bloqueada por dos o más criaturas (o arrolla),
// el motor espera (view.dmgSplit) y aquí se abre un panel junto a ella, sin taparla: una fila por cada criatura que
// recibe daño (miniatura, resistencia, daño ya marcado, «letal» al llegar), − y + de 44 px (mantener pulsado va más
// deprisa), una fila para el defensor si arrolla, «Repartir automático» y «Confirmar». Los avisos no bloquean.
// Los demás ven «Luis está repartiendo el daño…»; el anfitrión, si pasa un minuto o se desconecta, puede repartirlo
// automáticamente en su lugar. Lo aplica el anfitrión de una vez (acción «split» de js/engine.js).
import { S, SHEETS, A, openSheet, renderSheet, topSheet, closeSheet, toast, afterRender } from './core.js';
import { esc } from '../util.js';
import { imgOf, nameOf } from '../cardinfo.js';
import { autoSplit, splitTotal, splitWarnings } from '../reparto.js';
import { ico } from './iconos.js';
import { placeBeside } from './rapido.js';

const V = () => S.room?.view;
const R = () => S.room;
const def = (id) => (id ? S.room?.getDef(id) : null);
const act = (a) => R()?.do(a);
const pl = (id) => V()?.players.find((p) => p.id === id);
const WAIT_MS = 60000;

const pending = (v) => (v?.dmgSplit?.need || []).filter((x) => !v.dmgSplit.plans?.[x.src]);
const mineNow = (v) => pending(v).find((x) => x.ctrl === v.me);
const cardName = (iid) => {
  const c = V()?.cards[iid];
  const d = c && def(c.def);
  return d ? nameOf(d, c.face) : 'Carta';
};
const connected = (pid) => {
  const seats = R()?.isHost ? R().lobby?.seats : R()?.lobbyView?.seats;
  return seats?.find((s) => s.id === pid)?.connected !== false;
};

// ---------- aviso arriba: quién reparte (y, al anfitrión, el botón si nadie responde) ----------
let bar = null;
let tick = null;
let opened = ''; // la última petición que se abrió sola (si se cierra, se vuelve a abrir desde la pastilla)
function paint() {
  const v = V();
  const left = S.screen === 'game' ? pending(v) : [];
  if (!left.length) {
    bar?.remove();
    bar = null;
    clearInterval(tick);
    tick = null;
    if (topSheet()?.type === 'split' && !mineNow(v)) closeSheet(true);
    return;
  }
  const mine = mineNow(v);
  // (después de «Deshacer» se vuelve a abrir sola)
  const undone = [...(v.log || [])].reverse().find((e) => e.m?.startsWith('↶'))?.i || 0;
  const key = `${v.dmgSplit.step}:${v.dmgSplit.t}:${mine?.src || ''}:${undone}`;
  if (mine && opened !== key && topSheet()?.type !== 'split') {
    opened = key;
    openSheet('split', { src: mine.src, plan: null });
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'splitBar';
    bar.setAttribute('role', 'status');
    document.body.appendChild(bar);
  }
  tick ||= setInterval(paint, 1000);
  const others = [...new Set(left.filter((x) => x.ctrl !== v.me).map((x) => pl(x.ctrl)?.name || ''))];
  const late = Date.now() - v.dmgSplit.t > WAIT_MS || left.some((x) => !connected(x.ctrl));
  const hostBtn = R()?.isHost && others.length && late ? `<button class="btn small" data-a="splitAutoHost">${ico('bolt')} Repartir automático</button>` : '';
  const openBtn = mine && topSheet()?.type !== 'split' ? `<button class="btn small primary" data-a="splitOpen">${ico('swords')} Repartir</button>` : '';
  const txt = mine ? 'Tienes que repartir el daño de combate' : `${others.join(' y ')} ${others.length > 1 ? 'están' : 'está'} repartiendo el daño…`;
  bar.innerHTML = `${ico('swords')}<span>${esc(txt)}</span>${openBtn}${hostBtn}`;
  bar.hidden = topSheet()?.type === 'split';
}
afterRender.push(paint);
A.splitOpen = () => {
  const m = mineNow(V());
  if (m) openSheet('split', { src: m.src, plan: null });
};
A.splitAutoHost = () => act({ type: 'split', auto: true });

// Los demás ven el reparto en una notificación
let seen = 0;
afterRender.push(() => {
  const v = V();
  if (S.screen !== 'game' || !v?.log?.length) return;
  const last = v.log[v.log.length - 1].i;
  if (!seen) seen = last;
  for (const e of v.log) if (e.i > seen && e.by !== v.me && / reparte \d+ de daño de /.test(e.m)) toast(e.m, 'split');
  seen = Math.max(seen, last);
});

// ---------- el panel ----------
SHEETS.split = {
  title: () => 'Repartir daño',
  cls: () => (S.layout === 'tall' ? 'qpanel split-p' : S.layout === 'wide' ? 'qpanel up split-p' : 'qpanel pop split-p'),
  html(sh) {
    const v = V();
    const e = (v?.dmgSplit?.need || []).find((x) => x.src === sh.src);
    if (!e || v.dmgSplit.plans?.[e.src]) return '<p class="empty">Este daño ya está repartido.</p>';
    sh.plan ||= { c: Object.fromEntries(e.rows.map((r) => [r.c, 0])), def: 0 };
    const p = sh.plan;
    const left = e.power - splitTotal(p);
    const src = v.cards[e.src];
    const sd = src && def(src.def);
    const thumb = (iid) => {
      const c = v.cards[iid];
      const d = c && def(c.def);
      const s = d && imgOf(d, c.face || 0, 'small');
      return s ? `<img src="${esc(s)}" alt="" loading="lazy">` : `<span class="sp-noimg">${ico('cards')}</span>`;
    };
    const row = (key, name, sub, n, lethal, extra = '') => `<li class="${lethal ? 'lethal' : ''}">${extra}
      <span class="sp-n"><b>${esc(name)}</b><small>${sub}</small></span>
      ${lethal ? `<span class="sp-l" title="Daño letal">${ico('skull')} letal</span>` : '<span class="sp-l off"></span>'}
      <button class="qty sp-q" data-a="splitD" data-k="${esc(key)}" data-d="-1" aria-label="Quitar 1 a ${esc(name)}" ${n ? '' : 'disabled'}>${ico('minus')}</button>
      <b class="sp-v" data-k="${esc(key)}">${n}</b>
      <button class="qty sp-q" data-a="splitD" data-k="${esc(key)}" data-d="1" aria-label="Dar 1 a ${esc(name)}">${ico('plus')}</button></li>`;
    const rows = e.rows
      .map((r) => {
        const n = p.c[r.c] || 0;
        const sub = `resistencia ${esc(r.t)}${r.dmg ? ` · ya tiene ${r.dmg} de daño` : ''}${e.dt ? ' · toque mortal: 1 es letal' : ''}`;
        return row(r.c, cardName(r.c), sub, n, n >= r.lethal, `<span class="sp-th">${thumb(r.c)}</span>`);
      })
      .join('');
    const defName = e.to?.p ? (e.to.p === v.me ? 'Tú' : pl(e.to.p)?.name || 'Defensor') : e.to?.c ? cardName(e.to.c) : '';
    const defRow = e.trample ? row('def', defName, 'arrollar: lo que sobra, al defensor', p.def || 0, false, `<span class="sp-th sp-def">${ico(e.to?.p ? 'heart' : 'loyalty')}</span>`) : '';
    const warns = splitWarnings(e.power, e.rows, p, e.trample);
    return `<div class="sp-head"><span class="sp-th big">${thumb(e.src)}</span>
        <span class="sp-n"><b>${esc(sd ? nameOf(sd, src.face) : 'Atacante')}</b><small>${ico('swords')} Daño por repartir: <b>${e.power}</b>${e.trample ? ' · arrolla' : ''}${e.dt ? ' · toque mortal' : ''}</small></span>
        <span class="sp-left ${left ? (left < 0 ? 'over' : '') : 'zero'}" aria-label="Quedan ${left}">${ico('flame')}<b>${left}</b><small>quedan</small></span></div>
      <ul class="sp-rows">${rows}${defRow}</ul>
      ${warns.length ? `<div class="sp-warn">${warns.map((w) => `<p>${ico('alert')} ${esc(w)}</p>`).join('')}</div>` : ''}
      <div class="sp-foot"><button class="btn" data-a="splitAuto">${ico('bolt')} Repartir automático</button><button class="btn primary" data-a="splitGo">${ico('check')} Confirmar</button></div>`;
  },
  after(sh) {
    const el = document.querySelector('#sheet .sheet.split-p');
    if (el) placeBeside(el, document.querySelector(`#app .cd[data-i="${CSS.escape(sh.src)}"]`));
    paint();
  },
};
function stepBy(key, d) {
  const sh = topSheet();
  if (sh?.type !== 'split' || !sh.plan) return;
  if (key === 'def') sh.plan.def = Math.max(0, Math.min(99, (sh.plan.def || 0) + d));
  else sh.plan.c[key] = Math.max(0, Math.min(99, (sh.plan.c[key] || 0) + d));
  renderSheet();
}
A.splitD = (ds) => {
  if (held) return; // ya lo hizo la pulsación larga
  stepBy(ds.k, parseInt(ds.d, 10));
};
A.splitAuto = () => {
  const sh = topSheet();
  const e = (V()?.dmgSplit?.need || []).find((x) => x.src === sh?.src);
  if (!e) return;
  sh.plan = autoSplit(e.power, e.rows, e.trample);
  renderSheet();
};
A.splitGo = () => {
  const sh = topSheet();
  if (!sh?.plan) return;
  const src = sh.src;
  const plan = sh.plan;
  closeSheet(true);
  act({ type: 'split', iid: src, assign: plan });
};

// Mantener pulsado − o + avanza más deprisa (después de un momento, de 1 en 1 cada 90 ms)
let held = false;
let holdT = null;
document.addEventListener('pointerdown', (ev) => {
  const b = ev.target.closest('#sheet .sp-q');
  if (!b || b.disabled) return;
  held = false;
  clearTimeout(holdT);
  const k = b.dataset.k;
  const d = parseInt(b.dataset.d, 10);
  const rep = () => {
    held = true;
    stepBy(k, d);
    holdT = setTimeout(rep, 90);
  };
  holdT = setTimeout(rep, 450);
});
const stopHold = () => {
  clearTimeout(holdT);
  // El clic que llega al soltar no suma otra vez
  if (held) setTimeout(() => (held = false), 0);
};
document.addEventListener('pointerup', stopHold);
document.addEventListener('pointercancel', stopHold);
