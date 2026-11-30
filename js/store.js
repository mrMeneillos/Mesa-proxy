// Almacenamiento local en el móvil (localStorage). Todo queda en el dispositivo de cada jugador.
import { uid } from './util.js';

const K = 'mtgprox.';

export function get(k, d) {
  try {
    const v = localStorage.getItem(K + k);
    return v == null ? d : JSON.parse(v);
  } catch {
    return d;
  }
}

export function set(k, v) {
  try {
    localStorage.setItem(K + k, JSON.stringify(v));
    return true;
  } catch (e) {
    console.warn('No se pudo guardar', k, e);
    return false;
  }
}

export function del(k) {
  try {
    localStorage.removeItem(K + k);
  } catch {}
}

// ---- Caché de cartas ----
let cards = get('cards', {});

export const getCard = (id) => cards[id];

export function putCards(defs) {
  for (const d of defs) if (d?.id) cards[d.id] = d;
  if (!set('cards', cards)) {
    pruneCards();
    set('cards', cards);
  }
}

// Borra de la caché las cartas que no usa ningún mazo
export function pruneCards() {
  const used = new Set();
  for (const d of listDecks()) {
    for (const e of [...d.main, ...d.side]) used.add(e.id);
    for (const id of d.commanders) used.add(id);
  }
  for (const id of Object.keys(cards)) if (!used.has(id)) delete cards[id];
  set('cards', cards);
}

export function clearCards() {
  cards = {};
  set('cards', cards);
}

// ---- Mazos ----
export function listDecks() {
  return get('decks', []);
}

export function getDeck(id) {
  return listDecks().find((d) => d.id === id);
}

export function newDeck(name = 'Mazo nuevo', format = 'casual') {
  return { id: uid(), name, format, main: [], side: [], commanders: [], updated: Date.now() };
}

export function saveDeck(deck) {
  const all = listDecks();
  deck.updated = Date.now();
  const i = all.findIndex((d) => d.id === deck.id);
  if (i >= 0) all[i] = deck;
  else all.unshift(deck);
  return set('decks', all);
}

export function deleteDeck(id) {
  set('decks', listDecks().filter((d) => d.id !== id));
}

export function deleteAllDecks() {
  set('decks', []);
}

// Definiciones necesarias para jugar un mazo
export function deckDefs(deck) {
  const ids = new Set([...deck.main.map((e) => e.id), ...deck.side.map((e) => e.id), ...deck.commanders]);
  return [...ids].map(getCard).filter(Boolean);
}

// ---- Ajustes ----
const DEFAULT_SETTINGS = { name: '', cardLang: 'es', fx: true, music: true, musicUrl: '', musicVol: 20, prioTimer: true, anim: true, peerHost: '', peerPort: '', peerPath: '/', peerSecure: true, turnUrl: '', turnUser: '', turnPass: '' };
export function settings() {
  return { ...DEFAULT_SETTINGS, ...get('settings', {}) };
}
export function saveSettings(s) {
  set('settings', s);
}
