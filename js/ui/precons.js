// Biblioteca de mazos precon de Commander (los más jugados). Las listas están en data/precons.json.
import { esc } from '../util.js';
import * as store from '../store.js';
import { api, compact } from '../scryfall.js';
import { imgOf, symbolUrl } from '../cardinfo.js';
import { S, SCREENS, SHEETS, A, go, render, renderSheet, toast, openSheet, closeSheet, icon, symText, backBar } from './core.js';
import { importText } from './importer.js';

let DATA = null; // { decks: [...] }
let loading = null;

async function loadData() {
  if (DATA) return DATA;
  if (!loading)
    loading = fetch('data/precons.json')
      .then((r) => {
        if (!r.ok) throw new Error('No se pudo cargar la lista de precons');
        return r.json();
      })
      .then((j) => (DATA = j))
      .finally(() => (loading = null));
  return loading;
}

// Comandantes: una sola petición a Scryfall para todos, y se guardan en el móvil
const cmdMap = () => store.get('preconCmd', {});
async function loadCommanders() {
  const map = cmdMap();
  const missing = DATA.decks.filter((d) => !map[d.id] || !store.getCard(map[d.id]));
  if (!missing.length) return;
  const ids = missing.map((d) => (d.cmdCn ? { set: d.cmdSet, collector_number: d.cmdCn } : { name: d.cmdName || d.commander, set: d.cmdSet }));
  const r = await api('/cards/collection', { identifiers: ids });
  const defs = [];
  for (const d of missing) {
    const nm = (d.cmdName || d.commander).toLowerCase();
    const c = (r.data || []).find((x) => (d.cmdCn ? x.set === d.cmdSet && x.collector_number === d.cmdCn : x.name.toLowerCase() === nm || x.name.split(' // ')[0].toLowerCase() === nm));
    if (c) {
      const def = compact(c);
      defs.push(def);
      map[d.id] = def.id;
    }
  }
  store.putCards(defs);
  store.set('preconCmd', map);
}

export const preconList = () => DATA?.decks || null;
export const ensurePrecons = () => loadData();

// Descarga un precon y lo guarda como mazo propio. Devuelve { deck, result }.
export async function addPrecon(id, onProgress = () => {}) {
  await loadData();
  const p = DATA.decks.find((d) => d.id === id);
  if (!p) throw new Error('Ese precon no existe');
  const d = store.newDeck(cleanName(p.name), 'commander');
  d.precon = p.id;
  onProgress('Descargando las cartas…');
  const r = await importText(d, p.text, 'replace', onProgress);
  if (!store.saveDeck(d)) throw new Error('No queda espacio en el móvil para guardar el mazo');
  return { deck: d, result: r };
}

const pips = (ci) => (ci?.length ? ci : ['C']).map((c) => `<img class="sym" src="${symbolUrl(c)}" alt="${c}">`).join('');
const owned = (id) => store.listDecks().filter((d) => d.precon === id);

export const GROUPS = [
  ['popular', 'Los más jugados'],
  ['ff', 'Final Fantasy'],
  ['marvel', 'Marvel'],
  ['40k', 'Warhammer 40.000'],
  ['lotr', 'El Señor de los Anillos'],
  ['who', 'Doctor Who'],
  ['fallout', 'Fallout'],
];

function tile(p, map) {
  const c = store.getCard(map[p.id]);
  const src = c ? imgOf(c, 0, 'normal') : null;
  const have = owned(p.id).length;
  return `<button class="precon" data-a="preconOpen" data-id="${esc(p.id)}">
    <span class="art">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}</span>
    <span class="pi"><b>${esc(cleanName(p.name))}</b><small>${esc(p.commander)}</small><small>${esc(prod(p))}</small>
    <span class="pips">${c ? pips(c.ci) : ''}${p.theme ? `<em>${esc(p.theme)}</em>` : ''}</span></span>
    ${have ? '<i class="have">Lo tienes</i>' : ''}</button>`;
}

SCREENS.precons = {
  html() {
    if (!DATA) {
      loadData()
        .then(() => {
          if (S.screen === 'precons') render();
          return loadCommanders();
        })
        .then(() => S.screen === 'precons' && render())
        .catch((e) => toast(e.message, 'err'));
      return `${backBar('Mazos precon', 'decks')}<main class="pad"><p class="hint pulse">Cargando…</p></main>`;
    }
    const map = cmdMap();
    const f = S.preconFilter || 'all';
    const groups = GROUPS.filter(([g]) => f === 'all' || f === g);
    return `${backBar('Mazos precon', 'decks')}
    <main class="pad">
      <p class="hint">Mazos preconstruidos de Commander con sus listas oficiales. Al añadir uno se descargan sus 100 cartas de Scryfall y queda en «Mis mazos» para jugarlo o modificarlo.</p>
      <nav class="chips" data-keep="chips">${[['all', 'Todos'], ...GROUPS].map(([g, l]) => `<button class="chip ${f === g ? 'on' : ''}" data-a="preconFilter" data-g="${g}">${esc(l)}</button>`).join('')}</nav>
      ${groups
        .map(([g, label]) => {
          const list = DATA.decks.filter((p) => (p.group || 'popular') === g);
          if (!list.length) return '';
          return `<h3 class="sec">${esc(label)} <span>${list.length}</span></h3>${g === 'popular' ? '<p class="hint">Ordenados por la popularidad de su comandante en EDHREC.</p>' : ''}<div class="precons">${list.map((p) => tile(p, map)).join('')}</div>`;
        })
        .join('')}
    </main>`;
  },
};
A.preconFilter = (ds) => {
  S.preconFilter = ds.g;
  render();
};

const prod = (p) => (String(p.product).includes(String(p.year)) ? p.product : `${p.product} · ${p.year}`);
const cleanName = (n) => n.replace(/\s*\((FINAL FANTASY [^)]*)\)/, ' · $1');

A.preconOpen = (ds) => openSheet('precon', { id: ds.id });
SHEETS.precon = {
  title: (sh) => cleanName(DATA?.decks.find((d) => d.id === sh.id)?.name || 'Precon'),
  wide: true,
  html(sh) {
    const p = DATA.decks.find((d) => d.id === sh.id);
    const c = store.getCard(cmdMap()[p.id]);
    const mine = owned(p.id);
    const lines = p.text.split('\n').filter((l) => /^\d/.test(l));
    return `<div class="card-detail">
      <div class="imgs">${c ? `<img class="card-img" src="${esc(imgOf(c, 0, 'normal') || '')}" alt="${esc(c.name)}">` : ''}</div>
      <div class="txt">
        <p class="where">${esc(prod(p))} · ${p.total} cartas</p>
        <p class="tl"><b>${esc(p.commander)}</b><span class="mana">${c ? symText(c.mana_cost) : ''}</span></p>
        ${c ? `<p class="ty">${esc(c.type_line)}</p><p class="ot">${symText(c.oracle_text)}</p>` : ''}
      </div>
      ${sh.busy ? `<p class="hint pulse">${esc(sh.busy)}</p>` : `<div class="actions">
        <button class="btn primary" data-a="preconAdd">${mine.length ? 'Añadir otra copia' : 'Añadir a mis mazos'}</button>
        ${mine.length ? `<button class="btn" data-a="openDeck" data-id="${esc(mine[0].id)}">Abrir el que ya tienes</button>` : ''}
      </div>`}
      <details><summary>Ver la lista (${lines.length} líneas)</summary><ul class="plist">${lines.map((l) => `<li>${esc(l.replace(/\s\([A-Z0-9]+\)\s\S+$/, ''))}</li>`).join('')}</ul></details>
    </div>`;
  },
};

A.preconAdd = async () => {
  const sh = S.sheets.at(-1);
  if (sh.busy) return;
  sh.busy = 'Descargando las cartas…';
  renderSheet();
  try {
    const { deck: d, result: r } = await addPrecon(sh.id, (m) => {
      sh.busy = m;
      renderSheet();
    });
    toast(`${d.name} añadido (${r.n} cartas${r.notFound.length ? `, ${r.notFound.length} sin encontrar` : ''})`);
    closeSheet(true);
    go('deck', { id: d.id, missing: r.notFound });
  } catch (e) {
    sh.busy = null;
    renderSheet();
    toast(e.message, 'err');
  }
};
