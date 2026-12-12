// Cliente de la API de Scryfall (https://scryfall.com/docs/api)
// - Máximo ~10 peticiones por segundo: se espera 100 ms entre peticiones.
// - Las imágenes (cards.scryfall.io) no tienen límite.
// - Se guarda una versión compacta de cada carta para no repetir peticiones.

import { sleep } from './util.js';
import { LEGAL_KEYS } from './formats.js';
import { trType, glossaryCard } from './glosario.js';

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
  const loc = c.lang && c.lang !== 'en';
  const faces = Array.isArray(c.card_faces)
    ? c.card_faces.map((f) => ({
        name: f.name,
        printed: (loc && f.printed_name) || undefined,
        ptype: (loc && f.printed_type_line) || undefined,
        ptext: (loc && f.printed_text) || undefined,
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
    lang: loc ? c.lang : undefined,
    printed: (loc && c.printed_name) || undefined,
    ptype: (loc && c.printed_type_line) || undefined,
    ptext: (loc && c.printed_text) || undefined,
  };
}

// Limpia una definición recibida de otro jugador antes de usarla
export function sanitizeDef(d) {
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || d.id.length > 64 || typeof d.name !== 'string') return null;
  const s = (v, n = 2000) => (v == null ? undefined : String(v).slice(0, n));
  const faces = Array.isArray(d.faces)
    ? d.faces.slice(0, 4).map((f) => ({
        name: s(f?.name, 200) || '',
        printed: s(f?.printed, 200),
        ptype: s(f?.ptype, 200),
        ptext: s(f?.ptext),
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
    lang: d.lang && /^[a-z]{2,3}$/.test(d.lang) ? d.lang : undefined,
    printed: s(d.printed, 200),
    ptype: s(d.ptype, 300),
    ptext: s(d.ptext, 4000),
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

// ---- Idioma de las cartas ----
// Las cartas en otros idiomas traen el texto de reglas (oracle) en inglés, que es el que lee el motor;
// del idioma solo cambian la imagen y los textos impresos (printed_name, printed_type_line, printed_text).

const okImage = (c) => !['missing', 'placeholder'].includes(c.image_status) && !!compact(c).img;

// Busca con una consulta que junta varias cartas (p. ej. «lang:es (!"A" or !"B")») y sigue las páginas
async function searchAll(q, unique, maxPages = 5) {
  let url = `/cards/search?q=${encodeURIComponent(q)}&unique=${unique}&include_multilingual=true&order=released&dir=desc`;
  const out = [];
  for (let page = 0; url && page < maxPages; page++) {
    let r;
    try {
      r = await api(url);
    } catch (e) {
      if (e.status === 404) break; // ninguna carta
      throw e;
    }
    out.push(...(r.data || []));
    url = r.has_more ? r.next_page : null;
  }
  return out;
}

// Parte los términos en consultas de longitud razonable
// Scryfall no admite más de 20 condiciones anidadas por búsqueda: además del largo, se limita el número de términos.
function chunks(terms, prefix, maxTerms, max = 700) {
  const out = [];
  let cur = [];
  for (const t of terms) {
    if (cur.length && (cur.length >= maxTerms || (prefix + cur.join(' or ') + t).length > max)) {
      out.push(cur);
      cur = [];
    }
    cur.push(t);
  }
  if (cur.length) out.push(cur);
  return out;
}

// Versión de cada carta en el idioma pedido ('es' o 'en'), si existe. Devuelve Map id antiguo → definición nueva
// (solo las que cambian). Primero se busca la misma edición y número; si no, cualquier impresión con ese nombre.
export async function translateDefs(defs, lang = 'es', onProgress = () => {}, { keepSets = [] } = {}) {
  const keep = new Set(keepSets.map((x) => String(x).toLowerCase()));
  const out = new Map();
  const todo = [...new Map(defs.filter((d) => d && !d.custom && !/^tok-/.test(d.id) && (d.lang || 'en') !== lang).map((d) => [d.id, d])).values()];
  if (!todo.length) return out;
  const put = (d, card) => {
    const nd = compact(card);
    if (!nd.tokens && d.tokens) nd.tokens = d.tokens;
    out.set(d.id, nd);
  };
  if (lang === 'en') {
    // Al inglés: lo mismo que importar la lista con edición y número (la colección devuelve la carta en inglés)
    const entries = todo.map((d) => ({ name: d.name, set: d.set, cn: d.cn, qty: 1, _id: d.id }));
    const { found } = await resolveEntries(entries, onProgress);
    for (const { entry, def } of found) {
      const d = todo.find((x) => x.id === (entry._orig || entry)._id);
      if (d && def.id !== d.id) out.set(d.id, def);
    }
    return out;
  }
  const lq = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9★-]/g, '');
  // Si falla un lote, se sigue con los demás: esas cartas se quedan como estaban.
  const safe = async (q, unique, pages) => {
    try { return await searchAll(q, unique, pages); } catch (e) { console.warn('Lote de traducción fallido', e); return []; }
  };
  // 1) Misma edición y número
  let rest = todo;
  const withPrint = todo.filter((d) => d.set && d.cn && lq(d.set) && lq(d.cn));
  const pre = `lang:${lang} (`;
  const groups1 = chunks(withPrint.map((d) => `(set:${lq(d.set)} cn:"${lq(d.cn)}")`), pre, 9);
  onProgress('Buscando las cartas en castellano…');
  for (const g of groups1) {
    const cards = await safe(`${pre}${g.join(' or ')})`, 'prints');
    for (const d of withPrint) {
      if (out.has(d.id)) continue;
      const c = cards.find((x) => lq(x.set) === lq(d.set) && lq(x.collector_number) === lq(d.cn) && x.lang === lang && okImage(x));
      if (c) put(d, c);
    }
  }
  // 2) Cualquier impresión con ese nombre: la más reciente, y en papel si se puede.
  // Las tierras básicas tienen cientos de impresiones: van aparte y basta la primera página.
  // Las cartas de la temática del mazo (Final Fantasy, Tortugas Ninja…) no se cambian por otra
  // colección aunque allí estén en castellano: mejor en inglés pero con su ilustración.
  rest = todo.filter((d) => !out.has(d.id) && !d.name.includes('"') && !keep.has(String(d.set || '').toLowerCase()));
  const basic = (d) => /\bBasic\b/.test(d.type_line || '');
  for (const [list, pages] of [[rest.filter(basic), 1], [rest.filter((d) => !basic(d)), 5]]) {
    for (const g of chunks(list.map((d) => `!"${d.name}"`), pre, 18)) {
      const cards = await safe(`${pre}${g.join(' or ')})`, 'prints', pages);
      for (const d of list) {
        if (out.has(d.id)) continue;
        const same = cards.filter((x) => lc(x.name) === lc(d.name) && x.lang === lang && okImage(x));
        same.sort((a, b) => (a.digital ? 1 : 0) - (b.digital ? 1 : 0) || String(b.released_at || '').localeCompare(String(a.released_at || '')));
        if (same[0]) put(d, same[0]);
      }
    }
  }
  return out;
}

// ---- Mazos temáticos ----
// La edición (o ediciones) que marca la temática de un mazo: la que más cartas aporta, sin contar
// tierras básicas, y las que la lista pide expresamente varias veces (p. ej. las básicas de un precon).
const isBasic = (d) => /\bBasic\b/.test(d?.type_line || '');
export function themeSets(defs, entries = []) {
  const uniq = [...new Map(defs.filter(Boolean).map((d) => [d.id, d])).values()];
  const nonBasic = uniq.filter((d) => !isBasic(d) && d.set && !d.custom);
  const count = new Map();
  for (const d of nonBasic) count.set(lc(d.set), (count.get(lc(d.set)) || 0) + 1);
  const asked = new Map();
  for (const e of entries) if (e.set) asked.set(lc(e.set), (asked.get(lc(e.set)) || 0) + 1);
  const out = [];
  const top = [...count].sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 6 && top[1] >= nonBasic.length * 0.3) out.push(top[0]);
  for (const [set, n] of [...asked].sort((a, b) => b[1] - a[1])) if (n >= 2 && n >= entries.length * 0.04 && !out.includes(set)) out.push(set);
  return out.slice(0, 3);
}

// Pone en una impresión de la temática las cartas que estén en otra colección pero que también se
// imprimieron en ella (Sol Ring, Command Tower…). Prefiere el idioma pedido y, si no, el inglés.
export async function alignToSets(defs, sets, lang = 'en', onProgress = () => {}) {
  const out = new Map();
  if (!sets.length) return out;
  const inSet = new Set(sets.map(lc));
  const todo = [...new Map(defs.filter((d) => d && !d.custom && !/^tok-/.test(d.id) && !inSet.has(lc(d.set)) && !d.name.includes('"')).map((d) => [d.id, d])).values()];
  if (!todo.length) return out;
  onProgress('Buscando las cartas de la temática del mazo…');
  const pre = `(${sets.map((x) => `set:${x.replace(/[^a-z0-9]/gi, '')}`).join(' or ')}) (`;
  const order = (c) => sets.map(lc).indexOf(lc(c.set));
  for (const g of chunks(todo.map((d) => `!"${d.name}"`), pre, 18 - sets.length * 2)) {
    let cards = [];
    try {
      cards = await searchAll(`${pre}${g.join(' or ')})`, 'prints', 3);
    } catch (e) {
      console.warn('Lote de la temática fallido', e);
    }
    for (const d of todo) {
      const same = cards.filter((x) => lc(x.name) === lc(d.name) && ['en', lang].includes(x.lang) && okImage(x) && !x.digital);
      // Primero el idioma pedido, luego la edición principal de la temática y el número más bajo (la versión normal)
      same.sort((a, b) => (b.lang === lang) - (a.lang === lang) || order(a) - order(b) || (parseInt(a.collector_number, 10) || 0) - (parseInt(b.collector_number, 10) || 0));
      if (same[0]) {
        const nd = compact(same[0]);
        if (!nd.tokens && d.tokens) nd.tokens = d.tokens;
        out.set(d.id, nd);
      }
    }
  }
  return out;
}

// Cambia en un mazo los ids según el mapa de translateDefs (junta las copias que acaben siendo la misma carta)
export function remapDeck(deck, map) {
  const fix = (list) => {
    const out = [];
    for (const e of list) {
      const id = map.get(e.id)?.id || e.id;
      const ex = out.find((x) => x.id === id);
      if (ex) ex.n += e.n;
      else out.push({ ...e, id });
    }
    return out;
  };
  deck.main = fix(deck.main);
  deck.side = fix(deck.side);
  deck.commanders = [...new Set(deck.commanders.map((id) => map.get(id)?.id || id))];
  return deck;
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

// La ficha que crea una carta, de su misma colección: Scryfall guarda las fichas de cada edición en «t» +
// su código (las de M13, en «tm13»). want: { name, pt: '1/1', colors: ['R'] }. Si esa colección no tiene esa
// ficha, la que Scryfall enlaza a la carta (all_parts); si tampoco, null (se queda la ficha de texto).
export async function tokenFor(src, want) {
  const name = String(want?.name || '').trim();
  if (!name) return null;
  const same = (c) => {
    const f = c.faces?.[0] || c;
    if (want.pt && `${f.power ?? c.power}/${f.toughness ?? c.toughness}` !== want.pt) return false;
    if (want.colors?.length && [...(c.colors || [])].sort().join('') !== [...want.colors].sort().join('')) return false;
    return true;
  };
  if (src?.set) {
    const q = `t:token !"${name.replace(/"/g, '')}" (set:t${src.set} or set:${src.set})`;
    try {
      const r = await api(`/cards/search?q=${encodeURIComponent(q)}&unique=prints&include_extras=true`);
      const cs = (r.data || []).map(compact);
      const hit = cs.find(same) || (!want.pt && !want.colors?.length ? cs[0] : null);
      if (hit) return hit;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
  }
  const part = (src?.tokens || []).find((t) => t.name?.toLowerCase() === name.toLowerCase());
  if (part) return cardById(part.id);
  return null;
}

// Todas las impresiones de una carta (ediciones, promos, arte alternativo, otros idiomas), de la más nueva a la más
// antigua, para elegir su imagen. Solo las que tienen imagen. Como mucho 3 páginas (525 impresiones).
export async function printsOf(name) {
  const q = `!"${String(name).split(' // ')[0].replace(/"/g, '')}"`;
  const list = await searchAll(q, 'prints', 3);
  return list.filter(okImage).map((c) => ({ def: compact(c), setName: c.set_name || (c.set || '').toUpperCase(), lang: c.lang || 'en' }));
}

export async function cardById(id) {
  return compact(await api(`/cards/${encodeURIComponent(id)}`));
}

// Ediciones en papel ya publicadas, de la más nueva a la más antigua
export async function listSets() {
  const r = await api('/sets');
  const today = new Date().toISOString().slice(0, 10);
  return (r.data || [])
    .filter((s) => !s.digital && s.released_at && s.released_at <= today)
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

// ---------- traducción al castellano para leer una carta en inglés ----------
// Tres fuentes, por orden:
// 1) Su impresión oficial en castellano (Scryfall: printed_name, printed_type_line, printed_text).
// 2) Si no la hay (las ediciones nuevas a veces tardan), una traducción automática gratuita (MyMemory) del texto,
//    con los tipos traducidos con un pequeño diccionario y el nombre en inglés.
// 3) Sin conexión (o si el traductor falla o llega a su límite), el glosario de js/glosario.js: aproximado, pero
//    siempre funciona. Esta no se guarda, para volver a intentarlo con conexión.
// Las dos primeras se guardan en el móvil para no repetirlas. Devuelve { src: 'oficial' | 'auto' | 'glosario', faces: [{ name, type, text }] }.
const TR_KEY = 'mtgprox.tr.';

async function autoTr(text) {
  if (!text) return '';
  // MyMemory admite ~500 caracteres por consulta: se traduce por párrafos
  const out = [];
  for (const part of String(text).split('\n')) {
    if (!part.trim()) {
      out.push('');
      continue;
    }
    // Los símbolos ({T}, {2}{R}) no se tocan: se protegen y se vuelven a poner
    const syms = [];
    const safe = part.replace(/\{[^}]+\}/g, (m) => `[${syms.push(m) - 1}]`).slice(0, 480);
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(safe)}&langpair=en|es`);
    if (!r.ok) throw new Error('No se ha podido traducir');
    const j = await r.json();
    // Al pasar su límite diario, MyMemory responde 200 con un aviso en lugar de la traducción
    if (j?.quotaFinished || (j?.responseStatus && +j.responseStatus !== 200)) throw new Error('Traductor sin cupo');
    const t = String(j?.responseData?.translatedText || part).replace(/\[(\d+)\]/g, (m, k) => syms[+k] ?? m);
    out.push(t);
  }
  return out.join('\n');
}

// La traducción ya guardada en el móvil (o null), sin esperar a la red
export function spanishCached(d) {
  if (!d?.name) return null;
  try {
    return JSON.parse(localStorage.getItem(TR_KEY + (d.oracle_id || d.name)) || 'null');
  } catch {
    return null;
  }
}

export async function spanishFor(d) {
  if (!d?.name) return null;
  const key = TR_KEY + (d.oracle_id || d.name);
  const hit = spanishCached(d);
  if (hit) return hit;
  let res = null;
  let offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (!offline && !d.custom && !/^Token\b/.test(d.type_line || '')) {
    try {
      const r = await api(`/cards/search?q=${encodeURIComponent(`lang:es !"${d.name.replace(/"/g, '')}"`)}&unique=prints&include_multilingual=true`);
      const c = (r.data || []).find((x) => x.lang === 'es' && (x.printed_text || x.printed_name || x.card_faces?.some((f) => f.printed_text)));
      if (c) {
        const fs = Array.isArray(c.card_faces) ? c.card_faces : [c];
        res = { src: 'oficial', faces: fs.map((f) => ({ name: f.printed_name || f.name, type: f.printed_type_line || trType(f.type_line), text: f.printed_text ?? '' })) };
      }
    } catch (e) {
      // 404: no hay impresión en castellano. Cualquier otro fallo (sin conexión, CORS…): se sigue con lo demás
      if (e.status !== 404) offline = !e.status;
    }
  }
  if (!res && !offline) {
    try {
      const fs = d.faces?.length ? d.faces : [d];
      const faces = [];
      for (const f of fs) faces.push({ name: f.name, type: trType(f.type_line), text: await autoTr(f.oracle_text) });
      res = { src: 'auto', faces };
    } catch {
      res = null;
    }
  }
  if (!res) return glossaryCard(d);
  try {
    localStorage.setItem(key, JSON.stringify(res));
  } catch {}
  return res;
}
