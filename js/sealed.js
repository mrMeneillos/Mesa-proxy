// Generador de sobres para el modo Sellado. No depende del navegador (se prueba en Node).
//
// Composición aproximada, según el tipo de sobre de cada época:
// - Play Booster (desde Murders at Karlov Manor, febrero de 2024), 14 cartas jugables:
//   7 comunes, 3 infrecuentes, 1 rara (mítica 1 de cada 8), 1 tierra básica (o común de tierra),
//   1 comodín de cualquier rareza y 1 comodín foil de cualquier rareza.
// - Draft Booster (sobres anteriores), 15 cartas: 10 comunes, 3 infrecuentes, 1 rara/mítica y 1 tierra básica.
// Las probabilidades de los comodines no son públicas: aquí se usan unas aproximadas.

export const PLAY_BOOSTER_FROM = '2024-02-09';
export const SEALED_PACKS = 6;
export const LIMITED_MIN = 40;

const isBasicLand = (c) => /\bBasic\b/.test(c.type_line || '') && /\bLand\b/.test(c.type_line || '');

// Separa la colección de una edición por rarezas
export function makePool(cards) {
  const pool = { common: [], uncommon: [], rare: [], mythic: [], basic: [], commonLand: [] };
  const seen = new Set();
  for (const c of cards) {
    if (seen.has(c.name)) continue; // una sola versión de cada carta
    seen.add(c.name);
    if (isBasicLand(c)) {
      pool.basic.push(c);
      continue;
    }
    if (pool[c.rarity]) pool[c.rarity].push(c);
    if (c.rarity === 'common' && /\bLand\b/.test(c.type_line || '')) pool.commonLand.push(c);
  }
  return pool;
}

export const boosterKind = (releasedAt) => (String(releasedAt || '') >= PLAY_BOOSTER_FROM ? 'play' : 'draft');

function pick(list, used, rng) {
  const free = list.filter((c) => !used.has(c.id));
  const from = free.length ? free : list;
  if (!from.length) return null;
  return from[Math.floor(rng() * from.length)];
}

// Comodín: rareza aproximada (común 50 %, infrecuente 33 %, rara 14 %, mítica 3 %)
function wildRarity(pool, rng) {
  const r = rng();
  const order = r < 0.03 ? ['mythic', 'rare', 'uncommon', 'common'] : r < 0.17 ? ['rare', 'uncommon', 'common'] : r < 0.5 ? ['uncommon', 'common'] : ['common', 'uncommon'];
  return order.find((k) => pool[k].length) || 'common';
}

// Devuelve [{id, foil, slot}] en el orden en que se enseñan (la rara al final)
export function openPack(pool, kind, rng) {
  const used = new Set();
  const out = [];
  const add = (c, slot, foil = false) => {
    if (!c) return;
    used.add(c.id);
    out.push({ id: c.id, foil, slot });
  };
  const nCommons = kind === 'play' ? 7 : 10;
  for (let i = 0; i < nCommons; i++) add(pick(pool.common, used, rng), 'common');
  for (let i = 0; i < 3; i++) add(pick(pool.uncommon.length ? pool.uncommon : pool.common, used, rng), 'uncommon');
  const land = pool.basic.length ? pick(pool.basic, new Set(), rng) : pick(pool.commonLand, used, rng);
  add(land, 'land');
  if (kind === 'play') {
    add(pick(pool[wildRarity(pool, rng)], used, rng), 'wild');
    add(pick(pool[wildRarity(pool, rng)], used, rng), 'foil', true);
  }
  const mythic = pool.mythic.length && (!pool.rare.length || rng() < 1 / 8);
  add(pick(mythic ? pool.mythic : pool.rare, used, rng), 'rare');
  return out;
}

export function openPacks(pool, kind, n, rng) {
  return Array.from({ length: n }, () => openPack(pool, kind, rng));
}

// Reparte las tierras básicas según los símbolos de maná de las cartas elegidas
export const BASIC_NAMES = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
export function suggestLands(defs, total) {
  const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  for (const d of defs) {
    for (const m of (d.mana_cost || '').matchAll(/\{([^}]+)\}/g)) {
      const cs = m[1].split('/').filter((x) => pips[x] != null);
      for (const c of cs) pips[c] += 1 / cs.length;
    }
  }
  const sum = Object.values(pips).reduce((a, b) => a + b, 0);
  const out = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  if (total <= 0) return out;
  if (!sum) {
    // Sin símbolos de color: repartir según el color de las cartas o, si no hay, a partes iguales
    const cols = [...new Set(defs.flatMap((d) => d.colors || []))].filter((c) => out[c] != null);
    const use = cols.length ? cols : Object.keys(out);
    use.forEach((c, i) => (out[c] = Math.floor(total / use.length) + (i < total % use.length ? 1 : 0)));
    return out;
  }
  // Reparto proporcional con el método del mayor resto
  const exact = Object.entries(pips).map(([c, p]) => [c, (p / sum) * total]);
  let given = 0;
  for (const [c, x] of exact) {
    out[c] = Math.floor(x);
    given += out[c];
  }
  exact.sort((a, b) => (b[1] % 1) - (a[1] % 1));
  for (let i = 0; given < total; i++, given++) out[exact[i % exact.length][0]]++;
  return out;
}
