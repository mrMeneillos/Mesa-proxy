// Importación de listas de texto: compartida por el editor de mazos y los precon
import * as store from '../store.js';
import { parseDecklist } from '../parser.js';
import { resolveEntries, translateDefs, remapDeck, themeSets, alignToSets } from '../scryfall.js';

// Resuelve una lista de texto con Scryfall y la mete en el mazo d (no lo guarda)
export async function importText(d, text, mode, onProgress) {
  const parsed = parseDecklist(text);
  if (!parsed.entries.length) throw new Error('No he encontrado cartas en el texto');
  const { found, notFound } = await resolveEntries(parsed.entries, onProgress);
  const lang = store.settings().cardLang === 'es' ? 'es' : 'en';
  // Mazo temático (Final Fantasy, Tortugas Ninja…): todas las cartas de esa temática si existen en ella,
  // aunque sea en inglés porque en castellano no la haya
  const theme = themeSets(found.map((f) => f.def), parsed.entries);
  if (theme.length) {
    try {
      const map = await alignToSets(found.map((f) => f.def), theme, lang, onProgress);
      for (const f of found) f.def = map.get(f.def.id) || f.def;
    } catch (e) {
      console.warn('No se pudieron buscar las cartas de la temática', e);
    }
  }
  // Si se prefieren las cartas en castellano, se cambian por su versión en castellano cuando existe
  if (lang === 'es') {
    try {
      const map = await translateDefs(found.map((f) => f.def), 'es', onProgress, { keepSets: theme });
      for (const f of found) f.def = map.get(f.def.id) || f.def;
    } catch (e) {
      console.warn('No se pudieron buscar las cartas en castellano', e);
    }
  }
  store.putCards(found.map((f) => f.def));
  if (mode === 'replace') {
    d.main = [];
    d.side = [];
    d.commanders = [];
  }
  for (const { entry, def } of found) {
    if (entry.section === 'commander') {
      if (!d.commanders.includes(def.id) && d.commanders.length < 2) d.commanders.push(def.id);
      continue;
    }
    const list = entry.section === 'side' ? d.side : d.main;
    const ex = list.find((x) => x.id === def.id);
    if (ex) ex.n += entry.qty;
    else list.push({ id: def.id, n: entry.qty });
  }
  if (d.commanders.length && d.format === 'casual') d.format = 'commander';
  return { found, notFound, n: found.reduce((s, f) => s + f.entry.qty, 0) };
}

// Cambia todas las cartas de los mazos guardados al idioma pedido ('es' o 'en') cuando existe esa versión
export async function relangDecks(lang, onProgress = () => {}) {
  const decks = store.listDecks();
  // Las cartas de la temática de cada mazo se quedan en su colección
  const keepSets = [...new Set(decks.flatMap((d) => themeSets(store.deckDefs(d))))];
  const map = await translateDefs(decks.flatMap((d) => store.deckDefs(d)), lang, onProgress, { keepSets });
  if (!map.size) return { cards: 0, decks: 0 };
  store.putCards([...map.values()]);
  let n = 0;
  for (const d of decks) {
    const before = JSON.stringify([d.main, d.side, d.commanders]);
    remapDeck(d, map);
    if (JSON.stringify([d.main, d.side, d.commanders]) !== before) {
      store.saveDeck(d);
      n++;
    }
  }
  store.pruneCards(); // las versiones antiguas ya no las usa ningún mazo
  return { cards: map.size, decks: n };
}

// La versión de una carta suelta en el idioma preferido (al añadirla desde el buscador)
const one = new Map();
export async function localized(def) {
  const lang = store.settings().cardLang;
  if (!def || lang !== 'es' || def.lang === 'es') return def;
  if (one.has(def.id)) return one.get(def.id);
  let out = def;
  try {
    out = (await translateDefs([def], 'es')).get(def.id) || def;
  } catch {}
  one.set(def.id, out);
  return out;
}
