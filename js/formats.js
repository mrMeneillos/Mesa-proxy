// Formatos de construcción y modos de mesa.
// La legalidad de cada carta viene de Scryfall (campo legalities), guardada en def.legal.
// Las vidas iniciales son valores por defecto: el anfitrión puede cambiarlas al crear la sala.

export const FORMATS = {
  casual: { name: 'Libre (sin restricciones)', min: 0, copies: Infinity, life: 20 },
  limited: { name: 'Limitado (sellado)', min: 40, copies: Infinity, life: 20 },
  standard: { name: 'Estándar', key: 'standard', min: 60, side: 15, copies: 4, life: 20 },
  pioneer: { name: 'Pioneer', key: 'pioneer', min: 60, side: 15, copies: 4, life: 20 },
  modern: { name: 'Modern', key: 'modern', min: 60, side: 15, copies: 4, life: 20 },
  legacy: { name: 'Legacy', key: 'legacy', min: 60, side: 15, copies: 4, life: 20 },
  vintage: { name: 'Vintage', key: 'vintage', min: 60, side: 15, copies: 4, life: 20 },
  pauper: { name: 'Pauper', key: 'pauper', min: 60, side: 15, copies: 4, life: 20 },
  premodern: { name: 'Premodern', key: 'premodern', min: 60, side: 15, copies: 4, life: 20 },
  commander: { name: 'Commander', key: 'commander', exact: 100, singleton: true, commander: true, life: 40 },
  paupercommander: { name: 'Pauper Commander', key: 'paupercommander', exact: 100, singleton: true, commander: true, life: 30 },
  brawl: { name: 'Brawl', key: 'brawl', exact: 100, singleton: true, commander: true, life: 25, freeMull: 'always', pwCommander: true },
  standardbrawl: { name: 'Brawl Estándar', key: 'standardbrawl', exact: 60, singleton: true, commander: true, life: 25, freeMull: 'always', pwCommander: true },
};

export const LEGAL_KEYS = [...new Set(Object.values(FORMATS).map((f) => f.key).filter(Boolean))];

const LEGAL_NAMES = { l: 'Legal', n: 'No legal', b: 'Prohibida', r: 'Restringida' };
export const legalName = (v) => LEGAL_NAMES[v] || '—';


function copyLimit(d, fmt) {
  if (/\bBasic\b/.test(d.type_line || '')) return Infinity;
  const txt = d.oracle_text || '';
  if (/A deck can have any number of cards named/i.test(txt)) return Infinity;
  const m = txt.match(/A deck can have up to (\w+) cards named/i);
  if (m) {
    const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
    return words[m[1].toLowerCase()] || parseInt(m[1], 10) || 4;
  }
  return fmt.singleton ? 1 : fmt.copies;
}

// Parejas de comandantes: Partner, Partner with, Friends forever, Doctor's companion, Choose a Background
function validPair(a, b) {
  const kw = (c) => (c.kw || []).map((k) => k.toLowerCase());
  const [ka, kb] = [kw(a), kw(b)];
  const both = (k) => ka.includes(k) && kb.includes(k);
  if (both('partner') || both('friends forever')) return true;
  if (ka.includes('partner with') || kb.includes('partner with')) return true;
  const doctor = (c) => /\bTime Lord Doctor\b/.test(c.type_line || '');
  if ((ka.includes("doctor's companion") && doctor(b)) || (kb.includes("doctor's companion") && doctor(a))) return true;
  const bg = (c) => /\bBackground\b/.test(c.type_line || '');
  if ((ka.includes('choose a background') && bg(b)) || (kb.includes('choose a background') && bg(a))) return true;
  return false;
}

function canBeCommander(d, fmt) {
  const t = d.type_line || '';
  if (/\bLegendary\b/.test(t) && /\bCreature\b/.test(t)) return true;
  if (fmt.pwCommander && /\bLegendary\b/.test(t) && /\bPlaneswalker\b/.test(t)) return true;
  if (/can be your commander/i.test(d.oracle_text || '')) return true;
  // Comandantes de fondo (Background) se emparejan con "Choose a Background"
  if (/\bBackground\b/.test(t)) return true;
  return false;
}

// Devuelve { errors:[], warnings:[], counts:{main, side, total} }
export function validateDeck(deck, fmtKey, getDef) {
  const fmt = FORMATS[fmtKey] || FORMATS.casual;
  const errors = [];
  const warnings = [];
  const sum = (l) => (l || []).reduce((s, e) => s + e.n, 0);
  const main = sum(deck.main);
  const side = sum(deck.side);
  const cmdN = (deck.commanders || []).length;
  const total = main + (fmt.commander ? cmdN : 0);
  const missing = [];
  const all = [...(deck.main || []), ...(deck.side || []), ...(deck.commanders || []).map((id) => ({ id, n: 1 }))];
  for (const e of all) if (!getDef(e.id)) missing.push(e.id);
  if (missing.length) warnings.push(`Faltan los datos de ${missing.length} carta(s). Vuelve a importar el mazo con conexión.`);

  if (fmt.exact && total !== fmt.exact) errors.push(`Debe tener exactamente ${fmt.exact} cartas contando el comandante (tiene ${total}).`);
  if (fmt.min && main < fmt.min) errors.push(`El mazo principal debe tener al menos ${fmt.min} cartas (tiene ${main}).`);
  if (fmt.side != null && side > fmt.side) errors.push(`El banquillo no puede pasar de ${fmt.side} cartas (tiene ${side}).`);

  // Copias por nombre (principal + banquillo + comandante)
  const byName = new Map();
  for (const e of all) {
    const d = getDef(e.id);
    if (!d) continue;
    const k = d.name;
    if (!byName.has(k)) byName.set(k, { d, n: 0 });
    byName.get(k).n += e.n;
  }
  for (const [, { d, n }] of byName) {
    const name = d.printed || d.name; // se agrupa por el nombre oficial y se enseña el impreso
    const lim = copyLimit(d, fmt);
    if (n > lim) errors.push(`${name}: ${n} copias (máximo ${lim}).`);
    if (fmt.key && d.legal) {
      const v = d.legal[fmt.key];
      if (v === 'b') errors.push(`${name} está prohibida en ${fmt.name}.`);
      else if (v === 'n') errors.push(`${name} no es legal en ${fmt.name}.`);
      else if (v === 'r' && n > 1) errors.push(`${name} está restringida en ${fmt.name}: solo 1 copia.`);
    }
  }

  if (fmt.commander) {
    const cmds = (deck.commanders || []).map(getDef).filter(Boolean);
    if (!cmdN) errors.push('Elige un comandante.');
    if (cmdN > 2) errors.push('No puede haber más de dos comandantes.');
    for (const c of cmds) if (!canBeCommander(c, fmt)) errors.push(`${c.name} no puede ser comandante.`);
    if (cmds.length === 2 && !validPair(cmds[0], cmds[1])) warnings.push('Dos comandantes solo valen si tienen Compañero (Partner) o similar.');
    if (cmds.length) {
      const ci = new Set(cmds.flatMap((c) => c.ci || []));
      const out = [];
      for (const e of [...(deck.main || []), ...(deck.side || [])]) {
        const d = getDef(e.id);
        if (d && (d.ci || []).some((c) => !ci.has(c))) out.push(d.name);
      }
      if (out.length) errors.push(`Fuera de la identidad de color del comandante: ${out.slice(0, 6).join(', ')}${out.length > 6 ? ` y ${out.length - 6} más` : ''}.`);
    }
  }
  return { errors, warnings, counts: { main, side, total } };
}
