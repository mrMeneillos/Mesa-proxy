// Fichas: las frecuentes del panel «Crear fichas», la ficha de texto (sin conexión o personalizada) y la lista de
// recientes. Sin DOM: se prueba en Node (tests/fichas.test.js).

// Frecuentes: se busca la de Scryfall (con su imagen); sin conexión, una de texto igual
export const FREQ = [
  { k: 'treasure', n: 'Tesoro', q: 'Treasure', type: 'Token Artifact — Treasure', text: '{T}, Sacrifice this artifact: Add one mana of any color.' },
  { k: 'clue', n: 'Pista', q: 'Clue', type: 'Token Artifact — Clue', text: '{2}, Sacrifice this artifact: Draw a card.' },
  { k: 'food', n: 'Comida', q: 'Food', type: 'Token Artifact — Food', text: '{2}, {T}, Sacrifice this artifact: You gain 3 life.' },
  { k: 'blood', n: 'Sangre', q: 'Blood', type: 'Token Artifact — Blood', text: '{1}, {T}, Discard a card, Sacrifice this artifact: Draw a card.' },
  { k: 'soldier', n: 'Soldado 1/1', q: 'Soldier', type: 'Token Creature — Soldier', pt: '1/1', colors: ['W'] },
  { k: 'zombie', n: 'Zombi 2/2', q: 'Zombie', type: 'Token Creature — Zombie', pt: '2/2', colors: ['B'] },
  { k: 'spirit', n: 'Espíritu 1/1 vuela', q: 'Spirit', type: 'Token Creature — Spirit', pt: '1/1', colors: ['W'], text: 'Flying' },
  { k: 'goblin', n: 'Goblin 1/1', q: 'Goblin', type: 'Token Creature — Goblin', pt: '1/1', colors: ['R'] },
  { k: 'elfw', n: 'Elfo guerrero 1/1', q: 'Elf Warrior', type: 'Token Creature — Elf Warrior', pt: '1/1', colors: ['G'] },
  { k: 'beast', n: 'Bestia 3/3', q: 'Beast', type: 'Token Creature — Beast', pt: '3/3', colors: ['G'] },
  { k: 'angel', n: 'Ángel 4/4 vuela', q: 'Angel', type: 'Token Creature — Angel', pt: '4/4', colors: ['W'], text: 'Flying' },
];
export const COLOR_N = { W: 'blanco', U: 'azul', B: 'negro', R: 'rojo', G: 'verde' };

// Ficha de texto (sin imagen): la que se usa sin conexión y la personalizada
export function localToken({ name, type, pt, colors = [], text = '' }, id) {
  const [p, t] = pt ? pt.split('/').map((x) => x.trim()) : [];
  const cre = p != null && t != null && p !== '' && t !== '';
  return {
    id: id || `custom-${Math.random().toString(36).slice(2, 10)}`,
    name,
    type_line: type || (cre ? `Token Creature — ${name}` : `Token — ${name}`),
    oracle_text: text,
    power: cre ? p : undefined,
    toughness: cre ? t : undefined,
    colors,
    ci: colors,
    custom: true,
    kw: /\bflying\b/i.test(text) ? ['Flying'] : [],
    layout: 'token',
  };
}
// ¿Esta ficha de Scryfall es la frecuente que se busca? (misma F/R, colores y, si vuela, que vuele)
export function matchesFreq(c, f) {
  const fc = c.faces?.[0] || c;
  if (f.pt && `${fc.power ?? c.power}/${fc.toughness ?? c.toughness}` !== f.pt) return false;
  if (f.colors && [...(c.colors || [])].sort().join('') !== [...f.colors].sort().join('')) return false;
  const txt = `${fc.oracle_text ?? c.oracle_text ?? ''}`;
  if (/Flying/.test(f.text || '') !== /\bFlying\b/.test(txt)) return false;
  if (!f.pt && !/\bCreature\b/.test(f.type) && /\bCreature\b/.test(c.type_line || '')) return false;
  return true;
}
// Las 6 últimas fichas creadas en este móvil
export const RECENT_MAX = 6;
export function pushRecent(list, d) {
  const out = [d, ...(list || []).filter((x) => x.id !== d.id && !(x.custom && d.custom && x.name === d.name && x.power === d.power))];
  return out.slice(0, RECENT_MAX);
}
