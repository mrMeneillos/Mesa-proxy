import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCost, planPayment, manaSources, manaOptions, emptyPool, costText, commanderIdentity } from '../js/mana.js';
import { activatedAbilities } from '../js/effects.js';
import { createGame, apply, phaseIndex, manaBack } from '../js/engine.js';

const C = (id, name, type_line, oracle_text, mana_cost = '', extra = {}) => ({ id, name, type_line, oracle_text, mana_cost, kw: [], ...extra });
const D = {
  mtn: C('mtn', 'Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)'),
  frst: C('frst', 'Forest', 'Basic Land — Forest', '({T}: Add {G}.)'),
  taiga: C('taiga', 'Taiga', 'Land — Mountain Forest', '({T}: Add {R} or {G}.)'),
  ring: C('ring', 'Sol Ring', 'Artifact', '{T}: Add {C}{C}.', '{1}'),
  pain: C('pain', 'Karplusan Forest', 'Land', '{T}: Add {C}.\n{T}: Add {R} or {G}. Karplusan Forest deals 1 damage to you.'),
  elves: C('elves', 'Llanowar Elves', 'Creature — Elf Druid', '{T}: Add {G}.', '{G}', { power: '1', toughness: '1' }),
  bolt: C('bolt', 'Lightning Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.', '{R}'),
  ogre: C('ogre', 'Hill Giant', 'Creature — Giant', '', '{3}{R}', { power: '3', toughness: '3' }),
  ritual: C('ritual', 'Dark Ritual', 'Instant', 'Add {B}{B}{B}.', '{B}'),
  stone: C('stone', 'Mind Stone', 'Artifact', '{T}: Add {C}.\n{1}, {T}, Sacrifice this artifact: Draw a card.', '{2}'),
  fire: C('fire', 'Fireball', 'Sorcery', 'Fireball deals X damage to any target.', '{X}{R}'),
  city: C('city', 'City of Brass', 'Land', 'Whenever City of Brass becomes tapped, it deals 1 damage to you.\n{T}: Add one mana of any color.'),
  path: C('path', 'Path of Ancestry', 'Land', "Path of Ancestry enters tapped.\n{T}: Add one mana of any color in your commander's color identity. When that mana is spent to cast a creature spell that shares a creature type with your commander, scry 1."),
  orchard: C('orchard', 'Exotic Orchard', 'Land', '{T}: Add one mana of any color that a land an opponent controls could produce.'),
  talis: C('talis', 'Talisman of Impulse', 'Artifact', '{T}: Add {C}.\n{T}: Add {R} or {G}. Talisman of Impulse deals 1 damage to you.', '{2}'),
  tower: C('tower', 'Command Tower', 'Land', "{T}: Add one mana of any color in your commander's color identity."),
  krenko: C('krenko', 'Krenko, Mob Boss', 'Legendary Creature — Goblin Warrior', '', '{2}{R}{R}', { power: '3', toughness: '3', ci: ['R'] }),
  gruul: C('gruul', 'Gruul Commander', 'Legendary Creature — Ogre', '', '{R}{G}', { power: '3', toughness: '3', ci: ['R', 'G'] }),
  bears: C('bears', 'Grizzly Bears', 'Creature — Bear', '', '{1}{G}', { power: '2', toughness: '2' }),
  gg: C('gg', 'Leatherback Baloth', 'Creature — Beast', '', '{G}{G}{G}', { power: '4', toughness: '5' }),
};
const get = (id) => D[id];

test('costes: genérico, colores, híbrido, pirexiano, X e impuesto', () => {
  const c = parseCost('{2}{R}{R}');
  assert.deepEqual([c.generic, c.need.R, c.total], [2, 2, 4]);
  assert.equal(parseCost('{X}{R}', 3).generic, 3);
  assert.equal(parseCost('{2}{G}', 0, 4).generic, 6);
  assert.deepEqual(parseCost('{R/G}{G/P}{2/W}').hyb, [['R', 'G']]);
  assert.equal(costText(parseCost('{1}{R}')), '{1}{R}');
  assert.deepEqual(manaOptions('{R}, {G}, or {W}'), [['R'], ['G'], ['W']]);
  assert.deepEqual(manaOptions('{C}{C}'), [['C', 'C']]);
});

test('fuentes: tierras básicas, dobles, mareo y tierras que hacen daño', () => {
  assert.equal(activatedAbilities(D.mtn)[0].fx[0].mana, '{R}');
  const field = [
    { iid: 'a', def: 'mtn', z: 'battlefield', ctrl: 'p' },
    { iid: 'b', def: 'taiga', z: 'battlefield', ctrl: 'p' },
    { iid: 'c', def: 'elves', z: 'battlefield', ctrl: 'p', sick: true },
    { iid: 'd', def: 'pain', z: 'battlefield', ctrl: 'p' },
    { iid: 'e', def: 'mtn', z: 'battlefield', ctrl: 'p', tapped: true },
    { iid: 'f', def: 'mtn', z: 'battlefield', ctrl: 'q' },
  ];
  const s = manaSources(field, get, 'p');
  assert.deepEqual(s.map((x) => x.iid), ['a', 'b', 'd']);
  // La tierra de dolor cuenta para los dos colores; esas opciones llevan el daño apuntado
  assert.deepEqual(s.find((x) => x.iid === 'd').opts.map((o) => [o.bundle, o.pain || 0]), [[['C'], 0], [['R'], 1], [['G'], 1]]);
  assert.ok(planPayment(emptyPool(), s, parseCost('{R}{G}{1}')).ok);
  const gg = planPayment(emptyPool(), s, parseCost('{G}{G}'));
  assert.ok(gg.ok);
  assert.equal(gg.taps.reduce((n, t) => n + (t.pain || 0), 0), 1);
  // Para lo genérico usa su {C}, sin daño; y para un solo {R}, la Montaña antes que la tierra de dolor
  assert.equal(planPayment(emptyPool(), s, parseCost('{3}')).taps.reduce((n, t) => n + (t.pain || 0), 0), 0);
  assert.equal(planPayment(emptyPool(), s, parseCost('{R}')).taps.reduce((n, t) => n + (t.pain || 0), 0), 0);
  assert.ok(!planPayment(emptyPool(), s, parseCost('{G}{G}{G}')).ok);
  assert.equal(costText(planPayment(emptyPool(), s, parseCost('{5}')).missing), '{2}');
});

let seed = 3;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ctx = { getDef: get, addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);
function setup() {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const st = createGame({ settings: { life: 20 }, seats: [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }], getDef: get, rng });
  for (const p of ['a', 'b']) ok(apply(st, p, { type: 'keep', bottom: [] }, ctx));
  return toMain(st);
}
// La partida empieza en la fase principal 1 de Ana: así se puede lanzar de todo (el momento se prueba en rules.test.js)
function toMain(st, pid = 'a') {
  st.turn.active = pid;
  st.turn.prio = pid;
  st.turn.phase = phaseIndex('main1');
  return st;
}
function give(st, pid, def, zone, extra = {}) {
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: zone, zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '', ...extra };
  st.zones[pid][zone].push(iid);
  return iid;
}

test('motor: sin maná no se lanza; con tierras se gira solo lo necesario', () => {
  const st = setup();
  const bolt = give(st, 'a', 'bolt', 'hand');
  const r = apply(st, 'a', { type: 'cast', iid: bolt, targets: [{ p: 'b' }] }, ctx);
  assert.equal(r.ok, false);
  assert.match(r.err, /te falta \{R\}/);
  const m1 = give(st, 'a', 'mtn', 'battlefield');
  const m2 = give(st, 'a', 'mtn', 'battlefield');
  ok(apply(st, 'a', { type: 'cast', iid: bolt, targets: [{ p: 'b' }] }, ctx));
  assert.equal([m1, m2].filter((i) => st.cards[i].tapped).length, 1);
  assert.match(st.log.at(-1).m + st.log.at(-2).m, /girando Mountain/);
});

test('motor: Sol Ring deja maná en la reserva y la reserva se vacía al cambiar de fase', () => {
  const st = setup();
  const P = st.players[0];
  const ring = give(st, 'a', 'ring', 'battlefield');
  ok(apply(st, 'a', { type: 'activate', iid: ring, idx: 0 }, ctx));
  assert.equal(P.pool.C, 2);
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'ring', 'hand') }, ctx)); // cuesta {1}: sobra {C}
  assert.equal(P.pool.C, 1);
  const act = st.turn.active;
  for (let k = 0; k < 4 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
  ok(apply(st, act, { type: 'next' }, ctx));
  assert.equal(P.pool.C, 0);
});

test('motor: elegir color, ritual, X, habilidad con coste y lanzar sin pagar', () => {
  const st = setup();
  const P = st.players[0];
  const taiga = give(st, 'a', 'taiga', 'battlefield');
  ok(apply(st, 'a', { type: 'activate', iid: taiga, idx: 0, opt: 1 }, ctx));
  assert.equal(P.pool.G, 1);
  P.pool.B = 1;
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'ritual', 'hand') }, ctx));
  for (let k = 0; k < 4 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
  assert.equal(P.pool.B, 3);
  // Bola de fuego con X = 2: {2}{R} → una montaña y dos de la reserva
  give(st, 'a', 'mtn', 'battlefield');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'fire', 'hand'), x: 2, targets: [{ p: 'b' }] }, ctx));
  for (let k = 0; k < 4 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
  assert.equal(st.players[1].life, 18);
  // Piedra mental: {1},{T}, sacrificar → no puede pagarse a sí misma
  P.pool = emptyPool();
  const stone = give(st, 'a', 'stone', 'battlefield');
  assert.equal(apply(st, 'a', { type: 'activate', iid: stone, idx: 1 }, ctx).ok, false);
  ok(apply(st, 'a', { type: 'activate', iid: stone, idx: 1, free: true }, ctx));
  assert.ok(st.log.some((e) => e.k === 'warn' && /sin pagar/.test(e.m)));
  for (let k = 0; k < 4 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
  // Lanzar igualmente: se avisa a todos
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'ogre', 'hand'), free: true }, ctx));
  assert.ok(st.log.some((e) => e.k === 'warn' && /Hill Giant sin pagar/.test(e.m)));
});

test('fuentes con algo más: Path of Ancestry, Exotic Orchard y talismanes también cuentan', () => {
  const field = ['path', 'orchard', 'talis'].map((def, k) => ({ iid: 'x' + k, def, z: 'battlefield', ctrl: 'p' }));
  const s = manaSources(field, get, 'p');
  assert.deepEqual(s.map((x) => x.iid), ['x0', 'x1', 'x2']);
  assert.ok(planPayment(emptyPool(), s, parseCost('{G}{G}{G}')).ok);
  // Path y Orchard no duelen; el talismán solo si hace falta su maná de color
  assert.equal(planPayment(emptyPool(), s, parseCost('{G}{G}')).taps.reduce((n, t) => n + (t.pain || 0), 0), 0);
  assert.equal(planPayment(emptyPool(), s, parseCost('{G}{G}{G}')).taps.reduce((n, t) => n + (t.pain || 0), 0), 1);
});

test('motor: pagar con tierra de dolor o talismán resta la vida; con su {C}, no', () => {
  const st = setup();
  const A = st.players[0];
  give(st, 'a', 'frst', 'battlefield');
  give(st, 'a', 'pain', 'battlefield');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bears', 'hand') }, ctx)); // {1}{G}: Forest + {C}
  assert.equal(A.life, 20);
  for (const i of st.zones.a.battlefield) st.cards[i].tapped = false;
  ok(apply(st, 'b', { type: 'pass' }, ctx));
  toMain(st);
  const gg = give(st, 'a', 'gg', 'hand');
  give(st, 'a', 'frst', 'battlefield');
  ok(apply(st, 'a', { type: 'cast', iid: gg }, ctx)); // {G}{G}{G}: dos bosques y el {G} de la tierra de dolor
  assert.equal(A.life, 19);
  assert.ok(st.log.some((e) => /Karplusan Forest.*1/.test(e.m)), st.log.map((e) => e.m).join('\n'));
});

test('motor: City of Brass hace 1 de daño al girarse (al pagar o a mano), no al entrar girada', () => {
  const st = setup();
  const A = st.players[0];
  const city = give(st, 'a', 'city', 'battlefield');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  assert.ok(st.cards[city].tapped);
  // Su disparo va a la pila encima del Rayo y se resuelve antes
  assert.equal(st.stack.length, 2);
  assert.match(st.stack.at(-1).srcName, /City of Brass/);
  for (let k = 0; k < 6 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
  assert.equal(A.life, 19);
  assert.equal(st.players[1].life, 17);
  // Girarla a mano para sacar maná también duele
  st.cards[city].tapped = false;
  toMain(st);
  ok(apply(st, 'a', { type: 'activate', iid: city, idx: 0, opt: 3 }, ctx));
  for (let k = 0; k < 6 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
  assert.equal(A.life, 18);
});

test('maná de la identidad de tu comandante: solo sus colores (sin comandante, todos)', () => {
  const t = "one mana of any color in your commander's color identity";
  assert.deepEqual(manaOptions(t), [['W'], ['U'], ['B'], ['R'], ['G']]);
  assert.deepEqual(manaOptions(t, ['R', 'G']), [['R'], ['G']]);
  assert.deepEqual(manaOptions('one mana of any color', ['R']), [['W'], ['U'], ['B'], ['R'], ['G']]); // City of Brass: cualquiera
  const S = { cards: { k: { iid: 'k', def: 'gruul', owner: 'p', cmd: true, z: 'command' }, x: { iid: 'x', def: 'krenko', owner: 'q', cmd: true } } };
  assert.deepEqual(commanderIdentity(S, 'p', get), ['R', 'G']);
  assert.equal(commanderIdentity(S, 'z', get), null);
  const src = manaSources([{ iid: 't', def: 'tower', z: 'battlefield', ctrl: 'p' }], get, 'p', null, ['R', 'G']);
  assert.deepEqual(src[0].opts.map((o) => o.bundle), [['R'], ['G']]);
});

test('motor: Command Tower da a elegir los colores del comandante; Path of Ancestry da maná y recuerda su adivinar', () => {
  const st = setup();
  const A = st.players[0];
  give(st, 'a', 'gruul', 'command', { cmd: true });
  const tower = give(st, 'a', 'tower', 'battlefield');
  ok(apply(st, 'a', { type: 'activate', iid: tower, idx: 0, opt: 1 }, ctx)); // [R, G] -> G
  assert.equal(A.pool.G, 1);
  assert.equal(A.pool.W, 0);
  const path = give(st, 'a', 'path', 'battlefield');
  ok(apply(st, 'a', { type: 'activate', iid: path, idx: 0, opt: 0 }, ctx)); // R
  assert.equal(A.pool.R, 1);
  assert.ok(!st.pendingFx, 'no adivina al momento');
  assert.ok(st.log.some((e) => /Path of Ancestry: si ese maná se gasta/.test(e.m)));
});

test('motor: recuperar el maná de una tierra girada (unmana) solo si sigue en la reserva', () => {
  const st = setup();
  const P = st.players[0];
  const taiga = give(st, 'a', 'taiga', 'battlefield');
  ok(apply(st, 'a', { type: 'activate', iid: taiga, idx: 0, opt: 1 }, ctx));
  assert.equal(P.pool.G, 1);
  assert.deepEqual(manaBack(st, st.cards[taiga]), ['G']);
  ok(apply(st, 'a', { type: 'unmana', iid: taiga }, ctx));
  assert.equal(P.pool.G, 0);
  assert.equal(st.cards[taiga].tapped, false);
  assert.match(st.log.at(-1).m, /quita \{G\} de su reserva/);
  // Si el maná ya se ha gastado, no se puede recuperar
  ok(apply(st, 'a', { type: 'activate', iid: taiga, idx: 0, opt: 0 }, ctx));
  P.pool.R = 0;
  assert.equal(manaBack(st, st.cards[taiga]), null);
  assert.equal(apply(st, 'a', { type: 'unmana', iid: taiga }, ctx).ok, false);
  assert.equal(st.cards[taiga].tapped, true);
});
