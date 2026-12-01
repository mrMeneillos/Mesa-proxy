// Maná: la reserva de cada jugador, las fuentes de maná (tierras y permanentes que dicen «Add…»)
// y cómo pagar un coste: primero con la reserva y después girando fuentes, como hace MTG Arena.
// Lo usan el motor (para pagar de verdad) y la interfaz (para saber si una carta se puede pagar).

import { activatedAbilities } from './effects.js';
import { face, isCreature, hasKw, creatureNow } from './cardinfo.js';

export const MANA = ['W', 'U', 'B', 'R', 'G', 'C'];
const COLORS = ['W', 'U', 'B', 'R', 'G'];
export const emptyPool = () => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
export const poolSize = (p) => MANA.reduce((n, c) => n + (p?.[c] || 0), 0);

// Coste de maná de una cara («{2}{R}{R}»)
export const manaCostOf = (d, i = 0) => face(d, i)?.mana_cost || d?.mana_cost || '';

// «{2}{R}{R}» → { generic: 2, need: {R: 2...}, hyb: [], phy: [], twob: [], xs: 0, total }
// x: valor de X; extra: maná genérico añadido (impuesto de comandante, «cuesta {1} más»);
// reduce: genérico que se descuenta (afinidad, «cuesta {1} menos», excavar). Nunca baja del color.
export function parseCost(str, x = 0, extra = 0, reduce = 0) {
  const cost = { generic: extra, need: emptyPool(), hyb: [], phy: [], twob: [], xs: 0, total: 0 };
  for (const m of String(str || '').match(/\{[^}]+\}/g) || []) {
    const s = m.slice(1, -1).toUpperCase();
    let r;
    if (/^\d+$/.test(s)) cost.generic += parseInt(s, 10);
    else if (s === 'X') {
      cost.xs++;
      cost.generic += x;
    } else if (MANA.includes(s)) cost.need[s]++;
    else if (s === 'S') cost.generic++; // nieve: se trata como genérico
    else if ((r = s.match(/^([WUBRG])\/P$/))) cost.phy.push(r[1]);
    else if ((r = s.match(/^2\/([WUBRG])$/))) cost.twob.push(r[1]);
    else if ((r = s.match(/^([WUBRGC])\/([WUBRG])$/))) cost.hyb.push([r[1], r[2]]);
  }
  cost.generic = Math.max(0, cost.generic - Math.max(0, reduce || 0));
  return withTotal(cost);
}

const withTotal = (cost) => {
  cost.total = cost.generic + poolSize(cost.need) + cost.hyb.length + cost.phy.length + cost.twob.length;
  return cost;
};

// Convocar: cada criatura que se gira paga un maná de su color o {1}. creatures: [{iid, colors}]
// Primero se usan para el color que haga falta y después para el genérico. Devuelve el coste que queda.
export function convokeApply(cost, creatures) {
  const c = { ...cost, need: { ...cost.need }, hyb: [...cost.hyb], phy: [...cost.phy], twob: [...cost.twob] };
  const used = [];
  const left = [];
  for (const cr of creatures) {
    const col = cr.colors || [];
    const k = col.find((x) => c.need[x] > 0);
    let i;
    if (k) c.need[k]--;
    else if ((i = c.hyb.findIndex((h) => h.some((x) => col.includes(x)))) >= 0) c.hyb.splice(i, 1);
    else if ((i = c.phy.findIndex((x) => col.includes(x))) >= 0) c.phy.splice(i, 1);
    else if ((i = c.twob.findIndex((x) => col.includes(x))) >= 0) c.twob.splice(i, 1);
    else {
      left.push(cr);
      continue;
    }
    used.push(cr.iid);
  }
  for (const cr of left) {
    if (c.generic <= 0) break;
    c.generic--;
    used.push(cr.iid);
  }
  return { cost: withTotal(c), used };
}

// Texto de un coste para mostrarlo: { generic: 1, need: {R: 1} } → «{1}{R}»
export function costText(c) {
  let s = c.generic ? `{${c.generic}}` : '';
  for (const k of MANA) s += `{${k}}`.repeat(c.need[k] || 0);
  for (const [a, b] of c.hyb) s += `{${a}/${b}}`;
  for (const k of c.phy) s += `{${k}/P}`;
  for (const k of c.twob) s += `{2/${k}}`;
  return s;
}

// Qué puede producir una habilidad de maná: «{C}{C}» → [['C','C']]; «{R} or {G}» → [['R'],['G']]
// ident: colores de la identidad de tu comandante (Command Tower, Arcane Signet, Path of Ancestry...).
// Si no hay comandante (partida normal), se ofrecen todos los colores.
export function manaOptions(text, ident = null) {
  const t = String(text || '').trim();
  const low = t.toLowerCase();
  if (/commander'?s? colou?r identity/.test(low) && ident?.length) return COLORS.filter((c) => ident.includes(c)).map((c) => [c]);
  if (/one mana of any (color|type)/.test(low)) return (low.includes('type') ? MANA : COLORS).map((c) => [c]);
  const any = low.match(/^(two|three) mana of any one color/);
  if (any) return COLORS.map((c) => Array(any[1] === 'two' ? 2 : 3).fill(c));
  const syms = (t.match(/\{([WUBRGC])\}/gi) || []).map((s) => s[1].toUpperCase());
  if (!syms.length) return [];
  if (/\bor\b/i.test(t) || /\},\s*\{/.test(t)) return [...new Set(syms)].map((c) => [c]); // elegir uno
  return [syms];
}

// Fuentes de maná sin usar de un jugador: permanentes que controla, sin girar, con una habilidad
// de maná cuyo único coste es {T}. Las que hacen algo más (p. ej. te hacen daño) no se usan solas.
// cards: lista de cartas del campo; skip: carta (o lista de cartas) que no cuenta: la que paga girándose a sí misma, las que convocan
// Lo que una habilidad de maná hace además y se aplica al pagar con ella: daño o pérdida de vida para ti
export const manaPain = (e) => (e.t === 'damage' || e.t === 'lose' || e.t === 'loseLife') && e.who === 'you';

// Identidad de color de los comandantes de un jugador (unión si son dos), o null si no tiene
export function commanderIdentity(S, pid, getDef) {
  const set = new Set();
  let any = false;
  for (const c of Object.values(S?.cards || {})) {
    if (!c?.cmd || c.owner !== pid || !c.def) continue;
    any = true;
    for (const x of getDef(c.def)?.ci || getDef(c.def)?.color_identity || []) set.add(x);
  }
  return any ? COLORS.filter((x) => set.has(x)) : null;
}

export function manaSources(cards, getDef, pid, skip = null, ident = null) {
  const out = [];
  const no = new Set([].concat(skip || []));
  for (const c of cards) {
    if (!c || c.z !== 'battlefield' || c.ctrl !== pid || c.tapped || c.down || no.has(c.iid)) continue;
    const d = getDef(c.def);
    if (!d) continue;
    if (creatureNow(d, c) && c.sick && !hasKw(d, 'Haste')) continue; // mareo de invocación
    const opts = [];
    activatedAbilities(d, c.face).forEach((ab, idx) => {
      const k = ab.cost;
      if (!ab.mana || !k.tap || k.mana || k.untap || k.sacSelf || k.life || k.ctr || k.other.length || k.loyalty != null) return;
      // Con algo más (tierras de dolor, talismanes, Path of Ancestry...): cuentan igual; si te hacen daño, se apunta
      const pain = ab.side ? ab.fx.filter(manaPain).reduce((n, e) => n + (e.n || 0), 0) : 0;
      for (const bundle of manaOptions(ab.fx.find((e) => e.t === 'mana').mana, ident)) opts.push({ idx, bundle, ...(pain ? { pain } : {}) });
    });
    if (opts.length) out.push({ iid: c.iid, name: d.name, opts });
  }
  return out;
}

// Paga lo que se pueda con la reserva. Devuelve la reserva que queda y lo que falta por pagar.
export function allocate(pool, cost) {
  const p = { ...emptyPool(), ...pool };
  const left = { generic: cost.generic, need: emptyPool(), hyb: [], phy: [], twob: [] };
  for (const c of MANA) {
    const use = Math.min(p[c], cost.need[c]);
    p[c] -= use;
    left.need[c] = cost.need[c] - use;
  }
  for (const c of cost.phy) {
    if (p[c] > 0) p[c]--;
    else left.phy.push(c);
  }
  for (const [a, b] of cost.hyb) {
    const pick = p[a] >= p[b] ? a : b;
    if (p[pick] > 0) p[pick]--;
    else left.hyb.push([a, b]);
  }
  for (const c of cost.twob) {
    if (p[c] > 0) p[c]--;
    else left.generic += 2;
  }
  // Genérico: primero incoloro, luego los colores que más sobran
  for (const c of ['C', ...COLORS.slice().sort((x, y) => p[y] - p[x])]) {
    const use = Math.min(p[c], left.generic);
    p[c] -= use;
    left.generic -= use;
  }
  const done = !left.generic && !poolSize(left.need) && !left.hyb.length && !left.phy.length;
  return { pool: p, left, done };
}

const MAX_STEPS = 20000;

// Plan para pagar un coste: qué fuentes girar y con qué maná. { ok, taps, life, missing }
// La parte de color se busca probando combinaciones (empezando por los colores con menos fuentes);
// el genérico se cubre después con lo que sobre.
// opts.maxLife: vidas que tiene el jugador (el pirexiano solo se paga con vidas si le llegan); sin él, sin límite.
export function planPayment(pool, sources, cost, { maxLife = Infinity } = {}) {
  const first = allocate(pool, cost);
  if (first.done) return { ok: true, taps: [], life: 0 };
  const L = first.left;
  const canMake = (src, c) => src.opts.some((o) => o.bundle.includes(c));
  const scarcity = (c) => sources.filter((s) => canMake(s, c)).length;
  // Unidades de color que hay que conseguir, de la más difícil a la más fácil
  const units = [];
  for (const c of MANA) for (let k = 0; k < L.need[c]; k++) units.push({ any: [c] });
  units.sort((a, b) => scarcity(a.any[0]) - scarcity(b.any[0]));
  for (const h of L.hyb) units.push({ any: h });
  for (const c of L.phy) units.push({ any: [c], phy: true });
  // Las fuentes menos versátiles primero (así las tierras dobles quedan para cuando hacen falta)
  const flex = (s) => new Set(s.opts.flatMap((o) => o.bundle)).size + (s.opts.some((o) => o.pain) ? 10 : 0); // las que duelen, las últimas
  const srcs = [...sources].sort((a, b) => flex(a) - flex(b));
  let steps = 0;
  let best = null;

  const genericFrom = (used, floating) => {
    let need = L.generic;
    const taps = [];
    const fl = { ...floating };
    for (const c of Object.keys(fl)) {
      const use = Math.min(fl[c], need);
      fl[c] -= use;
      need -= use;
    }
    // Para el genérico, primero las fuentes incoloras y las menos versátiles
    const rest = srcs.filter((s) => !used.has(s.iid)).sort((a, b) => (a.opts.every((o) => o.bundle.every((m) => m === 'C')) ? -1 : 0) - (b.opts.every((o) => o.bundle.every((m) => m === 'C')) ? -1 : 0) || flex(a) - flex(b));
    for (const s of rest) {
      if (need <= 0) break;
      const o = s.opts.reduce((x, y) => (y.bundle.length > x.bundle.length || (y.bundle.length === x.bundle.length && (x.pain || 0) > (y.pain || 0)) ? y : x));
      taps.push({ iid: s.iid, idx: o.idx, bundle: o.bundle, ...(o.pain ? { pain: o.pain } : {}) });
      need -= o.bundle.length;
    }
    return need <= 0 ? taps : null;
  };

  function dfs(k, used, floating, taps, life) {
    if (++steps > MAX_STEPS || best) return;
    if (k === units.length) {
      const g = genericFrom(used, floating);
      if (g) best = { ok: true, taps: [...taps, ...g], life };
      return;
    }
    const u = units[k];
    // 1) maná que sobró de una fuente ya girada (p. ej. el segundo {C} de Sol Ring)
    for (const c of u.any)
      if (floating[c] > 0) {
        floating[c]--;
        dfs(k + 1, used, floating, taps, life);
        floating[c]++;
        if (best) return;
      }
    // 2) girar otra fuente que dé ese color
    for (const s of srcs) {
      if (used.has(s.iid)) continue;
      for (const o of [...s.opts].sort((x, y) => (x.pain || 0) - (y.pain || 0))) {
        const c = u.any.find((m) => o.bundle.includes(m));
        if (!c) continue;
        used.add(s.iid);
        const fl = { ...floating };
        for (const m of o.bundle) fl[m] = (fl[m] || 0) + 1;
        fl[c]--;
        dfs(k + 1, used, fl, [...taps, { iid: s.iid, idx: o.idx, bundle: o.bundle, ...(o.pain ? { pain: o.pain } : {}) }], life);
        used.delete(s.iid);
        if (best) return;
      }
    }
    // 3) pirexiano: 2 vidas en vez de maná
    if (u.phy && life + 2 <= maxLife) dfs(k + 1, used, floating, taps, life + 2);
  }
  dfs(0, new Set(), {}, [], 0);
  if (best) return best;
  return { ok: false, taps: [], life: 0, missing: missingOf(L, sources) };
}

// Lo que falta, para avisar: colores que no se pueden conseguir y cuánto maná falta en total
function missingOf(L, sources) {
  const miss = { generic: 0, need: emptyPool(), hyb: [], phy: [], twob: [] };
  const can = (c) => sources.filter((s) => s.opts.some((o) => o.bundle.includes(c))).length;
  let usedColored = 0;
  for (const c of MANA) {
    const lack = Math.max(0, L.need[c] - can(c));
    miss.need[c] = lack;
    usedColored += L.need[c] - lack;
  }
  for (const h of L.hyb) if (!h.some((c) => can(c))) miss.hyb.push(h);
  const units = sources.reduce((n, s) => n + Math.max(...s.opts.map((o) => o.bundle.length)), 0);
  const needAll = L.generic + poolSize(L.need) + L.hyb.length;
  const colorMiss = poolSize(miss.need) + miss.hyb.length;
  miss.generic = Math.max(0, needAll - units - colorMiss);
  if (!colorMiss && !miss.generic) miss.generic = 1; // no cuadra la combinación de colores
  return miss;
}

// Cuánto maná más podría generar un jugador girando sus fuentes
export const potential = (sources) => sources.reduce((n, s) => n + Math.max(...s.opts.map((o) => o.bundle.length)), 0);

// ---------- estimación para la mano (elevar la carta e iluminar sus fuentes) ----------
// Caras que se pueden lanzar desde la mano: las dos en las cartas modales de doble cara, las partidas y las
// aventuras; en las que se transforman (y las demás), solo la de delante.
const BOTH_FACES = new Set(['modal_dfc', 'split', 'adventure']);
export function castFaces(d) {
  if (!d?.faces || d.faces.length < 2 || !BOTH_FACES.has(d.layout)) return [0];
  return d.faces.map((_, i) => i);
}

// ¿Se puede pagar esta carta con lo que hay ahora? Es una estimación: X vale 0 y no cuenta reducciones ni costes
// adicionales. pool: maná flotante; sources: fuentes sin girar (manaSources); life: vidas (para el pirexiano).
// Devuelve { ok, face, cost, taps: [{ iid, bundle }], life } con una combinación válida: primero el maná flotante,
// luego las fuentes de un solo color y, si hace falta, las que dan varios colores.
// {2/W}: se prueba a pagar el color o dos genéricos (lo que salga).
export function payEstimate(d, { pool = {}, sources = [], life = Infinity, extra = 0 } = {}) {
  let first = null;
  for (const face of castFaces(d)) {
    const base = parseCost(manaCostOf(d, face), 0, extra);
    for (const cost of twobChoices(base)) {
      const plan = planPayment(pool, sources, cost, { maxLife: life });
      if (plan.ok) return { ok: true, face, cost: base, taps: plan.taps, life: plan.life };
      first ||= { ok: false, face, cost: base, taps: [], life: 0, missing: plan.missing };
    }
  }
  return first;
}

// Las formas de pagar los {2/C}: cada uno, con su color o con dos genéricos (como mucho 8 combinaciones)
function twobChoices(cost) {
  const n = Math.min(cost.twob.length, 3);
  if (!n) return [cost];
  const out = [];
  for (let m = 0; m < 1 << n; m++) {
    const c = { ...cost, need: { ...cost.need }, hyb: [...cost.hyb], phy: [...cost.phy], twob: [] };
    cost.twob.forEach((col, i) => {
      if (i < n && m & (1 << i)) c.generic += 2;
      else c.need[col]++;
    });
    out.push(withTotal(c));
  }
  return out;
}
