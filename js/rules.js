// Reglas que comparten el motor (en el anfitrión, que las aplica) y la interfaz (que avisa antes de actuar):
// fuerza y habilidades reales de cada permanente (señores, equipos, auras, contadores), objetivos protegidos,
// bloqueos legales, regla de leyendas, tamaño máximo de mano y coste final de un hechizo.
// Funcionan con el estado del anfitrión y con la vista de un jugador: los dos tienen players, zones y cards.

import { face, typeOf, nameOf, enName, isCreature, hasKw, creatureNow, typeNow, ctrPT } from './cardinfo.js';
import { staticAbilities, selfKeywords, castOptions, kwName } from './effects.js';
import { manaCostOf } from './mana.js';

// «Automatizaciones» (al crear la sala o desde Ajustes, solo el anfitrión): en modo manual la app no lee el texto de
// las cartas (ni efectos, ni disparos, ni señores o equipos), no paga el maná, no hace el combate ni mata criaturas
// sola, y las reglas solo se avisan. Se juega como en una mesa de verdad, moviendo las cartas a mano.
export const autoOn = (settings) => settings?.auto !== false;
// «Aplicar las reglas» (al crear la sala): si está desactivado (o en modo manual), las jugadas ilegales solo se avisan
export const rulesOn = (settings) => settings?.rules !== false && autoOn(settings);

const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const PLURAL_TYPE = { creatures: 'Creature', artifacts: 'Artifact', enchantments: 'Enchantment', instants: 'Instant', sorceries: 'Sorcery', planeswalkers: 'Planeswalker', lands: 'Land' };
// Contadores que dan una habilidad («flying counter»)
const KW_COUNTERS = ['flying', 'first strike', 'double strike', 'deathtouch', 'hexproof', 'indestructible', 'lifelink', 'menace', 'reach', 'trample', 'vigilance', 'haste', 'shadow'];
const LANDWALK = { plainswalk: 'Plains', islandwalk: 'Island', swampwalk: 'Swamp', mountainwalk: 'Mountain', forestwalk: 'Forest' };

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ¿Tiene esta línea de tipo el subtipo (en plural o singular)? «Goblins», «Elves», «Merfolk»
export function subMatch(typeLine, word) {
  const w = String(word || '').toLowerCase();
  if (!w) return false;
  const cands = new Set([w, w.replace(/s$/, ''), w.replace(/ves$/, 'f'), w.replace(/es$/, '')]);
  return [...cands].some((x) => x && new RegExp(`\\b${esc(x)}\\b`, 'i').test(typeLine || ''));
}

export function colorsOf(d) {
  return Array.isArray(d?.colors) ? d.colors : [];
}

// Permanentes del campo de todos los jugadores
export function fieldCards(S) {
  const out = [];
  for (const p of S.players) for (const iid of S.zones[p.id]?.battlefield || []) if (S.cards[iid]) out.push(S.cards[iid]);
  return out;
}

// Habilidades estáticas que funcionan ahora: las de permanentes boca arriba de jugadores que siguen jugando
export function fieldStatics(S, getDef) {
  const out = [];
  if (!autoOn(S.settings)) return out; // modo manual: los señores y equipos no cambian nada
  const alive = new Set(S.players.filter((p) => !p.out).map((p) => p.id));
  for (const c of fieldCards(S)) {
    if (c.down || !alive.has(c.ctrl)) continue;
    const d = getDef(c.def);
    if (!d) continue;
    for (const ab of staticAbilities(d, c.face)) out.push({ src: c, ab, srcType: typeNow(d, c), srcName: nameOf(d, c.face) });
  }
  return out;
}

function lordHits(s, c, typeLine, colors) {
  const f = s.ab.filter;
  if (f.other && s.src.iid === c.iid) return false;
  if (f.ctrl === 'you' && c.ctrl !== s.src.ctrl) return false;
  if (f.ctrl === 'opp' && c.ctrl === s.src.ctrl) return false;
  if (f.types.includes('creature') && !/\bCreature\b/.test(typeLine)) return false;
  if (f.sub && !subMatch(typeLine.split('—')[1] || '', f.sub)) return false;
  if (f.colors.length && !f.colors.some((x) => colors.includes(x))) return false;
  if ((f.attacking && !c.att) || (f.blocking && !c.blk) || (f.token && !c.tok) || (f.nontoken && c.tok) || (f.tapped && !c.tapped) || (f.untapped && c.tapped)) return false;
  if (f.need?.some((w) => !new RegExp(`\\b${w}\\b`, 'i').test(typeLine))) return false;
  return true;
}

// Fuerza, resistencia y habilidades de un permanente ahora mismo: carta + contadores + «hasta el final del turno»
// + señores + equipos y auras. statics: fieldStatics(S) (se puede pasar para no recalcularlo).
export function charsOf(S, c, getDef, statics = null) {
  const d = c ? getDef(c.def) : null;
  const f = d ? face(d, c.face || 0) : null;
  const up = d && !c.down;
  const typeLine = up ? typeNow(d, c) : '';
  const colors = up ? colorsOf(d) : [];
  const own = up ? selfKeywords(d, c.face) : null;
  const kw = new Set(own ? own.kw : []);
  const r = { typeLine, colors, kw, prot: [...(own?.prot || [])], hexFrom: [...(own?.hexFrom || [])], ward: own?.ward || null, noBlock: !!own?.noBlock, noAttack: !!own?.noAttack, unblockable: !!own?.unblockable, p: null, t: null, pn: 0, tn: 0, changed: false, by: [] };
  if (!c) return r;
  for (const [k, n] of Object.entries(c.ctr || {})) if (n > 0 && KW_COUNTERS.includes(k.toLowerCase())) kw.add(k.toLowerCase());
  for (const k of c.gain || []) kw.add(k);
  // «No se puede bloquear» dado hasta el final del turno (Acciones de un hechizo)
  if ((c.gain || []).includes('unblockable')) r.unblockable = true;
  let dp = 0;
  let dt = 0;
  if (up && c.z === 'battlefield') {
    for (const s of statics || fieldStatics(S, getDef)) {
      let hit = false;
      if (s.ab.k === 'lord') hit = lordHits(s, c, typeLine, colors);
      else if (s.ab.k === 'attached') hit = s.src.attach === c.iid && /\bCreature\b/.test(typeLine) && (s.ab.on === 'equipped' ? /\bEquipment\b/ : /\bAura\b/).test(s.srcType);
      if (!hit) continue;
      dp += s.ab.p;
      dt += s.ab.t;
      for (const k of s.ab.kw) kw.add(k);
      if (s.ab.noBlock) r.noBlock = true;
      if (s.ab.noAttack) r.noAttack = true;
      if (s.ab.p || s.ab.t || s.ab.kw.length) r.by.push(s.srcName);
    }
  }
  for (const k of kw) {
    const m = k.match(/^protection from (.+)$/);
    if (m && !r.prot.includes(m[1])) r.prot.push(m[1]);
  }
  // Duplicant: tiene la fuerza y la resistencia de la última carta de criatura exiliada con él
  let base = f;
  if (up && c.z === 'battlefield' && /last creature card exiled with/i.test(f?.oracle_text || d?.oracle_text || '')) {
    const ex = Object.values(S?.cards || {})
      .filter((x) => x?.exBy === c.iid && x.z === 'exile' && x.def && !x.down && /\bCreature\b/.test(typeOf(getDef(x.def), x.face)))
      .sort((a, b) => (b.exAt || 0) - (a.exAt || 0))[0];
    const ef = ex && face(getDef(ex.def), ex.face || 0);
    if (ef?.power != null && ef?.toughness != null) {
      base = ef;
      r.copied = nameOf(getDef(ex.def), ex.face || 0);
    }
  }
  if (base && base.power != null && base.toughness != null) {
    const f = base;
    const k = ctrPT(c.ctr);
    const ap = k.p + (c.pump?.p || 0) + dp;
    const at = k.t + (c.pump?.t || 0) + dt;
    const add = (v, dd) => {
      const n = parseInt(v, 10);
      if (String(n) === String(v)) return String(n + dd);
      return dd ? `${v}${dd > 0 ? '+' : ''}${dd}` : String(v);
    };
    r.p = add(f.power, ap);
    r.t = add(f.toughness, at);
    r.pn = parseInt(r.p, 10) || 0;
    r.tn = parseInt(r.t, 10) || 0;
    r.changed = ap !== 0 || at !== 0 || !!r.copied;
  }
  return r;
}

// Como ptOf de cardinfo.js, pero con señores y equipos: { p, t, changed } o null
export function ptNow(S, c, getDef, statics = null) {
  const r = charsOf(S, c, getDef, statics);
  return r.p == null ? null : { p: r.p, t: r.t, changed: r.changed };
}

export const hasKwNow = (S, c, getDef, k, statics = null) => charsOf(S, c, getDef, statics).kw.has(k.toLowerCase());

// ---------- calidades: protección contra X, antimaleficio contra X ----------
// src: { colors, typeLine } de la fuente (hechizo, habilidad o criatura)
export function quality(q, src) {
  if (q === 'everything') return true;
  if (COLOR[q]) return src.colors.includes(COLOR[q]);
  if (q === 'multicolored') return src.colors.length > 1;
  if (q === 'monocolored') return src.colors.length === 1;
  if (q === 'each color' || q === 'all colors') return src.colors.length > 0;
  if (PLURAL_TYPE[q]) return new RegExp(`\\b${PLURAL_TYPE[q]}\\b`).test(src.typeLine || '');
  if (/^[a-z]+s$/.test(q)) return subMatch((src.typeLine || '').split('—')[1] || '', q); // «Demons»
  return false; // «the color of your choice»: no se puede saber
}
export const qualityName = (q) => kwName(`protection from ${q}`).replace(/^protección contra /, '');

// Fuente de un efecto: la carta que lo hace (en el campo, en la pila o recién resuelta)
export function sourceOf(S, card, getDef, ctrl = card?.ctrl, statics = null) {
  if (!card) return { ctrl, colors: [], typeLine: '', kw: new Set() };
  if (card.z === 'battlefield') {
    const ch = charsOf(S, card, getDef, statics);
    return { ctrl, colors: ch.colors, typeLine: ch.typeLine, kw: ch.kw, iid: card.iid };
  }
  const d = getDef(card.def);
  return { ctrl, colors: colorsOf(d), typeLine: d ? typeNow(d, card) : '', kw: new Set(d ? selfKeywords(d, card.face).kw : []), iid: card.iid };
}

// ¿Se puede elegir como objetivo? ref: {p} | {c}. Devuelve { ok, why } y, si hay que pagar guarda, ward.
export function canTarget(S, src, ref, getDef, statics = null) {
  const sts = statics || fieldStatics(S, getDef);
  if (ref?.p) {
    for (const s of sts)
      if (s.ab.k === 'player' && s.src.ctrl === ref.p) {
        if (s.ab.kw === 'shroud') return { ok: false, why: `tiene velo (${s.srcName})` };
        if (s.ab.kw === 'hexproof' && src.ctrl !== ref.p) return { ok: false, why: `tiene antimaleficio (${s.srcName})` };
      }
    return { ok: true };
  }
  const c = ref?.c && S.cards[ref.c];
  if (!c || c.z !== 'battlefield') return { ok: true };
  const ch = charsOf(S, c, getDef, sts);
  const opp = src.ctrl !== c.ctrl;
  if (ch.kw.has('shroud')) return { ok: false, why: 'tiene velo' };
  if (opp && ch.kw.has('hexproof')) return { ok: false, why: 'tiene antimaleficio' };
  const hf = opp && ch.hexFrom.find((q) => quality(q, src));
  if (hf) return { ok: false, why: `tiene antimaleficio contra ${qualityName(hf)}` };
  const pr = ch.prot.find((q) => quality(q, src));
  if (pr) return { ok: false, why: `tiene protección contra ${qualityName(pr)}` };
  if (opp && ch.ward) return { ok: true, ward: ch.ward };
  return { ok: true };
}

// ---------- bloqueos ----------

const defenderOf = (S, at) => (at.attTo?.p ? at.attTo.p : at.attTo?.c ? S.cards[at.attTo.c]?.ctrl : null);
export const blockersOf = (S, at) => Object.values(S.cards).filter((c) => c && c.blk && c.blkOf === at.iid && c.z === 'battlefield');

// Por qué una criatura no puede bloquear a un atacante (o null si puede)
export function blockIssue(S, at, b, getDef, statics = null) {
  const sts = statics || fieldStatics(S, getDef);
  const bd = getDef(b.def);
  if (!bd || b.down || !creatureNow(bd, b)) return 'no es una criatura';
  if (b.z !== 'battlefield') return 'no está en el campo';
  if (b.tapped) return 'está girada';
  const def = defenderOf(S, at);
  if (def && b.ctrl !== def) return 'solo se bloquea a quien te ataca a ti';
  const A = charsOf(S, at, getDef, sts);
  const B = charsOf(S, b, getDef, sts);
  if (B.noBlock) return 'no puede bloquear';
  if (A.unblockable) return 'no se puede bloquear';
  if (A.kw.has('flying') && !B.kw.has('flying') && !B.kw.has('reach')) return 'vuela: solo la bloquean criaturas con volar o alcance';
  if (A.kw.has('shadow') && !B.kw.has('shadow')) return 'tiene sombra: solo la bloquean criaturas con sombra';
  if (!A.kw.has('shadow') && B.kw.has('shadow')) return 'las criaturas con sombra solo bloquean a criaturas con sombra';
  if (A.kw.has('horsemanship') && !B.kw.has('horsemanship')) return 'tiene equitación: solo la bloquean criaturas con equitación';
  if (A.kw.has('fear') && !/\bArtifact\b/.test(B.typeLine) && !B.colors.includes('B')) return 'tiene miedo: solo la bloquean artefactos o criaturas negras';
  if (A.kw.has('intimidate') && !/\bArtifact\b/.test(B.typeLine) && !B.colors.some((x) => A.colors.includes(x))) return 'tiene intimidar: solo la bloquean artefactos o criaturas que compartan un color';
  if (A.kw.has('skulk') && B.pn > A.pn) return 'tiene merodear: no la bloquean criaturas con más fuerza';
  for (const [w, land] of Object.entries(LANDWALK))
    if (A.kw.has(w) && (S.zones[b.ctrl]?.battlefield || []).some((i) => S.cards[i] && !S.cards[i].down && new RegExp(`\\b${land}\\b`).test(typeOf(getDef(S.cards[i].def), S.cards[i].face))))
      return `no se puede bloquear: controlas un ${land}`;
  const pr = A.prot.find((q) => quality(q, B));
  if (pr) return `tiene protección contra ${qualityName(pr)}`;
  return null;
}

// Atacantes con amenaza bloqueados por una sola criatura
export function menaceIssues(S, getDef, statics = null) {
  const sts = statics || fieldStatics(S, getDef);
  return Object.values(S.cards).filter((c) => c && c.att && c.z === 'battlefield' && blockersOf(S, c).length === 1 && charsOf(S, c, getDef, sts).kw.has('menace'));
}

// ---------- regla de leyendas y mano ----------

// Jugadores que controlan dos o más permanentes legendarios con el mismo nombre
export function legendDupes(S, getDef) {
  const groups = new Map();
  for (const c of fieldCards(S)) {
    if (c.down) continue;
    const d = getDef(c.def);
    if (!d || !/\bLegendary\b/.test(typeNow(d, c))) continue;
    // Mismo nombre oficial: la misma leyenda impresa en castellano y en inglés cuenta como la misma
    const k = `${c.ctrl}|${enName(d, c.face)}`;
    if (!groups.has(k)) groups.set(k, { pid: c.ctrl, key: enName(d, c.face), name: nameOf(d, c.face), iids: [] });
    groups.get(k).iids.push(c.iid);
  }
  return [...groups.values()].filter((g) => g.iids.length > 1);
}

// Tamaño máximo de mano (7, más lo que sumen sus permanentes; Infinity con Reliquary Tower...)
export function maxHand(S, pid, getDef, statics = null) {
  let n = 7;
  for (const s of statics || fieldStatics(S, getDef)) {
    if (s.ab.k !== 'hand' || s.src.ctrl !== pid) continue;
    if (s.ab.none) return Infinity;
    n += s.ab.n;
  }
  return n;
}

// ---------- tierras ----------

// Tierras que puede jugar este turno: una, más las de Exploration o Azusa y las de «this turn» (Explore)
export function landsAllowed(S, pid, getDef, statics = null) {
  let n = 1 + (S.players.find((p) => p.id === pid)?.extraLands || 0);
  for (const s of statics || fieldStatics(S, getDef)) if (s.ab.k === 'lands' && s.src.ctrl === pid) n += s.ab.n;
  return n;
}

// Por qué no puede jugar una tierra ahora: en su turno, en su fase principal, con la pila vacía y sin pasarse
// de las que puede. phaseKey: la fase actual ('main1'...). Devuelve [{code, me, all}] (vacío si puede).
export function landIssues(S, pid, getDef, phaseKey, statics = null) {
  const out = [];
  if (S.turn.active !== pid) out.push({ code: 'turn', me: 'Solo puedes jugar tierras en tu turno', all: 'juega una tierra fuera de su turno' });
  else if (S.stack.length) out.push({ code: 'stack', me: 'Las tierras se juegan con la pila vacía', all: 'juega una tierra con algo en la pila' });
  else if (phaseKey !== 'main1' && phaseKey !== 'main2') out.push({ code: 'phase', me: 'Las tierras se juegan en tu fase principal', all: 'juega una tierra fuera de su fase principal' });
  const played = S.players.find((p) => p.id === pid)?.lands || 0;
  const max = landsAllowed(S, pid, getDef, statics);
  if (played >= max) out.push({ code: 'count', max, me: `Ya has jugado ${max === 1 ? 'una tierra' : `${max} tierras`} este turno`, all: `juega más tierras de las que puede este turno (${played + 1} de ${max})` });
  return out;
}

// ---------- coste de un hechizo ----------

// Permanentes de un tipo que controla un jugador: «artifacts», «creature», «Equipment», «Plains»
function countMine(S, pid, getDef, what) {
  const w = String(what).toLowerCase().replace(/s$/, '');
  return fieldCards(S).filter((c) => c.ctrl === pid && !c.down && new RegExp(`\\b${esc(w)}s?\\b`, 'i').test(typeNow(getDef(c.def), c))).length;
}

function spellFilter(f, tl, colors) {
  const re = (w) => new RegExp(`\\b${w}\\b`, 'i');
  if (f.not.some((n) => re(n).test(tl))) return false;
  if (f.any.length && !f.any.some((t) => re(t).test(tl))) return false;
  if (f.colors.length && !f.colors.some((x) => colors.includes(x))) return false;
  if (f.subs.length && !f.subs.some((w) => subMatch(tl.split('—')[1] || '', w))) return false;
  return true;
}

// Coste final de lanzar una carta. opts: { from, kick, evoke, tax }
// Devuelve { str, extra, reduce, alt, kicked, evoked, notes, manual, opts }: str es el coste de maná (o el
// alternativo) más el estímulo; extra, el genérico añadido; reduce, el genérico que se descuenta.
export function spellCost(S, pid, c, getDef, { from = c?.z, kick = false, evoke = false, tax = 0 } = {}, statics = null) {
  const d = getDef(c.def);
  const o = castOptions(d, c.face);
  const out = { str: manaCostOf(d, c.face), extra: tax, reduce: 0, alt: null, kicked: false, evoked: false, notes: [], manual: [], opts: o };
  if (from === 'graveyard' && o.flashback) {
    out.str = o.flashback.mana;
    out.alt = 'flashback';
    out.notes.push(`retrospectiva ${o.flashback.mana || '(sin maná)'}`);
    out.manual.push(...o.flashback.other);
  } else if (evoke && o.evoke) {
    out.str = o.evoke.mana;
    out.alt = 'evoke';
    out.evoked = true;
    out.notes.push(`evocar ${o.evoke.mana || '(sin maná)'}`);
    out.manual.push(...o.evoke.other);
  }
  if (kick && o.kicker) {
    out.str += o.kicker.mana;
    out.kicked = true;
    out.notes.push(`estímulo ${o.kicker.mana || ''}`.trim());
    out.manual.push(...o.kicker.other);
  }
  if (tax) out.notes.push(`impuesto de comandante +${tax}`);
  if (o.affinity) {
    const n = countMine(S, pid, getDef, o.affinity);
    out.reduce += n;
    if (n) out.notes.push(`afinidad −${n}`);
  }
  for (const pe of o.perEach) {
    const n = pe.n * countMine(S, pid, getDef, pe.what);
    out.reduce += n;
    if (n) out.notes.push(`−${n} por tus ${pe.what}s`);
  }
  const tl = typeNow(d, c);
  const colors = colorsOf(d);
  for (const s of statics || fieldStatics(S, getDef)) {
    if (s.ab.k !== 'cost') continue;
    if ((s.ab.who === 'you' && s.src.ctrl !== pid) || (s.ab.who === 'opps' && s.src.ctrl === pid)) continue;
    if (!spellFilter(s.ab.filter, tl, colors)) continue;
    if (s.ab.n < 0) out.reduce -= s.ab.n;
    else out.extra += s.ab.n;
    out.notes.push(`${s.srcName} ${s.ab.n < 0 ? '−' : '+'}${Math.abs(s.ab.n)}`);
  }
  return out;
}

// ---------- momento de lanzar, activar y atacar ----------

const MAIN = ['main1', 'main2'];
// Lo que no es instantáneo ni tiene destello solo se hace «como un conjuro»: en tu turno, en tu fase
// principal y con la pila vacía. who: «Las criaturas» (plural) o «Esta habilidad» (singular).
function sorcerySpeed(S, pid, phaseKey, who, plural, verb, all, unlessFlash = false) {
  const v = plural ? verb + 'n' : verb;
  const out = [];
  if (S.turn.active !== pid) out.push({ code: 'turn', me: `${who} solo se ${v} en tu turno${unlessFlash ? ' (salvo que tengan destello)' : ''}`, all: `${all} en el turno de otro jugador` });
  else if (!MAIN.includes(phaseKey)) out.push({ code: 'phase', me: `${who} se ${v} en tu fase principal`, all: `${all} fuera de su fase principal` });
  if (S.stack.length) out.push({ code: 'stack', me: `${who} se ${v} con la pila vacía`, all: `${all} con algo en la pila` });
  return out;
}

const SPELL_WORDS = [
  ['Creature', 'Las criaturas'],
  ['Sorcery', 'Los conjuros'],
  ['Planeswalker', 'Los planeswalkers'],
  ['Battle', 'Las batallas'],
  ['Artifact', 'Los artefactos'],
  ['Enchantment', 'Los encantamientos'],
];
// Por qué no se puede lanzar ahora (por el momento; la prioridad se mira aparte)
export function castTiming(S, pid, card, getDef, phaseKey) {
  const d = getDef(card.def);
  if (!d) return [];
  const t = typeNow(d, card);
  const f = face(d, card.face);
  if (/\bInstant\b/.test(t) || hasKw(d, 'Flash') || /^Flash\b/m.test(f?.oracle_text || '')) return [];
  const w = SPELL_WORDS.find(([k]) => new RegExp(`\\b${k}\\b`).test(t));
  return sorcerySpeed(S, pid, phaseKey, w ? w[1] : 'Este hechizo', !!w, 'lanza', `lanza ${nameOf(d, card.face)}`, true);
}

// Habilidades de lealtad y las que dicen «Activate only as a sorcery»
export function abilityTiming(S, pid, ab, phaseKey, name) {
  if (ab.cost?.loyalty != null) return sorcerySpeed(S, pid, phaseKey, 'Las habilidades de lealtad', true, 'activa', `activa la lealtad de ${name}`);
  if (ab.sorcery) return sorcerySpeed(S, pid, phaseKey, 'Esta habilidad', false, 'activa', `activa ${name} (solo como un conjuro)`);
  return [];
}

// Por qué esta criatura no puede atacar ahora
export function attackIssues(S, pid, c, getDef, phaseKey, statics = null) {
  const d = getDef(c.def);
  const nm = nameOf(d, c.face);
  const ch = charsOf(S, c, getDef, statics);
  const out = [];
  if (S.turn.active !== pid) out.push({ code: 'turn', me: 'Solo se ataca en tu turno', all: `ataca con ${nm} en el turno de otro jugador` });
  else if (!['combat', 'attack'].includes(phaseKey)) out.push({ code: 'phase', me: 'Los atacantes se eligen en el paso de declarar atacantes, antes de los bloqueos', all: `declara a ${nm} como atacante fuera de su paso` });
  if (c.tapped) out.push({ code: 'tapped', me: `${nm} está girada`, all: `ataca con ${nm} girada` });
  else if (c.sick && !ch.kw.has('haste')) out.push({ code: 'sick', me: `${nm} tiene mareo de invocación: llegó este turno y no tiene prisa`, all: `ataca con ${nm}, que tiene mareo de invocación` });
  if (ch.kw.has('defender')) out.push({ code: 'defender', me: `${nm} tiene defensor`, all: `ataca con ${nm}, que tiene defensor` });
  if (ch.noAttack) out.push({ code: 'noAttack', me: `${nm} no puede atacar`, all: `ataca con ${nm}, que no puede atacar` });
  return out;
}

// Habilidades con {T}: la carta tiene que estar enderezada y, si es una criatura, sin mareo de invocación
export function tapIssues(S, c, ab, getDef, statics = null) {
  if (!ab.cost?.tap) return [];
  const d = getDef(c.def);
  const nm = nameOf(d, c.face);
  if (c.tapped) return [{ code: 'tapped', me: `${nm} ya está girada`, all: `activa ${nm}, que ya estaba girada` }];
  if (c.sick && creatureNow(d, c) && !charsOf(S, c, getDef, statics).kw.has('haste'))
    return [{ code: 'sick', me: `${nm} tiene mareo de invocación: hasta tu próximo turno no puede usar habilidades que la giran`, all: `gira ${nm} con mareo de invocación` }];
  return [];
}

// ---------- vista previa de un combate ----------
// Qué pasaría si `att` es bloqueada por `blockers` (en ese orden): daño que recibe cada una, quién muere y lo que
// llega al jugador (arrollar). Tiene en cuenta dañar primero, doble golpe, toque mortal, arrollar, indestructible,
// vínculo vital y el daño que ya tienen. Es una previsión: los trucos de combate pueden cambiarla.
export function combatPreview(S, att, blockers, getDef, statics = null) {
  const sts = statics || fieldStatics(S, getDef);
  const unit = (c) => {
    const ch = charsOf(S, c, getDef, sts);
    return { c, ch, src: sourceOf(S, c, getDef, c.ctrl, sts), kw: (k) => ch.kw.has(k), pw: Math.max(0, ch.pn), left: ch.tn - (c.dmg || 0), taken: 0, dt: false, dead: false };
  };
  const fog = S.fog != null && S.fog === S.turn?.n; // Niebla: se previene todo el daño de combate
  const A = unit(att);
  const Bs = blockers.map(unit);
  const first = (u) => u.kw('first strike') || u.kw('double strike');
  const steps = [A, ...Bs].some(first) ? [first, (u) => !first(u) || u.kw('double strike')] : [() => true];
  let toPlayer = 0;
  let life = 0;
  const hit = (from, to, n) => {
    if (n <= 0 || fog) return;
    if (to.ch.prot.some((q) => quality(q, from.src))) return; // protección: se previene
    to.taken += n;
    to.left -= n;
    if (from.kw('deathtouch')) to.dt = true;
    if (from.kw('lifelink')) life += n;
  };
  for (const who of steps) {
    const hits = [];
    if (!A.dead && who(A)) {
      let n = A.pw;
      const alive = Bs.filter((b) => !b.dead);
      if (!alive.length) {
        if (A.kw('trample')) toPlayer += n;
      } else
        alive.forEach((b, k) => {
          if (n <= 0) return;
          const lethal = A.kw('deathtouch') ? 1 : Math.max(1, b.left);
          const give = k === alive.length - 1 && !A.kw('trample') ? n : Math.min(n, lethal);
          hits.push([A, b, give]);
          n -= give;
        });
      if (alive.length && n > 0 && A.kw('trample')) toPlayer += n;
    }
    for (const b of Bs) if (!b.dead && who(b)) hits.push([b, A, b.pw]);
    for (const [f, t, n] of hits) hit(f, t, n);
    for (const u of [A, ...Bs]) if (!u.dead && !u.kw('indestructible') && (u.left <= 0 || (u.dt && u.taken > 0))) u.dead = true;
  }
  if (A.kw('lifelink') && toPlayer) life += toPlayer;
  const out = (u) => ({ iid: u.c.iid, taken: u.taken, dies: u.dead, left: Math.max(0, u.left), pt: `${u.ch.p}/${u.ch.t}` });
  return { att: { ...out(A), toPlayer: fog ? 0 : toPlayer }, blk: Bs.map(out), life, fog };
}
