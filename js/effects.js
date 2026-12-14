// Lector de efectos: convierte el texto de reglas de una carta (en inglés, como lo da Scryfall)
// en efectos que el motor sabe aplicar: daño, robar, vidas, destruir, exiliar, devolver a la mano,
// contrarrestar, fichas, contadores, girar, adivinar, moler, buscar, maná...
// No intenta entenderlo todo: lo que no reconoce se devuelve en «rest» para hacerlo a mano.
// Lo usan el motor (en el anfitrión) y la interfaz, así que no depende del navegador.

import { face, typeOf } from './cardinfo.js';

const NUM = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fifteen|twenty|x|\\d+)';
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fifteen: 15, twenty: 20 };
const num = (s) => (s === 'x' ? 'x' : WORDS[s] ?? (parseInt(s, 10) || 0));

// ---------- objetivos ----------

const TYPES = ['creature', 'artifact', 'enchantment', 'land', 'planeswalker', 'battle', 'permanent'];
const ES_TYPE = { creature: 'criatura', artifact: 'artefacto', enchantment: 'encantamiento', land: 'tierra', planeswalker: 'planeswalker', battle: 'batalla', permanent: 'permanente' };

// «creature or planeswalker», «nonland permanent», «creature an opponent controls», «any target»...
// players: true (cualquier jugador) o 'opp' (solo oponentes); types: tipos de permanente admitidos.
export function targetSpec(phrase) {
  let ph = phrase.trim().replace(/(non[a-z]+), (?=non)/g, '$1 '); // «nonartifact, nonblack creature»
  if (ph === 'any target') return { players: true, types: ['creature', 'planeswalker', 'battle'], not: [], ctrl: null, label: 'cualquier objetivo' };
  let ctrl = null;
  const c = ph.match(/ (an opponent controls|you don't control|you control)$/);
  if (c) {
    ctrl = c[1] === 'you control' ? 'you' : 'opp';
    ph = ph.slice(0, -c[0].length);
  }
  ph = ph.replace(/ (with|that|without) .*$/, ''); // cualificadores que no se comprueban
  const spec = { players: false, types: [], not: [], ctrl, label: '' };
  for (let w of ph.split(/,? and\/or |,? or |,? and |, |\//)) {
    w = w.trim().replace(/^(target|another target|other target|another|other) /, '');
    const words = w.split(' ');
    const noun = words.pop();
    for (const m of words) if (m.startsWith('non') && TYPES.includes(m.slice(3).replace(/-/, ''))) spec.not.push(m.slice(3).replace(/-/, ''));
    if (noun === 'player') spec.players = spec.players || true;
    else if (noun === 'opponent') spec.players = spec.players === true ? true : 'opp';
    else if (TYPES.includes(noun)) spec.types.push(noun);
    else if (noun.endsWith('s') && TYPES.includes(noun.slice(0, -1))) spec.types.push(noun.slice(0, -1));
    else if (/^non/.test(noun) && TYPES.includes(noun.slice(3))) {
      spec.not.push(noun.slice(3));
      spec.types.push('permanent');
    } else return null; // no lo entendemos
  }
  const parts = [];
  if (spec.players) parts.push(spec.players === 'opp' ? 'oponente' : 'jugador');
  for (const t of spec.types) parts.push(ES_TYPE[t] + (spec.not.length && t === 'permanent' ? ` que no sea ${spec.not.map((n) => ES_TYPE[n]).join(' ni ')}` : ''));
  spec.label = parts.join(' o ') + (ctrl === 'you' ? ' que controles' : ctrl === 'opp' ? ' de un oponente' : '');
  return spec;
}

// Objetivo de la pila: «spell», «creature spell», «noncreature spell», «activated or triggered ability»...
function stackSpec(words, kind) {
  const w = words.trim();
  if (kind === 'ability') return { stack: 'ability', label: 'habilidad' };
  if (!w) return { stack: 'spell', label: 'hechizo' };
  if (w === 'creature') return { stack: 'creature', label: 'hechizo de criatura' };
  if (w === 'noncreature') return { stack: 'noncreature', label: 'hechizo que no sea de criatura' };
  if (/^(instant or sorcery|instant|sorcery)$/.test(w)) return { stack: 'instant', label: 'instantáneo o conjuro' };
  return { stack: 'spell', label: 'hechizo', loose: true };
}

// ¿Encaja un candidato con el objetivo pedido? cand: {player:{isMe}} | {card:{type_line, mine}} | {item:{ability, type_line}}
export function matchTarget(spec, cand) {
  if (!spec) return false;
  if (spec.stack) {
    if (!cand.item) return false;
    if (spec.stack === 'ability') return cand.item.ability;
    if (cand.item.ability) return false;
    const t = cand.item.type_line || '';
    if (spec.stack === 'creature') return /\bCreature\b/.test(t);
    if (spec.stack === 'noncreature') return !/\bCreature\b/.test(t);
    if (spec.stack === 'instant') return /\b(Instant|Sorcery)\b/.test(t);
    return true;
  }
  if (cand.player) return spec.players === true || (spec.players === 'opp' && !cand.player.isMe);
  if (!cand.card) return false;
  const t = cand.card.type_line || '';
  if (spec.ctrl === 'you' && !cand.card.mine) return false;
  if (spec.ctrl === 'opp' && cand.card.mine) return false;
  if (spec.not.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(t))) return false;
  return spec.types.some((ty) => ty === 'permanent' || new RegExp(`\\b${ty}\\b`, 'i').test(t));
}

// ---------- texto ----------

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Texto de reglas de una cara, sin el texto recordatorio y con las referencias a sí misma como «~»
export function normText(d, i = 0) {
  const f = face(d, i);
  let t = (f?.oracle_text ?? d?.oracle_text ?? '').replace(/\([^)]*\)/g, '');
  const names = new Set([f?.name, d?.name].filter(Boolean));
  for (const n of [...names]) if (n.includes(',')) names.add(n.split(',')[0]);
  for (const n of [...names].sort((a, b) => b.length - a.length)) t = t.replace(new RegExp(esc(n), 'g'), '~');
  t = t.replace(/\bthis (creature|artifact|enchantment|land|permanent|planeswalker|spell|card|equipment|vehicle|aura|battle|token)\b/gi, '~');
  return t.replace(/[ \t]+/g, ' ').trim();
}

// Frases que no hacen nada que haya que aplicar (o que ya cubre otro efecto)
const FILLER = /^(it can't be regenerated|they can't be regenerated|then shuffle|shuffle|if you search your library this way, shuffle|activate only once each turn|activate only as a sorcery|activate only as an instant|spend this mana only [^.]*|choose (one|two|three|one or both|one or more|any number) ?[—-]?)\.?$/i;

const ARTIFACT_TOKENS = ['treasure', 'clue', 'food', 'blood', 'gold', 'powerstone', 'map', 'junk', 'incubator'];
const COLORS = ['white', 'blue', 'black', 'red', 'green', 'colorless'];
const ES_COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const KW_TOKEN = 'flying|haste|vigilance|lifelink|deathtouch|trample|reach|menace|defender|first strike';

// Habilidades que un efecto puede dar («gains flying until end of turn», «have hexproof»)
const GKW = 'flying|first strike|double strike|deathtouch|lifelink|trample|vigilance|haste|hexproof|indestructible|menace|reach|shroud|infect|wither|fear|intimidate|shadow|skulk|(?:plains|island|swamp|mountain|forest)walk|protection from [a-z]+';
const GKWS = `(?:${GKW})(?:(?:,|,? and) (?:${GKW}))*`;
// «flying, first strike and lifelink» → ['flying', 'first strike', 'lifelink']
export function kwSplit(s) {
  return String(s || '')
    .replace(/protection from ([a-z]+) and from ([a-z]+)/g, 'protection from $1, protection from $2')
    .split(/,? and |, /)
    .map((w) => w.trim())
    .filter(Boolean);
}

// Nombres en castellano de las habilidades (para mostrarlas)
const PROT_ES = { white: 'el blanco', blue: 'el azul', black: 'el negro', red: 'el rojo', green: 'el verde', creatures: 'las criaturas', everything: 'todo', artifacts: 'los artefactos', enchantments: 'los encantamientos', instants: 'los instantáneos', sorceries: 'los conjuros', multicolored: 'lo multicolor', monocolored: 'lo monocolor', planeswalkers: 'los planeswalkers' };
export const KW_ES = {
  flying: 'volar', reach: 'alcance', trample: 'arrollar', 'first strike': 'dañar primero', 'double strike': 'dañar dos veces', deathtouch: 'toque mortal', lifelink: 'vínculo vital',
  unblockable: 'imbloqueable', menace: 'amenaza', vigilance: 'vigilancia', indestructible: 'indestructible', haste: 'prisa', hexproof: 'antimaleficio', shroud: 'velo', infect: 'infectar', wither: 'marchitar',
  defender: 'defensor', ward: 'guarda', fear: 'miedo', intimidate: 'intimidar', shadow: 'sombra', horsemanship: 'equitación', skulk: 'merodear', toxic: 'tóxico',
  plainswalk: 'cruzallanuras', islandwalk: 'cruzaislas', swampwalk: 'cruzapantanos', mountainwalk: 'cruzamontañas', forestwalk: 'cruzabosques',
};
export const kwName = (k) => {
  const w = String(k).toLowerCase();
  const p = w.match(/^protection from (.+)$/);
  if (p) return `protección contra ${PROT_ES[p[1]] || p[1]}`;
  return KW_ES[w] || w;
};
const kwListES = (kws) => {
  const n = kws.map(kwName);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}` : n[0] || '';
};

// Sujeto de «X gets +N/+N / gains flying until end of turn»
const SUBJ = "up to one target [a-z' ]+?|target [a-z' ]+?|~|it|that creature|permanents you control|creatures you control|other creatures you control";
function subjectOf(s) {
  if (s === '~') return { self: true };
  if (s === 'it' || s === 'that creature') return { it: true };
  if (s === 'permanents you control') return { all: { types: ['permanent'], not: [], ctrl: 'you' } };
  if (s.endsWith('creatures you control')) return { all: { types: ['creature'], not: [], ctrl: 'you', other: s.startsWith('other') } };
  const opt = s.startsWith('up to one ');
  const tg = targetSpec(s.replace(/^up to one /, ''));
  return tg ? { tg, opt } : null;
}

// Cada patrón devuelve un efecto (o null si al final no encaja). Se buscan en el texto en minúsculas.
const PATTERNS = [
  {
    re: new RegExp(`\\b(?:(you|target player|target opponent|each player|each opponent) )?draws? ${NUM} cards?\\b`, 'g'),
    make: (m) => {
      const who = m[1] || 'you';
      return { t: 'draw', n: num(m[2]), ...whoOf(who) };
    },
  },
  {
    re: new RegExp(`(?:~|\\bit) deals ${NUM} damage to (any target|each creature and each (?:player|opponent)|each (?:other )?creature(?: you don't control| your opponents control)?|each opponent|each player|you|target [a-z' ,/-]+?)(?=[.;,]| and |$)`, 'g'),
    make: (m) => {
      const to = m[2];
      const e = { t: 'damage', n: num(m[1]) };
      if (to === 'you') return { ...e, who: 'you' };
      if (to === 'each opponent') return { ...e, who: 'opps' };
      if (to === 'each player') return { ...e, who: 'each' };
      if (/^each creature and each/.test(to)) return { ...e, all: { types: ['creature'], not: [], ctrl: null }, who: to.endsWith('opponent') ? 'opps' : 'each' };
      if (to.startsWith('each')) return { ...e, all: { types: ['creature'], not: [], ctrl: /don't control|opponents control/.test(to) ? 'opp' : null, other: to.includes('other') } };
      const tg = targetSpec(to);
      return tg ? { ...e, tg } : null;
    },
  },
  {
    re: new RegExp(`\\b(you|target player|each player) gains? ${NUM} life\\b`, 'g'),
    make: (m) => ({ t: 'gain', n: num(m[2]), ...whoOf(m[1]) }),
  },
  {
    re: new RegExp(`\\b(you|target player|target opponent|each opponent|each player) loses? ${NUM} life\\b`, 'g'),
    make: (m) => ({ t: 'lose', n: num(m[2]), ...whoOf(m[1]) }),
  },
  {
    re: /\b(destroy|exile) (all|each) ([a-z' ,/-]+?(?: and [a-z' ,/-]+?)?)(?=[.;]|$)/g,
    make: (m) => zoneEffect(m[1], m[2], m[3]),
  },
  {
    re: /\b(destroy|exile) (target|up to one target) ([a-z' ,/-]+?)(?=[.;]| and |$)/g,
    make: (m) => zoneEffect(m[1], m[2], m[3]),
  },
  {
    re: /\breturn (target|all|up to one target) ([a-z' ,/-]+?) to (?:its|their) owner(?:'s|s'|s)? hands?/g,
    make: (m) => zoneEffect('bounce', m[1], m[2]),
  },
  {
    re: /\bcounter target ((?:[a-z]+ )*?)(spell|activated or triggered ability|activated ability|triggered ability|ability)(?: unless its controller pays ((?:\{[^}]+\})+|x))?/g,
    make: (m) => ({ t: 'counter', tg: stackSpec(m[1], m[2] === 'spell' ? 'spell' : 'ability'), unless: m[3] || null }),
  },
  {
    re: new RegExp(`\\bcreate ${NUM} (tapped )?(?:(\\d+|x)/(\\d+|x) )?((?:[a-z]+ ){0,4}?)(?:(artifact|enchantment) )?(?:creature )?tokens?\\b(?: with ((?:${KW_TOKEN})(?:,? (?:and )?(?:${KW_TOKEN}))*))?`, 'g'),
    make: (m, orig) => {
      const words = orig.slice(m.index, m.index + m[0].length).split(' ');
      // El nombre de la ficha son las palabras con mayúscula (los tipos): «Goblin», «Elf Warrior», «Treasure»
      const nameW = words.filter((w) => /^[A-Z]/.test(w) && !/^(Create|Token|Tokens|X)$/.test(w));
      const cols = (m[5] || '').split(' ').filter((w) => COLORS.includes(w));
      const name = nameW.join(' ') || 'Ficha';
      return {
        t: 'token',
        n: num(m[1]),
        tapped: !!m[2],
        name,
        pt: m[3] ? `${m[3]}/${m[4]}` : null,
        colors: cols.map((c) => ES_COLOR[c]).filter(Boolean),
        kind: m[3] ? 'creature' : ARTIFACT_TOKENS.includes(name.toLowerCase()) || m[6] === 'artifact' ? 'artifact' : m[6] || 'other',
        kw: m[7] ? m[7].split(/,? (?:and )?/).filter(Boolean) : [],
      };
    },
  },
  {
    re: new RegExp(`\\bput ${NUM} ([+-]1/[+-]1|[a-z]+) counters? on (~|it|that creature|each (?:other )?creature you control|(?:up to one )?target [a-z' ]+?)(?=[.;,]| and |$)`, 'g'),
    make: (m) => {
      const e = { t: 'counters', n: num(m[1]), k: m[2] };
      if (m[3] === '~') return { ...e, self: true };
      if (m[3] === 'it' || m[3] === 'that creature') return { ...e, it: true }; // la carta del disparo
      if (m[3].startsWith('each')) return { ...e, all: { types: ['creature'], not: [], ctrl: 'you', other: m[3].includes('other') } };
      const tg = targetSpec(m[3].replace(/^up to one /, ''));
      return tg ? { ...e, tg, opt: m[3].startsWith('up to') } : null;
    },
  },
  {
    re: /\b(tap|untap) (target|all|up to one target) ([a-z' ,/-]+?)(?=[.;]| and |$)/g,
    make: (m) => {
      const spec = targetSpec(m[3]);
      if (!spec) return null;
      return m[2] === 'all' ? { t: m[1], all: spec } : { t: m[1], tg: spec, opt: m[2] !== 'target' };
    },
  },
  {
    // «Target creature gets +2/+2 (and gains flying) until end of turn»
    re: new RegExp(`(?<![a-z])(${SUBJ}) gets? ([+-](?:\\d+|x))\\/([+-](?:\\d+|x))(?: and gains? (${GKWS}))? until end of turn`, 'g'),
    make: (m) => {
      const s = subjectOf(m[1]);
      return s ? { t: 'pump', p: m[2], tt: m[3], kw: kwSplit(m[4]), ...s } : null;
    },
  },
  {
    // «Creatures you control gain hexproof and indestructible until end of turn»
    re: new RegExp(`(?<![a-z])(${SUBJ}) gains? (${GKWS}) until end of turn`, 'g'),
    make: (m) => {
      const s = subjectOf(m[1]);
      return s ? { t: 'grant', kw: kwSplit(m[2]), ...s } : null;
    },
  },
  // Explore: «You may play an additional land this turn»
  { re: new RegExp(`\\bplay ${NUM} additional lands? this turn\\b`, 'g'), make: (m) => ({ t: 'extraLand', n: num(m[1]) }) },
  // Prevenir daño: niebla y escudos de este turno
  { re: /\bprevent all combat damage that would be dealt this turn\b/g, make: () => ({ t: 'fog' }) },
  {
    re: new RegExp(`\\bprevent (all|the next ${NUM}) damage that would be dealt to (any target|target [a-z' ]+?|~|you) this turn`, 'g'),
    make: (m) => {
      const e = { t: 'shield', n: m[1] === 'all' ? 'all' : num(m[2]) };
      if (m[3] === '~') return { ...e, self: true };
      if (m[3] === 'you') return { ...e, who: 'you' };
      const tg = targetSpec(m[3]);
      return tg ? { ...e, tg } : null;
    },
  },
  { re: new RegExp(`\\bscry ${NUM}\\b`, 'g'), make: (m) => ({ t: 'scry', n: num(m[1]) }) },
  { re: new RegExp(`\\bsurveil ${NUM}\\b`, 'g'), make: (m) => ({ t: 'surveil', n: num(m[1]) }) },
  {
    re: new RegExp(`\\b(?:(you|target player|target opponent|each opponent|each player) )?mills? ${NUM} cards?\\b`, 'g'),
    make: (m) => ({ t: 'mill', n: num(m[2]), ...whoOf(m[1] || 'you') }),
  },
  { re: /\bsearch your library for [^.]*\.?/g, make: () => ({ t: 'search' }) },
  {
    re: /\badd ((?:\{[^}]+\})+(?:(?:,| or|, or) (?:\{[^}]+\})+)*|one mana of any color(?: in your commander's color identity)?|two mana of any one color|three mana of any one color|x mana of any one color|one mana of any type [^.]*)/g,
    make: (m, orig) => ({ t: 'mana', mana: orig.slice(m.index + 4, m.index + m[0].length) }),
  },
];

function whoOf(w) {
  if (w === 'you') return { who: 'you' };
  if (w === 'each player') return { who: 'each' };
  if (w === 'each opponent') return { who: 'opps' };
  if (w === 'target opponent') return { tg: { players: 'opp', types: [], not: [], ctrl: null, label: 'oponente' } };
  return { tg: { players: true, types: [], not: [], ctrl: null, label: 'jugador' } };
}

function zoneEffect(t, how, phrase) {
  if (/\b(card|cards|graveyard|from|spell)\b/.test(phrase)) return null; // cartas en otras zonas: a mano
  const spec = targetSpec(phrase);
  if (!spec) return null;
  if (how === 'all' || how === 'each') return { t, all: spec };
  return { t, tg: spec, opt: how !== 'target' };
}

// Divide el texto en frases (las viñetas de los modos cuentan como frases)
function sentences(text) {
  const out = [];
  for (let line of text.split('\n')) {
    line = line.replace(/^•\s*/, '').trim();
    if (!line) continue;
    for (const s of line.split(/(?<=\.)\s+(?=[A-Z~"])/)) if (s.trim()) out.push(s.trim());
  }
  return out;
}

// Lee los efectos de un texto. Devuelve { fx, rest, modal }: rest son las frases (o partes) que no se entienden.
export function parseEffects(text) {
  const fx = [];
  const rest = [];
  const modal = /\bchoose (one|two|three|one or both|one or more|any number)\b/i.test(text);
  for (const s of sentences(text)) {
    if (FILLER.test(s)) continue;
    const low = s.toLowerCase();
    let left = low;
    const found = [];
    for (const p of PATTERNS) {
      // Se busca en lo que aún no ha reconocido otro patrón (lo reconocido se tapa con espacios)
      const src = left;
      p.re.lastIndex = 0;
      let m;
      while ((m = p.re.exec(src))) {
        const e = p.make(m, s);
        if (!e) continue;
        if (/\byou may $/.test(low.slice(0, m.index))) e.may = true;
        found.push({ at: m.index, e });
        left = left.slice(0, m.index) + ' '.repeat(m[0].length) + left.slice(m.index + m[0].length);
      }
    }
    found.sort((a, b) => a.at - b.at);
    fx.push(...found.map((f) => f.e));
    // ¿Queda algo con significado en la frase?
    const leftover = left
      .replace(/where x is [^.]*/g, ' ') // el valor de X se pide al jugador
      .replace(/[.,;:"]/g, ' ').replace(/\b(and|then|you may|may|also|or|it|them|instead)\b/g, ' ').replace(/[—-]/g, ' ').trim();
    if (/[a-z]{3,}/.test(leftover) && !FILLER.test(s)) rest.push(s);
  }
  return { fx, rest, modal };
}

// Efectos de un instantáneo o conjuro (null si la carta no lo es)
export function spellEffects(d, i = 0) {
  const t = typeOf(d, i);
  if (!/\b(Instant|Sorcery)\b/.test(t)) return null;
  const kws = (d.kw || []).map((k) => k.toLowerCase());
  const text = normText(d, i)
    .split('\n')
    // líneas que solo son palabras clave (Flash, Kicker {1}{G}...): empiezan por una y no son una frase
    .filter((l) => !(kws.some((k) => l.toLowerCase().startsWith(k)) && !/\.$/.test(l.trim())))
    .join('\n');
  return parseEffects(text);
}

// Las habilidades de una carta no cambian: se leen una vez y se guardan (no modificar lo devuelto)
const memo = new Map();
function cached(kind, d, i, fn) {
  if (!d?.id) return fn();
  const k = `${kind}:${d.id}:${i}`;
  if (!memo.has(k)) {
    if (memo.size > 4000) memo.clear();
    memo.set(k, fn());
  }
  return memo.get(k);
}

// Habilidades activadas («coste: efecto») de una cara, en el mismo orden siempre (el índice las identifica)
export function activatedAbilities(d, i = 0) {
  return cached('act', d, i, () => readActivated(d, i));
}
function readActivated(d, i) {
  const out = [];
  // Las tierras con tipos básicos (Mountain, Forest...) dan maná aunque su texto solo lo recuerde entre paréntesis
  const basics = basicLandMana(d, i);
  if (basics.length) {
    const mana = basics.map((c) => `{${c}}`).join(' or ');
    out.push({ text: `{T}: Add ${mana}.`, costText: '{T}', effText: `Add ${mana}.`, cost: parseCost('{T}'), mana: true, side: false, sorcery: false, fx: [{ t: 'mana', mana }], rest: [], modal: false, intrinsic: true });
  }
  for (const line of normText(d, i).split('\n')) {
    // Equipar: «Equip {2}», «Equip legendary creature {1}», «Equip—Pay 3 life.» (solo como un conjuro)
    const eq = line.trim().match(/^Equip(?: ([a-z][a-z ]*?))? ((?:\{[^}]+\})+)$/) || line.trim().match(/^Equip—(Pay \d+ life)\.?$/);
    if (eq) {
      const cost = parseCost(eq[2] || eq[1]);
      const what = eq[2] ? eq[1] || 'creature' : 'creature';
      if (cost) out.push({ text: line, costText: eq[2] || eq[1], effText: 'Equip', cost, mana: false, side: false, sorcery: true, equip: true, fx: [{ t: 'attach', equip: true, tg: targetSpec(`${what} you control`) || targetSpec('creature you control') }], rest: [], modal: false });
      continue;
    }
    const m = line.match(/^([^:"]{1,90}):\s+(.+)$/);
    if (!m) continue;
    const cost = parseCost(m[1]);
    if (!cost) continue;
    const eff = parseEffects(m[2]);
    // Habilidad de maná: añade maná y no tiene objetivos (no usa la pila). side: además hace otra cosa
    const mana = eff.fx.some((e) => e.t === 'mana') && !eff.fx.some((e) => e.tg);
    const side = mana && (eff.fx.some((e) => e.t !== 'mana') || eff.rest.length > 0);
    out.push({ text: line, costText: m[1], effText: m[2], cost, mana, side, sorcery: /activate only as a sorcery/i.test(m[2]), ...eff });
  }
  return out;
}

function parseCost(raw) {
  const cost = { tap: false, untap: false, mana: '', loyalty: null, sacSelf: false, life: 0, ctr: null, other: [] };
  const loy = raw.trim().match(/^([+−-])?(\d+|X)$/);
  if (loy) {
    const v = loy[2] === 'X' ? 'x' : parseInt(loy[2], 10);
    cost.loyalty = loy[1] === '+' ? v : v === 'x' ? '-x' : v === 0 ? 0 : -v;
    return cost;
  }
  for (const part of raw.split(/,\s*/)) {
    const p = part.trim();
    const syms = p.match(/^(\{[^}]+\})+$/);
    if (syms) {
      for (const s of p.match(/\{[^}]+\}/g)) {
        if (s === '{T}') cost.tap = true;
        else if (s === '{Q}') cost.untap = true;
        else cost.mana += s;
      }
      continue;
    }
    if (/^sacrifice ~$/i.test(p)) cost.sacSelf = true;
    else if (/^pay (\d+) life$/i.test(p)) cost.life = parseInt(p.match(/\d+/)[0], 10);
    else if (/^remove (a|an|one|two|three|\d+) ([+-]1\/[+-]1|[a-z]+) counters? from ~$/i.test(p)) {
      const r = p.match(/^remove (\S+) (\S+) counters? from ~$/i);
      cost.ctr = { k: r[2], n: num(r[1].toLowerCase()) };
    } else if (/^(sacrifice|discard|exile|tap|untap|return|put|reveal|collect|forage) /i.test(p)) cost.other.push(p);
    else return null; // no parece un coste («Equip», texto entre comillas...)
  }
  return cost;
}

const BASIC_MANA = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
// Maná que da una tierra por sus tipos básicos: «Land — Mountain Forest» → ['R', 'G']
export function basicLandMana(d, i = 0) {
  const t = typeOf(d, i);
  if (!/\bLand\b/.test(t)) return [];
  const sub = t.split('—')[1] || '';
  return Object.entries(BASIC_MANA)
    .filter(([k]) => new RegExp(`\\b${k}\\b`).test(sub))
    .map(([, v]) => v);
}

// ---------- disparos ----------
// Cada disparo dice qué evento lo activa (specs) y qué hace (fx, como un hechizo).
// Eventos: enter, die, leave, attack, block, combatDamage, phase, cast, gain, draw.

// «another Goblin», «nontoken creature», «land»... → { types, sub, nontoken }
function nounFilter(ph) {
  const words = ph.trim().split(' ');
  const out = { types: [], sub: null, nontoken: false };
  for (const w of words) if (w === 'nontoken') out.nontoken = true;
  const noun = words[words.length - 1].replace(/s$/, '');
  if (TYPES.includes(noun)) out.types.push(noun);
  else {
    out.types.push('creature');
    out.sub = noun; // tipo de criatura: Goblin, Elf...
  }
  const adj = words.slice(0, -1).find((w) => !['nontoken', 'another', 'a', 'an', 'other'].includes(w) && !COLORS.includes(w) && w !== 'creature');
  if (adj && !TYPES.includes(adj)) out.sub = adj;
  return out;
}

const PHASE_OF = { upkeep: 'upkeep', 'draw step': 'draw', 'end step': 'end', 'precombat main phase': 'main1' };

function triggerSpecs(low) {
  let m;
  if ((m = low.match(/^when(?:ever)? ~ enters(?: the battlefield)?( or (?:attacks|dies))?, (.+)$/))) return [[{ ev: 'enter', self: true }, ...(m[1] ? [{ ev: m[1].includes('attacks') ? 'attack' : 'die', self: true }] : [])], m[2]];
  if ((m = low.match(/^when(?:ever)? ~ dies, (.+)$/))) return [[{ ev: 'die', self: true }], m[1]];
  // City of Brass y parecidas: se dispara al girarla (también al pagar con ella), no si entra girada
  if ((m = low.match(/^whenever ~ becomes tapped, (.+)$/))) return [[{ ev: 'tapped', self: true }], m[1]];
  if ((m = low.match(/^whenever ~ or another ([a-z ]+?)( you control)? dies, (.+)$/)))
    return [[{ ev: 'die', self: true }, { ev: 'die', other: true, ctrl: m[2] ? 'you' : null, ...nounFilter(m[1]) }], m[3]];
  if ((m = low.match(/^when(?:ever)? ~ leaves the battlefield, (.+)$/))) return [[{ ev: 'leave', self: true }], m[1]];
  if ((m = low.match(/^whenever ~ attacks( or blocks)?, (.+)$/))) return [[{ ev: 'attack', self: true }, ...(m[1] ? [{ ev: 'block', self: true }] : [])], m[2]];
  if ((m = low.match(/^whenever ~ blocks( or becomes blocked)?, (.+)$/))) return [[{ ev: 'block', self: true }], m[2]];
  if ((m = low.match(/^whenever ~ deals combat damage to a player(?: or (?:a )?(?:planeswalker|battle))?, (.+)$/))) return [[{ ev: 'combatDamage', self: true }], m[1]];
  if ((m = low.match(/^whenever a creature you control attacks, (.+)$/))) return [[{ ev: 'attack', who: 'you' }], m[1]];
  if ((m = low.match(/^at the beginning of combat on your turn, (.+)$/))) return [[{ ev: 'phase', phase: 'combat', who: 'you' }], m[1]];
  if ((m = low.match(/^at the beginning of (your|each|each opponent's|each player's) (upkeep|draw step|end step|precombat main phase), (.+)$/)))
    return [[{ ev: 'phase', phase: PHASE_OF[m[2]], who: m[1] === 'your' ? 'you' : m[1] === "each opponent's" ? 'opp' : 'each' }], m[3]];
  if ((m = low.match(/^whenever (you|an opponent|a player) casts? (?:a|an) ([a-z ]*?)spell, (.+)$/))) {
    const w = m[2].trim();
    const spell = w === 'noncreature' ? 'noncreature' : w === 'creature' ? 'creature' : /^(instant or sorcery|instant|sorcery)$/.test(w) ? 'instant' : w ? 'loose' : 'any';
    return [[{ ev: 'cast', who: m[1] === 'you' ? 'you' : m[1] === 'an opponent' ? 'opp' : 'each', spell }], m[3]];
  }
  if ((m = low.match(/^whenever (another|a|an) ([a-z ]+?)( you control| an opponent controls)? enters(?: the battlefield)?( under your control| under an opponent's control)?, (.+)$/))) {
    const ctrl = /you control|under your control/.test(`${m[3] || ''}${m[4] || ''}`) ? 'you' : /opponent/.test(`${m[3] || ''}${m[4] || ''}`) ? 'opp' : null;
    return [[{ ev: 'enter', other: m[1] === 'another', ctrl, ...nounFilter(m[2]) }], m[5]];
  }
  if ((m = low.match(/^whenever (another|a|an) ([a-z ]+?)( you control| an opponent controls)? dies, (.+)$/))) {
    const ctrl = m[3] === ' you control' ? 'you' : m[3] ? 'opp' : null;
    return [[{ ev: 'die', other: m[1] === 'another', ctrl, ...nounFilter(m[2]) }], m[4]];
  }
  if ((m = low.match(/^whenever you gain life, (.+)$/))) return [[{ ev: 'gain', who: 'you' }], m[1]];
  if ((m = low.match(/^whenever you draw a card, (.+)$/))) return [[{ ev: 'draw', who: 'you' }], m[1]];
  return null;
}

// Habilidades disparadas de una cara (las que la app sabe cuándo se activan)
export function triggeredAbilities(d, i = 0) {
  return cached('trig', d, i, () => {
    const out = [];
    for (const line of normText(d, i).split('\n')) {
      const clean = line.replace(/^[A-Za-z' ]+ — (?=(when|whenever|at) )/i, ''); // «Landfall — Whenever...»
      const low = clean.toLowerCase();
      if (!/^(when|whenever|at) /.test(low)) continue;
      const r = triggerSpecs(low.replace(/\.$/, ''));
      if (!r) continue;
      const [specs, effLow] = r;
      const effText = clean.slice(clean.length - effLow.length - (low.endsWith('.') ? 1 : 0));
      const eff = parseEffects(effText);
      out.push({ text: line, specs, effText, ...eff, optional: /^you may\b/i.test(effText) || eff.fx.some((e) => e.may), cond: /^if\b/i.test(effText) });
    }
    return out;
  });
}

// Lo que pasa al entrar en el campo: «enters with two +1/+1 counters on it», «enters tapped»
export function entersWith(d, i = 0) {
  return cached('enter', d, i, () => {
    const t = normText(d, i).toLowerCase();
    const counters = [];
    const re = new RegExp(`~ enters(?: the battlefield)? with ${NUM} ([+-]1/[+-]1|[a-z]+) counters? on it`, 'g');
    let m;
    while ((m = re.exec(t))) counters.push({ n: num(m[1]), k: m[2] });
    return { counters, tapped: /~ enters(?: the battlefield)? tapped\.(?!\S)/.test(t) && !/~ enters(?: the battlefield)? tapped unless/.test(t) };
  });
}

// ---------- habilidades estáticas ----------
// Lo que una carta hace mientras está en el campo: «señores» («Other Goblins you control get +1/+1»),
// equipos y auras («Equipped creature gets +2/+2»), prevenir o multiplicar daño, abaratar hechizos...
// k: 'lord' | 'attached' | 'player' | 'hand' | 'cost' | 'prevent' | 'amp'

const TYPE_WORDS = ['creature', 'artifact', 'enchantment', 'planeswalker', 'land', 'instant', 'sorcery', 'battle'];

// «Gets +1/+1 and has flying», «have hexproof», «can't attack or block»
function predicate(s) {
  let m;
  const out = { p: 0, t: 0, kw: [] };
  if ((m = s.match(new RegExp(`^gets? ([+-]\\d+)/([+-]\\d+)(?: and (?:have|has) (${GKWS}))?$`)))) return { ...out, p: Number(m[1]), t: Number(m[2]), kw: kwSplit(m[3]) };
  if ((m = s.match(new RegExp(`^(?:have|has) (${GKWS})$`)))) return { ...out, kw: kwSplit(m[1]) };
  if (s === "can't attack or block") return { ...out, noAttack: true, noBlock: true };
  if (s === "can't block") return { ...out, noBlock: true };
  if (s === "can't attack") return { ...out, noAttack: true };
  return null;
}

// «other white Elf creatures you control» → filtro de permanentes
function lordFilter(other, adjs, noun, ctrl) {
  const f = { types: [], sub: null, colors: [], other: !!other, ctrl };
  for (const w of adjs) {
    if (ES_COLOR[w]) f.colors.push(ES_COLOR[w]);
    else if (['attacking', 'blocking', 'token', 'nontoken', 'tapped', 'untapped'].includes(w)) f[w] = true;
    else if (['artifact', 'legendary', 'enchantment'].includes(w)) (f.need ||= []).push(w);
    else if (w !== 'all') f.sub = w;
  }
  if (noun === 'creatures' || noun === 'creature tokens') f.types.push('creature');
  if (noun === 'creature tokens' || noun === 'tokens') f.token = true;
  if (!['creatures', 'creature tokens', 'tokens'].includes(noun)) f.sub = noun; // «Goblins», «Elves», «Merfolk»: un tipo de criatura
  return f;
}

export function staticAbilities(d, i = 0) {
  return cached('static', d, i, () => {
    const out = [];
    for (const raw of normText(d, i).split('\n')) {
      const low = raw.trim().toLowerCase().replace(/\.$/, '');
      if (!low || low.includes(':') || /^(when|whenever|at) /.test(low)) continue;
      let m;
      // Multiplicar daño: «If a source you control would deal damage to a permanent or player, it deals double that damage...»
      if ((m = low.match(/^if a (?:([a-z]+) )?source (you control )?would deal (noncombat )?damage to (a permanent or player|an opponent or a permanent an opponent controls), it deals (double that damage|triple that damage|that much damage plus (\w+))(?: to that [a-z ]+?)? instead$/))) {
        if (m[1] && !ES_COLOR[m[1]]) continue;
        out.push({ k: 'amp', color: m[1] ? ES_COLOR[m[1]] : null, mine: !!m[2], noncombat: !!m[3], opp: m[4].startsWith('an opponent'), mult: m[5].startsWith('double') ? 2 : m[5].startsWith('triple') ? 3 : 1, plus: m[6] ? num(m[6]) : 0 });
        continue;
      }
      // «Double all damage that creatures you control with counters on them would deal» (Raphael, the Muscle)
      if ((m = low.match(/^(double|triple) all (combat )?damage that (sources|creatures|permanents) you control( with counters on them)? would deal$/))) {
        out.push({ k: 'amp', color: null, mine: true, noncombat: false, opp: false, mult: m[1] === 'double' ? 2 : 3, plus: 0, creature: m[3] === 'creatures', ctr: !!m[4], ...(m[2] ? { combatOnly: true } : {}) });
        continue;
      }
      if (/\b(until end of turn|as long as|for each|where x|if |unless)\b/.test(low)) continue;
      if ((m = low.match(/^prevent all (combat )?damage that would be dealt to (~|you)$/))) {
        out.push({ k: 'prevent', combat: !!m[1], to: m[2] === '~' ? 'self' : 'you' });
        continue;
      }
      if ((m = low.match(/^you have (hexproof|shroud)$/))) {
        out.push({ k: 'player', kw: m[1] });
        continue;
      }
      // Exploration, Azusa: «You may play an additional land on each of your turns»
      if ((m = low.match(new RegExp(`^you may play ${NUM} additional lands? on each of your turns$`)))) {
        out.push({ k: 'lands', n: num(m[1]) });
        continue;
      }
      if (low === 'you have no maximum hand size') {
        out.push({ k: 'hand', none: true });
        continue;
      }
      if ((m = low.match(new RegExp(`^your maximum hand size is increased by ${NUM}$`)))) {
        out.push({ k: 'hand', n: num(m[1]) });
        continue;
      }
      // «Instant and sorcery spells you cast cost {1} less to cast», «Noncreature spells cost {1} more to cast»
      if ((m = low.match(/^((?:[a-z]+ (?:and |or )?)*?)spells( you cast| your opponents cast)? cost \{(\d+)\} (less|more) to cast$/))) {
        const words = m[1].split(/ (?:and |or )?/).map((w) => w.trim()).filter(Boolean);
        const f = { any: [], not: [], colors: [], subs: [] };
        for (const w of words) {
          if (TYPE_WORDS.includes(w)) f.any.push(w);
          else if (w.startsWith('non') && TYPE_WORDS.includes(w.slice(3))) f.not.push(w.slice(3));
          else if (ES_COLOR[w]) f.colors.push(ES_COLOR[w]);
          else f.subs.push(w);
        }
        const n = parseInt(m[3], 10);
        out.push({ k: 'cost', who: m[2] === ' you cast' ? 'you' : m[2] ? 'opps' : 'all', filter: f, n: m[4] === 'less' ? -n : n });
        continue;
      }
      // Equipo y aura: «Equipped creature gets +2/+2 and has trample», «Enchanted creature can't attack or block»
      if ((m = low.match(/^(equipped|enchanted) creature (.+)$/))) {
        const p = predicate(m[2]);
        if (p) out.push({ k: 'attached', on: m[1], ...p });
        continue;
      }
      // Señores: «Other Goblins you control get +1/+1 and have haste», «Creatures your opponents control get -1/-1»
      if ((m = low.match(/^(other )?((?:[a-z]+ )*?)(creature tokens|creatures|tokens|[a-z]+)( you control| your opponents control)? (gets? .+|have .+|has .+|can't block|can't attack)$/))) {
        const noun = m[3];
        if (!m[1] && !m[4] && !m[2].includes('all ') && noun !== 'creatures') continue; // sin «other», «you control» ni «all»: no es un señor
        if (['creature', 'it', 'you', 'each', 'enchanted', 'equipped'].includes(noun) || noun.length < 3) continue;
        const p = predicate(m[5]);
        if (!p) continue;
        const adjs = m[2].trim().split(' ').filter(Boolean);
        if (adjs.some((w) => ['each', 'target', 'that', 'this', 'enchanted', 'equipped'].includes(w))) continue;
        const ctrl = m[4] === ' you control' ? 'you' : m[4] ? 'opp' : null;
        out.push({ k: 'lord', filter: lordFilter(m[1], adjs, noun, ctrl), ...p });
      }
    }
    return out;
  });
}

// Habilidades propias que no son solo una palabra: protección, antimaleficio contra..., guarda, no poder bloquear
// kw: las palabras clave que la cara tiene de verdad (Scryfall también lista las que la carta da a otras,
// como el «Hexproof» de «Creatures you control have hexproof»): las de sus líneas de palabras clave.
export function selfKeywords(d, i = 0) {
  return cached('selfkw', d, i, () => {
    const out = { kw: [], prot: [], hexFrom: [], ward: null, unblockable: false, noBlock: false, noAttack: false };
    const parts = [];
    const lines = normText(d, i).split('\n');
    for (const raw of lines) {
      const low = raw.trim().toLowerCase().replace(/\.$/, '');
      if (low && !/[.:"]/.test(low)) parts.push(...low.split(/, |; /).map((p) => p.trim()));
    }
    const all = (d?.kw || []).map((k) => k.toLowerCase());
    // Sin texto de reglas (fichas antiguas, datos incompletos): se usan las de Scryfall tal cual
    // («Hexproof from black» no es antimaleficio completo)
    const isKw = (p, k) => p === k || ((p.startsWith(k + ' ') || p.startsWith(k + '—')) && !(k === 'hexproof' && p.startsWith('hexproof from')));
    out.kw = lines.join('').trim() ? all.filter((k) => parts.some((p) => isKw(p, k))) : all;
    for (const p of parts) if (new RegExp(`^(?:${GKW})$`).test(p) && !out.kw.includes(p)) out.kw.push(p);
    for (const raw of lines) {
      const low = raw.trim().toLowerCase().replace(/\.$/, '');
      if (low === "~ can't be blocked") out.unblockable = true;
      else if (low === "~ can't block") out.noBlock = true;
      else if (low === "~ can't attack") out.noAttack = true;
      else if (low === "~ can't attack or block") out.noAttack = out.noBlock = true;
      if (/[.:"]/.test(low)) continue; // las líneas de palabras clave no son frases
      for (const part of low.split(/, /)) {
        let m;
        if ((m = part.match(/^protection from (.+)$/))) out.prot.push(...m[1].split(/ and from |, and from | and /).map((q) => q.trim()));
        else if ((m = part.match(/^hexproof from (.+)$/))) out.hexFrom.push(...m[1].split(/ and from | and /).map((q) => q.trim()));
        else if ((m = part.match(/^ward ((?:\{[^}]+\})+)$/))) out.ward = { mana: m[1].toUpperCase() };
        else if ((m = part.match(/^ward—pay (\d+) life$/))) out.ward = { life: parseInt(m[1], 10) };
        else if ((m = part.match(/^ward—(.+)$/))) out.ward = { other: m[1] };
      }
    }
    return out;
  });
}

// Formas especiales de lanzar o pagar: estímulo (kicker), evocar, retrospectiva, convocar, excavar, afinidad
// y «This spell costs {1} less to cast for each artifact you control».
export function castOptions(d, i = 0) {
  return cached('castopt', d, i, () => {
    const out = { kicker: null, evoke: null, flashback: null, convoke: false, delve: false, affinity: null, perEach: [] };
    const kws = (d?.kw || []).map((k) => k.toLowerCase());
    out.convoke = kws.includes('convoke');
    out.delve = kws.includes('delve');
    const manaPart = (s) => (s.match(/\{[^}]+\}/g) || []).join('').toUpperCase();
    for (const raw of normText(d, i).split('\n')) {
      const line = raw.trim().replace(/\.$/, '');
      const low = line.toLowerCase();
      let m;
      if (low === 'convoke') out.convoke = true;
      else if (low === 'delve') out.delve = true;
      else if ((m = low.match(/^kicker ((?:\{[^}]+\})+)(?: and\/or ((?:\{[^}]+\})+))?$/))) out.kicker = { mana: manaPart(m[1]), other: m[2] ? [`estímulo adicional ${m[2].toUpperCase()}`] : [] };
      else if ((m = low.match(/^kicker—(.+)$/))) out.kicker = { mana: '', other: [line.slice(7)] };
      else if ((m = low.match(/^evoke ((?:\{[^}]+\})+)$/))) out.evoke = { mana: manaPart(m[1]), other: [] };
      else if ((m = low.match(/^evoke—(.+)$/))) out.evoke = { mana: '', other: [line.slice(6)] };
      else if ((m = low.match(/^flashback ((?:\{[^}]+\})+)$/))) out.flashback = { mana: manaPart(m[1]), other: [] };
      else if ((m = low.match(/^flashback—(.+)$/))) {
        const parts = line.slice(10).split(/,\s*/);
        out.flashback = { mana: manaPart(parts.filter((p) => /^(\{[^}]+\})+$/.test(p)).join('')), other: parts.filter((p) => !/^(\{[^}]+\})+$/.test(p)) };
      } else if ((m = low.match(/^affinity for ([a-z]+)$/))) out.affinity = m[1];
      else if ((m = low.match(/^~ costs \{(\d+)\} less to cast for each ([a-z ]+?) you control$/))) out.perEach.push({ n: parseInt(m[1], 10), what: m[2] });
    }
    return out;
  });
}

// Auras: a qué se pueden anexar («Enchant creature», «Enchant land you control», «Enchant player»)
export function auraSpec(d, i = 0) {
  if (!/\bAura\b/.test(typeOf(d, i))) return null;
  for (const raw of normText(d, i).split('\n')) {
    const m = raw.trim().toLowerCase().replace(/\.$/, '').match(/^enchant (.+)$/);
    if (!m) continue;
    if (/\b(card|graveyard|spell)\b/.test(m[1])) return null;
    if (m[1] === 'player') return { players: true, types: [], not: [], ctrl: null, label: 'jugador' };
    if (m[1] === 'opponent') return { players: 'opp', types: [], not: [], ctrl: null, label: 'oponente' };
    return targetSpec(m[1]);
  }
  return null;
}

// Efectos al lanzar: los de un instantáneo o conjuro, o elegir a qué se anexa un aura
export function castEffects(d, i = 0) {
  const sp = spellEffects(d, i);
  if (sp) return sp;
  const tg = auraSpec(d, i);
  return tg ? { fx: [{ t: 'attach', tg }], rest: [], modal: false } : null;
}

// ¿Pide este efecto elegir un objetivo?
export const needsTarget = (e) => !!e.tg;

// «where X is the number of Goblins you control» → 'Goblin' (para sugerir el valor de X)
export function xHint(text) {
  const m = String(text || '').match(/where X is the number of ([A-Z][a-z]+?)s? you control/);
  return m ? m[1] : null;
}

// ---------- descripción en castellano ----------

const pl = (n, one, many) => (n === 1 ? one : `${n === 'x' ? 'X' : n} ${many}`);
const ctrES = (k) => (k === '+1/+1' || k === '-1/-1' ? k : k);

// tgName: nombre del objetivo elegido (o null para mostrar qué hay que elegir)
export function describe(e, tgName = null) {
  const s = describeRaw(e, tgName);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function describeRaw(e, tgName) {
  const T = tgName || (e.tg ? `${e.tg.label}${e.tg.label === 'cualquier objetivo' ? '' : ' objetivo'}` : '');
  const masc = (a) => a.types.some((t) => !['creature', 'land', 'battle'].includes(t));
  const allES = (a) => (a ? `${masc(a) ? 'todos los' : 'todas las'} ${a.types.map((t) => ES_TYPE[t] + 's').join(' y ')}${a.ctrl === 'you' ? ' que controlas' : a.ctrl === 'opp' ? ' de tus oponentes' : ''}${a.other ? ' (salvo esta)' : ''}` : '');
  const N = e.n === 'x' ? 'X' : e.n;
  const who = { you: 'Tú', each: 'Cada jugador', opps: 'Cada oponente' }[e.who];
  switch (e.t) {
    case 'crew':
      return 'Se convierte en una criatura artefacto hasta el final del turno';
    case 'draw':
      return e.tg ? `${T} roba ${pl(e.n, 'una carta', 'cartas')}` : e.who === 'you' ? `Robas ${pl(e.n, 'una carta', 'cartas')}` : `${who} roba ${pl(e.n, 'una carta', 'cartas')}`;
    case 'damage':
      if (e.all) return `${N} de daño a ${allES(e.all).replace('todas las', 'cada una de las').replace('todos los', 'cada uno de los')}${e.who ? ` y a ${e.who === 'opps' ? 'cada oponente' : 'cada jugador'}` : ''}`;
      if (e.who) return `${N} de daño a ${{ you: 'ti', opps: 'cada oponente', each: 'cada jugador' }[e.who]}`;
      return `${N} de daño a ${T}`;
    case 'gain': {
      const V = N === 1 ? '1 vida' : `${N} vidas`;
      return e.tg ? `${T} gana ${V}` : e.who === 'you' ? `Ganas ${V}` : `${who} gana ${V}`;
    }
    case 'lose': {
      const V = N === 1 ? '1 vida' : `${N} vidas`;
      return e.tg ? `${T} pierde ${V}` : e.who === 'you' ? `Pierdes ${V}` : `${who} pierde ${V}`;
    }
    case 'destroy':
      return e.all ? `Destruye ${allES(e.all)}` : `Destruye ${T}`;
    case 'exile':
      return e.all ? `Exilia ${allES(e.all)}` : `Exilia ${T}`;
    case 'bounce':
      return e.all ? `Devuelve ${allES(e.all)} a la mano de su propietario` : `Devuelve ${T} a la mano de su propietario`;
    case 'counter':
      return `Contrarresta ${T}${e.unless ? ` (salvo que su controlador pague ${e.unless}: eso se hace a mano)` : ''}`;
    case 'token':
      return `Crea ${pl(e.n, 'una ficha', 'fichas')} de ${e.name}${e.pt ? ` ${e.pt}` : ''}${e.kw.length ? ` con ${e.kw.join(', ')}` : ''}${e.tapped ? (e.n === 1 ? ' girada' : ' giradas') : ''}`;
    case 'counters':
      return `Pon ${pl(e.n, `un contador ${ctrES(e.k)}`, `contadores ${ctrES(e.k)}`)} en ${e.self ? 'esta carta' : e.it ? 'esa criatura' : e.all ? allES(e.all).replace('todas las', 'cada una de las').replace('todos los', 'cada uno de los') : T}`;
    case 'tap':
      return e.all ? `Gira ${allES(e.all)}` : `Gira ${T}`;
    case 'untap':
      return e.all ? `Endereza ${allES(e.all)}` : `Endereza ${T}`;
    case 'pump':
    case 'grant': {
      const subj = e.self ? 'Esta carta' : e.it ? 'Esa criatura' : e.all ? allES(e.all).replace(/^todas las/, 'Las').replace(/^todos los/, 'Los') : T;
      const gains = e.kw?.length ? `gana${e.all ? 'n' : ''} ${kwListES(e.kw)}` : '';
      if (e.t === 'grant') return `${subj} ${gains} hasta el final del turno`;
      return `${subj} obtiene${e.all ? 'n' : ''} ${e.p}/${e.tt}${gains ? ` y ${gains}` : ''} hasta el final del turno`;
    }
    case 'fog':
      return 'Previene todo el daño de combate de este turno';
    case 'shield': {
      const to = e.self ? 'esta carta' : e.who === 'you' ? 'ti' : T;
      return e.n === 'all' ? `Previene todo el daño que se haría a ${to} este turno` : `Previene los próximos ${N} de daño que se harían a ${to} este turno`;
    }
    case 'sacrifice':
      return 'Sacrifica esta carta';
    case 'extraLand':
      return e.n === 1 ? 'Puedes jugar una tierra más este turno' : `Puedes jugar ${N} tierras más este turno`;
    case 'attach':
      return e.equip ? `Equipa a ${tgName || 'una criatura que controles'}` : `Se anexa a ${T}`;
    case 'scry':
      return `Adivina ${N}`;
    case 'surveil':
      return `Vigila ${N}`;
    case 'mill':
      return e.tg ? `${T} muele ${pl(e.n, 'una carta', 'cartas')}` : e.who === 'you' ? `Mueles ${pl(e.n, 'una carta', 'cartas')}` : `${who} muele ${pl(e.n, 'una carta', 'cartas')}`;
    case 'search':
      return 'Busca en tu biblioteca';
    case 'mana':
      return `Añade ${e.mana}`;
  }
  return '';
}
