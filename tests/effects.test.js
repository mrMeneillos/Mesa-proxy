import test from 'node:test';
import assert from 'node:assert/strict';
import { spellEffects, activatedAbilities, describe, matchTarget, xHint } from '../js/effects.js';
import { createGame, apply, phaseIndex } from '../js/engine.js';

const C = (id, name, type_line, oracle_text, extra = {}) => ({ id, name, type_line, oracle_text, kw: [], ...extra });
const D = {
  bolt: C('bolt', 'Lightning Bolt', 'Instant', 'Lightning Bolt deals 3 damage to any target.'),
  cspell: C('cspell', 'Counterspell', 'Instant', 'Counter target spell.'),
  leak: C('leak', 'Mana Leak', 'Instant', 'Counter target spell unless its controller pays {3}.'),
  murder: C('murder', 'Murder', 'Instant', 'Destroy target creature.'),
  wrath: C('wrath', 'Wrath of God', 'Sorcery', "Destroy all creatures. They can't be regenerated."),
  swords: C('swords', 'Swords to Plowshares', 'Instant', 'Exile target creature. Its controller gains life equal to its power.'),
  unsummon: C('unsummon', 'Unsummon', 'Instant', "Return target creature to its owner's hand."),
  div: C('div', 'Divination', 'Sorcery', 'Draw two cards.'),
  opt: C('opt', 'Opt', 'Instant', 'Scry 1.\nDraw a card.', { kw: ['Scry'] }),
  alarm: C('alarm', 'Raise the Alarm', 'Instant', 'Create two 1/1 white Soldier creature tokens.'),
  giant: C('giant', 'Giant Growth', 'Instant', 'Target creature gets +3/+3 until end of turn.'),
  helix: C('helix', 'Lightning Helix', 'Instant', 'Lightning Helix deals 3 damage to any target and you gain 3 life.'),
  abrade: C('abrade', 'Abrade', 'Instant', 'Choose one —\n• Abrade deals 3 damage to target creature.\n• Destroy target artifact.'),
  bear: C('bear', 'Grizzly Bears', 'Creature — Bear', '', { power: '2', toughness: '2' }),
  ogre: C('ogre', 'Gray Ogre', 'Creature — Ogre', '', { power: '2', toughness: '2' }),
  wall: C('wall', 'Darksteel Myr', 'Artifact Creature — Myr', 'Indestructible', { power: '0', toughness: '1', kw: ['Indestructible'] }),
  ring: C('ring', 'Sol Ring', 'Artifact', '{T}: Add {C}{C}.'),
  pyro: C('pyro', 'Prodigal Pyromancer', 'Creature — Human Wizard', '{T}: Prodigal Pyromancer deals 1 damage to any target.', { power: '1', toughness: '1' }),
  krenko: C('krenko', 'Krenko, Mob Boss', 'Legendary Creature — Goblin Warrior', '{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.', { power: '3', toughness: '3' }),
  jace: C('jace', 'Jace Beleren', 'Legendary Planeswalker — Jace', '+2: Each player draws a card.\n−1: Target player draws a card.\n−10: Target player mills twenty cards.', { loyalty: '3' }),
  stone: C('stone', 'Mind Stone', 'Artifact', '{T}: Add {C}.\n{1}, {T}, Sacrifice this artifact: Draw a card.'),
  mtn: C('mtn', 'Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)'),
};

// ---------- lector ----------

test('lector: hechizos habituales', () => {
  const fx = (id) => spellEffects(D[id]);
  assert.deepEqual(fx('bolt').fx.map((e) => [e.t, e.n]), [['damage', 3]]);
  assert.equal(fx('bolt').fx[0].tg.label, 'cualquier objetivo');
  assert.equal(fx('cspell').fx[0].t, 'counter');
  assert.equal(fx('leak').fx[0].unless, '{3}');
  assert.deepEqual(fx('murder').fx[0].tg.types, ['creature']);
  assert.deepEqual(fx('wrath').fx[0].all.types, ['creature']);
  assert.equal(fx('wrath').rest.length, 0); // «They can't be regenerated» no es nada que hacer
  assert.equal(fx('swords').rest.length, 1); // la parte de la vida se hace a mano
  assert.equal(fx('unsummon').fx[0].t, 'bounce');
  assert.deepEqual(fx('opt').fx.map((e) => e.t), ['scry', 'draw']);
  assert.deepEqual(fx('helix').fx.map((e) => e.t), ['damage', 'gain']);
  const tok = fx('alarm').fx[0];
  assert.deepEqual([tok.t, tok.n, tok.name, tok.pt], ['token', 2, 'Soldier', '1/1']);
  assert.ok(fx('abrade').modal);
  assert.equal(spellEffects(D.bear), null); // las criaturas no son hechizos con efectos
});

test('lector: habilidades activadas y costes', () => {
  const [ring] = activatedAbilities(D.ring);
  assert.ok(ring.mana && ring.cost.tap);
  const [pyro] = activatedAbilities(D.pyro);
  assert.equal(pyro.fx[0].t, 'damage');
  const jace = activatedAbilities(D.jace);
  assert.deepEqual(jace.map((a) => a.cost.loyalty), [2, -1, -10]);
  assert.equal(jace[2].fx[0].n, 20);
  const stone = activatedAbilities(D.stone);
  assert.ok(stone[1].cost.sacSelf && stone[1].cost.tap && stone[1].cost.mana === '{1}');
  assert.equal(activatedAbilities(D.krenko)[0].rest.length, 0);
  assert.equal(xHint(D.krenko.oracle_text), 'Goblin');
  assert.equal(activatedAbilities(D.bear).length, 0);
});

test('lector: descripción y objetivos', () => {
  assert.equal(describe(spellEffects(D.bolt).fx[0], 'Luis'), '3 de daño a Luis');
  assert.equal(describe(spellEffects(D.cspell).fx[0]), 'Contrarresta hechizo objetivo');
  const any = spellEffects(D.bolt).fx[0].tg;
  assert.ok(matchTarget(any, { player: { isMe: false } }));
  assert.ok(matchTarget(any, { card: { type_line: 'Creature — Bear', mine: false } }));
  assert.ok(!matchTarget(any, { card: { type_line: 'Artifact', mine: false } }));
  const sp = spellEffects(D.cspell).fx[0].tg;
  assert.ok(matchTarget(sp, { item: { ability: false, type_line: 'Instant' } }));
  assert.ok(!matchTarget(sp, { item: { ability: true } }));
});

// ---------- motor ----------

let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ctx = { getDef: (id) => D[id], addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === 'a', connected: () => true };
function ok(r) {
  assert.ok(r.ok, r.err);
  return r;
}
function setup() {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const st = createGame({ settings: { life: 20 }, seats: [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }], getDef: (id) => D[id], rng });
  for (const p of ['a', 'b']) {
    ok(apply(st, p, { type: 'keep', bottom: [] }, ctx));
  }
  return toMain(st);
}
// La partida empieza en la fase principal 1 de Ana: así se puede lanzar de todo (el momento se prueba en rules.test.js)
function toMain(st, pid = 'a') {
  st.turn.active = pid;
  st.turn.prio = pid;
  st.turn.phase = phaseIndex('main1');
  return st;
}
// Pone una carta nueva en una zona de un jugador
function give(st, pid, def, zone) {
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: zone, zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '' };
  st.zones[pid][zone].push(iid);
  return iid;
}
const passAll = (st) => {
  for (let k = 0; k < 4 && st.stack.length; k++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
};

test('motor: Rayo a un jugador y a una criatura (muere por daño letal)', () => {
  const st = setup();
  const b1 = give(st, 'a', 'bolt', 'hand');
  ok(apply(st, 'a', { type: 'cast', iid: b1, targets: [{ p: 'b' }] }, ctx));
  assert.match(st.stack[0].fxText, /3 de daño a Luis/);
  passAll(st);
  assert.equal(st.players[1].life, 17);
  const bear = give(st, 'b', 'bear', 'battlefield');
  const b2 = give(st, 'a', 'bolt', 'hand');
  ok(apply(st, 'a', { type: 'cast', iid: b2, targets: [{ c: bear }] }, ctx));
  passAll(st);
  assert.equal(st.cards[bear].z, 'graveyard');
  assert.ok(st.log.some((e) => /Grizzly Bears muere/.test(e.m)));
});

test('motor: responder con Contrarrestar quita el hechizo de la pila', () => {
  const st = setup();
  const div = give(st, 'a', 'div', 'hand');
  const cs = give(st, 'b', 'cspell', 'hand');
  const handA = st.zones.a.hand.length;
  ok(apply(st, 'a', { type: 'cast', iid: div }, ctx));
  assert.equal(st.turn.prio, 'b');
  const sid = st.stack[0].sid;
  ok(apply(st, 'b', { type: 'cast', iid: cs, targets: [{ s: sid }] }, ctx));
  passAll(st);
  // Antes de resolverse, Luis confirma si contrarresta
  const ch = st.pendingChoice.find((x) => x.kind === 'counter');
  assert.equal(ch.pid, 'b');
  assert.equal(st.stack.length, 2);
  ok(apply(st, 'b', { type: 'choose', id: ch.id, yes: true }, ctx));
  passAll(st);
  assert.equal(st.stack.length, 0);
  assert.equal(st.cards[div].z, 'graveyard');
  assert.equal(st.zones.a.hand.length, handA - 1); // Adivinación no llegó a robar
  assert.ok(st.log.some((e) => /contrarresta Divination/.test(e.m)));
});

test('motor: al resolverse un contrarrestar se pregunta; si dice que no, el hechizo sigue y se resuelve', () => {
  const st = setup();
  const div = give(st, 'a', 'div', 'hand');
  const cs = give(st, 'b', 'cspell', 'hand');
  const handA = st.zones.a.hand.length;
  ok(apply(st, 'a', { type: 'cast', iid: div }, ctx));
  ok(apply(st, 'b', { type: 'cast', iid: cs, targets: [{ s: st.stack[0].sid }] }, ctx));
  passAll(st);
  const ch = st.pendingChoice.find((x) => x.kind === 'counter');
  assert.match(ch.name, /Divination/);
  assert.equal(apply(st, 'a', { type: 'choose', id: ch.id, yes: false }, ctx).ok, false, 'decide el dueño del contrarrestar');
  ok(apply(st, 'b', { type: 'choose', id: ch.id, yes: false }, ctx));
  assert.equal(st.cards[cs].z, 'graveyard'); // Counterspell se resuelve sin contrarrestar
  assert.ok(st.log.some((e) => /no contrarresta Divination/.test(e.m)));
  passAll(st);
  assert.equal(st.stack.length, 0);
  assert.equal(st.zones.a.hand.length, handA - 1 + 2); // Adivinación sí roba
  // Si quien decide no responde, el anfitrión sigue y se contrarresta
  const div2 = give(st, 'a', 'div', 'hand');
  const cs2 = give(st, 'b', 'cspell', 'hand');
  ok(apply(st, 'a', { type: 'cast', iid: div2 }, ctx));
  ok(apply(st, 'b', { type: 'cast', iid: cs2, targets: [{ s: st.stack[0].sid }] }, ctx));
  passAll(st);
  ok(apply(st, 'a', { type: 'settle' }, ctx));
  assert.equal(st.cards[div2].z, 'graveyard');
  assert.equal(st.stack.length, 0);
});

test('motor: Mana Leak avisa en vez de contrarrestar', () => {
  const st = setup();
  const div = give(st, 'a', 'div', 'hand');
  const lk = give(st, 'b', 'leak', 'hand');
  ok(apply(st, 'a', { type: 'cast', iid: div }, ctx));
  ok(apply(st, 'b', { type: 'cast', iid: lk, targets: [{ s: st.stack[0].sid }] }, ctx));
  ok(apply(st, 'a', { type: 'pass' }, ctx));
  assert.equal(st.stack.length, 1); // Divination sigue en la pila
  assert.ok(st.log.some((e) => e.k === 'warn' && /no paga \{3\}/.test(e.m)));
});

test('motor: fichas, Ira de Dios, indestructible, Crecimiento gigante y X', () => {
  const st = setup();
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'alarm', 'hand') }, ctx));
  passAll(st);
  const soldiers = st.zones.a.battlefield.filter((i) => st.cards[i].tok);
  assert.equal(soldiers.length, 2);
  // Crecimiento gigante salva al oso de 3 de daño
  const bear = give(st, 'b', 'bear', 'battlefield');
  ok(apply(st, 'b', { type: 'cast', iid: give(st, 'b', 'giant', 'hand'), targets: [{ c: bear }] }, ctx));
  passAll(st);
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), targets: [{ c: bear }] }, ctx));
  passAll(st);
  assert.equal(st.cards[bear].z, 'battlefield');
  assert.equal(st.cards[bear].dmg, 3);
  // Krenko con X = 3
  const kr = give(st, 'a', 'krenko', 'battlefield');
  ok(apply(st, 'a', { type: 'activate', iid: kr, idx: 0, x: 3 }, ctx));
  assert.ok(st.cards[kr].tapped);
  passAll(st);
  assert.equal(st.zones.a.battlefield.filter((i) => st.cards[i].def.startsWith('tok-goblin')).length, 3);
  // Ira de Dios: todo muere salvo lo indestructible; las fichas desaparecen
  const myr = give(st, 'b', 'wall', 'battlefield');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'wrath', 'hand') }, ctx));
  passAll(st);
  assert.deepEqual(st.zones.a.battlefield.map((i) => st.cards[i].def), []);
  assert.deepEqual(st.zones.b.battlefield, [myr]);
  assert.equal(st.cards[bear].z, 'graveyard');
});

test('motor: maná sin pila, lealtad, sacrificar y avisos', () => {
  const st = setup();
  const ring = give(st, 'a', 'ring', 'battlefield');
  ok(apply(st, 'a', { type: 'activate', iid: ring, idx: 0 }, ctx));
  assert.equal(st.stack.length, 0);
  assert.ok(st.cards[ring].tapped);
  // Ya girada: no se deja (salvo forzándolo, con aviso)
  assert.match(apply(st, 'a', { type: 'activate', iid: ring, idx: 0 }, ctx).err, /Sol Ring ya está girada/);
  ok(apply(st, 'a', { type: 'activate', iid: ring, idx: 0, force: true }, ctx));
  assert.ok(st.log.some((e) => e.k === 'warn' && /ya estaba girada/.test(e.m)));
  const jace = give(st, st.turn.active, 'jace', 'battlefield');
  st.cards[jace].ctr = { loyalty: 3 };
  const P = st.turn.active;
  const O = P === 'a' ? 'b' : 'a';
  ok(apply(st, P, { type: 'activate', iid: jace, idx: 1, targets: [{ p: O }] }, ctx));
  assert.equal(st.cards[jace].ctr.loyalty, 2);
  const libO = st.zones[O].library.length;
  passAll(st);
  assert.equal(st.zones[O].library.length, libO - 1);
  const stone = give(st, 'a', 'stone', 'battlefield');
  ok(apply(st, 'a', { type: 'activate', iid: stone, idx: 1 }, ctx));
  assert.equal(st.cards[stone].z, 'graveyard');
  assert.equal(st.stack.length, 1);
});

test('motor: Opt espera a que coloques la carta antes de robar', () => {
  const st = setup();
  const hand = st.zones.a.hand.length;
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'opt', 'hand') }, ctx));
  const r = apply(st, st.turn.prio, { type: 'pass' }, ctx);
  const priv = r.priv.find((p) => p.to === 'a' && p.msg.kind === 'look');
  assert.ok(priv, 'Ana recibe las cartas para adivinar');
  assert.equal(st.zones.a.hand.length, hand); // aún no ha robado
  const top = priv.msg.iids[0];
  ok(apply(st, 'a', { type: 'arrange', top: [], bottom: [top], grave: [], hand: [] }, ctx));
  assert.equal(st.zones.a.hand.length, hand + 1);
  assert.ok(!st.zones.a.hand.includes(top)); // robó la siguiente, no la que mandó al fondo
});

test('motor: modal con efectos desmarcados y lanzar sin efectos', () => {
  const st = setup();
  const bear = give(st, 'b', 'bear', 'battlefield');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'abrade', 'hand'), targets: [{ c: bear }], off: [1] }, ctx));
  assert.equal(st.stack[0].fx.length, 1);
  passAll(st);
  assert.equal(st.cards[bear].z, 'graveyard');
  ok(apply(st, 'a', { type: 'cast', iid: give(st, 'a', 'bolt', 'hand'), auto: false }, ctx));
  assert.equal(st.stack[0].fx, undefined);
  passAll(st);
  assert.equal(st.players[1].life, 20);
});
