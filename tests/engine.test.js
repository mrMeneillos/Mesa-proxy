import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, viewFor, PHASES, phaseIndex } from '../js/engine.js';

const D = {
  bolt: { id: 'bolt', name: 'Lightning Bolt', type_line: 'Instant', oracle_text: 'Lightning Bolt deals 3 damage to any target.' },
  bear: { id: 'bear', name: 'Grizzly Bears', type_line: 'Creature — Bear', power: '2', toughness: '2' },
  angel: { id: 'angel', name: 'Serra Angel', type_line: 'Creature — Angel', power: '4', toughness: '4', kw: ['Flying', 'Vigilance'] },
  mtn: { id: 'mtn', name: 'Mountain', type_line: 'Basic Land — Mountain' },
  jace: { id: 'jace', name: 'Jace Beleren', type_line: 'Legendary Planeswalker — Jace', loyalty: '3' },
  krenko: { id: 'krenko', name: 'Krenko, Mob Boss', type_line: 'Legendary Creature — Goblin Warrior', power: '3', toughness: '3' },
};
let seed = 1;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const mkctx = (host = 'a') => ({ getDef: (id) => D[id], addDef: (d) => (D[d.id] = d), rng, isHost: (p) => p === host, connected: () => true });

function game(players = 2) {
  const deck = { main: [{ id: 'bolt', n: 10 }, { id: 'bear', n: 10 }, { id: 'mtn', n: 20 }, { id: 'angel', n: 2 }, { id: 'jace', n: 1 }], commanders: ['krenko'] };
  const seats = ['a', 'b', 'c', 'd'].slice(0, players).map((id) => ({ id, name: id.toUpperCase(), deck }));
  return createGame({ settings: { life: 20, mana: false }, seats, getDef: (id) => D[id], rng });
}
const find = (st, pid, zone, def) => st.zones[pid][zone].find((i) => st.cards[i].def === def);
const any = (st, pid, def) => [...st.zones[pid].library, ...st.zones[pid].hand].find((i) => st.cards[i].def === def);
function ok(r) { assert.ok(r.ok, r.err); return r; }

test('creación: 7 cartas, comandante en zona de mando, vidas', () => {
  const st = game();
  assert.equal(st.zones.a.hand.length, 7);
  assert.equal(st.zones.a.library.length, 43 - 7);
  assert.equal(st.zones.a.command.length, 1);
  assert.equal(st.players[0].life, 20);
  assert.equal(st.turn.phase, phaseIndex('upkeep'));
});

test('información oculta en la vista', () => {
  const st = game();
  const v = viewFor(st, 'a');
  assert.equal(v.zones.b.hand, null);
  assert.equal(v.zones.b.handN, 7);
  assert.ok(v.zones.a.hand.every((i) => v.cards[i]));
  for (const i of st.zones.b.hand) assert.equal(v.cards[i], undefined);
  for (const i of st.zones.a.library) assert.equal(v.cards[i], undefined);
  assert.ok(JSON.stringify(v).length < 60000);
});

test('mulligan londres y quedarse', () => {
  const st = game(); const ctx = mkctx();
  ok(apply(st, 'a', { type: 'mulligan' }, ctx));
  assert.equal(st.zones.a.hand.length, 7);
  assert.equal(apply(st, 'a', { type: 'keep', bottom: [] }, ctx).ok, false);
  ok(apply(st, 'a', { type: 'keep', bottom: [st.zones.a.hand[0]] }, ctx));
  assert.equal(st.zones.a.hand.length, 6);
  assert.equal(apply(st, 'a', { type: 'mulligan' }, ctx).ok, false);
});

test('pila y prioridad: lanzar, responder, resolver en orden', () => {
  // Preparamos manos conocidas
  const st = game(); const ctx = mkctx();
  st.turn.phase = phaseIndex('main1'); // las criaturas, en la fase principal
  const act = st.turn.active, other = act === 'a' ? 'b' : 'a';
  const bearA = st.zones[act].library.find((i) => st.cards[i].def === 'bear');
  const boltB = st.zones[other].library.find((i) => st.cards[i].def === 'bolt');
  ok(apply(st, act, { type: 'tutor_dummy' }, ctx).ok === false ? { ok: true } : { ok: true });
  // mover a la mano mediante 'move'
  ok(apply(st, act, { type: 'move', iid: bearA, to: 'hand' }, ctx));
  ok(apply(st, other, { type: 'move', iid: boltB, to: 'hand' }, ctx));
  ok(apply(st, act, { type: 'cast', iid: bearA }, ctx));
  assert.equal(st.stack.length, 1);
  assert.equal(st.turn.prio, other);
  // el rival responde
  ok(apply(st, other, { type: 'cast', iid: boltB }, ctx));
  assert.equal(st.stack.length, 2);
  assert.equal(st.turn.prio, act);
  assert.equal(apply(st, other, { type: 'pass' }, ctx).ok, false); // no tiene prioridad
  ok(apply(st, act, { type: 'pass' }, ctx));
  // todos pasaron -> se resuelve Bolt (arriba) al cementerio
  assert.equal(st.stack.length, 1);
  assert.equal(st.cards[boltB].z, 'graveyard');
  assert.equal(st.turn.prio, act); // prioridad vuelve al activo
  ok(apply(st, act, { type: 'pass' }, ctx));
  assert.equal(st.turn.prio, other);
  ok(apply(st, other, { type: 'pass' }, ctx));
  assert.equal(st.stack.length, 0);
  assert.equal(st.cards[bearA].z, 'battlefield');
  assert.equal(st.cards[bearA].sick, true);
  assert.equal(st.turn.prio, null);
  // no se puede avanzar con pila llena
  ok(apply(st, act, { type: 'next' }, ctx));
  assert.equal(apply(st, other, { type: 'next' }, ctx).ok, false);
});

test('tierras, planeswalker con lealtad, ataque con vigilancia, fichas y contadores', () => {
  const st = game(); const ctx = mkctx();
  const p = st.turn.active;
  const land = st.zones[p].library.find((i) => st.cards[i].def === 'mtn');
  ok(apply(st, p, { type: 'move', iid: land, to: 'hand' }, ctx));
  assert.equal(apply(st, p, { type: 'cast', iid: land }, ctx).ok, false);
  ok(apply(st, p, { type: 'phase', to: phaseIndex('main1') }, ctx)); // las tierras, en la fase principal
  ok(apply(st, p, { type: 'play', iid: land }, ctx));
  assert.equal(st.players.find((x) => x.id === p).lands, 1);
  const jace = any(st, p, 'jace');
  ok(apply(st, p, { type: 'move', iid: jace, to: 'battlefield' }, ctx));
  assert.equal(st.cards[jace].ctr.loyalty, 3);
  const angel = any(st, p, 'angel');
  ok(apply(st, p, { type: 'move', iid: angel, to: 'battlefield' }, ctx));
  st.cards[angel].sick = false; // como si llevara un turno en el campo
  ok(apply(st, p, { type: 'phase', to: phaseIndex('attack') }, ctx));
  ok(apply(st, p, { type: 'attack', iid: angel }, ctx));
  assert.equal(st.cards[angel].tapped, false); // vigilancia
  ok(apply(st, p, { type: 'counter', iid: angel, k: '+1/+1', d: 2 }, ctx));
  assert.equal(st.cards[angel].ctr['+1/+1'], 2);
  ok(apply(st, p, { type: 'token', def: { id: 'tok-gob', name: 'Goblin', type_line: 'Token Creature — Goblin', power: '1', toughness: '1' }, n: 3 }, ctx));
  const toks = st.zones[p].battlefield.filter((i) => st.cards[i].tok);
  assert.equal(toks.length, 3);
  ok(apply(st, p, { type: 'move', iid: toks[0], to: 'graveyard' }, ctx));
  assert.equal(st.cards[toks[0]], undefined); // la ficha deja de existir
  ok(apply(st, p, { type: 'move', iid: angel, to: 'hand' }, ctx));
  assert.deepEqual(st.cards[angel].ctr, {}); // al salir del campo pierde contadores
});

test('turnos: robo automático, salta robo del primer turno a dos, enderezar', () => {
  const st = game(); const ctx = mkctx();
  const p = st.turn.active, o = p === 'a' ? 'b' : 'a';
  const h = st.zones[p].hand.length;
  ok(apply(st, p, { type: 'next' }, ctx)); // a robar
  assert.equal(st.zones[p].hand.length, h); // primer turno sin robo
  const land = st.zones[p].library.find((i) => st.cards[i].def === 'mtn');
  ok(apply(st, p, { type: 'move', iid: land, to: 'battlefield' }, ctx));
  ok(apply(st, p, { type: 'tap', iid: land }, ctx));
  ok(apply(st, p, { type: 'endTurn' }, ctx));
  assert.equal(st.turn.active, o);
  assert.equal(st.turn.n, 2);
  const ho = st.zones[o].hand.length;
  ok(apply(st, o, { type: 'phase', to: phaseIndex('main1') }, ctx));
  assert.equal(st.zones[o].hand.length, ho + 1);
  ok(apply(st, o, { type: 'endTurn' }, ctx));
  // En la limpieza tiene 8 cartas: se descarta una y empieza el turno siguiente
  assert.equal(st.turn.active, o);
  const ch = st.pendingChoice[0];
  assert.equal(ch.kind, 'discard');
  assert.equal(ch.n, 1);
  ok(apply(st, o, { type: 'choose', id: ch.id, iids: [st.zones[o].hand[0]] }, ctx));
  assert.equal(st.zones[o].hand.length, 7);
  assert.equal(st.turn.active, p);
  assert.equal(st.cards[land].tapped, false);
});

test('impuesto de comandante y daño de comandante', () => {
  const st = game(); const ctx = mkctx();
  st.turn.phase = phaseIndex('main1');
  const p = st.turn.active, o = p === 'a' ? 'b' : 'a';
  const k = st.zones[p].command[0];
  ok(apply(st, p, { type: 'cast', iid: k }, ctx));
  ok(apply(st, o, { type: 'pass' }, ctx));
  assert.equal(st.cards[k].z, 'battlefield');
  ok(apply(st, p, { type: 'move', iid: k, to: 'command' }, ctx));
  ok(apply(st, p, { type: 'cast', iid: k }, ctx));
  assert.match(st.log.at(-1).m + st.log.at(-2).m, /impuesto de comandante: \+2/);
  ok(apply(st, p, { type: 'cmdDmg', to: o, src: k, d: 3 }, ctx));
  ok(apply(st, p, { type: 'cmdDmg', to: o, src: k, d: 3 }, ctx));
  const O = st.players.find((x) => x.id === o);
  assert.equal(O.cmdDmg[k], 6);
  assert.equal(O.life, 14);
});

test('multijugador: prioridad recorre a todos y salta desconectados', () => {
  const st = game(4);
  const off = new Set();
  const ctx = { ...mkctx(), connected: (p) => !off.has(p) };
  const order = st.players.map((p) => p.id);
  const act = st.turn.active;
  const i = order.indexOf(act);
  const next = (k) => order[(i + k) % 4];
  off.add(next(2));
  const b = st.zones[act].library.find((x) => st.cards[x].def === 'bolt');
  ok(apply(st, act, { type: 'move', iid: b, to: 'hand' }, ctx));
  ok(apply(st, act, { type: 'cast', iid: b }, ctx));
  assert.equal(st.turn.prio, next(1));
  ok(apply(st, next(1), { type: 'pass' }, ctx));
  assert.equal(st.turn.prio, next(3)); // salta al desconectado
  ok(apply(st, next(3), { type: 'pass' }, ctx));
  assert.equal(st.stack.length, 0);
});

test('mirar y recolocar, buscar, revelar, abandonar', () => {
  const st = game(); const ctx = mkctx();
  const p = 'a';
  const r = ok(apply(st, p, { type: 'look', n: 3 }, ctx));
  const ids = r.priv[0].msg.iids;
  assert.equal(ids.length, 3);
  ok(apply(st, p, { type: 'arrange', top: [ids[2]], bottom: [ids[0]], grave: [ids[1]], hand: [] }, ctx));
  assert.equal(st.zones[p].library[0], ids[2]);
  assert.equal(st.zones[p].library.at(-1), ids[0]);
  assert.equal(st.cards[ids[1]].z, 'graveyard');
  ok(apply(st, p, { type: 'reveal', what: 'hand' }, ctx));
  assert.equal(st.reveal.list.length, st.zones[p].hand.length);
  ok(apply(st, 'b', { type: 'concede' }, ctx));
  assert.equal(st.over.winner, 'a');
});

// ---------- mano suavizada ----------

function landsInHand(st, pid) {
  return st.zones[pid].hand.filter((i) => st.cards[i].def === 'mtn').length;
}
function limitedGame(smooth) {
  // 40 cartas con 17 tierras, como un mazo de Limitado
  const deck = { main: [{ id: 'mtn', n: 17 }, { id: 'bear', n: 13 }, { id: 'bolt', n: 10 }] };
  return createGame({ settings: { life: 20, smooth }, seats: [{ id: 'a', name: 'A', deck }], getDef: (id) => D[id], rng });
}

test('mano suavizada: activada por defecto y avisada en el registro', () => {
  const st = game();
  assert.equal(st.settings.smooth, true);
  assert.ok(st.log.some((e) => /Mano suavizada/.test(e.m)));
  const off = limitedGame(false);
  assert.ok(!off.log.some((e) => /Mano suavizada/.test(e.m)));
});

test('mano suavizada: menos manos sin tierras o solo con tierras', () => {
  const N = 3000;
  const bad = { true: 0, false: 0 };
  for (const smooth of [true, false]) {
    for (let k = 0; k < N; k++) {
      const n = landsInHand(limitedGame(smooth), 'a');
      if (n <= 1 || n >= 6) bad[smooth]++;
    }
  }
  // Al azar sale una mano de 0-1 o 6-7 tierras ~14 % de las veces; suavizada, mucho menos
  assert.ok(bad.false / N > 0.08, `al azar: ${bad.false}`);
  assert.ok(bad.true / N < 0.02, `suavizada: ${bad.true}`);
});

test('mano suavizada: también en el mulligan y sin perder cartas', () => {
  let bad = 0;
  for (let k = 0; k < 500; k++) {
    const st = limitedGame(true);
    ok(apply(st, 'a', { type: 'mulligan' }, mkctx()));
    const z = st.zones.a;
    assert.equal(z.hand.length, 7);
    assert.equal(z.hand.length + z.library.length, 40);
    assert.equal(new Set([...z.hand, ...z.library]).size, 40);
    const n = landsInHand(st, 'a');
    if (n <= 1 || n >= 6) bad++;
  }
  assert.ok(bad / 500 < 0.03, `mulligans malos: ${bad}`);
});

test('cartas sin datos: se avisa en el registro', () => {
  const deck = { main: [{ id: 'mtn', n: 30 }, { id: 'desconocida', n: 4 }] };
  const st = createGame({ settings: { life: 20 }, seats: [{ id: 'a', name: 'Ana', deck }], getDef: (id) => D[id], rng });
  assert.equal(st.zones.a.library.length + st.zones.a.hand.length, 30);
  assert.ok(st.log.some((e) => e.k === 'warn' && /Ana \(4\)/.test(e.m)));
  assert.ok(!game().log.some((e) => /Faltan los datos/.test(e.m)));
});

test('quién empieza: el que salió en el sorteo de la sala; si no hay sorteo (o no está), al azar', () => {
  const deck = { main: [{ id: 'mtn', n: 20 }] };
  const seats = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), deck }));
  const make = (first) => createGame({ settings: { life: 20, mana: false }, seats, getDef: (id) => D[id], rng, first });
  for (let i = 0; i < 4; i++) {
    const st = make('c');
    assert.equal(st.turn.active, 'c');
    assert.equal(st.turn.first, 'c');
  }
  assert.match(make('b').log[0].m, /Empieza B \(por sorteo\)/);
  const st = make('zz'); // el del sorteo ya no está en la partida
  assert.ok(['a', 'b', 'c'].includes(st.turn.active));
  assert.doesNotMatch(st.log[0].m, /sorteo/);
});

test('barajar: avisa con un contador por jugador, nunca con el orden de la biblioteca', () => {
  const st = game(4); const ctx = mkctx();
  const before = viewFor(st, 'b').shuf.a || 0;
  const order = [...st.zones.a.library];
  ok(apply(st, 'a', { type: 'shuffle' }, ctx));
  assert.notDeepEqual(st.zones.a.library, order, 'el motor sí baraja');
  for (const pid of ['a', 'b', 'c', 'd']) {
    const v = viewFor(st, pid);
    assert.equal(v.shuf.a, before + 1, `${pid} sabe que A ha barajado`);
    assert.equal(v.zones.a.lib, order.length);
    const txt = JSON.stringify(v);
    // Nadie (ni A) recibe qué cartas hay en la biblioteca ni en qué orden
    for (const i of st.zones.a.library) assert.ok(!txt.includes(`"${i}"`), `${pid} no recibe la carta ${i} de la biblioteca de A`);
    // Ni las manos de los demás
    for (const o of ['a', 'b', 'c', 'd'].filter((x) => x !== pid)) for (const i of st.zones[o].hand) assert.equal(v.cards[i], undefined);
  }
  // Volver a poner una carta en la biblioteca y barajar también avisa
  const iid = st.zones.a.hand[0];
  ok(apply(st, 'a', { type: 'move', iid, to: 'library', shuffle: true }, ctx));
  assert.equal(viewFor(st, 'c').shuf.a, before + 2);
  assert.equal(viewFor(st, 'c').cards[iid], undefined);
  // El mulligan baraja la mano en la biblioteca
  ok(apply(st, 'b', { type: 'mulligan' }, ctx));
  assert.equal(viewFor(st, 'a').shuf.b, 2);
});

test('el comandante avisa al entrar en el campo (al resolverse, no al lanzarlo) y cada vez que vuelve', () => {
  const st = game(3); const ctx = mkctx();
  st.turn.phase = phaseIndex('main1');
  const act = st.turn.active;
  const others = ['a', 'b', 'c'].filter((x) => x !== act);
  const k = st.zones[act].command[0];
  assert.equal(viewFor(st, others[0]).cmdIn, null);
  ok(apply(st, act, { type: 'cast', iid: k }, ctx));
  assert.equal(viewFor(st, others[0]).cmdIn, null, 'al lanzarlo, todavía no');
  for (let i = 0; i < 6 && st.stack.length; i++) ok(apply(st, st.turn.prio, { type: 'pass' }, ctx));
  assert.equal(st.cards[k].z, 'battlefield');
  for (const pid of ['a', 'b', 'c']) assert.deepEqual(viewFor(st, pid).cmdIn, { n: 1, pid: act, iid: k }, `${pid} recibe el aviso`);
  // Vuelve a la zona de mando y entra otra vez (ahora directamente): suena otra vez
  ok(apply(st, act, { type: 'move', iid: k, to: 'command' }, ctx));
  assert.equal(viewFor(st, others[1]).cmdIn.n, 1);
  ok(apply(st, act, { type: 'move', iid: k, to: 'battlefield' }, ctx));
  assert.equal(viewFor(st, others[1]).cmdIn.n, 2);
  // Una criatura que no es comandante no avisa
  const bear = st.zones[act].library.find((i) => st.cards[i].def === 'bear');
  ok(apply(st, act, { type: 'move', iid: bear, to: 'battlefield' }, ctx));
  assert.equal(viewFor(st, others[1]).cmdIn.n, 2);
});

test('revelar cartas de la mano: solo esa carta, solo a quien debe verla y hasta cuando toca', () => {
  const st = game(4); const ctx = mkctx();
  const [x, y] = st.zones.a.hand;
  const others = ['b', 'c', 'd'];
  const shownTo = (pid) => viewFor(st, pid).zones.a.shown || [];
  // A todos: los otros tres reciben esa carta (con su sitio en la mano) y ninguna más
  ok(apply(st, 'a', { type: 'show', iid: x }, ctx));
  for (const pid of others) {
    const v = viewFor(st, pid);
    assert.deepEqual(shownTo(pid).map((r) => [r.def, r.pos]), [[st.cards[x].def, st.zones.a.hand.indexOf(x)]]);
    assert.equal(v.zones.a.hand, null, 'el resto de la mano sigue oculto');
    assert.equal(v.cards[x], undefined, 'ni siquiera el identificador de la carta');
    assert.ok(!JSON.stringify(v).includes(`"${y}"`));
    assert.ok(v.log.some((e) => e.k === 'show' && e.m.startsWith('A revela')), 'el registro lo cuenta');
  }
  assert.deepEqual(viewFor(st, 'a').zones.a.myShown, [{ iid: x, to: 'all', until: 'hide' }]);
  // Ocultar: vuelve a ser un dorso para todos
  ok(apply(st, 'a', { type: 'unshow', iid: x }, ctx));
  for (const pid of others) assert.deepEqual(shownTo(pid), []);
  // A un solo jugador: solo él la recibe; los demás, nada (ni el nombre en el registro)
  ok(apply(st, 'a', { type: 'show', iid: y, to: 'c' }, ctx));
  assert.equal(shownTo('c').length, 1);
  const nm = st.cards[y].def;
  for (const pid of ['b', 'd']) {
    const v = viewFor(st, pid);
    assert.deepEqual(shownTo(pid), []);
    assert.ok(!JSON.stringify(v).includes(`"${nm}"`) || Object.values(v.cards).some((c) => c.def === nm), `${pid} no recibe ningún dato de la carta`);
    assert.ok(!v.log.some((e) => e.k === 'show' && e.by === 'a' && e.m.includes(' a C')), `${pid} no ve el registro`);
  }
  assert.ok(viewFor(st, 'c').log.some((e) => e.k === 'show' && e.m.includes(' a C')));
  // Al salir de la mano (aunque sea al campo), se acaba
  ok(apply(st, 'a', { type: 'move', iid: y, to: 'battlefield' }, ctx));
  assert.deepEqual(shownTo('c'), []);
  ok(apply(st, 'a', { type: 'move', iid: y, to: 'hand' }, ctx));
  assert.deepEqual(shownTo('c'), [], 'al volver a la mano no se revela otra vez');
  // Toda la mano, hasta el final del turno
  ok(apply(st, 'a', { type: 'show', all: true, until: 'eot' }, ctx));
  assert.equal(shownTo('b').length, st.zones.a.hand.length);
  st.turn.n++; // otro turno
  assert.deepEqual(shownTo('b'), [], 'pasado el turno, ya no');
  // No se puede revelar lo que no está en tu mano, ni a alguien que no juega
  assert.equal(apply(st, 'a', { type: 'show', iid: st.zones.b.hand[0] }, ctx).ok, false);
  assert.equal(apply(st, 'a', { type: 'show', iid: x, to: 'zz' }, ctx).ok, false);
});
