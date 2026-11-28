// Modo Sellado: abrir sobres de una edición, construir un mazo de 40 cartas y jugar con él
import { esc, rng } from '../util.js';
import * as store from '../store.js';
import { listSets, setCards, api, compact } from '../scryfall.js';
import { makePool, boosterKind, openPacks, suggestLands, BASIC_NAMES, SEALED_PACKS, LIMITED_MIN } from '../sealed.js';
import { imgOf, isLand, deckGroup } from '../cardinfo.js';
import { S, SCREENS, A, go, render, toast, openSheet, confirmDlg, icon, backBar, symText } from './core.js';

// Estado guardado en el móvil para no perder los sobres si se cierra la app:
// { set:{code,name,released}, kind, packs:[[{id,foil,slot}]], seen, deck:[índices], basics:{W..G}, basicIds:{W..G}, at }
const load = () => store.get('sealed', null);
const save = (st) => store.set('sealed', st);
const card = (id) => store.getCard(id);

// Solo las ediciones que se vendían en sobres de draft o Play Booster (data/booster-sets.json).
// Las ediciones posteriores a esa lista se admiten si son expansiones o colecciones básicas.
let SETS = null;
async function getSets() {
  if (SETS) return SETS;
  const cached = store.get('sets2', null);
  if (cached && Date.now() - cached.at < 24 * 3600 * 1000) return (SETS = cached.list);
  const [wl, all] = await Promise.all([
    fetch('data/booster-sets.json').then((r) => {
      if (!r.ok) throw new Error('No se pudo cargar la lista de ediciones con sobres');
      return r.json();
    }),
    listSets(),
  ]);
  SETS = all
    .filter((s) => wl.sets[s.code] || (s.released > wl.updated && ['expansion', 'core'].includes(s.type)))
    .map((s) => ({ ...s, kind: wl.sets[s.code] === 'play' ? 'play' : wl.sets[s.code] ? 'draft' : boosterKind(s.released) }));
  store.set('sets2', { at: Date.now(), list: SETS });
  return SETS;
}

// ---------- 1. elegir edición ----------
SCREENS.sealed = {
  html() {
    const cur = load();
    if (!SETS) getSets().then(() => S.screen === 'sealed' && render()).catch((e) => toast(e.message, 'err'));
    const opts = (SETS || []).map((s) => `<option value="${esc(s.code)}" ${S.p.set === s.code ? 'selected' : ''}>${esc(s.name)} (${s.released.slice(0, 4)}${s.kind === 'play' ? ' · Play Booster' : ''})</option>`).join('');
    return `${backBar('Abrir sobres')}
    <main class="pad">
      ${cur ? `<div class="banner static"><span><b>Tienes un sellado de ${esc(cur.set.name)}</b><small>${cur.packs.length} sobres · abierto el ${new Date(cur.at).toLocaleDateString('es-ES')}</small></span>
        <div class="row"><button class="btn small primary" data-a="sealedContinue">Continuar</button><button class="btn small ghost" data-a="sealedDiscard">Descartar</button></div></div>` : ''}
      <p>Abre sobres de una edición, construye un mazo de al menos ${LIMITED_MIN} cartas con lo que te toque (las tierras básicas son gratis) y juega en solitario o en una sala con el formato <b>Limitado</b>.</p>
      <form class="stack-f" data-submit="sealedOpen">
        <label class="field"><span>Edición</span><select name="set" ${SETS ? '' : 'disabled'}>${SETS ? opts : '<option>Cargando ediciones…</option>'}</select></label>
        <label class="field"><span>Sobres</span><input name="n" type="number" inputmode="numeric" min="1" max="12" value="${SEALED_PACKS}"></label>
        <button class="btn primary block" ${SETS ? '' : 'disabled'}>Abrir sobres</button>
        <p class="hint" id="sealedStatus">Solo aparecen las ediciones que se vendían en sobres de draft o Play Booster. Lo normal en un Sellado son ${SEALED_PACKS} sobres por jugador. El contenido de los sobres es una simulación aproximada del real.</p>
      </form>
      <p class="hint">Para jugar con amigos, cada uno abre sus sobres en su móvil y después uno crea una sala con formato Limitado.</p>
    </main>`;
  },
};

A.sealedContinue = () => go(load()?.seen >= load()?.packs.length ? 'sealedBuild' : 'sealedPacks');
A.sealedDiscard = async () => {
  if (await confirmDlg('¿Descartar el sellado?', 'Perderás los sobres abiertos. Los mazos que ya guardaste no se borran.', 'Descartar', true)) {
    store.del('sealed');
    render();
  }
};

A.sealedOpen = async (f) => {
  const code = f.elements.set.value;
  const n = Math.max(1, Math.min(12, parseInt(f.elements.n.value, 10) || SEALED_PACKS));
  const set = SETS.find((s) => s.code === code);
  if (!set) return;
  if (load() && !(await confirmDlg('¿Abrir sobres nuevos?', 'Se descartará el sellado que tienes a medias.', 'Abrir'))) return;
  const status = document.getElementById('sealedStatus');
  const btn = f.querySelector('button.primary');
  btn.disabled = true;
  try {
    const cards = await setCards(code, (m) => (status.textContent = m));
    const pool = makePool(cards);
    if (!pool.common.length || !(pool.rare.length || pool.mythic.length)) throw new Error('Esta edición no tiene sobres normales. Prueba con otra.');
    const kind = set.kind || boosterKind(set.released);
    const packs = openPacks(pool, kind, n, rng);
    // Solo se guardan en el móvil las cartas que han tocado y las básicas
    const byId = new Map(cards.map((c) => [c.id, c]));
    const used = new Set(packs.flat().map((x) => x.id));
    const basicIds = {};
    for (const [c, nm] of Object.entries(BASIC_NAMES)) {
      const b = pool.basic.find((x) => x.name === nm);
      if (b) {
        basicIds[c] = b.id;
        used.add(b.id);
      }
    }
    store.putCards([...used].map((id) => byId.get(id)).filter(Boolean));
    await ensureBasics(basicIds);
    save({ set, kind, packs, seen: 0, deck: [], basics: { W: 0, U: 0, B: 0, R: 0, G: 0 }, basicIds, at: Date.now() });
    go('sealedPacks');
  } catch (e) {
    toast(e.message, 'err');
    status.textContent = e.message;
  } finally {
    btn.disabled = false;
  }
};

// Si la edición no trae básicas, se usan las de siempre
async function ensureBasics(basicIds) {
  const missing = Object.entries(BASIC_NAMES).filter(([c]) => !basicIds[c] || !card(basicIds[c]));
  if (!missing.length) return;
  const r = await api('/cards/collection', { identifiers: missing.map(([, name]) => ({ name })) });
  const defs = (r.data || []).map(compact);
  store.putCards(defs);
  for (const [c, name] of missing) {
    const d = defs.find((x) => x.name === name);
    if (d) basicIds[c] = d.id;
  }
}

// ---------- 2. abrir los sobres uno a uno ----------
const RAR = { common: 'Común', uncommon: 'Infrecuente', rare: 'Rara', mythic: 'Mítica' };
function cardTile(x, i, { sel = false, a = '', extra = '' } = {}) {
  const d = card(x.id);
  const src = d ? imgOf(d, 0, 'small') : '';
  return `<button class="gcard pack-c r-${esc(d?.rarity || 'common')} ${x.foil ? 'foil' : ''} ${sel ? 'sel' : ''}" ${a ? `data-a="${a}" data-i="${i}"` : ''} data-lp="sealedZoom" data-id="${esc(x.id)}">
    <span class="cimg"><img src="${esc(src)}" alt="${esc(d?.name || '')}" loading="lazy">${sel ? '<b class="tick">✓</b>' : ''}</span>
    <span>${esc(d?.name || 'Carta')}</span>${extra}</button>`;
}

SCREENS.sealedPacks = {
  html() {
    const st = load();
    if (!st) return `${backBar('Sobres', 'sealed')}<main class="pad"><p class="empty">No hay sobres abiertos.</p></main>`;
    const i = Math.min(st.seen, st.packs.length - 1);
    const pack = st.packs[i];
    const rare = pack.filter((x) => ['rare', 'mythic'].includes(card(x.id)?.rarity));
    return `${backBar(`${st.set.name}`, 'sealed')}
    <main class="pad">
      <p class="meta"><b>Sobre ${i + 1} de ${st.packs.length}</b> · ${pack.length} cartas${rare.length ? ` · ${rare.map((x) => esc(card(x.id)?.name || '')).join(', ')}` : ''}</p>
      <div class="grid pack" data-keep="pack">${pack.map((x) => cardTile(x, 0, { extra: `<small class="rar">${RAR[card(x.id)?.rarity] || ''}${x.foil ? ' · foil' : ''}</small>` })).join('')}</div>
      <div class="row sticky-bar">
        ${i < st.packs.length - 1 ? `<button class="btn primary grow" data-a="sealedNext">Abrir el siguiente ›</button><button class="btn" data-a="sealedAll">Abrir todos</button>` : '<button class="btn primary grow" data-a="sealedAll">Construir el mazo ›</button>'}
      </div>
    </main>`;
  },
};
A.sealedNext = () => {
  const st = load();
  st.seen = Math.min(st.packs.length - 1, st.seen + 1);
  save(st);
  render();
  window.scrollTo(0, 0);
};
A.sealedAll = () => {
  const st = load();
  st.seen = st.packs.length;
  save(st);
  go('sealedBuild');
};
A.sealedZoom = (ds) => openSheet('zoom', { def: ds.id, face: 0 });

// ---------- 3. construir el mazo ----------
const COLOR_ORDER = ['W', 'U', 'B', 'R', 'G'];
function colorKey(d) {
  if (!d) return 9;
  if (isLand(d)) return 8;
  const cs = d.colors || [];
  if (cs.length > 1) return 6;
  if (!cs.length) return 7;
  return COLOR_ORDER.indexOf(cs[0]);
}
const FILTERS = [
  ['all', 'Todas'],
  ['in', 'En el mazo'],
  ['W', 'Blanco'],
  ['U', 'Azul'],
  ['B', 'Negro'],
  ['R', 'Rojo'],
  ['G', 'Verde'],
  ['M', 'Multicolor'],
  ['C', 'Incoloras y tierras'],
];
function passes(f, d, inDeck) {
  if (f === 'all') return true;
  if (f === 'in') return inDeck;
  const cs = d?.colors || [];
  if (f === 'M') return cs.length > 1;
  if (f === 'C') return !cs.length;
  return cs.length === 1 && cs[0] === f;
}

function counts(st) {
  const all = st.packs.flat();
  const chosen = st.deck.map((i) => all[i]).filter(Boolean);
  const defs = chosen.map((x) => card(x.id)).filter(Boolean);
  const lands = defs.filter((d) => isLand(d)).length + Object.values(st.basics).reduce((a, b) => a + b, 0);
  const spells = defs.filter((d) => !isLand(d)).length;
  const creatures = defs.filter((d) => deckGroup(d) === 'creature').length;
  return { total: chosen.length + Object.values(st.basics).reduce((a, b) => a + b, 0), lands, spells, creatures, defs };
}

SCREENS.sealedBuild = {
  html() {
    const st = load();
    if (!st) return `${backBar('Construir', 'sealed')}<main class="pad"><p class="empty">No hay sobres abiertos.</p></main>`;
    const f = S.sealedFilter || 'all';
    const all = st.packs.flat().map((x, i) => ({ x, i, d: card(x.id) }));
    const inDeck = new Set(st.deck);
    const list = all
      .filter(({ d, i }) => passes(f, d, inDeck.has(i)))
      .sort((a, b) => colorKey(a.d) - colorKey(b.d) || (a.d?.cmc || 0) - (b.d?.cmc || 0) || (a.d?.name || '').localeCompare(b.d?.name || ''));
    const c = counts(st);
    const ok = c.total >= LIMITED_MIN;
    const NAMES_ES = { W: 'Llanura', U: 'Isla', B: 'Pantano', R: 'Montaña', G: 'Bosque' };
    return `${backBar(`Construir · ${st.set.name}`, 'sealed')}
    <div class="build-bar ${ok ? 'ok' : ''}"><span><b>${c.total}</b>/${LIMITED_MIN} · ${c.spells} hechizos (${c.creatures} criaturas) · ${c.lands} tierras</span><button class="btn small primary" data-a="sealedSave" ${ok ? '' : 'disabled'}>Guardar mazo</button></div>
    <main class="pad">
      <p class="hint">Toca una carta para meterla o sacarla del mazo. Mantén pulsada para verla en grande. Lo que no uses queda en el banquillo.</p>
      <nav class="chips" data-keep="sf">${FILTERS.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-a="sealedFilter" data-f="${k}">${l}</button>`).join('')}</nav>
      <div class="grid" data-keep="pool">${list.map(({ x, i }) => cardTile(x, i, { sel: inDeck.has(i), a: 'sealedToggle' })).join('') || '<p class="hint">Nada con este filtro.</p>'}</div>
      <h3 class="sec">Tierras básicas</h3>
      <ul class="ctr-list">${COLOR_ORDER.map((k) => `<li><span>${symText(`{${k}}`)} ${NAMES_ES[k]}</span><button class="qty" data-a="sealedBasic" data-k="${k}" data-d="-1" aria-label="Quitar">${icon('minus')}</button><b>${st.basics[k]}</b><button class="qty" data-a="sealedBasic" data-k="${k}" data-d="1" aria-label="Añadir">${icon('plus')}</button></li>`).join('')}</ul>
      <button class="btn block" data-a="sealedLands">Sugerir tierras hasta ${LIMITED_MIN}</button>
      <p class="hint">Lo habitual: 23 hechizos y 17 tierras, de uno o dos colores.</p>
    </main>`;
  },
};
A.sealedFilter = (ds) => {
  S.sealedFilter = ds.f;
  render();
};
A.sealedToggle = (ds) => {
  const st = load();
  const i = parseInt(ds.i, 10);
  st.deck = st.deck.includes(i) ? st.deck.filter((x) => x !== i) : [...st.deck, i];
  save(st);
  render();
};
A.sealedBasic = (ds) => {
  const st = load();
  st.basics[ds.k] = Math.max(0, Math.min(40, st.basics[ds.k] + parseInt(ds.d, 10)));
  save(st);
  render();
};
A.sealedLands = () => {
  const st = load();
  const c = counts(st);
  const nonBasic = c.total - Object.values(st.basics).reduce((a, b) => a + b, 0);
  const need = Math.max(0, LIMITED_MIN - nonBasic);
  if (!need) return toast('Ya tienes 40 cartas sin tierras básicas');
  st.basics = suggestLands(c.defs.filter((d) => !isLand(d)), need);
  save(st);
  render();
  toast(`Añadidas ${need} tierras básicas según los colores de tus cartas`);
};
A.sealedSave = () => {
  const st = load();
  const all = st.packs.flat();
  const add = (list, id, n = 1) => {
    const e = list.find((x) => x.id === id);
    if (e) e.n += n;
    else list.push({ id, n });
  };
  const main = [];
  const side = [];
  all.forEach((x, i) => add(st.deck.includes(i) ? main : side, x.id));
  for (const [k, n] of Object.entries(st.basics)) if (n && st.basicIds[k]) add(main, st.basicIds[k], n);
  const n = (store.listDecks().filter((d) => d.sealed?.at === st.at).length || 0) + 1;
  const d = store.newDeck(`Sellado · ${st.set.name}${n > 1 ? ` (${n})` : ''}`, 'limited');
  d.main = main;
  d.side = side;
  d.sealed = { set: st.set.code, at: st.at };
  if (!store.saveDeck(d)) return toast('No queda espacio en el móvil para guardar', 'err');
  toast('Mazo guardado. Juega en solitario o crea una sala con formato Limitado.');
  go('deck', { id: d.id });
};
