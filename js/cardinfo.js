// Ayudas para interpretar las definiciones compactas de carta (ver scryfall.js: compact())

export function face(d, i = 0) {
  if (!d) return null;
  if (d.faces && d.faces[i]) return { ...d, ...stripUndef(d.faces[i]) };
  return d;
}

function stripUndef(o) {
  const r = {};
  for (const k in o) if (o[k] !== undefined && o[k] !== null && o[k] !== '') r[k] = o[k];
  return r;
}

export const typeOf = (d, i = 0) => (face(d, i)?.type_line || d?.type_line || '').split(' // ')[0];
// Las cartas de doble cara (transformar, modales) muestran el nombre de la cara visible;
// las divididas o con aventura muestran el nombre completo.
// Si la carta está en otro idioma (castellano), se muestra su nombre impreso.
export const nameOf = (d, i = 0) => (!d ? 'Carta' : d.dfc && d.faces?.[i] ? d.faces[i].printed || d.faces[i].name : d.printed || d.name);
// Nombre oficial en inglés: el que cuenta para las reglas (leyendas, copias por mazo...)
export const enName = (d, i = 0) => (!d ? '' : d.dfc && d.faces?.[i] ? d.faces[i].name : d.name);
// Textos para enseñar una cara: los impresos si la carta está en otro idioma; el oracle (inglés) aparte
export function shownText(f) {
  return { name: f.printed || f.name, type: f.ptype || f.type_line || '', text: f.ptext || f.oracle_text || '', oracle: f.ptext && f.oracle_text ? f.oracle_text : '' };
}

const has = (t, w) => new RegExp(`\\b${w}\\b`).test(t);
export const isLand = (d, i = 0) => has(typeOf(d, i), 'Land');
export const isCreature = (d, i = 0) => has(typeOf(d, i), 'Creature');

// Tripular (Crew N) de los vehículos: el número, o null si no tiene
export function crewOf(d, i = 0) {
  const m = (face(d, i)?.oracle_text || d?.oracle_text || '').match(/^Crew (\d+)/m);
  return m ? parseInt(m[1], 10) : null;
}
// Una carta del campo tal como está ahora: un vehículo tripulado es una criatura artefacto hasta el final del turno
const crewed = (c) => !!c?.crew && c.z === 'battlefield';
export const typeNow = (d, c) => {
  const t = typeOf(d, c?.face || 0);
  return crewed(c) && !has(t, 'Creature') ? t.replace(/\bArtifact\b/, 'Artifact Creature') : t;
};
export const creatureNow = (d, c) => isCreature(d, c?.face || 0) || (crewed(c) && !!d);
export const isBasic = (d) => /\bBasic\b/.test(d?.type_line || '');
export const isToken = (d) => /\bToken\b/.test(d?.type_line || '') || !!d?.custom;
export const isPermanentType = (t) => /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(t || '');
export const isInstantOrSorcery = (d, i = 0) => /\b(Instant|Sorcery)\b/.test(typeOf(d, i));

export function hasKw(d, kw) {
  const k = kw.toLowerCase();
  return !!d?.kw?.some((x) => x.toLowerCase() === k);
}

// Fila del campo de batalla en la que se dibuja la carta
export function boardRow(d, i = 0) {
  if (!d) return 'other';
  const t = typeOf(d, i);
  if (has(t, 'Creature')) return 'creature';
  if (has(t, 'Land')) return 'land';
  return 'other';
}

// Agrupación en el editor de mazos
export const GROUPS = [
  ['creature', 'Criaturas'],
  ['planeswalker', 'Planeswalkers'],
  ['instant', 'Instantáneos'],
  ['sorcery', 'Conjuros'],
  ['artifact', 'Artefactos'],
  ['enchantment', 'Encantamientos'],
  ['battle', 'Batallas'],
  ['land', 'Tierras'],
  ['other', 'Otras'],
];
export function deckGroup(d) {
  const t = typeOf(d);
  if (has(t, 'Creature')) return 'creature';
  if (has(t, 'Land')) return 'land';
  if (has(t, 'Planeswalker')) return 'planeswalker';
  if (has(t, 'Instant')) return 'instant';
  if (has(t, 'Sorcery')) return 'sorcery';
  if (has(t, 'Artifact')) return 'artifact';
  if (has(t, 'Enchantment')) return 'enchantment';
  if (has(t, 'Battle')) return 'battle';
  return 'other';
}

export function imgOf(d, i = 0, size = 'small') {
  if (!d) return null;
  const f = d.faces?.[i];
  if (f && (f.img || f.imgS)) return size === 'small' ? f.imgS || f.img : f.img || f.imgS;
  return size === 'small' ? d.imgS || d.img : d.img || d.imgS;
}

// Fuerza/resistencia actual teniendo en cuenta contadores +1/+1 y -1/-1
// Contadores de fuerza/resistencia: +1/+1, -1/-1, +1/+0, +0/+1, -1/-0, -0/-1, +2/+2...
export const PT_COUNTER = /^([+-])(\d+)\/([+-])(\d+)$/;
export function ctrPT(ctr) {
  let p = 0;
  let t = 0;
  for (const [k, n] of Object.entries(ctr || {})) {
    const m = k.match(PT_COUNTER);
    if (!m || !(n > 0)) continue;
    p += (m[1] === '-' ? -1 : 1) * parseInt(m[2], 10) * n;
    t += (m[3] === '-' ? -1 : 1) * parseInt(m[4], 10) * n;
  }
  return { p, t };
}

export function ptOf(c, d) {
  const f = face(d, c?.face || 0);
  if (!f || f.power == null || f.toughness == null) return null;
  // Contadores +1/+1 y -1/-1, y modificadores hasta el final del turno (p. ej. +3/+3 de Crecimiento gigante)
  const k = ctrPT(c?.ctr);
  const dp = k.p + (c?.pump?.p || 0);
  const dt = k.t + (c?.pump?.t || 0);
  const add = (v, dd) => {
    const n = parseInt(v, 10);
    if (String(n) === String(v)) return String(n + dd);
    return dd ? `${v}${dd > 0 ? '+' : ''}${dd}` : String(v);
  };
  return { p: add(f.power, dp), t: add(f.toughness, dt), changed: dp !== 0 || dt !== 0 };
}

export function loyaltyOf(d, i = 0) {
  const f = face(d, i);
  const n = parseInt(f?.loyalty, 10);
  return Number.isFinite(n) ? n : null;
}

// Líneas del texto de reglas que son habilidades activadas o disparadas.
// Sirve para ofrecer atajos al poner una habilidad en la pila.
export function abilityLines(d, i = 0) {
  const f = face(d, i);
  const txt = (f?.oracle_text || '').replace(/\([^)]*\)/g, '').trim();
  const out = [];
  for (const raw of txt.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    const isTrig = /^(When|Whenever|At)\b/i.test(line);
    const isAct = colon > 0 && colon < 80 && !/^"/.test(line) && /(\{|^[+−-]?\d+:|^[+−-]X:|Sacrifice|Discard|Pay|Exile|Remove|Tap|Return)/i.test(line.slice(0, colon + 1));
    if (isTrig || isAct) out.push({ kind: isTrig ? 'trigger' : 'activated', text: line });
  }
  return out;
}

// Símbolos de maná y de coste: {2}{R} -> imágenes SVG de Scryfall
export function symbolUrl(sym) {
  const s = sym.replace(/[{}]/g, '').replace(/\//g, '').toUpperCase();
  return `https://svgs.scryfall.io/card-symbols/${encodeURIComponent(s)}.svg`;
}
