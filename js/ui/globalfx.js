// Efecto global sobre el campo (icono de explosión, en el panel derecho ampliado y en el menú ☰). Una ventana (en el
// móvil, una hoja que sube desde abajo) en tres pasos:
//   1) A QUÉ: tipo, de quién y filtros (color, fichas, giradas, fuerza o valor de maná ≤/≥ N);
//   2) QUÉ HACER: destruir, exiliar, a la mano, barajar en la biblioteca, girar, enderezar, contadores, ±X/±X o daño;
//   3) CONFIRMAR: las cartas afectadas con su miniatura y una casilla para desmarcar cada una (las que tienen
//      indestructible, protección o antimaleficio vienen desmarcadas si el efecto las perjudica).
// Con accesos rápidos al principio. Lo ejecuta el anfitrión como UNA acción (globalFx en js/engine.js): un solo
// «Deshacer», queda en el historial y todos reciben una notificación. Solo mira el campo de batalla (público).
import { S, SHEETS, A, openSheet, renderSheet, topSheet, closeSheet, toast } from './core.js';
import { esc } from '../util.js';
import { imgOf, nameOf, isLand, creatureNow, typeNow } from '../cardinfo.js';
import { charsOf, fieldStatics, colorsOf } from '../rules.js';
import { ico } from './iconos.js';

const V = () => S.room?.view;
const def = (id) => (id ? S.room?.getDef(id) : null);

const TYPES = [
  ['creature', 'Criaturas', 'las criaturas'],
  ['artifact', 'Artefactos', 'los artefactos'],
  ['enchantment', 'Encantamientos', 'los encantamientos'],
  ['land', 'Tierras', 'las tierras'],
  ['planeswalker', 'Planeswalkers', 'los planeswalkers'],
  ['all', 'Todos los permanentes', 'los permanentes'],
  ['nonland', 'Todos los no tierra', 'los permanentes que no son tierra'],
];
const OPS = [
  ['destroy', 'Destruir'],
  ['exile', 'Exiliar'],
  ['hand', 'Devolver a la mano de su dueño'],
  ['shuffle', 'Barajar en la biblioteca de su dueño'],
  ['tap', 'Girar'],
  ['untap', 'Enderezar'],
  ['counters', 'Poner contadores'],
  ['uncounters', 'Quitar contadores'],
  ['pump', '+X/+X o −X/−X hasta el final del turno'],
  ['damage', 'Hacer N de daño a cada uno'],
];
// Los que perjudican a la carta: las protegidas vienen desmarcadas
const HARM = new Set(['destroy', 'exile', 'hand', 'shuffle', 'tap', 'damage']);
const COLORS = [
  ['', 'Cualquiera'],
  ['W', 'Blanco'],
  ['U', 'Azul'],
  ['B', 'Negro'],
  ['R', 'Rojo'],
  ['G', 'Verde'],
  ['C', 'Incoloro'],
];
const QUICK = [
  ['Destruir todas las criaturas', { type: 'creature', who: 'all', op: 'destroy' }],
  ['Destruir todos los encantamientos', { type: 'enchantment', who: 'all', op: 'destroy' }],
  ['Destruir todos los artefactos', { type: 'artifact', who: 'all', op: 'destroy' }],
  ['+1/+1 a mis criaturas', { type: 'creature', who: 'mine', op: 'counters', k: '+1/+1', n: 1 }],
  ['Enderezar todo lo mío', { type: 'all', who: 'mine', op: 'untap', label: 'enderezar todo lo mío' }],
];

const blank = () => ({ step: 1, type: 'creature', who: 'all', pid: '', color: '', tok: '', tap: '', pt: '', ptOp: 'le', ptN: 2, mv: '', mvOp: 'le', mvN: 3, op: 'destroy', n: 1, k: '+1/+1', kName: '', x: 1, off: [] });

// ---------- qué permanentes cumplen el filtro ----------
function matches(f) {
  const v = V();
  if (!v) return [];
  const sts = fieldStatics(v, def);
  const out = [];
  for (const p of v.players) {
    for (const iid of v.zones[p.id].battlefield) {
      const c = v.cards[iid];
      if (!c) continue;
      const d = def(c.def);
      const hidden = !d || (c.down && c.ctrl !== v.me);
      const t = hidden ? '' : typeNow(d, c);
      if (f.who === 'mine' && c.ctrl !== v.me) continue;
      if (f.who === 'opps' && c.ctrl === v.me) continue;
      if (f.who === 'pid' && c.ctrl !== f.pid) continue;
      const land = !hidden && isLand(d, c.face);
      const ok = {
        creature: !hidden && creatureNow(d, c),
        artifact: /\bArtifact\b/.test(t),
        enchantment: /\bEnchantment\b/.test(t),
        land,
        planeswalker: /\bPlaneswalker\b/.test(t),
        all: true,
        nonland: !land,
      }[f.type];
      if (!ok) continue;
      if (f.color) {
        if (hidden) continue;
        const cols = colorsOf(d) || [];
        if (f.color === 'C' ? cols.length : !cols.includes(f.color)) continue;
      }
      if (f.tok === 'yes' && !c.tok) continue;
      if (f.tok === 'no' && c.tok) continue;
      if (f.tap === 'tapped' && !c.tapped) continue;
      if (f.tap === 'untapped' && c.tapped) continue;
      if (f.pt) {
        const ch = hidden ? null : charsOf(v, c, def, sts);
        const pw = parseInt(ch?.p, 10);
        if (!Number.isFinite(pw) || (f.ptOp === 'le' ? pw > +f.ptN : pw < +f.ptN)) continue;
      }
      if (f.mv) {
        const mv = hidden ? NaN : +d.cmc;
        if (!Number.isFinite(mv) || (f.mvOp === 'le' ? mv > +f.mvN : mv < +f.mvN)) continue;
      }
      // Lo que la protege, según su texto de Scryfall (y lo que gana en la partida)
      let why = '';
      if (!hidden) {
        const ch = charsOf(v, c, def, sts);
        const txt = d.oracle_text || '';
        if (ch.kw.has('indestructible') || /\bindestructible\b/i.test(txt)) why = 'indestructible';
        else if (ch.prot?.length || /\bprotection from\b/i.test(txt)) why = 'protección';
        else if (ch.kw.has('hexproof') || ch.kw.has('shroud') || /\b(hexproof|shroud)\b/i.test(txt)) why = 'antimaleficio';
        else if (/\bregenerate\b/i.test(txt)) why = 'regenerar';
      }
      out.push({ iid, c, d: hidden ? null : d, why, mine: c.ctrl === v.me, owner: p.name });
    }
  }
  return out;
}

// «destruir todas las criaturas», «+1/+1 a mis criaturas», «hacer 2 de daño a cada una de las criaturas de Luis»
function labelFor(f) {
  if (f.label) return f.label;
  const v = V();
  const T = TYPES.find(([k]) => k === f.type) || TYPES[0];
  const noun = T[2].replace(/^(las|los) /, '');
  const fem = T[2].startsWith('las');
  const obj =
    f.who === 'mine' ? `mis ${noun}` : f.who === 'opps' ? `${T[2]} de mis rivales` : f.who === 'pid' ? `${T[2]} de ${v?.players.find((p) => p.id === f.pid)?.name || 'otro jugador'}` : `${fem ? 'todas' : 'todos'} ${T[2]}`;
  const n = +f.n || 0;
  const k = f.k === 'otro' ? f.kName || 'otro' : f.k;
  const x = +f.x || 0;
  return {
    destroy: `destruir ${obj}`,
    exile: `exiliar ${obj}`,
    hand: `devolver a la mano ${obj}`,
    shuffle: `barajar en la biblioteca ${obj}`,
    tap: `girar ${obj}`,
    untap: `enderezar ${obj}`,
    counters: `poner ${n} contador${n === 1 ? '' : 'es'} ${k} a ${obj}`,
    uncounters: `quitar ${n} contador${n === 1 ? '' : 'es'} ${k} a ${obj}`,
    pump: `${x >= 0 ? '+' : '−'}${Math.abs(x)}/${x >= 0 ? '+' : '−'}${Math.abs(x)} a ${obj} hasta el final del turno`,
    damage: `hacer ${n} de daño a cada una de ${obj.replace(/^(todas|todos) /, '')}`,
  }[f.op];
}

const sel = (k, opts, cur, label) =>
  `<label class="field"><span>${esc(label)}</span><select data-ch="gfxSet" data-k="${k}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const num = (k, cur, label, min = 0, max = 99) => `<label class="field small-n"><span>${esc(label)}</span><input type="number" inputmode="numeric" min="${min}" max="${max}" value="${esc(cur)}" data-ch="gfxSet" data-k="${k}"></label>`;

SHEETS.gfx = {
  form: true,
  wide: true,
  // En el móvil (vertical u horizontal), una hoja que sube desde abajo; en el PC, una ventana centrada
  cls: () => (S.layout === 'tall' ? 'gfx-sheet' : S.layout === 'wide' ? 'gfx-sheet up' : 'modal gfx-sheet'),
  title: (sh) => `Efecto global · ${sh.f.step === 1 ? '1 de 3: a qué' : sh.f.step === 2 ? '2 de 3: qué hacer' : '3 de 3: confirmar'}`,
  html(sh) {
    const f = sh.f;
    const v = V();
    if (!v) return '<p class="empty">No hay partida.</p>';
    const steps = `<ol class="gfx-steps" aria-label="Pasos">${['A qué', 'Qué hacer', 'Confirmar'].map((t, i) => `<li class="${f.step === i + 1 ? 'on' : f.step > i + 1 ? 'done' : ''}">${t}</li>`).join('')}</ol>`;
    if (f.step === 1) {
      const players = v.players.map((p) => [p.id, p.id === v.me ? 'Tú' : p.name]);
      return `<div class="gfx-quick">${QUICK.map(([t], i) => `<button type="button" class="btn small" data-a="gfxQuick" data-q="${i}">${esc(t)}</button>`).join('')}</div>
        ${steps}
        <div class="gfx-grid">
          ${sel('type', TYPES.map(([k, t]) => [k, t]), f.type, 'Tipo')}
          ${sel('who', [['all', 'Todos los jugadores'], ['mine', 'Los míos'], ['opps', 'Los de mis rivales'], ['pid', 'De un jugador…']], f.who, 'De quién')}
          ${f.who === 'pid' ? sel('pid', players, f.pid || players[0][0], 'Jugador') : ''}
        </div>
        <details class="gfx-more" ${f.color || f.tok || f.tap || f.pt || f.mv ? 'open' : ''}><summary>Filtros (opcional)</summary><div class="gfx-grid">
          ${sel('color', COLORS, f.color, 'Color')}
          ${sel('tok', [['', 'Fichas y cartas'], ['yes', 'Solo fichas'], ['no', 'Sin fichas']], f.tok, 'Fichas')}
          ${sel('tap', [['', 'Giradas o no'], ['tapped', 'Solo giradas'], ['untapped', 'Solo enderezadas']], f.tap, 'Giradas')}
          ${sel('pt', [['', 'Cualquier fuerza'], ['on', 'Fuerza…']], f.pt, 'Fuerza')}
          ${f.pt ? `${sel('ptOp', [['le', 'menor o igual que'], ['ge', 'mayor o igual que']], f.ptOp, 'Fuerza')}${num('ptN', f.ptN, 'N')}` : ''}
          ${sel('mv', [['', 'Cualquier valor de maná'], ['on', 'Valor de maná…']], f.mv, 'Valor de maná')}
          ${f.mv ? `${sel('mvOp', [['le', 'menor o igual que'], ['ge', 'mayor o igual que']], f.mvOp, 'Valor de maná')}${num('mvN', f.mvN, 'N')}` : ''}
        </div></details>
        <p class="hint">${matches(f).length} permanente${matches(f).length === 1 ? '' : 's'} cumplen el filtro. Solo cartas del campo de batalla.</p>
        <div class="row end"><button type="button" class="btn primary" data-a="gfxNext">Siguiente</button></div>`;
    }
    if (f.step === 2) {
      return `${steps}<div class="gfx-grid">
          ${sel('op', OPS, f.op, 'Qué hacer')}
          ${['counters', 'uncounters', 'damage'].includes(f.op) ? num('n', f.n, f.op === 'damage' ? 'Daño a cada uno' : 'Cuántos contadores', 1, 99) : ''}
          ${['counters', 'uncounters'].includes(f.op) ? sel('k', [['+1/+1', '+1/+1'], ['-1/-1', '−1/−1'], ['otro', 'Otro (con nombre)']], f.k, 'Contador') : ''}
          ${['counters', 'uncounters'].includes(f.op) && f.k === 'otro' ? `<label class="field"><span>Nombre del contador</span><input value="${esc(f.kName)}" maxlength="24" data-ch="gfxSet" data-k="kName" placeholder="carga, veneno, tiempo…"></label>` : ''}
          ${f.op === 'pump' ? num('x', f.x, 'X (negativo para −X/−X)', -99, 99) : ''}
        </div>
        <p class="hint">Se hará: <b>${esc(labelFor(f))}</b></p>
        <div class="row end"><button type="button" class="btn" data-a="gfxBack">Atrás</button><button type="button" class="btn primary" data-a="gfxNext">Siguiente</button></div>`;
    }
    const list = matches(f);
    const harm = HARM.has(f.op) || (f.op === 'pump' && +f.x < 0) || (f.op === 'counters' && f.k === '-1/-1');
    if (!sh.init) {
      // Al llegar a confirmar: las protegidas, desmarcadas si el efecto las perjudica
      f.off = harm ? list.filter((x) => x.why).map((x) => x.iid) : [];
      sh.init = true;
    }
    const on = list.filter((x) => !f.off.includes(x.iid));
    const others = on.some((x) => !x.mine);
    return `${steps}<p><b>${esc(labelFor(f))[0].toUpperCase() + esc(labelFor(f)).slice(1)}</b> · ${on.length} de ${list.length}</p>
      ${others ? `<p class="check warn-b">${ico('alert')} Afecta a permanentes de otros jugadores: se les avisará (no se bloquea).</p>` : ''}
      ${list.length ? `<ul class="gfx-list">${list
        .map((x) => {
          const src = x.d && imgOf(x.d, x.c.face || 0, 'small');
          const nm = x.d ? nameOf(x.d, x.c.face || 0) : 'Carta boca abajo';
          const off = f.off.includes(x.iid);
          return `<li class="${off ? 'off' : ''}"><label><input type="checkbox" data-ch="gfxPick" data-i="${esc(x.iid)}" ${off ? '' : 'checked'}><span class="gfx-mini">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : '<i></i>'}</span><span class="gfx-nm"><b>${esc(nm)}</b><small>${esc(x.mine ? 'Tuya' : `De ${x.owner}`)}${x.c.tok ? ' · ficha' : ''}${x.why ? ` · <em class="warn-t">${esc(x.why)}</em>` : ''}</small></span></label></li>`;
        })
        .join('')}</ul>` : '<p class="empty">Ningún permanente cumple el filtro.</p>'}
      ${harm && list.some((x) => x.why) ? '<p class="hint">Las que tienen indestructible, protección o antimaleficio vienen desmarcadas: márcalas si el efecto también las afecta.</p>' : ''}
      <div class="row end"><button type="button" class="btn" data-a="gfxBack">Atrás</button><button type="button" class="btn primary" data-a="gfxGo" ${on.length ? '' : 'disabled'}>Aplicar (${on.length})</button></div>`;
  },
};

A.gGlobal = () => {
  A.gDrawer?.({ close: 1 });
  openSheet('gfx', { f: blank() });
};
A.gfxSet = (val, el) => {
  const sh = topSheet();
  if (sh?.type !== 'gfx') return;
  sh.f[el.dataset.k] = el.type === 'number' ? Math.max(+el.min || -99, Math.min(+el.max || 99, parseInt(val, 10) || 0)) : val;
  if (el.dataset.k === 'who' && val === 'pid' && !sh.f.pid) sh.f.pid = V()?.players.find((p) => p.id !== V().me)?.id || V()?.me;
  delete sh.f.label;
  sh.init = false;
  renderSheet();
};
A.gfxQuick = (ds) => {
  const sh = topSheet();
  const q = QUICK[+ds.q];
  if (!sh || !q) return;
  sh.f = { ...blank(), ...q[1], step: 3 };
  sh.init = false;
  renderSheet();
};
A.gfxNext = () => {
  const sh = topSheet();
  sh.f.step = Math.min(3, sh.f.step + 1);
  sh.init = false;
  renderSheet();
};
A.gfxBack = () => {
  const sh = topSheet();
  sh.f.step = Math.max(1, sh.f.step - 1);
  sh.init = false;
  renderSheet();
};
A.gfxPick = (on, el) => {
  const sh = topSheet();
  const i = el.dataset.i;
  sh.f.off = on ? sh.f.off.filter((x) => x !== i) : [...new Set([...sh.f.off, i])];
  el.closest('li')?.classList.toggle('off', !on);
  const n = matches(sh.f).filter((x) => !sh.f.off.includes(x.iid)).length;
  const b = document.querySelector('#sheet [data-a=gfxGo]');
  if (b) {
    b.textContent = `Aplicar (${n})`;
    b.disabled = !n;
  }
};
A.gfxGo = () => {
  const sh = topSheet();
  const f = sh.f;
  const iids = matches(f)
    .filter((x) => !f.off.includes(x.iid))
    .map((x) => x.iid);
  if (!iids.length) return toast('No hay ningún permanente marcado', 'err');
  const k = f.k === 'otro' ? String(f.kName || '').trim() || 'otro' : f.k;
  closeSheet(true);
  S.room?.do({ type: 'globalFx', op: f.op, iids, n: +f.n || 0, k, x: +f.x || 0, label: labelFor(f) });
};
