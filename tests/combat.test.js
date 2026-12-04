import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, phaseIndex } from '../js/engine.js';

const C = (id, name, p, t, kw = [], type = 'Creature — Beast') => ({ id, name, type_line: type, oracle_text: kw.join(', '), power: String(p), toughness: String(t), kw, mana_cost: '' });
const D = {
  mtn: { id: 'mtn', name: 'Mountain', type_line: 'Basic Land — Mountain', oracle_text: '' },
  bear: C('bear', 'Grizzly Bears', 2, 2),
  ogre: C('ogre', 'Gray Ogre', 3, 3),
  angel: C('angel', 'Serra Angel', 4, 4, ['Flying', 'Vigilance']),
  troll: C('troll', 'Craw Wurm', 5, 5, ['Trample']),
  knight: C('knight', 'White Knight', 2, 2, ['First strike']),
  snake: C('snake', 'Deathtouch Snake', 1, 1, ['Deathtouch']),
  priest: C('priest', 'Lifelink Priest', 2, 2, ['Lifelink']),
  goblin: C('goblin', 'Menace Goblin', 2, 2, ['Menace']),
  krenko: C('krenko', 'Krenko, Mob Boss', 3, 3, [], 'Legendary Creature — Goblin Warrior'),
  raph: { ...C('raph', 'Raphael, the Muscle', 4, 4, [], 'Legendary Creature — Mutant Ninja Turtle'), oracle_text: 'Double all damage that creatures you control with counters on them would deal.\nWhen Raphael enters, create a Mutagen token.' },
  jace: { id: 'jace', name: 'Jace Beleren', type_line: 'Legendary Planeswalker — Jace', oracle_text: '', loyalty: '3' },
};
let seed = 11;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ctx = { getDef: (id) => D[id], addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === 'a', connected: () => true };
const ok = (r) => (assert.ok(r.ok, r.err), r);

// Partida a dos en el paso de declarar atacantes del jugador activo
function setup() {
  const deck = { main: [{ id: 'mtn', n: 30 }] };
  const st = createGame({ settings: { life: 20, mana: false }, seats: [{ id: 'a', name: 'Ana', deck }, { id: 'b', name: 'Luis', deck }], getDef: (id) => D[id], rng });
  for (const p of ['a', 'b']) ok(apply(st, p, { type: 'keep', bottom: [] }, ctx));
  const P = st.turn.active;
  const O = P === 'a' ? 'b' : 'a';
  ok(apply(st, P, { type: 'phase', to: phaseIndex('attack') }, ctx));
  return { st, P, O, pl: (id) => st.players.find((x) => x.id === id) };
}
function give(st, pid, def, extra = {}) {
  const iid = 'c' + st.nid++;
  st.cards[iid] = { iid, def, owner: pid, ctrl: pid, z: 'battlefield', zp: pid, tapped: false, face: 0, down: false, ctr: {}, tok: false, sick: false, att: false, blk: false, note: '', ...extra };
  st.zones[pid].battlefield.push(iid);
  return iid;
}
const phase = (st) => st.turn.phase;
const where = (st, iid) => st.cards[iid].z;

test('ataque sin bloqueadores posibles: el daño se hace solo', () => {
  const { st, P, O, pl } = setup();
  const bear = give(st, P, 'bear');
  ok(apply(st, P, { type: 'attack', iid: bear }, ctx));
  assert.deepEqual(st.cards[bear].attTo, { p: O });
  assert.ok(st.cards[bear].tapped);
  ok(apply(st, P, { type: 'next' }, ctx)); // a bloqueos: Luis no tiene criaturas → daño directo
  assert.equal(phase(st), phaseIndex('damage'));
  assert.equal(pl(O).life, 18);
  ok(apply(st, P, { type: 'next' }, ctx)); // fin de combate
  assert.equal(st.cards[bear].att, false);
  assert.equal(st.combat, null);
});

test('el defensor decide: bloquear (muere el oso) o recibir el daño', () => {
  const { st, P, O, pl } = setup();
  const ogre = give(st, P, 'ogre');
  const bear = give(st, O, 'bear');
  ok(apply(st, P, { type: 'attack', iid: ogre }, ctx));
  ok(apply(st, P, { type: 'next' }, ctx));
  assert.equal(phase(st), phaseIndex('block'));
  assert.deepEqual(st.combat.asked, [O]);
  const r = apply(st, P, { type: 'next' }, ctx);
  assert.equal(r.ok, false); // el atacante espera a que Luis decida
  assert.match(r.err, /Esperando/);
  ok(apply(st, O, { type: 'blocks', assign: { [bear]: ogre } }, ctx));
  assert.equal(phase(st), phaseIndex('damage')); // el daño se hizo solo
  assert.equal(where(st, bear), 'graveyard');
  assert.equal(where(st, ogre), 'battlefield');
  assert.equal(st.cards[ogre].dmg, 2);
  assert.equal(pl(O).life, 20);
});

test('no bloquear: se recibe el daño; seguir sin esperar con force', () => {
  const { st, P, O, pl } = setup();
  const ogre = give(st, P, 'ogre');
  give(st, O, 'bear');
  ok(apply(st, P, { type: 'attack', iid: ogre }, ctx));
  ok(apply(st, P, { type: 'next' }, ctx));
  ok(apply(st, O, { type: 'blocks', assign: {} }, ctx));
  assert.equal(pl(O).life, 17);
  // Otro combate: el atacante sigue sin esperar
  const { st: st2, P: P2, O: O2, pl: pl2 } = setup();
  const o2 = give(st2, P2, 'ogre');
  give(st2, O2, 'bear');
  ok(apply(st2, P2, { type: 'attack', iid: o2 }, ctx));
  ok(apply(st2, P2, { type: 'next' }, ctx));
  ok(apply(st2, P2, { type: 'next', force: true }, ctx));
  assert.equal(pl2(O2).life, 17);
});

test('arrollar, dañar primero, toque mortal y vínculo vital', () => {
  // Arrollar: 5 contra un oso 2/2 → 3 al jugador
  let s = setup();
  const troll = give(s.st, s.P, 'troll');
  let bear = give(s.st, s.O, 'bear');
  ok(apply(s.st, s.P, { type: 'attack', iid: troll }, ctx));
  ok(apply(s.st, s.P, { type: 'next' }, ctx));
  ok(apply(s.st, s.O, { type: 'blocks', assign: { [bear]: troll } }, ctx));
  // Con arrollar, su controlador reparte (panel «Repartir daño»): aquí, el reparto automático
  assert.equal(s.st.dmgSplit.need[0].src, troll);
  ok(apply(s.st, s.P, { type: 'split', iid: troll, auto: true }, ctx));
  assert.equal(s.pl(s.O).life, 17);
  assert.equal(where(s.st, bear), 'graveyard');
  // Dañar primero: el caballero mata al oso antes de que este le haga daño
  s = setup();
  const knight = give(s.st, s.P, 'knight');
  bear = give(s.st, s.O, 'bear');
  ok(apply(s.st, s.P, { type: 'attack', iid: knight }, ctx));
  ok(apply(s.st, s.P, { type: 'next' }, ctx));
  ok(apply(s.st, s.O, { type: 'blocks', assign: { [bear]: knight } }, ctx));
  assert.equal(where(s.st, bear), 'graveyard');
  assert.equal(where(s.st, knight), 'battlefield');
  assert.ok(!s.st.cards[knight].dmg);
  // Toque mortal: la serpiente 1/1 mata al ogro 3/3 (y muere)
  s = setup();
  const snake = give(s.st, s.P, 'snake');
  const ogre = give(s.st, s.O, 'ogre');
  ok(apply(s.st, s.P, { type: 'attack', iid: snake }, ctx));
  ok(apply(s.st, s.P, { type: 'next' }, ctx));
  ok(apply(s.st, s.O, { type: 'blocks', assign: { [ogre]: snake } }, ctx));
  assert.equal(where(s.st, ogre), 'graveyard');
  assert.equal(where(s.st, snake), 'graveyard');
  // Vínculo vital sin bloquear
  s = setup();
  const priest = give(s.st, s.P, 'priest');
  ok(apply(s.st, s.P, { type: 'attack', iid: priest }, ctx));
  ok(apply(s.st, s.P, { type: 'next' }, ctx));
  assert.equal(s.pl(s.P).life, 22);
  assert.equal(s.pl(s.O).life, 18);
});

test('daño de comandante y ataque a un planeswalker', () => {
  const { st, P, O, pl } = setup();
  const kr = give(st, P, 'krenko', { cmd: true });
  const jace = give(st, O, 'jace', { ctr: { loyalty: 3 } });
  const bear = give(st, P, 'bear');
  ok(apply(st, P, { type: 'attack', iid: kr, to: { p: O } }, ctx));
  ok(apply(st, P, { type: 'attack', iid: bear, to: { c: jace } }, ctx));
  ok(apply(st, P, { type: 'next' }, ctx));
  assert.equal(pl(O).life, 17);
  assert.equal(pl(O).cmdDmg[kr], 3);
  assert.equal(st.cards[jace].ctr.loyalty, 1);
});

test('volar: el bloqueo ilegal no se deja (salvo forzándolo, con aviso); atacar con mareo se pregunta', () => {
  const { st, P, O } = setup();
  const angel = give(st, P, 'angel');
  const gob = give(st, P, 'goblin', { sick: true });
  const bear = give(st, O, 'bear');
  ok(apply(st, P, { type: 'attack', iid: angel }, ctx));
  assert.equal(st.cards[angel].tapped, false); // vigilancia
  const r0 = apply(st, P, { type: 'attack', iid: gob }, ctx);
  assert.equal(r0.ok, false);
  assert.match(r0.err, /mareo de invocación/);
  ok(apply(st, P, { type: 'attack', iid: gob, force: true }, ctx));
  assert.ok(st.log.some((e) => e.k === 'warn' && /mareo/.test(e.m)));
  ok(apply(st, P, { type: 'next' }, ctx));
  const r = apply(st, O, { type: 'blocks', assign: { [bear]: angel } }, ctx);
  assert.equal(r.ok, false);
  assert.match(r.err, /Grizzly Bears no puede bloquear a Serra Angel: vuela/);
  assert.equal(st.cards[bear].blk, false);
  ok(apply(st, O, { type: 'blocks', assign: { [bear]: angel }, force: true }, ctx));
  assert.ok(st.log.some((e) => e.k === 'warn' && /vuela/.test(e.m)));
});

test('pasar el turno se para en los bloqueos si el defensor tiene que decidir', () => {
  const { st, P, O, pl } = setup();
  const ogre = give(st, P, 'ogre');
  give(st, O, 'bear');
  ok(apply(st, P, { type: 'attack', iid: ogre }, ctx));
  ok(apply(st, P, { type: 'endTurn' }, ctx));
  assert.equal(phase(st), phaseIndex('block'));
  assert.equal(st.turn.active, P);
  ok(apply(st, O, { type: 'blocks', assign: {} }, ctx));
  assert.equal(pl(O).life, 17);
});

test('atacar: solo en tu turno, al declarar atacantes, y sin girar, mareo, defensor ni «no puede atacar»', () => {
  const { st, P, O } = setup();
  const bear = give(st, O, 'bear');
  const r1 = apply(st, O, { type: 'attack', iid: bear }, ctx);
  assert.equal(r1.ok, false);
  assert.match(r1.err, /Solo se ataca en tu turno/);
  const ogre = give(st, P, 'ogre', { tapped: true });
  assert.match(apply(st, P, { type: 'attack', iid: ogre }, ctx).err, /está girada/);
  const fresh = give(st, P, 'ogre');
  ok(apply(st, P, { type: 'next' }, ctx)); // bloqueos: ya no se añaden atacantes
  assert.match(apply(st, P, { type: 'attack', iid: fresh }, ctx).err, /paso de declarar atacantes/);
  // Forzándolo se hace y se avisa a todos
  ok(apply(st, P, { type: 'attack', iid: fresh, force: true }, ctx));
  assert.ok(st.log.some((e) => e.k === 'warn' && /fuera de su paso/.test(e.m)));
  // Sin «Aplicar las reglas» solo se avisa
  st.settings.rules = false;
  ok(apply(st, O, { type: 'attack', iid: bear }, ctx));
  assert.ok(st.log.some((e) => e.k === 'warn' && /en el turno de otro jugador/.test(e.m)));
});

test('Raphael: las criaturas con contadores hacen el doble; «Duplicar su daño» y «Repetir su daño» a mano', () => {
  const { st, P, O, pl } = setup();
  give(st, P, 'raph', { sick: true });
  const bear = give(st, P, 'bear', { ctr: { '+1/+1': 1 } }); // 3/3 con un contador
  const ogre = give(st, P, 'ogre'); // sin contadores: daño normal
  ok(apply(st, P, { type: 'attack', iid: bear }, ctx));
  ok(apply(st, P, { type: 'attack', iid: ogre }, ctx));
  ok(apply(st, P, { type: 'next' }, ctx));
  assert.equal(pl(O).life, 20 - 6 - 3);
  // Repetir el daño del oso: lo mismo otra vez (sin volver a duplicarlo)
  ok(apply(st, P, { type: 'redamage', iid: bear }, ctx));
  assert.equal(pl(O).life, 20 - 6 - 3 - 6);
  assert.match(st.log.at(-1).m, /repite el daño de Grizzly Bears: 6 a Luis/);
  assert.equal(st.combatFx.hits.length, 1);
  // Una criatura que no ha hecho daño no puede repetirlo
  const other = give(st, P, 'bear');
  assert.equal(apply(st, P, { type: 'redamage', iid: other }, ctx).ok, false);
  // Duplicar a mano (hasta el final del turno)
  ok(apply(st, P, { type: 'double', iid: other }, ctx));
  assert.equal(st.cards[other].dbl, true);
  ok(apply(st, P, { type: 'double', iid: other }, ctx));
  assert.equal(st.cards[other].dbl, undefined);
});

test('«Duplicar su daño» se aplica al combate y se quita al acabar el turno', () => {
  const { st, P, O, pl } = setup();
  const ogre = give(st, P, 'ogre');
  ok(apply(st, P, { type: 'double', iid: ogre }, ctx));
  ok(apply(st, P, { type: 'attack', iid: ogre }, ctx));
  ok(apply(st, P, { type: 'next' }, ctx));
  assert.equal(pl(O).life, 14);
  for (let k = 0; k < 8 && st.turn.active === P; k++) ok(apply(st, P, { type: 'next' }, ctx));
  assert.equal(st.cards[ogre].dbl, undefined);
});
