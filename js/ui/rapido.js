// Botones rápidos del menú ☰ (solo con su símbolo): «Añadir contadores» y «Crear ficha».
//  · Añadir contadores: modo selección con una pastilla arriba («Elige una carta o un jugador» y ✕). Se elige un
//    permanente de cualquiera o la ficha/las vidas de un jugador y sale un panel compacto junto a él (en el móvil,
//    una hoja desde abajo que no tapa la carta): una fila por contador con su símbolo, − y +, «Otro contador…» y
//    «Listo». Cada pulsación es una acción del motor; las seguidas sobre el mismo contador se agrupan en el
//    historial y en «Deshacer» (js/net.js). Con «Seguir añadiendo», al cerrar se vuelve a elegir.
//  · Crear ficha: recientes (las 6 últimas, en este móvil), las de las cartas de la partida, frecuentes, buscar en
//    Scryfall y personalizada. Abajo, cantidad, «entra girada» y «entra atacando» (en tu combate) y «Crear».
import { S, SHEETS, A, openSheet, renderSheet, topSheet, closeSheet, toast, ask, afterRender, escClosers, symText } from './core.js';
import { esc } from '../util.js';
import * as store from '../store.js';
import { PHASES } from '../engine.js';
import { imgOf, nameOf, typeNow, creatureNow } from '../cardinfo.js';
import { searchTokens, tokenFor, cardById } from '../scryfall.js';
import { ico } from './iconos.js';
import { ctrInfo, ctrGlyph, tokColorCls } from './simbolos.js';
import { closeDrawer } from './game.js';
import { FREQ, COLOR_N, localToken, matchesFreq, pushRecent } from '../fichas.js';

const V = () => S.room?.view;
const R = () => S.room;
const def = (id) => (id ? S.room?.getDef(id) : null);
const act = (a) => R()?.do(a);
const pl = (id) => V()?.players.find((p) => p.id === id);

// ---------- modo selección (contadores y copias) ----------
// S.pick = { kind: 'ctr' | 'copy', n, tapped }
let bar = null;
function paintBar() {
  if (!S.pick || S.screen !== 'game') {
    bar?.remove();
    bar = null;
    document.body.classList.remove('picking', 'pick-ctr', 'pick-copy');
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'pickBar';
    bar.setAttribute('role', 'status');
    document.body.appendChild(bar);
  }
  const txt = S.pick.kind === 'copy' ? 'Elige el permanente que quieres copiar' : 'Elige una carta o un jugador';
  bar.innerHTML = `${ico(S.pick.kind === 'copy' ? 'copy' : 'circlePlus')}<span>${esc(txt)}</span><button class="rbtn sm" data-a="pickCancel" aria-label="Cancelar" data-tip="Cancelar">${ico('x')}</button>`;
  document.body.classList.add('picking');
  document.body.classList.toggle('pick-ctr', S.pick.kind === 'ctr');
  document.body.classList.toggle('pick-copy', S.pick.kind === 'copy');
}
function startPick(p) {
  closeDrawer();
  closeSheet(true);
  S.pick = p;
  paintBar();
}
export function endPick() {
  if (!S.pick) return false;
  S.pick = null;
  paintBar();
  return true;
}
A.pickCancel = () => endPick();
afterRender.push(paintBar);
escClosers.push({ p: 0, fn: () => (S.pick && !topSheet() ? endPick() : false) });

// Lo que se ha tocado en modo selección: un permanente o un jugador
function pickedFrom(el) {
  const v = V();
  if (!v) return null;
  const cd = el.closest('#app .cd[data-i]');
  if (cd && v.cards[cd.dataset.i]?.z === 'battlefield') return { iid: cd.dataset.i };
  if (S.pick?.kind === 'ctr') {
    const p = el.closest('#app :is(.pchip, button.life, .avatar)[data-id]');
    if (p && pl(p.dataset.id)) return { pid: p.dataset.id };
  }
  return null;
}
document.addEventListener(
  'click',
  (e) => {
    if (!S.pick || S.screen !== 'game' || e.target.closest('#pickBar, #sheet, #dialog, .drawer, .hud, .hud-r')) return;
    const t = pickedFrom(e.target);
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    const p = S.pick;
    if (p.kind === 'copy') {
      endPick();
      act({ type: 'copy', iid: t.iid, n: p.n || 1, tapped: !!p.tapped });
      return;
    }
    S.pick = { ...p, open: true };
    paintBar();
    openSheet('qctr', t);
  },
  true
);
// En modo selección, la pulsación larga y el clic derecho tampoco abren el menú de la carta
document.addEventListener(
  'contextmenu',
  (e) => {
    if (S.pick && pickedFrom(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true
);

// ---------- botones del menú ☰ ----------
A.qCtr = () => {
  if (S.pick?.kind === 'ctr') {
    closeDrawer();
    return endPick();
  }
  startPick({ kind: 'ctr' });
};
A.qToken = () => {
  closeDrawer();
  endPick();
  closeSheet(true);
  openSheet('tokens', { iid: null });
};

// ---------- panel de contadores ----------
const CARD_KEYS = ['+1/+1', '-1/-1', 'loyalty', 'carga', 'tiempo', 'escudo'];
const PLAYER_KEYS = [
  ['poison', 'Veneno'],
  ['energy', 'Energía'],
  ['exp', 'Experiencia'],
];
const sheetCls = () => (S.layout === 'tall' ? 'qpanel' : S.layout === 'wide' ? 'qpanel up' : 'qpanel pop');
SHEETS.qctr = {
  title(sh) {
    if (sh.pid) return `Contadores de ${sh.pid === V()?.me ? 'ti' : pl(sh.pid)?.name || ''}`;
    const c = V()?.cards[sh.iid];
    const d = c && def(c.def);
    return d && !(c.down && c.ctrl !== V().me) ? nameOf(d, c.face) : 'Contadores';
  },
  cls: sheetCls,
  html(sh) {
    const v = V();
    let rows = [];
    if (sh.pid) {
      const p = pl(sh.pid);
      if (!p) return '<p class="empty">Ese jugador ya no está.</p>';
      rows = PLAYER_KEYS.map(([k, n]) => ({ k, n, v: p[k] || 0, ic: ctrGlyph(k), cls: ctrInfo(k).cls, a: 'qStat' }));
    } else {
      const c = v?.cards[sh.iid];
      if (!c || c.z !== 'battlefield') return '<p class="empty">La carta ya no está en el campo.</p>';
      const d = def(c.def);
      const pw = d && /\bPlaneswalker\b/.test(typeNow(d, c));
      const cre = d && creatureNow(d, c);
      // Arriba lo más usado para esta carta: lealtad en planeswalkers, +1/+1 y −1/−1 en criaturas, y lo que ya tenga
      const first = [...(pw ? ['loyalty'] : []), ...(cre ? ['+1/+1', '-1/-1'] : []), ...Object.keys(c.ctr || {})];
      const keys = [...new Set([...first, ...CARD_KEYS])];
      rows = keys.map((k) => ({ k, n: ctrInfo(k).name, v: c.ctr?.[k] || 0, ic: ctrGlyph(k), cls: ctrInfo(k).cls, a: 'qCtrD' }));
    }
    const cont = store.get('qcont', false);
    return `<ul class="qrows">${rows
      .map(
        (r) => `<li class="${r.v ? 'has' : ''}"><span class="cb ${r.cls}">${r.ic}</span><span class="qn">${esc(r.n)}</span>
        <button class="qty" data-a="${r.a}" data-k="${esc(r.k)}" data-d="-1" aria-label="Quitar ${esc(r.n)}" ${r.v ? '' : 'disabled'}>${ico('minus')}</button>
        <b class="qv" data-k="${esc(r.k)}">${r.v}</b>
        <button class="qty" data-a="${r.a}" data-k="${esc(r.k)}" data-d="1" aria-label="Añadir ${esc(r.n)}">${ico('plus')}</button></li>`
      )
      .join('')}</ul>
      ${sh.pid ? '' : `<button class="btn small qother" data-a="qCtrOther">${ico('edit')} Otro contador…</button>`}
      <div class="qfoot"><label class="check-row"><input type="checkbox" data-ch="qCont" ${cont ? 'checked' : ''}><span>Seguir añadiendo</span></label>
      <button class="btn primary" data-a="qCtrDone">${ico('check')} Listo</button></div>`;
  },
  after: (sh) => placePanel(sh),
};
A.qCtrD = (ds) => act({ type: 'counter', iid: topSheet().iid, k: ds.k, d: parseInt(ds.d, 10) });
A.qStat = (ds) => act({ type: 'stat', to: topSheet().pid, k: ds.k, d: parseInt(ds.d, 10) });
A.qCtrOther = async () => {
  const iid = topSheet().iid;
  const r = await ask({ title: 'Otro contador', fields: [{ k: 'k', label: 'Nombre', placeholder: 'p. ej. ingenio' }, { k: 'n', label: 'Cantidad', type: 'number', value: 1 }] });
  if (r?.k?.trim()) act({ type: 'counter', iid, k: r.k.trim(), d: parseInt(r.n, 10) || 1 });
};
A.qCont = (on) => store.set('qcont', !!on);
A.qCtrDone = () => {
  closeSheet(true);
  if (store.get('qcont', false)) startPick({ kind: 'ctr' });
  else endPick();
};
// Si se cierra el panel de otra forma (✕, fuera, Esc), se sale del modo selección
afterRender.push(() => {
  if (S.pick?.open && topSheet()?.type !== 'qctr') {
    if (store.get('qcont', false)) S.pick = { kind: 'ctr' };
    else S.pick = null;
    paintBar();
  }
});

// Panel junto a su objetivo, sin taparlo: en el PC, al lado; en el móvil girado, en la mitad de la pantalla que
// no ocupa; en vertical, arriba o abajo
function placePanel(sh) {
  const el = document.querySelector('#sheet .sheet.qpanel');
  if (!el) return;
  const t = sh.pid
    ? document.querySelector(`#app :is(.pchip, button.life)[data-id="${CSS.escape(sh.pid)}"]`)
    : document.querySelector(`#app .cd[data-i="${CSS.escape(sh.iid || '')}"]`);
  placeBeside(el, t);
}
// Coloca una hoja (.qpanel) sin tapar el elemento t (lo usa también el panel «Repartir daño»)
export function placeBeside(el, t) {
  const r = t?.getBoundingClientRect();
  const W = innerWidth;
  const H = innerHeight;
  const top0 = 56;
  const st = el.style;
  st.top = st.left = st.right = st.bottom = st.width = st.maxHeight = st.transform = st.borderRadius = '';
  if (!r) return;
  if (S.layout === 'split') {
    const w = Math.min(360, W - 24);
    const right = r.right + 12 + w <= W - 8;
    st.right = st.bottom = 'auto';
    st.left = `${Math.round(right ? r.right + 12 : Math.max(8, r.left - 12 - w))}px`;
    st.width = `${w}px`;
    const h = Math.min(el.offsetHeight || 420, H - 24);
    st.top = `${Math.round(Math.max(12, Math.min(H - h - 12, r.top + r.height / 2 - h / 2)))}px`;
    st.maxHeight = `${H - 24}px`;
  } else if (S.layout === 'wide') {
    // Media pantalla, en el lado contrario a la carta
    const w = Math.min(380, Math.max(300, W / 2 - 16));
    const left = r.left + r.width / 2 > W / 2;
    st.left = left ? '8px' : 'auto';
    st.right = left ? 'auto' : '8px';
    st.width = `${w}px`;
    st.top = `${top0}px`;
    st.bottom = '0';
    st.maxHeight = `${H - top0}px`;
  } else {
    // Vertical: arriba si la carta está en la mitad de abajo; si no, abajo
    const low = r.top + r.height / 2 > H / 2;
    if (low) {
      st.top = `${top0}px`;
      st.bottom = 'auto';
      st.maxHeight = `${Math.max(220, r.top - top0 - 8)}px`;
      st.borderRadius = '0 0 18px 18px';
    } else {
      st.top = 'auto';
      st.bottom = '0';
      st.maxHeight = `${Math.max(220, H - r.bottom - 8)}px`;
    }
  }
}

// ---------- crear fichas ----------
const freqCache = {};
async function resolveFreq(f) {
  if (freqCache[f.k]) return freqCache[f.k];
  let d = null;
  try {
    const res = await searchTokens(`!"${f.q}"`);
    d = res.find((c) => matchesFreq(c, f)) || null;
  } catch {
    d = null;
  }
  d ||= localToken({ name: f.q, type: f.type, pt: f.pt, colors: f.colors, text: f.text }, `tok-${f.k}`);
  freqCache[f.k] = d;
  return d;
}

const recent = () => store.get('tokRecent', []) || [];

// Fichas que crean las cartas de esta partida que se ven (Scryfall: all_parts con component «token»)
function gameTokens(iid) {
  const v = V();
  const out = [];
  const seen = new Set();
  const add = (src, t) => {
    const k = t.name.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ src, t });
  };
  const first = iid && v?.cards[iid] && def(v.cards[iid].def);
  for (const t of first?.tokens || []) add(first, t);
  for (const c of Object.values(v?.cards || {})) {
    const d = c.def && def(c.def);
    for (const t of d?.tokens || []) add(d, t);
  }
  return out;
}

const inCombatMine = () => {
  const v = V();
  return v && v.turn.active === v.me && ['combat', 'attack', 'block', 'damage'].includes(PHASES[v.turn.phase]?.k);
};

const thumb = (d) => {
  const src = d && imgOf(d, 0, 'small');
  return src ? `<img src="${esc(src)}" alt="" loading="lazy">` : `<span class="tk-txt ${tokColorCls(d)}">${ico('coin')}</span>`;
};

SHEETS.tokens = {
  title: (sh) => (sh.forPid && sh.forPid !== V()?.me ? `Crear fichas para ${V()?.players.find((p) => p.id === sh.forPid)?.name || ''}` : 'Crear fichas'),
  form: true,
  cls: () => (S.layout === 'tall' ? 'tk-sheet' : S.layout === 'wide' ? 'tk-sheet up' : 'modal tk-sheet'),
  html(sh) {
    sh.n ||= 1;
    const tile = (src, k, label, inner, extra = '') =>
      `<button class="tk ${sh.sel?.src === src && sh.sel?.k === k ? 'on' : ''}" data-a="tkSel" data-src="${src}" data-k="${esc(k)}" ${extra} aria-label="${esc(label)}">${inner}<span>${esc(label)}</span></button>`;
    const rec = recent();
    const game = gameTokens(sh.iid);
    sh.game = game;
    const freqTiles = FREQ.map((f) => {
      const d = freqCache[f.k];
      const inner = d && imgOf(d, 0, 'small') ? thumb(d) : `<span class="tk-ic tc-${f.colors?.[0] || 'C'}">${ico(/Creature/.test(f.type) ? 'shield' : 'coin')}</span>`;
      return tile('freq', f.k, f.n, inner, f.colors ? `title="${esc(`${f.n}, ${COLOR_N[f.colors[0]]}`)}"` : '');
    }).join('');
    const sel = selDef(sh);
    const combat = inCombatMine();
    return `<div class="tk-body">
      ${rec.length ? `<h4 class="grp">Recientes</h4><div class="tkg">${rec.map((d, i) => tile('rec', String(i), d.name + (d.power != null ? ` ${d.power}/${d.toughness}` : ''), thumb(d))).join('')}</div>` : ''}
      ${game.length ? `<h4 class="grp">Fichas de las cartas de esta partida</h4><div class="tkg">${game.map((x, i) => tile('game', String(i), x.t.name, `<span class="tk-ic">${ico('cards')}</span>`, `title="${esc(`De ${nameOf(x.src)}`)}"`)).join('')}</div>` : ''}
      <h4 class="grp">Frecuentes</h4>
      <div class="tkg">${freqTiles}${tile('copy', 'copy', 'Copia', `<span class="tk-ic">${ico('copy')}</span>`)}</div>
      <h4 class="grp">Buscar ficha</h4>
      <form class="search-f" data-submit="tkSearch"><input name="q" placeholder="soldier, treasure, 1/1 goblin…" value="${esc(sh.q || '')}" data-in="tkQ" aria-label="Buscar ficha en Scryfall"><button class="btn" aria-label="Buscar">${ico('search')}</button></form>
      ${sh.res ? (sh.res.length ? `<div class="tkg">${sh.res.map((d, i) => tile('res', String(i), d.name, thumb(d))).join('')}</div>` : '<p class="hint">Sin resultados.</p>') : ''}
      <details class="tk-cu" ${sh.cuOpen ? 'open' : ''}><summary data-a="tkCuToggle">${ico('edit')} Ficha personalizada</summary>
        <form class="stack-f" data-submit="tkCustom">
          <div class="row2"><label class="field"><span>Nombre</span><input name="n" placeholder="Soldado" value="${esc(sh.cu?.n || '')}" data-in="tkCu" data-f="n"></label><label class="field"><span>F/R</span><input name="pt" placeholder="1/1" value="${esc(sh.cu?.pt || '')}" data-in="tkCu" data-f="pt"></label></div>
          <div class="tk-cols" role="group" aria-label="Colores">${['W', 'U', 'B', 'R', 'G'].map((c) => `<button type="button" class="tk-col ${sh.cu?.cols?.includes(c) ? 'on' : ''}" data-a="tkCol" data-c="${c}" aria-pressed="${sh.cu?.cols?.includes(c) ? 'true' : 'false'}" aria-label="${COLOR_N[c]}">${symText(`{${c}}`)}</button>`).join('')}</div>
          <label class="field"><span>Tipos</span><input name="ty" placeholder="Criatura — Soldado" value="${esc(sh.cu?.ty || '')}" data-in="tkCu" data-f="ty"></label>
          <label class="field"><span>Habilidades</span><input name="t" placeholder="Flying" value="${esc(sh.cu?.t || '')}" data-in="tkCu" data-f="t"></label>
          <button class="btn">Elegir esta ficha</button>
        </form></details>
      </div>
      <div class="tk-foot">
        <p class="tk-sel">${sel ? `${esc(sel)}` : 'Elige una ficha'}</p>
        <div class="tk-opts">
          <span class="tk-n"><button class="qty" data-a="tkN" data-d="-1" aria-label="Una menos" ${sh.n <= 1 ? 'disabled' : ''}>${ico('minus')}</button><b aria-label="Cantidad">${sh.n}</b><button class="qty" data-a="tkN" data-d="1" aria-label="Una más">${ico('plus')}</button></span>
          <label class="check-row"><input type="checkbox" data-ch="tkTap" ${sh.tapped ? 'checked' : ''}><span>Entra girada</span></label>
          ${combat && !sh.forPid ? `<label class="check-row"><input type="checkbox" data-ch="tkAtt" ${sh.att ? 'checked' : ''}><span>Entra atacando</span></label>` : ''}
        </div>
        <button class="btn primary tk-go" data-a="tkGo" ${sel ? '' : 'disabled'}>${ico('tokenPlus')} Crear${sel ? ` ${sh.n}` : ''}</button>
      </div>`;
  },
};
// Nombre de la ficha elegida
function selDef(sh) {
  const s = sh.sel;
  if (!s) return '';
  if (s.src === 'freq') return FREQ.find((f) => f.k === s.k)?.n || '';
  if (s.src === 'rec') {
    const d = recent()[+s.k];
    return d ? d.name + (d.power != null ? ` ${d.power}/${d.toughness}` : '') : '';
  }
  if (s.src === 'game') return sh.game?.[+s.k]?.t.name || '';
  if (s.src === 'res') return sh.res?.[+s.k]?.name || '';
  if (s.src === 'custom') return s.d?.name ? `${s.d.name}${s.d.power != null ? ` ${s.d.power}/${s.d.toughness}` : ''}` : '';
  if (s.src === 'copy') return 'Copia de un permanente (lo eliges después)';
  return '';
}
A.tkSel = (ds) => {
  const sh = topSheet();
  sh.sel = { src: ds.src, k: ds.k };
  renderSheet();
  // Las frecuentes se buscan ya (su imagen sale en el botón cuando llega)
  if (ds.src === 'freq') {
    const f = FREQ.find((x) => x.k === ds.k);
    if (f && !freqCache[f.k]) resolveFreq(f).then(() => topSheet()?.type === 'tokens' && renderSheet());
  }
};
A.tkN = (ds) => {
  const sh = topSheet();
  sh.n = Math.max(1, Math.min(50, (sh.n || 1) + parseInt(ds.d, 10)));
  renderSheet();
};
A.tkTap = (on) => (topSheet().tapped = !!on);
A.tkAtt = (on) => (topSheet().att = !!on);
A.tkQ = (val) => (topSheet().q = val);
A.tkCu = (val, el) => {
  const sh = topSheet();
  sh.cu = { ...(sh.cu || {}), [el.dataset.f]: val };
};
A.tkCuToggle = () => {
  const sh = topSheet();
  sh.cuOpen = !sh.cuOpen;
  renderSheet();
};
A.tkCol = (ds) => {
  const sh = topSheet();
  const cols = new Set(sh.cu?.cols || []);
  if (cols.has(ds.c)) cols.delete(ds.c);
  else cols.add(ds.c);
  sh.cu = { ...(sh.cu || {}), cols: ['W', 'U', 'B', 'R', 'G'].filter((c) => cols.has(c)) };
  renderSheet();
};
A.tkCustom = (f) => {
  const sh = topSheet();
  const e = f.elements;
  const name = e.n.value.trim() || 'Ficha';
  const pt = e.pt.value.trim();
  const cols = sh.cu?.cols || [];
  const ty = e.ty.value.trim();
  const cre = /^\s*-?\w+\s*\/\s*-?\w+\s*$/.test(pt);
  const type = ty ? (/^token/i.test(ty) ? ty : `Token ${ty.replace(/^Ficha\s*/i, '')}`) : cre ? `Token Creature — ${name}` : `Token — ${name}`;
  sh.sel = { src: 'custom', k: 'custom', d: localToken({ name, type, pt: cre ? pt : '', colors: cols, text: e.t.value.trim() }) };
  renderSheet();
};
A.tkSearch = async (f) => {
  const sh = topSheet();
  sh.q = f.elements.q.value.trim();
  if (!sh.q) return;
  try {
    sh.res = await searchTokens(sh.q);
  } catch (e) {
    toast(e.message, 'err');
  }
  if (topSheet() === sh) renderSheet();
};
async function resolveSel(sh) {
  const s = sh.sel;
  if (s.src === 'freq') return resolveFreq(FREQ.find((f) => f.k === s.k));
  if (s.src === 'rec') return recent()[+s.k];
  if (s.src === 'res') return sh.res?.[+s.k];
  if (s.src === 'custom') return s.d;
  if (s.src === 'game') {
    // Primero la de la misma colección que la carta; si no, la que enlaza Scryfall
    const x = sh.game?.[+s.k];
    if (!x) return null;
    const same = await tokenFor(x.src, { name: x.t.name }).catch(() => null);
    return same || store.getCard(x.t.id) || (await cardById(x.t.id));
  }
  return null;
}
A.tkGo = async () => {
  const sh = topSheet();
  if (!sh?.sel) return;
  if (sh.sel.src === 'copy') {
    closeSheet(true);
    startPick({ kind: 'copy', n: sh.n, tapped: sh.tapped });
    return;
  }
  let d;
  try {
    d = await resolveSel(sh);
  } catch (e) {
    return toast(e.message, 'err');
  }
  if (!d) return toast('No se ha encontrado esa ficha', 'err');
  if (!d.custom) store.putCards([d]);
  store.set('tokRecent', pushRecent(recent(), d));
  // Desde las «Acciones» de un hechizo se vuelve a esa hoja; si no, se cierra todo
  closeSheet(!sh.fromFx);
  act({ type: 'token', def: d, n: sh.n || 1, tapped: !!sh.tapped, ...(sh.forPid ? { for: sh.forPid } : { attacking: !!(sh.att && inCombatMine()) }) });
};
// Desde la carta o la pila: «Crear sus fichas»
A.gTokens = () => openSheet('tokens', { iid: topSheet()?.iid || null });
A.stackTokens = (ds) => openSheet('tokens', { iid: ds.i });
A.gTokensFree = () => {
  closeSheet(true);
  openSheet('tokens', { iid: null });
};
