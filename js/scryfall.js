// Cliente de la API de Scryfall (https://scryfall.com/docs/api)
// - Máximo ~10 peticiones por segundo: se espera 100 ms entre peticiones.
// - Las imágenes (cards.scryfall.io) no tienen límite.
// - Se guarda una versión compacta de cada carta para no repetir peticiones.

import { sleep } from './util.js';
import { LEGAL_KEYS } from './formats.js';

const API = 'https://api.scryfall.com';
let nextSlot = 0;

async function throttle() {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 100;
  if (wait) await sleep(wait);
}

export async function api(path, body) {
  await throttle();
  let r;
  try {
    r = await fetch(path.startsWith('http') ? path : API + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new Error('Sin conexión con Scryfall. Revisa tu conexión a internet.');
  }
  if (r.status === 429) {
    await sleep(1000);
    return api(path, body);
  }
  let j = null;
  try {
    j = await r.json();
  } catch {}
  if (!r.ok) {
    const e = new Error(j?.details || `Scryfall respondió ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return j;
}

const SAFE_IMG = /^https:\/\/([a-z0-9-]+\.)*scryfall\.(io|com)\//;
const img = (u) => (typeof u === 'string' && SAFE_IMG.test(u) ? u : undefined);

const LEG = { legal: 'l', not_legal: 'n', banned: 'b', restricted: 'r' };

// Convierte un objeto de carta de Scryfall a nuestra definición compacta
export function compact(c) {
  const faces = Array.isArray(c.card_faces)
    ? c.card_faces.map((f) => ({
        name: f.name,
        mana_cost: f.mana_cost || '',
        type_line: f.type_line || '',
        oracle_text: f.oracle_text || '',
        power: f.power,
        toughness: f.toughness,
        loyalty: f.loyalty,
        img: img(f.image_uris?.normal),
        imgS: img(f.image_uris?.small),
      }))
    : null;
  const dfc = !!(faces && faces.length > 1 && !c.image_uris && faces[0].img);
  const legal = {};
  if (c.legalities) for (const k of LEGAL_KEYS) legal[k] = LEG[c.legalities[k]] || 'n';
  const tokens = (c.all_parts || [])
    .filter((p) => p.id !== c.id && (p.component === 'token' || (p.component === 'combo_piece' && /\b(Token|Emblem)\b/.test(p.type_line || ''))))
    .map((p) => ({ id: p.id, name: p.name, type: p.type_line }));
  return {
    id: c.id,
    name: c.name,
    mana_cost: c.mana_cost ?? faces?.[0]?.mana_cost ?? '',
    cmc: c.cmc || 0,
    type_line: c.type_line || faces?.map((f) => f.type_line).join(' // ') || '',
    oracle_text: c.oracle_text ?? (faces ? faces.map((f) => f.oracle_text).join('\n—\n') : ''),
    power: c.power ?? faces?.[0]?.power,
    toughness: c.toughness ?? faces?.[0]?.toughness,
    loyalty: c.loyalty ?? faces?.[0]?.loyalty,
    ci: c.color_identity || [],
    colors: c.colors || faces?.[0]?.colors || [],
    kw: c.keywords || [],
    legal,
    img: img(c.image_uris?.normal) || faces?.[0]?.img,
    imgS: img(c.image_uris?.small) || faces?.[0]?.imgS,
    faces: faces && faces.length > 1 ? faces : undefined,
    dfc,
    layout: c.layout,
    tokens: tokens.length ? tokens : undefined,
    set: c.set,
    cn: c.collector_number,
    rarity: c.rarity,
    printed: c.printed_name || undefined,
  };
}

// Limpia una definición recibida de otro jugador antes de usarla
export function sanitizeDef(d) {
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || d.id.length > 64 || typeof d.name !== 'string') return null;
  const s = (v, n = 2000) => (v == null ? undefined : String(v).slice(0, n));
  const faces = Array.isArray(d.faces)
    ? d.faces.slice(0, 4).map((f) => ({
        name: s(f?.name, 200) || '',
        mana_cost: s(f?.mana_cost, 100) || '',
        type_line: s(f?.type_line, 200) || '',
        oracle_text: s(f?.oracle_text) || '',
        power: s(f?.power, 8),
        toughness: s(f?.toughness, 8),
        loyalty: s(f?.loyalty, 8),
        img: img(f?.img),
        imgS: img(f?.imgS),
      }))
    : undefined;
  return {
    id: d.id,
    name: s(d.name, 200),
    mana_cost: s(d.mana_cost, 100) || '',
    cmc: Number(d.cmc) || 0,
    type_line: s(d.type_line, 300) || '',
    oracle_text: s(d.oracle_text, 4000) || '',
    power: s(d.power, 8),
    toughness: s(d.toughness, 8),
    loyalty: s(d.loyalty, 8),
    ci: Array.isArray(d.ci) ? d.ci.filter((x) => /^[WUBRGC]$/.test(x)) : [],
    colors: Array.isArray(d.colors) ? d.colors.filter((x) => /^[WUBRGC]$/.test(x)) : [],
    kw: Array.isArray(d.kw) ? d.kw.slice(0, 30).map((x) => s(x, 40)) : [],
    legal: d.legal && typeof d.legal === 'object' ? Object.fromEntries(LEGAL_KEYS.map((k) => [k, /^[lnbr]$/.test(d.legal[k]) ? d.legal[k] : 'n'])) : undefined,
    img: img(d.img),
    imgS: img(d.imgS),
    faces,
    dfc: !!d.dfc,
    layout: s(d.layout, 30),
    tokens: Array.isArray(d.tokens) ? d.tokens.slice(0, 20).map((t) => ({ id: s(t.id, 64), name: s(t.name, 200), type: s(t.type, 200) })) : undefined,
    custom: !!d.custom,
    set: s(d.set, 10),
    cn: s(d.cn, 10),
  };
}

const lc = (s) => String(s || '').toLowerCase();

function matches(card, e) {
  if (e.set && e.cn) return lc(card.set) === e.set && lc(card.collector_number) === lc(e.cn);
  const n = lc(e.name);
  if (lc(card.name) === n) return true;
  if (lc(card.name).split(' // ')[0] === n) return true;
  if (card.card_faces?.some((f) => lc(f.name) === n)) return true;
  if (lc(card.printed_name) === n) return true;
  return false;
}

// Resuelve las entradas de una lista (parser.js) a cartas de Scryfall.
// Devuelve { found: [{entry, def}], notFound: [entry] }
export async function resolveEntries(entries, onProgress = () => {}) {
  const found = [];
  let pending = [...entries];
  // 1) Por edición + número, luego por nombre, en lotes de 75
  for (const mode of ['print', 'name']) {
    const batch = pending.filter((e) => mode === 'name' || (e.set && e.cn) || e.set);
    const rest = pending.filter((e) => !batch.includes(e));
    const next = [...rest];
    for (let i = 0; i < batch.length; i += 75) {
      const chunk = batch.slice(i, i + 75);
      onProgress(`Buscando cartas… (${Math.min(found.length + i + chunk.length, entries.length)}/${entries.length})`);
      const ids = chunk.map((e) =>
        mode === 'print' ? (e.cn ? { set: e.set, collector_number: e.cn } : { name: e.name, set: e.set }) : { name: e.name }
      );
      const r = await api('/cards/collection', { identifiers: ids });
      const data = r.data || [];
      for (const e of chunk) {
        const ent = mode === 'print' && !e.cn ? { name: e.name } : e;
        const card = data.find((c) => matches(c, mode === 'print' && e.cn ? e : ent));
        if (card) found.push({ entry: e._orig || e, def: compact(card) });
        else next.push(mode === 'print' ? { ...e, set: undefined, cn: undefined, _orig: e } : e);
      }
    }
    pending = next;
    if (!pending.length) break;
  }
  // 2) Búsqueda aproximada y en otros idiomas (p. ej. nombres en español)
  const notFound = [];
  for (const e0 of pending) {
    const e = e0._orig || e0;
    onProgress(`Buscando "${e.name}"…`);
    let card = null;
    try {
      card = await api(`/cards/named?fuzzy=${encodeURIComponent(e.name)}`);
    } catch {}
    if (!card) {
      try {
        const r = await api(`/cards/search?q=${encodeURIComponent(`!"${e.name}"`)}&include_multilingual=true&unique=cards`);
        card = r.data?.[0] || null;
      } catch {}
    }
    if (!card) {
      try {
        const r = await api(`/cards/search?q=${encodeURIComponent(e.name)}&include_multilingual=true&unique=cards`);
        card = r.data?.find((c) => lc(c.printed_name) === lc(e.name)) || null;
      } catch {}
    }
    if (card) found.push({ entry: e, def: compact(card) });
    else notFound.push(e);
  }
  return { found, notFound };
}

export async function searchCards(q, page) {
  const url = page || `/cards/search?q=${encodeURIComponent(q)}&unique=cards&order=name`;
  try {
    const r = await api(url);
    return { cards: (r.data || []).map(compact), next: r.has_more ? r.next_page : null, total: r.total_cards || 0 };
  } catch (e) {
    if (e.status === 404) return { cards: [], next: null, total: 0 };
    throw e;
  }
}

export async function searchTokens(q) {
  const url = `/cards/search?q=${encodeURIComponent(`t:token ${q}`)}&unique=art&include_extras=true&order=name`;
  try {
    const r = await api(url);
    return (r.data || []).slice(0, 60).map(compact);
  } catch (e) {
    if (e.status === 404) return [];
    throw e;
  }
}

export async function cardById(id) {
  return compact(await api(`/cards/${encodeURIComponent(id)}`));
}

// Ediciones que se pueden abrir en sobres (expansiones, básicas, masters y de draft), de la más nueva a la más antigua
const SET_TYPES = ['expansion', 'core', 'masters', 'draft_innovation'];
export async function listSets() {
  const r = await api('/sets');
  const today = new Date().toISOString().slice(0, 10);
  return (r.data || [])
    .filter((s) => SET_TYPES.includes(s.set_type) && !s.digital && s.released_at && s.released_at <= today && s.card_count >= 100 && !/jumpstart/i.test(s.name))
    .sort((a, b) => b.released_at.localeCompare(a.released_at))
    .map((s) => ({ code: s.code, name: s.name, released: s.released_at, type: s.set_type }));
}

// Todas las cartas de una edición que salen en sobres, más sus tierras básicas
export async function setCards(code, onProgress = () => {}) {
  let url = `/cards/search?q=${encodeURIComponent(`set:${code}`)}&unique=prints&order=set`;
  const out = [];
  let page = 1;
  while (url) {
    onProgress(`Descargando la edición… (página ${page})`);
    const r = await api(url);
    for (const c of r.data || []) {
      const basic = /\bBasic\b/.test(c.type_line || '') && /\bLand\b/.test(c.type_line || '');
      if (c.booster === false && !basic) continue;
      if (!['common', 'uncommon', 'rare', 'mythic'].includes(c.rarity) && !basic) continue;
      out.push(compact(c));
    }
    url = r.has_more ? r.next_page : null;
    page++;
    if (page > 12) break;
  }
  return out;
}
