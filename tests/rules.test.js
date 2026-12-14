import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex, viewFor } from '../js/engine.js';
import { charsOf, ptNow, canTarget, blockIssue, spellCost, maxHand, combatPreview } from '../js/rules.js';

const C = (id, name, type_line, oracle_text, extra = {}) => ({ id, name, type_line, oracle_text, kw: [], mana_cost: '', colors: [], ...extra });
const cr = (id, name, p, t, text = '', extra = {}) => C(id, name, extra.type || 'Creature — Bear', text, { power: String(p), toughness: String(t), ...extra });
const D = {
  mtn: C('mtn', 'Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)'),
  forest: C('forest', 'Forest', 'Basic Land — Forest', '({T}: Add {G}.)'),
  island: C('island', 'Island', 'Basic Land — Island', '({T}: Add {U}.)'),
  bear: cr('bear', 'Grizzly Bears', 2, 2, '', { colors: ['G'] }),
  ogre: cr('ogre', 'Gray Ogre', 2, 2, '', { colors: ['R'] }),
  troll: cr('troll', 'Hexproof Troll', 2, 2, 'Hexproof', { kw: ['Hexproof'], colors: ['G'] }),
  veil: cr('veil', 'Shroud Spirit', 1, 1, 'Shroud', { kw: ['Shroud'], colors: ['U'] }),
  knight: cr('knight', 'Red-Ward Knight', 2, 2, 'Protection from red', { kw: ['Protection'], colors: ['W'] }),
  pknight: cr('pknight', 'Green-Ward Knight', 2, 2, 'Protection from green', { kw: ['Protection'], colors: ['W'] }),
  warded: cr('warded', 'Warded Sphinx', 3, 3, 'Ward {2}', { kw: ['Ward'], colors: ['U'] }),
  goblin: cr('goblin', 'Menace Goblin', 2, 2, 'Menace', { kw: ['Menace'], colors: ['R'] }),
  bird: cr('bird', 'Bird', 1, 1, 'Flying', { kw: ['Flying'], colors: ['U'] }),
  spider: cr('spider', 'Giant Spider', 2, 4, 'Reach', { kw: ['Reach'], colors: ['G'] }),
  krenko: cr('krenko', 'Krenko, Mob Boss', 3, 3, '', { type: 'Legendary Creature — Goblin Warrior', colors: ['R'] }),
  krenkoEs: cr('krenkoEs', 'Krenko, Mob Boss', 3, 3, '', { type: 'Legendary Creature — Goblin Warrior', colors: ['R'], lang: 'es', printed: 'Krenko, jefe de la turba' }),
  gk: cr('gk', 'Goblin King', 2, 2, 'Other Goblins you control get +1/+1 and have mountainwalk.', { type: 'Creature — Goblin', colors: ['R'] }),
  gob: cr('gob', 'Goblin Piker', 2, 1, '', { type: 'Creature — Goblin', colors: ['R'] }),
  anthem: C('anthem', 'Glorious Anthem', 'Enchantment', 'Creatures you control get +1/+1.', { colors: ['W'] }),
  split: C('split', 'Bonesplitter', 'Artifact — Equipment', 'Equipped creature gets +2/+0 and has trample.\nEquip {1}', { kw: ['Equip'] }),
  rancor: C('rancor', 'Rancor', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+0 and has trample.', { kw: ['Enchant'], mana_cost: '{G}', colors: ['G'] }),
  pacifism: C('pacifism', 'Pacifism', 'Enchantment — Aura', "Enchant creature\nEnchanted creature can't attack or block.", { mana_cost: '{1}{W}', colors: ['W'] }),
  bolt: C('bolt', 'Lightning Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.', { mana_cost: '{R}', colors: ['R'] }),
  murder: C('murder', 'Murder', 'Instant', 'Destroy target creature.', { mana_cost: '{1}{B}{B}', colors: ['B'] }),
  defense: C('defense', 'Blossoming Defense', 'Instant', 'Target creature you control gets +2/+2 and gains hexproof until end of turn.', { mana_cost: '{G}', colors: ['G'] }),
  fog: C('fog', 'Fog', 'Instant', 'Prevent all combat damage that would be dealt this turn.', { mana_cost: '{G}', colors: ['G'] }),
  furnace: C('furnace', 'Furnace of Rath', 'Enchantment', 'If a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.', { colors: ['R'] }),
  think: C('think', 'Think Twice', 'Instant', 'Draw a card.\nFlashback {2}{U}', { mana_cost: '{1}{U}', kw: ['Flashback'], colors: ['U'] }),
  burst: C('burst', 'Burst Lightning', 'Instant', 'Kicker {4}\nBurst Lightning deals 2 damage to any target. If this spell was kicked, it deals 4 damage instead.', { mana_cost: '{R}', kw: ['Kicker'], colors: ['R'] }),
  drifter: cr('drifter', 'Mulldrifter', 2, 2, 'Flying\nWhen Mulldrifter enters, draw two cards.\nEvoke {2}{U}', { mana_cost: '{4}{U}', kw: ['Flying', 'Evoke'], colors: ['U'] }),
  convoke: C('convoke', 'Raise the Alarm Plus', 'Instant', 'Convoke\nCreate two 1/1 white Soldier creature tokens.', { mana_cost: '{3}{W}', kw: ['Convoke'], colors: ['W'] }),
  cruise: C('cruise', 'Treasure Cruise', 'Sorcery', 'Delve\nDraw three cards.', { mana_cost: '{7}{U}', kw: ['Delve'], colors: ['U'] }),
  frog: cr('frog', 'Frogmite', 2, 2, 'Affinity for artifacts', { type: 'Artifact Creature — Frog', mana_cost: '{4}', kw: ['Affinity'] }),
  rock: C('rock', 'Ornithopter Rock', 'Artifact', ''),
  electro: cr('electro', 'Goblin Electromancer', 2, 2, 'Instant and sorcery spells you cast cost {1} less to cast.', { colors: ['R'] }),
  thalia: cr('thalia', 'Thalia, Guardian of Thraben', 2, 1, 'First strike\nNoncreature spells cost {1} more to cast.', { type: 'Legendary Creature — Human Soldier', kw: ['First strike'], colors: ['W'] }),
  tower: C('tower', 'Reliquary Tower', 'Land', 'You have no maximum hand size.\n{T}: Add {C}.'),
  leyline: C('leyline', 'Leyline of Sanctity', 'Enchantment', 'You have hexproof.', { colors: ['W'] }),
  exploration: C('exploration', 'Exploration', 'Enchantment', 'You may play an additional land on each of your turns.', { colors: ['G'] }),
  explore: C('explore', 'Explore', 'Sorcery', 'You may play an additional land this turn.\nDraw a card.', { mana_cost: '{1}{G}', colors: ['G'] }),
  drain: C('drain', 'Shared Pain', 'Sorcery', 'Each player loses 1 life.'),
  elves: cr('elves', 'Llanowar Elves', 1, 1, '{T}: Add {G}.', { mana_cost: '{G}', colors: ['G'] }),
  infect: cr('infect', 'Plague Stinger', 1, 1, 'Flying\nInfect', { kw: ['Flying', 'Infect'], colors: ['B'] }),
  tapland: C('tapland', 'Thornwood Falls', 'Land', 'This land enters tapped.\nWhen this land enters, you gain 1 life.\n{T}: Add {G} or {U}.'),
  viper: cr('viper', 'Ambush Viper', 2, 1, 'Flash\nDeathtouch', { kw: ['Flash', 'Deathtouch'], mana_cost: '{1}{G}', colors: ['G'] }),
  jace: C('jace', 'Jace Beleren', 'Legendary Planeswalker — Jace', '+2: Each player draws a card.\n−1: Target player draws a card.', { loyalty: '3', colors: ['U'] }),
};
let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const getDef = (id) => D[id];
const ctx = { getDef, addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);
const no = (r, re) => {
  assert.equal(r.ok, false, 'tenía que fallar');
  if (re) assert.match(r.err, re);
  return r;
};

function setup({ mana = false, rules = true, players = 2 } = {}) {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const seats = [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }].slice(0, players);
  seed = 7;
  const st = createGame({ settings: { life: 20, mana, rules }, seats, getDef, rng });
  for (const s of seats) ok(apply(st, s.id, { type: 'keep', bottom: [] }, ctx));
  st.turn.active = 'a';
  st.turn.first = 'a';
  return st;
}
const P = (st, id) => st.players.find((x) => x.id === id);
function give(st, pid, def, zone = 'battlefield', extra = {}) {
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: zone, zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '', ...extra };
  st.zones[pid][zone].push(iid);
  return iid;
}
const passAll = (st) => {
  for (let k = 0; k < 12 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
};
const warned = (st, re) => st.log.some((e) => e.k === 'warn' && re.test(e.m));
// Directamente a la fase principal 1 (sin robar): para lanzar criaturas y conjuros
const toMain = (st) => ((st.turn.phase = phaseIndex('main1')), st);
function toAttack(st) {
  ok(apply(st, 'a', { type: 'phase', to: phaseIndex('attack') }, ctx));
}

// ---------- objetivos protegidos ----------

test('antimaleficio, velo y protección: no se pueden elegir como objetivo', () => {
  const st = setup();
  const troll = give(st, 'b', 'troll');
  const veil = give(st, 'b', 'veil');
  const knight = give(st, 'b', 'knight');
  const mine = give(st, 'a', 'troll');
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'murder', 'hand'), targets: [{ c: troll }] }, ctx), /No puedes elegir a Hexproof Troll: tiene antimaleficio/);
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'murder', 'hand'), targets: [{ c: veil }] }, ctx), /tiene velo/);
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ c: knight }] }, ctx), /protección contra el rojo/);
  // Tu propia criatura con antimaleficio sí; y Murder (negro) sí puede con la de protección contra el rojo
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'defense', 'hand'), targets: [{ c: mine }] }, ctx));
  passAll(st);
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'murder', 'hand'), targets: [{ c: knight }] }, ctx));
  passAll(st);
  assert.equal(st.cards[knight].z, 'graveyard');
  // Forzándolo se deja, avisando a todos (por si la app lee mal la carta)
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'murder', 'hand'), targets: [{ c: troll }], force: true }, ctx));
  assert.ok(warned(st, /elige como objetivo a Hexproof Troll, que tiene antimaleficio/));
  passAll(st);
  assert.equal(st.cards[troll].z, 'graveyard');
});

test('antimaleficio ganado en respuesta: el hechizo no se resuelve', () => {
  const st = setup();
  const bear = give(st, 'b', 'bear');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'murder', 'hand'), targets: [{ c: bear }] }, ctx));
  assert.equal(st.turn.prio, 'b');
  ok(apply(st, 'b', { type: 'cast', iid: give(st, 'b', 'defense', 'hand'), targets: [{ c: bear }] }, ctx));
  passAll(st);
  assert.equal(st.cards[bear].z, 'battlefield');
  assert.ok(st.log.some((e) => /Murder no se resuelve/.test(e.m)));
  assert.equal(ptNow(st, st.cards[bear], getDef).p, '4');
});

test('jugador con antimaleficio (Leyline of Sanctity) y comprobación en rules.js', () => {
  const st = setup();
  give(st, 'b', 'leyline');
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx), /Luis: tiene antimaleficio/);
  assert.equal(canTarget(st, { ctrl: 'b', colors: ['R'], typeLine: 'Instant' }, { p: 'b' }, getDef).ok, true);
});

test('guarda {2}: se paga con el coste; si no llega, no se lanza', () => {
  const st = setup({ mana: true });
  const sph = give(st, 'b', 'warded');
  give(st, 'a', 'mtn');
  const bolt = give(st, 'a', 'bolt', 'hand');
  no(apply(st, 'a', { type: 'cast', iid: bolt, targets: [{ c: sph }] }, ctx), /te falta.*guarda de Warded Sphinx/);
  give(st, 'a', 'mtn');
  give(st, 'a', 'mtn');
  ok(apply(st, 'a', { type: 'cast', iid: bolt, targets: [{ c: sph }] }, ctx));
  assert.equal(st.zones.a.battlefield.filter((i) => st.cards[i].tapped).length, 3);
});

// ---------- prioridad ----------

test('prioridad: sin ella no se lanza ni se activa (salvo maná o forzándolo)', () => {
  const st = setup();
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  assert.equal(st.turn.prio, 'b');
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx), /No tienes la prioridad/);
  no(apply(st, 'a', { type: 'ability', text: 'Algo' }, ctx), /prioridad/);
  ok(apply(st, 'a', { type: 'ability', text: 'Un disparo', trigger: true }, ctx)); // los disparos no la necesitan
  const m = give(st, 'a', 'mtn');
  ok(apply(st, 'a', { type: 'activate', iid: m, idx: 0 }, ctx)); // habilidad de maná: no usa la pila
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }], force: true }, ctx));
  assert.ok(warned(st, /lanza Lightning Bolt sin tener la prioridad/));
});

test('con «Aplicar las reglas» desactivado todo se avisa y se deja hacer', () => {
  const st = setup({ rules: false });
  const troll = give(st, 'b', 'troll');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'murder', 'hand'), targets: [{ c: troll }] }, ctx));
  assert.ok(warned(st, /sin tener la prioridad; elige como objetivo a Hexproof Troll/));
  passAll(st);
  // Quedarse a 0 vidas no es una regla que se avise: se pierde siempre (el anfitrión puede devolverlo a la partida)
  P(st, 'b').life = 0;
  ok(apply(st, 'a', { type: 'chat', text: 'hola' }, ctx));
  assert.equal(P(st, 'b').out, true);
  assert.deepEqual(st.over, { winner: 'a' });
});

// ---------- bloqueos ----------

test('bloqueos: amenaza, protección y volar contra alcance', () => {
  const st = setup();
  const gob = give(st, 'a', 'goblin');
  const bird = give(st, 'a', 'bird');
  const pk = give(st, 'a', 'pknight');
  const b1 = give(st, 'b', 'bear');
  const b2 = give(st, 'b', 'bear');
  const sp = give(st, 'b', 'spider');
  toAttack(st);
  for (const i of [gob, bird, pk]) ok(apply(st, 'a', { type: 'attack', iid: i }, ctx));
  ok(apply(st, 'a', { type: 'next' }, ctx));
  no(apply(st, 'b', { type: 'blocks', assign: { [b1]: gob } }, ctx), /Menace Goblin tiene amenaza/);
  no(apply(st, 'b', { type: 'blocks', assign: { [b1]: pk } }, ctx), /protección contra el verde/);
  assert.match(blockIssue(st, st.cards[bird], st.cards[b1], getDef), /vuela/);
  assert.equal(blockIssue(st, st.cards[bird], st.cards[sp], getDef), null);
  ok(apply(st, 'b', { type: 'blocks', assign: { [b1]: gob, [b2]: gob, [sp]: bird } }, ctx));
  // Dos bloqueadores: el atacante reparte su daño (aquí, el automático)
  ok(apply(st, 'a', { type: 'split', iid: gob, auto: true }, ctx));
  assert.equal(st.cards[gob].z, 'graveyard');
  assert.equal(st.cards[bird].z, 'graveyard');
  assert.equal(P(st, 'b').life, 18); // el caballero no bloqueado
});

test('bloqueo con Pacifismo y criatura girada: no se deja', () => {
  const st = setup();
  const ogre = give(st, 'a', 'ogre');
  const b1 = give(st, 'b', 'bear');
  const b2 = give(st, 'b', 'bear', 'battlefield', { tapped: true });
  give(st, 'b', 'bear');
  give(st, 'a', 'pacifism', 'battlefield', { attach: b1 });
  assert.equal(charsOf(st, st.cards[b1], getDef).noBlock, true);
  toAttack(st);
  ok(apply(st, 'a', { type: 'attack', iid: ogre }, ctx));
  ok(apply(st, 'a', { type: 'next' }, ctx));
  no(apply(st, 'b', { type: 'blocks', assign: { [b1]: ogre } }, ctx), /no puede bloquear/);
  no(apply(st, 'b', { type: 'block', iid: b2, of: ogre }, ctx), /está girada/);
});

// ---------- fin de partida ----------

test('fin de partida: 0 vidas, 10 de veneno, 21 de comandante y robar sin biblioteca', () => {
  let st = setup();
  ok(apply(st, 'a', { type: 'life', to: 'b', d: -20 }, ctx));
  assert.equal(P(st, 'b').out, true);
  assert.equal(st.over.winner, 'a');
  assert.match(P(st, 'b').lost, /0 vidas/);
  // El anfitrión puede devolverlo si fue un error
  ok(apply(st, 'a', { type: 'revive', pid: 'b' }, ctx));
  assert.equal(P(st, 'b').out, false);
  assert.equal(P(st, 'b').life, 1);
  assert.equal(st.over, null);

  st = setup();
  ok(apply(st, 'a', { type: 'stat', to: 'b', k: 'poison', d: 10 }, ctx));
  assert.match(P(st, 'b').lost, /veneno/);

  st = setup();
  const kr = give(st, 'a', 'krenko', 'battlefield', { cmd: true });
  P(st, 'b').life = 40;
  ok(apply(st, 'a', { type: 'cmdDmg', to: 'b', src: kr, d: 21 }, ctx));
  assert.equal(P(st, 'b').life, 19);
  assert.match(P(st, 'b').lost, /comandante/);

  st = setup();
  st.zones.b.library = [];
  ok(apply(st, 'b', { type: 'draw', n: 1, force: true }, ctx));
  assert.match(P(st, 'b').lost, /biblioteca vacía/);
  assert.equal(st.over.winner, 'a');
});

test('veneno por infectar y empate si los dos pierden a la vez', () => {
  let st = setup();
  const inf = give(st, 'a', 'infect');
  P(st, 'b').poison = 9;
  toAttack(st);
  ok(apply(st, 'a', { type: 'attack', iid: inf }, ctx));
  ok(apply(st, 'a', { type: 'next' }, ctx));
  assert.equal(P(st, 'b').life, 20); // infectar no quita vidas
  assert.equal(P(st, 'b').out, true);

  st = toMain(setup());
  P(st, 'a').life = 1;
  P(st, 'b').life = 1;
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'drain', 'hand') }, ctx));
  passAll(st);
  assert.deepEqual(st.over, { winner: null });
  assert.ok(st.log.some((e) => /Empate/.test(e.m)));
});

// ---------- leyendas y limpieza ----------

test('regla de leyendas: su controlador elige con cuál se queda', () => {
  const st = setup();
  const k1 = give(st, 'a', 'krenko');
  const k2 = give(st, 'a', 'krenko');
  give(st, 'b', 'krenko'); // la del rival no cuenta
  ok(apply(st, 'a', { type: 'chat', text: '.' }, ctx));
  const ch = st.pendingChoice.find((x) => x.kind === 'legend');
  assert.deepEqual(ch.iids, [k1, k2]);
  no(apply(st, 'a', { type: 'next' }, ctx), /elija con qué Krenko, Mob Boss se queda/);
  ok(apply(st, 'a', { type: 'choose', id: ch.id, keep: k1 }, ctx));
  assert.equal(st.cards[k2].z, 'graveyard');
  assert.equal(st.cards[k1].z, 'battlefield');
  assert.equal(st.pendingChoice.length, 0);
});

test('regla de leyendas: la misma leyenda en castellano y en inglés cuenta como la misma', () => {
  const st = setup();
  const k1 = give(st, 'a', 'krenko');
  const k2 = give(st, 'a', 'krenkoEs');
  ok(apply(st, 'a', { type: 'chat', text: '.' }, ctx));
  const ch = st.pendingChoice.find((x) => x.kind === 'legend');
  assert.deepEqual(ch.iids, [k1, k2]);
  // Se enseña el nombre de la primera que hay en el campo y no se duplica al volver a comprobar
  ok(apply(st, 'a', { type: 'chat', text: '.' }, ctx));
  assert.equal(st.pendingChoice.filter((x) => x.kind === 'legend').length, 1);
  ok(apply(st, 'a', { type: 'choose', id: ch.id, keep: k2 }, ctx));
  assert.equal(st.cards[k1].z, 'graveyard');
  assert.ok(st.log.some((e) => /se queda con un Krenko, jefe de la turba/.test(e.m)), 'el registro usa el nombre en castellano');
});

test('limpieza: descartarse hasta 7 (salvo Reliquary Tower) y la vista no enseña la mano', () => {
  const st = setup();
  for (let i = 0; i < 3; i++) give(st, 'a', 'bear', 'hand');
  ok(apply(st, 'a', { type: 'endTurn' }, ctx));
  assert.equal(st.turn.active, 'a');
  assert.equal(st.turn.phase, phaseIndex('cleanup'));
  const ch = st.pendingChoice[0];
  assert.equal(ch.n, 3);
  assert.deepEqual(Object.keys(viewFor(st, 'b').pendingChoice[0]).sort(), ['id', 'kind', 'max', 'n', 'pid']);
  no(apply(st, 'a', { type: 'choose', id: ch.id, iids: st.zones.a.hand.slice(0, 2) }, ctx), /Elige 3 cartas/);
  ok(apply(st, 'a', { type: 'choose', id: ch.id, iids: st.zones.a.hand.slice(0, 3) }, ctx));
  assert.equal(st.zones.a.hand.length, 7);
  assert.equal(st.turn.active, 'b');

  const st2 = setup();
  give(st2, 'a', 'tower');
  for (let i = 0; i < 3; i++) give(st2, 'a', 'bear', 'hand');
  assert.equal(maxHand(st2, 'a', getDef), Infinity);
  ok(apply(st2, 'a', { type: 'endTurn' }, ctx));
  assert.equal(st2.turn.active, 'b');
});

// ---------- costes especiales ----------

test('retrospectiva: desde el cementerio con su coste y al exilio', () => {
  const st = setup({ mana: true });
  for (let i = 0; i < 3; i++) give(st, 'a', 'island');
  const tt = give(st, 'a', 'think', 'graveyard');
  const sc = spellCost(st, 'a', st.cards[tt], getDef);
  assert.equal(sc.str, '{2}{U}');
  ok(apply(st, 'a', { type: 'cast', iid: tt }, ctx));
  passAll(st);
  assert.equal(st.cards[tt].z, 'exile');
  assert.ok(st.log.some((e) => /retrospectiva/.test(e.m)));
});

test('estímulo, evocar, convocar, excavar y afinidad', () => {
  const st = toMain(setup({ mana: true }));
  // Estímulo {4}: hace falta {4}{R}
  for (let i = 0; i < 4; i++) give(st, 'a', 'mtn');
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'burst', 'hand'), targets: [{ p: 'b' }], kick: true }, ctx), /te falta \{1\}/);
  give(st, 'a', 'mtn');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'burst', 'hand'), targets: [{ p: 'b' }], kick: true }, ctx));
  assert.ok(st.log.some((e) => /con estímulo \{4\}/.test(e.m)));
  passAll(st);

  // Evocar: entra, roba dos y se sacrifica
  const st2 = toMain(setup({ mana: true }));
  for (let i = 0; i < 3; i++) give(st2, 'a', 'island');
  const dr = give(st2, 'a', 'drifter', 'hand');
  const hand = st2.zones.a.hand.length;
  ok(apply(st2, 'a', { type: 'cast', iid: dr, evoke: true }, ctx));
  passAll(st2);
  assert.equal(st2.cards[dr].z, 'graveyard');
  assert.equal(st2.zones.a.hand.length, hand - 1 + 2);

  // Convocar: {3}{W} con dos criaturas y dos tierras (una blanca paga el {W})
  const st3 = toMain(setup({ mana: true }));
  give(st3, 'a', 'mtn');
  give(st3, 'a', 'mtn');
  const w = give(st3, 'a', 'pknight');
  const g = give(st3, 'a', 'bear', 'battlefield', { sick: true });
  ok(apply(st3, 'a', { type: 'cast', iid: give(st3, 'a', 'convoke', 'hand'), convoke: [w, g] }, ctx));
  assert.ok(st3.cards[w].tapped && st3.cards[g].tapped);

  // Excavar: {7}{U} exiliando 7 cartas del cementerio
  const st4 = toMain(setup({ mana: true }));
  give(st4, 'a', 'island');
  const gy = Array.from({ length: 8 }, () => give(st4, 'a', 'bear', 'graveyard'));
  ok(apply(st4, 'a', { type: 'cast', iid: give(st4, 'a', 'cruise', 'hand'), delve: gy }, ctx));
  assert.equal(st4.zones.a.exile.length, 7);
  assert.equal(st4.zones.a.graveyard.length, 1);

  // Afinidad por los artefactos: Frogmite gratis con cuatro artefactos
  const st5 = toMain(setup({ mana: true }));
  for (let i = 0; i < 4; i++) give(st5, 'a', 'rock');
  const fr = give(st5, 'a', 'frog', 'hand');
  assert.equal(spellCost(st5, 'a', st5.cards[fr], getDef).reduce, 4);
  ok(apply(st5, 'a', { type: 'cast', iid: fr }, ctx));
});

test('permanentes que abaratan o encarecen hechizos', () => {
  const st = setup({ mana: true });
  give(st, 'a', 'electro');
  give(st, 'b', 'thalia');
  const bolt = give(st, 'a', 'bolt', 'hand');
  const sc = spellCost(st, 'a', st.cards[bolt], getDef);
  assert.equal(sc.reduce, 1);
  assert.equal(sc.extra, 1); // Thalia: +1 a los que no son criatura; Electromancer: −1
  give(st, 'a', 'mtn');
  ok(apply(st, 'a', { type: 'cast', iid: bolt, targets: [{ p: 'b' }] }, ctx));
});

// ---------- efectos continuos ----------

test('señores, Glorious Anthem, equipar y auras', () => {
  const st = toMain(setup({ mana: true }));
  give(st, 'a', 'gk');
  const pk = give(st, 'a', 'gob');
  give(st, 'a', 'anthem');
  const ch = charsOf(st, st.cards[pk], getDef);
  assert.equal(ch.p, '4'); // 2/1 +1/+1 (rey) +1/+1 (himno)
  assert.equal(ch.t, '3');
  assert.ok(ch.kw.has('mountainwalk'));
  // Equipar {1}: solo como un conjuro; la criatura obtiene +2/+0 y arrollar
  const eq = give(st, 'a', 'split');
  give(st, 'a', 'mtn');
  ok(apply(st, 'a', { type: 'activate', iid: eq, idx: 0, targets: [{ c: pk }] }, ctx));
  passAll(st);
  assert.equal(st.cards[eq].attach, pk);
  assert.equal(charsOf(st, st.cards[pk], getDef).p, '6');
  assert.ok(charsOf(st, st.cards[pk], getDef).kw.has('trample'));
  // Aura: se anexa al resolverse; si la criatura muere, el aura va al cementerio y el equipo se queda
  give(st, 'a', 'forest');
  const ra = give(st, 'a', 'rancor', 'hand');
  ok(apply(st, 'a', { type: 'cast', iid: ra, targets: [{ c: pk }] }, ctx));
  passAll(st);
  assert.equal(st.cards[ra].attach, pk);
  assert.equal(charsOf(st, st.cards[pk], getDef).p, '8');
  ok(apply(st, 'a', { type: 'move', iid: pk, to: 'graveyard' }, ctx));
  assert.equal(st.cards[ra].z, 'graveyard');
  assert.equal(st.cards[eq].z, 'battlefield');
  assert.equal(st.cards[eq].attach, undefined);
});

test('si muere el señor, la criatura pierde la resistencia y puede morir', () => {
  const st = setup();
  const gk = give(st, 'a', 'gk');
  const pk = give(st, 'a', 'gob', 'battlefield', { dmg: 1 });
  assert.equal(st.cards[pk].z, 'battlefield'); // 3/2 con 1 de daño
  ok(apply(st, 'a', { type: 'move', iid: gk, to: 'graveyard' }, ctx));
  assert.equal(st.cards[pk].z, 'graveyard'); // ahora 2/1 con 1 de daño
});

test('daño: niebla, protección y Furnace of Rath', () => {
  const st = setup();
  const ogre = give(st, 'a', 'ogre');
  const pk = give(st, 'b', 'knight');
  toAttack(st);
  ok(apply(st, 'a', { type: 'attack', iid: ogre }, ctx));
  ok(apply(st, 'b', { type: 'cast', iid: give(st, 'b', 'fog', 'hand') }, ctx)); // con la pila vacía, un instantáneo sí
  passAll(st);
  ok(apply(st, 'a', { type: 'next' }, ctx)); // bloqueos
  ok(apply(st, 'b', { type: 'blocks', assign: {} }, ctx));
  assert.equal(P(st, 'b').life, 20);
  // Protección contra el rojo: el rayo no puede elegirla y el daño de combate de una criatura roja se previene
  const st2 = setup();
  const og = give(st2, 'a', 'ogre');
  const kn = give(st2, 'b', 'knight');
  toAttack(st2);
  ok(apply(st2, 'a', { type: 'attack', iid: og }, ctx));
  ok(apply(st2, 'a', { type: 'next' }, ctx));
  ok(apply(st2, 'b', { type: 'blocks', assign: { [kn]: og } }, ctx));
  assert.equal(st2.cards[kn].dmg || 0, 0);
  assert.equal(st2.cards[og].z, 'graveyard');
  // Furnace of Rath: el rayo hace 6
  const st3 = setup();
  give(st3, 'b', 'furnace');
  ok(apply(st3, 'a', { type: 'cast', iid: give(st3, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  passAll(st3);
  assert.equal(P(st3, 'b').life, 14);
});

// ---------- lector de habilidades ----------

test('lector: señores, equipos, palabras clave propias y costes', async () => {
  const { staticAbilities, selfKeywords, castOptions, parseEffects } = await import('../js/effects.js');
  const lord = staticAbilities(C('x1', 'Lord', 'Creature — Elf', 'Other Elf creatures you control get +1/+1 and have deathtouch.'))[0];
  assert.equal(lord.k, 'lord');
  assert.deepEqual([lord.p, lord.t, lord.kw, lord.filter.sub, lord.filter.other, lord.filter.ctrl], [1, 1, ['deathtouch'], 'elf', true, 'you']);
  // Scryfall dice «Hexproof» también si la carta lo da a otras: solo cuenta si está en sus líneas de palabras clave
  const giver = C('x2', 'Giver', 'Creature', 'Flying\nCreatures you control have hexproof.', { kw: ['Flying', 'Hexproof'] });
  assert.deepEqual(selfKeywords(giver).kw, ['flying']);
  assert.equal(staticAbilities(giver)[0].kw[0], 'hexproof');
  assert.deepEqual(selfKeywords(C('x3', 'Sphinx Warden', 'Creature', 'Ward—Pay 3 life.')).ward, { life: 3 });
  assert.deepEqual(castOptions(C('x4', 'Fiery Recall', 'Instant', 'Flashback—{1}{R}, Pay 3 life.')).flashback, { mana: '{1}{R}', other: ['Pay 3 life'] });
  const p = parseEffects('Target creature you control gets +1/+0 and gains first strike and lifelink until end of turn.');
  assert.deepEqual(p.fx[0].kw, ['first strike', 'lifelink']);
  assert.equal(p.rest.length, 0);
});

test('reglas desactivadas: bloqueos ilegales y leyendas solo se avisan', () => {
  const st = setup({ rules: false });
  const bird = give(st, 'a', 'bird');
  const bear = give(st, 'b', 'bear');
  give(st, 'a', 'krenko');
  give(st, 'a', 'krenko');
  toAttack(st);
  ok(apply(st, 'a', { type: 'attack', iid: bird }, ctx));
  ok(apply(st, 'a', { type: 'next' }, ctx));
  ok(apply(st, 'b', { type: 'blocks', assign: { [bear]: bird } }, ctx));
  assert.ok(warned(st, /bloquea a Bird con Grizzly Bears, que no puede: vuela/));
  assert.equal((st.pendingChoice || []).length, 0);
  assert.equal(st.zones.a.battlefield.filter((i) => st.cards[i].def === 'krenko').length, 2);
});

// ---------- tierras ----------

// Pasar el turno descartándose si hace falta
function endTurn(st, pid) {
  ok(apply(st, pid, { type: 'endTurn' }, ctx));
  const ch = (st.pendingChoice || []).find((x) => x.kind === 'discard');
  if (ch) ok(apply(st, pid, { type: 'choose', id: ch.id, iids: st.zones[pid].hand.slice(0, ch.n) }, ctx));
}

test('tierras: una por turno, en tu turno y en tu fase principal (forzando, se avisa)', () => {
  const st = setup();
  const l = () => give(st, 'a', 'mtn', 'hand');
  no(apply(st, 'a', { type: 'play', iid: l() }, ctx), /fase principal/); // en el mantenimiento
  ok(apply(st, 'a', { type: 'phase', to: phaseIndex('main1') }, ctx));
  ok(apply(st, 'a', { type: 'play', iid: l() }, ctx));
  no(apply(st, 'a', { type: 'play', iid: l() }, ctx), /Ya has jugado una tierra este turno/);
  no(apply(st, 'b', { type: 'play', iid: give(st, 'b', 'mtn', 'hand') }, ctx), /Solo puedes jugar tierras en tu turno/);
  ok(apply(st, 'a', { type: 'play', iid: l(), force: true }, ctx));
  assert.ok(warned(st, /juega más tierras de las que puede este turno \(2 de 1\)/));
  assert.equal(P(st, 'a').lands, 2);
  // Con algo en la pila tampoco
  const st2 = setup();
  ok(apply(st2, 'a', { type: 'phase', to: phaseIndex('main1') }, ctx));
  ok(apply(st2, 'a', { type: 'cast', iid: give(st2, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  no(apply(st2, 'a', { type: 'play', iid: give(st2, 'a', 'mtn', 'hand') }, ctx), /pila vacía/);
  // El turno siguiente vuelve a poder
  passAll(st);
  endTurn(st, 'a');
  ok(apply(st, 'b', { type: 'phase', to: phaseIndex('main1') }, ctx));
  ok(apply(st, 'b', { type: 'play', iid: give(st, 'b', 'mtn', 'hand') }, ctx));
});

test('tierras adicionales: Exploration y Explore', () => {
  const st = setup();
  ok(apply(st, 'a', { type: 'phase', to: phaseIndex('main1') }, ctx));
  give(st, 'a', 'exploration');
  ok(apply(st, 'a', { type: 'play', iid: give(st, 'a', 'mtn', 'hand') }, ctx));
  ok(apply(st, 'a', { type: 'play', iid: give(st, 'a', 'mtn', 'hand') }, ctx));
  no(apply(st, 'a', { type: 'play', iid: give(st, 'a', 'mtn', 'hand') }, ctx), /Ya has jugado 2 tierras/);
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'explore', 'hand') }, ctx));
  passAll(st);
  ok(apply(st, 'a', { type: 'play', iid: give(st, 'a', 'mtn', 'hand') }, ctx));
  assert.equal(P(st, 'a').lands, 3);
  // Lo de Explore solo dura este turno
  endTurn(st, 'a');
  assert.equal(st.turn.active, 'b');
  assert.equal(P(st, 'a').extraLands, 0);
});

test('tierras con «Aplicar las reglas» desactivado: se avisa y se deja', () => {
  const st = setup({ rules: false });
  ok(apply(st, 'a', { type: 'play', iid: give(st, 'a', 'mtn', 'hand') }, ctx));
  ok(apply(st, 'a', { type: 'play', iid: give(st, 'a', 'mtn', 'hand') }, ctx));
  assert.ok(warned(st, /juega una tierra fuera de su fase principal; juega más tierras de las que puede este turno/));
});

// ---------- momento de lanzar y activar ----------

test('momento: criaturas y conjuros en tu fase principal, en tu turno y con la pila vacía; instantáneos y destello cuando sea', () => {
  const st = setup(); // Ana, en su mantenimiento
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bear', 'hand') }, ctx), /Las criaturas se lanzan en tu fase principal/);
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'drain', 'hand') }, ctx), /Los conjuros se lanzan en tu fase principal/);
  no(apply(st, 'b', { type: 'cast', iid: give(st, 'b', 'bear', 'hand') }, ctx), /solo se lanzan en tu turno \(salvo que tengan destello\)/);
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'anthem', 'hand') }, ctx), /Los encantamientos se lanzan/);
  // Instantáneo y criatura con destello: en cualquier momento
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  passAll(st);
  ok(apply(st, 'b', { type: 'cast', iid: give(st, 'b', 'viper', 'hand') }, ctx));
  passAll(st);
  // Con algo en la pila no, aunque tengas la prioridad
  toMain(st);
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx));
  assert.equal(st.stack.length, 1);
  st.turn.prio = 'a'; // Ana tiene la prioridad con el Rayo en la pila
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bear', 'hand') }, ctx), /Las criaturas se lanzan con la pila vacía/);
  passAll(st);
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bear', 'hand') }, ctx));
  passAll(st);
  // Forzándolo, se hace y se avisa a todos
  st.turn.phase = phaseIndex('end');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bear', 'hand'), force: true }, ctx));
  assert.ok(warned(st, /lanza Grizzly Bears fuera de su fase principal/));
});

test('momento: habilidades de lealtad y «solo como un conjuro» (equipar)', () => {
  const st = setup();
  const jace = give(st, 'a', 'jace');
  st.cards[jace].ctr = { loyalty: 3 };
  no(apply(st, 'a', { type: 'activate', iid: jace, idx: 0 }, ctx), /Las habilidades de lealtad se activan en tu fase principal/);
  const sp = give(st, 'a', 'split');
  const bear = give(st, 'a', 'bear');
  no(apply(st, 'a', { type: 'activate', iid: sp, idx: 0, targets: [{ c: bear }] }, ctx), /Esta habilidad se activa en tu fase principal/);
  toMain(st);
  ok(apply(st, 'a', { type: 'activate', iid: jace, idx: 0 }, ctx));
  passAll(st);
  assert.equal(st.cards[jace].ctr.loyalty, 5);
  // En el turno de otro, ni forzando la de Luis... sí forzando: se avisa
  const jb = give(st, 'b', 'jace');
  st.cards[jb].ctr = { loyalty: 3 };
  no(apply(st, 'b', { type: 'activate', iid: jb, idx: 0 }, ctx), /solo se activan en tu turno/);
  ok(apply(st, 'b', { type: 'activate', iid: jb, idx: 0, force: true }, ctx));
  assert.ok(warned(st, /activa la lealtad de Jace Beleren en el turno de otro jugador/));
});

test('momento: sin «Aplicar las reglas» solo se avisa', () => {
  const st = setup({ rules: false });
  ok(apply(st, 'b', { type: 'cast', iid: give(st, 'b', 'bear', 'hand') }, ctx));
  assert.ok(warned(st, /lanza Grizzly Bears en el turno de otro jugador/));
});

test('tierra que entra girada: no se endereza a mano ni da maná hasta tu paso de enderezar', () => {
  const st = toMain(setup({ mana: true }));
  const land = give(st, 'a', 'tapland', 'hand');
  ok(apply(st, 'a', { type: 'play', iid: land }, ctx));
  assert.equal(st.cards[land].tapped, true);
  assert.ok(st.log.some((e) => /juega Thornwood Falls \(entra girada: no da maná este turno\)/.test(e.m)));
  no(apply(st, 'a', { type: 'tap', iid: land, tapped: false }, ctx), /ha entrado girada este turno/);
  ok(apply(st, 'a', { type: 'untapAll' }, ctx));
  assert.equal(st.cards[land].tapped, true, '«Enderezar lo mío» la deja girada');
  // No paga nada: el Rayo no se puede lanzar con ella
  no(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ p: 'b' }] }, ctx), /No tienes maná suficiente/);
  // Forzándolo, se endereza y se avisa
  ok(apply(st, 'a', { type: 'tap', iid: land, tapped: false, force: true }, ctx));
  assert.ok(warned(st, /endereza Thornwood Falls, que entró girada este turno/));
  // Al turno siguiente es una tierra normal
  ok(apply(st, 'a', { type: 'tap', iid: land, tapped: true }, ctx));
  st.turn.n++;
  ok(apply(st, 'a', { type: 'tap', iid: land, tapped: false }, ctx));
});

test('robar a mano: solo en tu paso de robar; si no, forzándolo y con aviso', () => {
  const st = setup(); // mantenimiento de Ana
  const hand = st.zones.a.hand.length;
  no(apply(st, 'a', { type: 'draw', n: 1 }, ctx), /Solo se roba en tu paso de robar/);
  no(apply(st, 'b', { type: 'draw', n: 1 }, ctx), /No es tu turno/);
  st.turn.phase = phaseIndex('draw');
  ok(apply(st, 'a', { type: 'draw', n: 1 }, ctx));
  assert.equal(st.zones.a.hand.length, hand + 1);
  ok(apply(st, 'b', { type: 'draw', n: 1, force: true }, ctx));
  assert.ok(warned(st, /Luis roba fuera de su paso de robar/));
});

test('criaturas de maná: dan maná al girarse; con mareo de invocación o ya giradas, no (salvo forzándolo)', () => {
  const st = toMain(setup({ mana: true }));
  const el = give(st, 'a', 'elves');
  ok(apply(st, 'a', { type: 'activate', iid: el, idx: 0 }, ctx));
  assert.equal(P(st, 'a').pool.G, 1);
  no(apply(st, 'a', { type: 'activate', iid: el, idx: 0 }, ctx), /Llanowar Elves ya está girada/);
  const sick = give(st, 'a', 'elves', 'battlefield', { sick: true });
  no(apply(st, 'a', { type: 'activate', iid: sick, idx: 0 }, ctx), /mareo de invocación/);
  ok(apply(st, 'a', { type: 'activate', iid: sick, idx: 0, force: true }, ctx));
  assert.equal(P(st, 'a').pool.G, 2);
  assert.ok(warned(st, /gira Llanowar Elves con mareo de invocación/));
});

// ---------- vehículos ----------

test('tripular: con fuerza suficiente el vehículo es criatura hasta el final del turno; si no, se avisa', () => {
  const st = toMain(setup());
  D.copter = C('copter', "Smuggler's Copter", 'Artifact — Vehicle', 'Flying\nCrew 1', { power: '3', toughness: '3' });
  D.tank = C('tank', 'Heavy Tank', 'Artifact — Vehicle', 'Crew 3', { power: '6', toughness: '6' });
  D.bearc = cr('bearc', 'Grizzly Bears', 2, 2);
  const copter = give(st, 'a', 'copter');
  const tank = give(st, 'a', 'tank');
  const bear = give(st, 'a', 'bearc', 'battlefield', { sick: true }); // recién llegada: puede tripular
  const bear2 = give(st, 'a', 'bearc');
  assert.equal(charsOf(st, st.cards[copter], getDef).typeLine, 'Artifact — Vehicle');
  ok(apply(st, 'a', { type: 'crew', iid: copter, crew: [bear] }, ctx));
  assert.ok(st.cards[bear].tapped);
  assert.equal(st.stack.length, 1);
  passAll(st);
  assert.deepEqual(st.cards[copter].crew.by, [bear]);
  assert.match(charsOf(st, st.cards[copter], getDef).typeLine, /Artifact Creature — Vehicle/);
  // Ya es criatura: puede atacar (no tiene mareo) y recibe daño como criatura
  toAttack(st);
  ok(apply(st, 'a', { type: 'attack', iid: copter, to: { p: 'b' } }, ctx));
  // Heavy Tank necesita 3 y un oso solo tiene 2: con las reglas no se deja; forzando, sí y se avisa
  st.turn.phase = phaseIndex('main2');
  no(apply(st, 'a', { type: 'crew', iid: tank, crew: [bear2] }, ctx), /hace falta fuerza 3 y las elegidas suman 2/);
  no(apply(st, 'a', { type: 'crew', iid: tank, crew: [bear] }, ctx), /girada/);
  ok(apply(st, 'a', { type: 'crew', iid: tank, crew: [bear2], force: true }, ctx));
  assert.ok(warned(st, /tripula Heavy Tank con fuerza 2/));
  passAll(st);
  assert.ok(st.cards[tank].crew);
  // Al final del turno deja de ser criatura
  endTurn(st, 'a');
  assert.ok(!st.cards[copter].crew && !st.cards[tank].crew);
  assert.equal(charsOf(st, st.cards[copter], getDef).typeLine, 'Artifact — Vehicle');
  // Sin «Tripular» no se puede
  no(apply(st, 'a', { type: 'crew', iid: bear, crew: [bear2] }, ctx), /no tiene «Tripular»/);
});

// ---------- exiliar «con» un permanente ----------

test('Duplicant: su disparo exilia enlazado y copia la fuerza/resistencia de la criatura exiliada', () => {
  const st = toMain(setup());
  D.dup = C('dup', 'Duplicant', 'Artifact Creature — Shapeshifter', "Devoid\nWhen Duplicant enters, you may exile target nontoken creature.\nAs long as a card exiled with Duplicant is a creature card, Duplicant has the power, toughness, and creature types of the last creature card exiled with Duplicant. It's still a Shapeshifter.", { power: '2', toughness: '4' });
  D.big = cr('big', 'Craw Wurm', 6, 4);
  const wurm = give(st, 'b', 'big');
  const dup = give(st, 'a', 'dup', 'hand');
  ok(apply(st, 'a', { type: 'cast', iid: dup }, ctx));
  passAll(st);
  const tq = (st.pendingTrig || []).find((t) => t.pid === 'a');
  if (tq) ok(apply(st, 'a', { type: 'trigger', id: tq.id, targets: [{ c: wurm }] }, ctx));
  else {
    // El disparo pide objetivo en la pila: se elige al ponerlo
    const it = st.stack.at(-1);
    assert.ok(it, 'el disparo de Duplicant');
  }
  passAll(st);
  assert.equal(st.cards[wurm].z, 'exile');
  assert.equal(st.cards[wurm].exBy, dup);
  const ch = charsOf(st, st.cards[dup], getDef);
  assert.deepEqual([ch.p, ch.t, ch.copied], ['6', '4', 'Craw Wurm']);
});

test('exiliar con un permanente a mano (Oblivion Ring) y devolverla al campo cuando se va', () => {
  const st = toMain(setup());
  D.oring = C('oring', 'Oblivion Ring', 'Enchantment', "When Oblivion Ring enters, exile another target nonland permanent.\nWhen Oblivion Ring leaves the battlefield, return the exiled card to the battlefield under its owner's control.");
  const ring = give(st, 'a', 'oring');
  const bear = give(st, 'b', 'bear');
  no(apply(st, 'b', { type: 'exileWith', by: ring, iid: bear }, ctx), /permanente tuyo/);
  ok(apply(st, 'a', { type: 'exileWith', by: ring, iid: bear }, ctx));
  assert.equal(st.cards[bear].z, 'exile');
  assert.equal(st.cards[bear].exBy, ring);
  assert.match(st.log.at(-1).m, /exilia Grizzly Bears con Oblivion Ring/);
  // Se va el anillo: se avisa y se puede devolver el oso a su dueño
  ok(apply(st, 'a', { type: 'move', iid: ring, to: 'graveyard' }, ctx));
  assert.ok(warned(st, /tenía exiliada Grizzly Bears/));
  assert.equal(st.cards[bear].exBy, undefined);
  ok(apply(st, 'a', { type: 'unexile', iid: bear }, ctx));
  assert.equal(st.cards[bear].z, 'battlefield');
  assert.equal(st.cards[bear].ctrl, 'b');
  assert.ok(st.zones.b.battlefield.includes(bear));
});

test('mulligan pendiente: quien cambia de fase sin decidir se queda la mano', () => {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const st = createGame({ settings: { life: 20, rules: true }, seats: [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }], getDef, rng });
  st.turn.active = 'a';
  st.turn.first = 'a';
  ok(apply(st, 'b', { type: 'keep', bottom: [] }, ctx));
  // Ana no decide y pasa de fase: se queda sus 7
  ok(apply(st, 'a', { type: 'next' }, ctx));
  assert.ok(P(st, 'a').kept);
  assert.equal(st.zones.a.hand.length, 7);
  assert.ok(warned(st, /Ana cambia de fase sin decidir el mulligan: se queda con 7 cartas/));
  // Tras un mulligan (a dos, no es gratis), al pasar el turno pone una en el fondo
  const st2 = createGame({ settings: { life: 20, rules: true }, seats: [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }], getDef, rng });
  st2.turn.active = 'a';
  ok(apply(st2, 'a', { type: 'mulligan' }, ctx));
  ok(apply(st2, 'a', { type: 'endTurn' }, ctx));
  assert.ok(P(st2, 'a').kept);
  assert.ok(warned(st2, /se queda con 6 cartas \(pone 1 en el fondo/));
  assert.ok(!P(st2, 'b').kept, 'a Luis no se le decide nada');
});

test('contadores de fuerza/resistencia: +1/+0, +0/+1, -1/-0 y -0/-1 cuentan; con -0/-1 hasta 0 de resistencia, muere', () => {
  const st = toMain(setup());
  const bear = give(st, 'a', 'bear');
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '+1/+0', d: 2 }, ctx));
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '+0/+1', d: 1 }, ctx));
  assert.deepEqual(ptNow(st, st.cards[bear], getDef), { p: '4', t: '3', changed: true });
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '-1/-0', d: 1 }, ctx));
  assert.equal(ptNow(st, st.cards[bear], getDef).p, '3');
  ok(apply(st, 'a', { type: 'counter', iid: bear, k: '-0/-1', d: 3 }, ctx));
  assert.equal(st.cards[bear].z, 'graveyard', 'resistencia 0: va al cementerio');
});

test('vista previa del combate: daño, muertes, dañar primero, toque mortal, arrollar e indestructible', () => {
  const st = toMain(setup());
  D.fs = cr('fs', 'Knight', 3, 1, 'First strike');
  D.dtc = cr('dtc', 'Snake', 1, 1, 'Deathtouch');
  D.big = cr('big', 'Craw Wurm', 6, 4);
  D.tr = cr('tr', 'Trampler', 5, 5, 'Trample');
  D.ind = cr('ind', 'Wall', 0, 2, 'Indestructible');
  const g = (def, pid = 'a', extra = {}) => st.cards[give(st, pid, def, 'battlefield', extra)];
  const P = (att, bs) => combatPreview(st, att, bs, getDef);
  // 2/2 contra 2/2: mueren las dos
  let r = P(g('bear'), [g('bear', 'b')]);
  assert.deepEqual([r.att.taken, r.att.dies, r.blk[0].taken, r.blk[0].dies], [2, true, 2, true]);
  // Dañar primero: el caballero 3/1 mata al oso antes de que le pegue
  r = P(g('fs'), [g('bear', 'b')]);
  assert.deepEqual([r.att.taken, r.att.dies, r.blk[0].dies], [0, false, true]);
  // Toque mortal: la serpiente 1/1 mata al gusano 6/4 (y muere)
  r = P(g('big'), [g('dtc', 'b')]);
  assert.deepEqual([r.att.dies, r.blk[0].dies], [true, true]);
  // Arrollar: 5/5 contra 2/2, 3 llegan al jugador
  r = P(g('tr'), [g('bear', 'b')]);
  assert.deepEqual([r.blk[0].dies, r.att.toPlayer, r.att.dies], [true, 3, false]);
  // Indestructible: el muro no muere aunque reciba 6
  r = P(g('big'), [g('ind', 'b')]);
  assert.deepEqual([r.blk[0].taken, r.blk[0].dies], [6, false]);
  // Dos bloqueadores: el 6/4 reparte 2 y 4 y recibe 4 (muere)
  r = P(g('big'), [g('bear', 'b'), g('bear', 'b')]);
  assert.deepEqual([r.blk[0].taken, r.blk[1].taken, r.att.dies], [2, 4, true]);
  // El daño que ya tiene cuenta: un oso con 1 de daño muere con 1 más
  r = P(g('dtc', 'a', {}), [g('bear', 'b', { dmg: 1 })]);
  assert.ok(r.blk[0].dies);
});

test('vista previa del combate: la protección y la niebla previenen el daño', () => {
  const st = toMain(setup());
  D.redg = cr('redg', 'Goblin', 2, 2, '', { colors: ['R'] });
  D.pal = cr('pal', 'Paladin en-Vec', 2, 2, 'First strike, protection from black and from red', { colors: ['W'] });
  const att = st.cards[give(st, 'a', 'redg')];
  const pal = st.cards[give(st, 'b', 'pal')];
  let r = combatPreview(st, att, [pal], getDef);
  assert.deepEqual([r.blk[0].taken, r.blk[0].dies, r.att.dies], [0, false, true]);
  st.fog = st.turn.n;
  r = combatPreview(st, att, [pal], getDef);
  assert.ok(r.fog);
  assert.deepEqual([r.att.taken, r.att.dies, r.blk[0].taken], [0, false, 0]);
});

test('hacer daño a mano: a una criatura (si es letal, muere) y a un planeswalker (pierde lealtad)', () => {
  const st = toMain(setup());
  const bear = give(st, 'b', 'bear');
  ok(apply(st, 'a', { type: 'hurt', iid: bear, n: 1 }, ctx));
  assert.equal(st.cards[bear].dmg, 1);
  assert.equal(st.cards[bear].z, 'battlefield');
  ok(apply(st, 'a', { type: 'hurt', iid: bear, n: 1 }, ctx));
  assert.equal(st.cards[bear].z, 'graveyard');
  assert.ok(st.log.some((e) => /Ana hace 1 de daño a Grizzly Bears/.test(e.m)));
  D.pw = C('pw', 'Jace', 'Legendary Planeswalker — Jace', '+1: Draw a card.', { loyalty: '3' });
  const jace = give(st, 'b', 'pw', 'battlefield', { ctr: { loyalty: 3 } });
  ok(apply(st, 'a', { type: 'hurt', iid: jace, n: 2 }, ctx));
  assert.equal(st.cards[jace].ctr.loyalty, 1);
  no(apply(st, 'a', { type: 'hurt', iid: give(st, 'b', 'mtn'), n: 2 }, ctx), /criaturas y planeswalkers/);
});

test('fichas: la de texto apunta qué carta la crea (para cambiarla por la de su colección)', () => {
  const st = toMain(setup());
  D.alarmx = C('alarmx', 'Raise the Alarm', 'Instant', 'Create two 1/1 white Soldier creature tokens.', { set: 'tst' });
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'alarmx', 'hand'), force: true }, ctx));
  passAll(st);
  const toks = Object.values(st.cards).filter((c) => c.tok && c.z === 'battlefield');
  assert.equal(toks.length, 2);
  for (const t of toks) {
    assert.equal(t.tokFrom, 'alarmx');
    assert.deepEqual(t.tokSpec, { name: 'Soldier', pt: '1/1', colors: ['W'] });
  }
});

test('sacrificar: un permanente tuyo va al cementerio de su dueño (una ficha deja de existir)', () => {
  const st = toMain(setup());
  const bear = give(st, 'a', 'bear');
  no(apply(st, 'b', { type: 'sacrifice', iid: bear }, ctx), /tus permanentes/);
  ok(apply(st, 'a', { type: 'sacrifice', iid: bear }, ctx));
  assert.equal(st.cards[bear].z, 'graveyard');
  assert.match(st.log.at(-1).m, /Ana sacrifica Grizzly Bears/);
  const tok = give(st, 'a', 'bear', 'battlefield', { tok: true });
  ok(apply(st, 'a', { type: 'sacrifice', iid: tok }, ctx));
  assert.ok(!st.cards[tok], 'la ficha deja de existir');
});

test('sin prioridad: lo que se lanza se resuelve al momento y el registro lleva la carta lanzada', () => {
  const st = setup();
  st.settings.prio = false;
  const bear = give(st, 'b', 'bear');
  const bolt = give(st, 'a', 'bolt', 'hand');
  ok(apply(st, 'a', { type: 'cast', iid: bolt, targets: [{ c: bear }] }, ctx));
  assert.equal(st.stack.length, 0, 'no espera en la pila');
  assert.equal(st.turn.prio, null);
  assert.equal(st.cards[bear].z, 'graveyard');
  const e = st.log.find((x) => x.cast);
  assert.equal(e.by, 'a');
  assert.equal(e.cast.def, st.cards[bolt].def);
  // El anfitrión la vuelve a activar: ahora espera a que pase el rival
  ok(apply(st, 'a', { type: 'roomSet', prio: true }, { ...ctx, isHost: () => true }));
  const b2 = give(st, 'b', 'bear');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ c: b2 }] }, ctx));
  assert.equal(st.stack.length, 1);
  assert.equal(st.turn.prio, 'b');
});

test('vidas a mano con «¿Quién lo hace?»: cuenta como daño o curación de ese jugador', () => {
  const st = setup();
  ok(apply(st, 'b', { type: 'life', to: 'b', d: -3, src: 'a' }, ctx));
  ok(apply(st, 'b', { type: 'life', to: 'b', d: -2, src: 'b' }, ctx));
  ok(apply(st, 'a', { type: 'life', to: 'b', d: 4, src: 'a' }, ctx));
  ok(apply(st, 'b', { type: 'life', to: 'b', d: -1 }, ctx));
  const T = st.stats;
  assert.ok(T, 'la partida debería tener estadísticas');
  assert.equal(T.p.a.to.b, 3);
  assert.equal(T.p.a.dmg, 3);
  assert.equal(T.p.b.self, 2);
  assert.equal(T.p.b.taken, 5);
  assert.equal(T.p.a.heal.b, 4);
  assert.equal(T.last.b, 'a');
  assert.ok(st.log.some((e) => /daño de/.test(e.m || '')));
});

test('«Acciones» de un instantáneo ya lanzado: daño, destruir y ganar vidas cuentan para las estadísticas', () => {
  const st = setup();
  const bolt = give(st, 'a', 'bolt', 'graveyard');
  const bear = give(st, 'b', 'bear');
  ok(apply(st, 'a', { type: 'spellFx', iid: bolt, t: 'damage', n: 3, ref: { p: 'b' } }, ctx));
  assert.equal(st.players.find((p) => p.id === 'b').life, 17);
  assert.equal(st.stats.p.a.to.b, 3);
  ok(apply(st, 'a', { type: 'spellFx', iid: bolt, t: 'destroy', ref: { c: bear } }, ctx));
  assert.equal(st.cards[bear].z, 'graveyard');
  assert.equal(st.stats.p.a.removed, 1);
  assert.equal(st.stats.p.a.rem.b, 1);
  ok(apply(st, 'a', { type: 'spellFx', iid: bolt, t: 'gain', n: 2, ref: { p: 'a' } }, ctx));
  assert.equal(st.players.find((p) => p.id === 'a').life, 22);
  // Solo quien la lanzó
  assert.ok(apply(st, 'b', { type: 'spellFx', iid: bolt, t: 'damage', n: 1, ref: { p: 'a' } }, ctx).ok === false);
  // Sin objetivo válido
  assert.ok(apply(st, 'a', { type: 'spellFx', iid: bolt, t: 'destroy', ref: { p: 'b' } }, ctx).ok === false);
});

test('fichas para otro jugador: son suyas y cuentan como creadas por quien lo hace', () => {
  const st = setup();
  const before = st.zones.b.battlefield.length;
  ok(apply(st, 'a', { type: 'token', def: { id: 'tk-soldier', name: 'Soldier', type_line: 'Token Creature — Soldier', power: '1', toughness: '1', custom: true }, n: 2, for: 'b' }, ctx));
  assert.equal(st.zones.b.battlefield.length, before + 2);
  const t = st.cards[st.zones.b.battlefield.at(-1)];
  assert.equal(t.ctrl, 'b');
  assert.equal(t.owner, 'b');
  assert.equal(st.stats.p.a.tokens, 2);
});

function setup3({ rules = true } = {}) {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const seats = [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }, { id: 'c', name: 'Marta', deck }];
  seed = 7;
  const st = createGame({ settings: { life: 20, mana: false, rules }, seats, getDef, rng });
  for (const s of seats) ok(apply(st, s.id, { type: 'keep', bottom: [] }, ctx));
  st.turn.active = 'a';
  st.turn.first = 'a';
  return st;
}

test('fin de partida a 0 vidas con 2 jugadores, también con las reglas sin aplicar', () => {
  for (const rules of [true, false]) {
    const st = setup({ rules });
    ok(apply(st, 'b', { type: 'life', to: 'b', d: -20 }, ctx));
    assert.ok(P(st, 'b').out, `con rules=${rules} Luis debería perder`);
    assert.deepEqual(st.over, { winner: 'a' });
    assert.equal(st.stats.t1 != null, true);
  }
  // Por veneno y por daño en negativo
  const st = setup({ rules: false });
  ok(apply(st, 'a', { type: 'stat', to: 'b', k: 'poison', d: 10 }, ctx));
  assert.deepEqual(st.over, { winner: 'a' });
});

test('con 3 jugadores: quien pierde sale, se salta su turno y gana el último', () => {
  const st = setup3({ rules: false });
  ok(apply(st, 'a', { type: 'life', to: 'b', d: -25, src: 'a' }, ctx));
  assert.ok(P(st, 'b').out);
  assert.equal(st.over, null, 'la partida sigue con 2');
  assert.equal(st.stats.elim.b.by, 'a');
  // El turno de Luis se salta
  ok(apply(st, 'a', { type: 'endTurn' }, ctx));
  assert.equal(st.turn.active, 'c');
  // Marta pierde en su propio turno: gana Ana y no se rompe nada
  ok(apply(st, 'c', { type: 'life', to: 'c', d: -20 }, ctx));
  assert.deepEqual(st.over, { winner: 'a' });
  // El anfitrión la devuelve: la partida sigue
  ok(apply(st, 'a', { type: 'revive', pid: 'c' }, { ...ctx, isHost: () => true }));
  assert.equal(st.over, null);
  assert.ok(!P(st, 'c').out && P(st, 'c').life >= 1);
});

test('con 3 jugadores: si los dos últimos pierden a la vez, es empate', () => {
  const st = setup3();
  ok(apply(st, 'a', { type: 'life', to: 'c', d: -20 }, ctx));
  P(st, 'a').life = 0;
  P(st, 'b').life = 0;
  ok(apply(st, 'a', { type: 'life', to: 'a', d: 0 }, ctx));
  assert.deepEqual(st.over, { winner: null });
});

test('«Acciones»: dar habilidades, +X/+X y escudo hasta el final del turno', () => {
  const st = setup();
  const bolt = give(st, 'a', 'bolt', 'graveyard');
  const bear = give(st, 'a', 'bear');
  ok(apply(st, 'a', { type: 'spellFx', iid: bolt, t: 'grant', kw: ['indestructible', 'unblockable', 'trampa'], ref: { c: bear } }, ctx));
  assert.deepEqual(st.cards[bear].gain, ['indestructible', 'unblockable']);
  const ch = charsOf(st, st.cards[bear], getDef);
  assert.ok(ch.kw.has('indestructible') && ch.unblockable);
  ok(apply(st, 'a', { type: 'spellFx', iid: bolt, t: 'pump', p: 2, tt: -1, ref: { c: bear } }, ctx));
  assert.deepEqual(st.cards[bear].pump, { p: 2, t: -1 });
  ok(apply(st, 'a', { type: 'spellFx', iid: bolt, t: 'shield', ref: { p: 'a' } }, ctx));
  assert.ok(st.shields.some((x) => x.p === 'a'));
  assert.equal(apply(st, 'a', { type: 'spellFx', iid: bolt, t: 'grant', kw: [], ref: { c: bear } }, ctx).ok, false);
  // Al final del turno se van
  ok(apply(st, 'a', { type: 'endTurn' }, ctx));
  assert.ok(!st.cards[bear].gain?.length && !st.cards[bear].pump);
});
