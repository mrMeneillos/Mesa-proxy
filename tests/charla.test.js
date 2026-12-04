// Chat de texto (longitud y frecuencia), chat de voz (quién llama a quién, límite de 6, quién habla), bajar la música
// cuando alguien habla, enlace de Discord y servidores ICE. La lógica está en js/charla.js; el anfitrión de verdad
// (js/net.js) se prueba con conexiones simuladas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ChatGate, CHAT_MAX, CHAT_GAP, limpiarTexto, debeLlamar, aLlamar, cabeEnVoz, VOZ_MAX, limpiarVoz, DetectorHabla,
  DUCK, factorMusica, volumenMusica, pasoFundido, limpiarDiscord, limpiarIce, iceServers, DEFAULT_ICE,
} from '../js/charla.js';

globalThis.location ||= { href: 'http://localhost/', origin: 'http://localhost' };
const { HostRoom } = await import('../js/net.js');

// ---------- chat de texto ----------
test('chat: como mucho 300 caracteres (lo que pasa se descarta, no se recorta)', () => {
  const g = new ChatGate();
  assert.equal(CHAT_MAX, 300);
  assert.equal(g.admitir('a', 'x'.repeat(300), 0), 'x'.repeat(300));
  assert.equal(g.admitir('b', 'x'.repeat(301), 0), null);
  assert.equal(g.admitir('c', '   ', 0), null);
  assert.equal(g.admitir('d', 42, 0), null);
  assert.equal(g.admitir('e', null, 0), null);
});

test('chat: como mucho un mensaje por segundo y por jugador', () => {
  const g = new ChatGate();
  assert.equal(CHAT_GAP, 1000);
  assert.equal(g.admitir('a', 'hola', 1000), 'hola');
  assert.equal(g.admitir('a', 'otra vez', 1500), null, 'a los 0,5 s se descarta');
  assert.equal(g.admitir('b', 'yo sí', 1500), 'yo sí', 'cada jugador cuenta por su lado');
  assert.equal(g.admitir('a', 'ya', 1999), null, 'el descartado no reinicia la cuenta, pero aún no ha pasado 1 s');
  assert.equal(g.admitir('a', 'ya', 2000), 'ya');
  // Una ráfaga de 10 mensajes en 1 s: solo pasa el primero
  const h = new ChatGate();
  const ok = Array.from({ length: 10 }, (_, i) => h.admitir('x', `m${i}`, 5000 + i * 100)).filter(Boolean);
  assert.deepEqual(ok, ['m0']);
});

test('chat: el texto se limpia pero las etiquetas siguen siendo texto', () => {
  assert.equal(limpiarTexto('  hola\n\n  mundo\t '), 'hola mundo');
  assert.equal(limpiarTexto('a\u0000b\u202ec\u200bd'), 'a b c d');
  assert.equal(limpiarTexto('<b>negrita</b> <img src=x onerror=alert(1)>'), '<b>negrita</b> <img src=x onerror=alert(1)>');
});

test('chat: el anfitrión filtra y reenvía a todos (también a quien lo escribió)', () => {
  const host = room();
  const got = { b: [], c: [] };
  for (const id of ['b', 'c']) fakeConn(host, id, got[id]);
  const local = [];
  host.on('chat', (m) => local.push(m));
  host.onChat('b', '<b>hola</b>');
  host.onChat('b', 'muy seguido'); // descartado: menos de 1 s
  host.onChat('c', 'x'.repeat(301)); // descartado: más de 300
  host.decir('soy el anfitrión');
  const txt = (l) => l.filter((m) => m.t === 'chat').map((m) => `${m.m.name}: ${m.m.txt}`);
  assert.deepEqual(txt(got.b), ['Luis: <b>hola</b>', 'Ana: soy el anfitrión']);
  assert.deepEqual(txt(got.c), txt(got.b));
  assert.deepEqual(local.map((m) => m.txt), ['<b>hola</b>', 'soy el anfitrión']);
  // No se guarda: ni en la partida ni en lo que se guarda en el móvil
  assert.ok(!JSON.stringify(host.lobby).includes('hola'));
});

// ---------- chat de voz ----------
test('voz: entre cada pareja llama solo el de identificador menor', () => {
  const ids = ['mesaproxy-ABCDEF', '0f3c9a', 'b81d22', 'zz-7', '4a4a4a', 'mesaproxy-ABCDEF'];
  const uniq = [...new Set(ids)];
  for (const a of uniq)
    for (const b of uniq) {
      if (a === b) {
        assert.equal(debeLlamar(a, b), false);
        continue;
      }
      assert.equal(debeLlamar(a, b) + debeLlamar(b, a), 1, `${a} / ${b}: exactamente una llamada`);
      assert.equal(debeLlamar(a, b), a < b);
    }
  // Con 5 jugadores, 10 llamadas en total (una por pareja) y nadie se llama a sí mismo
  const total = uniq.reduce((n, a) => n + aLlamar(a, uniq).length, 0);
  assert.equal(total, (uniq.length * (uniq.length - 1)) / 2);
  assert.deepEqual(aLlamar('b81d22', ['b81d22', 'zz-7', '0f3c9a', 'zz-7']), ['zz-7']);
  assert.equal(debeLlamar('', 'x'), false);
  assert.equal(debeLlamar('x', null), false);
});

test('voz: hasta 6 jugadores; el 7.º no entra y la partida sigue igual', () => {
  assert.equal(VOZ_MAX, 6);
  const v = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((k) => [k, { peer: k }]));
  assert.equal(cabeEnVoz(v, 'f'), true);
  v.f = { peer: 'f' };
  assert.equal(cabeEnVoz(v, 'g'), false);
  assert.equal(cabeEnVoz(v, 'a'), true, 'quien ya está dentro puede cambiar su estado');
  // En el anfitrión de verdad
  const host = room(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  const rx = {};
  for (const s of host.lobby.seats) if (!s.host) fakeConn(host, s.id, (rx[s.id] = []));
  host.peer = { id: 'mesaproxy-ABCDEF' };
  host.vozEstado({ on: true });
  for (const id of ['b', 'c', 'd', 'e', 'f']) host.onMsg(host.conns.get(id), { t: 'voz', on: true, mute: id === 'c' });
  assert.equal(Object.keys(host.voces).length, 6);
  assert.equal(host.voces.a.peer, 'mesaproxy-ABCDEF');
  assert.equal(host.voces.b.peer, 'peer-b', 'el identificador de PeerJS de su conexión');
  assert.equal(host.voces.c.mute, true);
  const g0 = JSON.stringify(host.game);
  host.onMsg(host.conns.get('g'), { t: 'voz', on: true });
  assert.equal(host.voces.g, undefined);
  assert.ok(rx.g.some((m) => m.t === 'vozLleno'), 'al 7.º se le avisa');
  assert.equal(JSON.stringify(host.game), g0);
  // Cuando alguien sale, cabe otro; y quien se desconecta sale de la voz
  host.onMsg(host.conns.get('b'), { t: 'voz', on: false });
  host.onMsg(host.conns.get('g'), { t: 'voz', on: true });
  assert.ok(host.voces.g);
  host.onClose(host.conns.get('d'));
  assert.equal(host.voces.d, undefined);
  const last = rx.g.filter((m) => m.t === 'voces').at(-1);
  assert.deepEqual(Object.keys(last.voces).sort(), ['a', 'c', 'e', 'f', 'g']);
  // Al reconectar, su móvil lo vuelve a pedir (con su identificador nuevo). En la sala de espera, quien se va deja su
  // sitio: vuelve a entrar como al principio
  if (!host.lobby.seats.some((x) => x.id === 'd')) host.lobby.seats.push({ id: 'd', name: 'D', host: false, connected: true, color: 3 });
  fakeConn(host, 'd', [], 'peer-d2');
  host.onMsg(host.conns.get('d'), { t: 'voz', on: true });
  assert.equal(host.voces.d.peer, 'peer-d2');
});

test('voz: el estado que llega por la red se limpia', () => {
  assert.deepEqual(limpiarVoz({ peer: 'abc-1', mute: 1, x: 2 }), { peer: 'abc-1', mute: true, nomic: false });
  assert.equal(limpiarVoz({ peer: '<script>' }), null);
  assert.equal(limpiarVoz(null), null);
});

test('voz: el aro de «hablando» no parpadea (sigue 300 ms tras dejar de hablar)', () => {
  const d = new DetectorHabla({ umbral: 0.02, mantener: 300 });
  assert.equal(d.paso(0.001, 0), false);
  assert.equal(d.paso(0.1, 100), true);
  assert.equal(d.paso(0.0, 180), true, 'un silencio corto entre sílabas');
  assert.equal(d.paso(0.0, 399), true);
  assert.equal(d.paso(0.0, 400), false);
  assert.equal(d.paso(0.05, 500), true);
});

// ---------- bajar la música cuando alguien habla ----------
test('música: baja al 30 % mientras alguien habla y vuelve con un fundido', () => {
  assert.equal(DUCK, 0.3);
  assert.equal(factorMusica({ alguienHabla: true }), 0.3);
  assert.equal(factorMusica({ alguienHabla: false }), 1);
  assert.equal(factorMusica({ alguienHabla: true, bajar: false }), 1, 'con el ajuste quitado no baja');
  assert.equal(volumenMusica({ vol: 20, factor: 0.3 }), 6);
  assert.equal(volumenMusica({ vol: 20, factor: 1 }), 20);
  assert.equal(volumenMusica({ vol: 20, factor: 0.3, comandante: true }), 0, 'el comandante sigue callándola');
  assert.equal(volumenMusica({ vol: 20, factor: 1, comandante: true }), 0);
  // Fundido: baja deprisa (unos 250 ms) y sube despacio (unos 900 ms), sin pasarse
  let f = 1;
  let t = 0;
  while (f > 0.3 && t < 2000) (f = pasoFundido(f, 0.3, 50)), (t += 50);
  assert.equal(f, 0.3);
  assert.ok(t >= 200 && t <= 300, `bajada en ${t} ms`);
  const steps = [];
  t = 0;
  while (f < 1 && t < 5000) (f = pasoFundido(f, 1, 50)), (t += 50), steps.push(f);
  assert.equal(f, 1);
  assert.ok(t >= 800 && t <= 1000, `subida en ${t} ms`);
  assert.ok(steps.every((x, i) => i === 0 || x >= steps[i - 1]), 'sube sin saltos hacia atrás');
  assert.ok(steps.filter((x) => x < 1).length >= 10, 'suave: muchos pasos intermedios');
  assert.equal(pasoFundido(0.5, 0.5, 50), 0.5);
});

// ---------- Discord ----------
test('Discord: solo enlaces https de Discord (invitaciones y canales)', () => {
  assert.equal(limpiarDiscord('https://discord.gg/AbC123'), 'https://discord.gg/AbC123');
  assert.equal(limpiarDiscord('discord.gg/AbC123/'), 'https://discord.gg/AbC123');
  assert.equal(limpiarDiscord('https://discord.com/invite/abc-def'), 'https://discord.com/invite/abc-def');
  assert.equal(limpiarDiscord('https://discord.com/channels/123456789012345678/987654321098765432'), 'https://discord.com/channels/123456789012345678/987654321098765432');
  for (const bad of ['http://discord.gg/abc', 'https://discord.gg.evil.com/abc', 'https://evil.com/discord.gg/abc', 'javascript:alert(1)', 'https://discord.com/abc', 'https://discord.gg/abc?x=<b>', 'https://user:pw@discord.gg/abc', '', null])
    assert.equal(limpiarDiscord(bad), '', String(bad));
});

// ---------- servidores ICE ----------
test('ICE: data/ice.json no lleva credenciales y las de Ajustes se añaden en el móvil', () => {
  const file = JSON.parse(readFileSync(new URL('../data/ice.json', import.meta.url), 'utf8'));
  for (const s of file.iceServers) assert.ok(!('username' in s) && !('credential' in s), 'sin credenciales en el repositorio');
  const ice = limpiarIce(file);
  assert.deepEqual(ice, DEFAULT_ICE);
  assert.deepEqual(limpiarIce({ iceServers: [{ urls: 'http://x' }, { urls: ['turn:t.example.com:3478', 'javascript:1'] }] }), [{ urls: ['turn:t.example.com:3478'] }]);
  const withTurn = limpiarIce({ iceServers: [...file.iceServers, { urls: 'turn:t.example.com:3478' }] });
  const out = iceServers(withTurn, { turnUser: 'u', turnPass: 'p' });
  assert.deepEqual(out.at(-1), { urls: ['turn:t.example.com:3478'], username: 'u', credential: 'p' });
  assert.ok(!('username' in out[0]), 'a los STUN no');
  assert.equal(iceServers(null, { turnUrl: 'turn:x.org:3478', turnUser: 'a', turnPass: 'b' }).length, 2);
  assert.deepEqual(iceServers(null, {}), DEFAULT_ICE);
});

// ---------- ayudas ----------
function room(ids = ['a', 'b', 'c']) {
  const names = { a: 'Ana', b: 'Luis', c: 'Marta' };
  const seats = ids.map((id, i) => ({ id, name: names[id] || id.toUpperCase(), host: i === 0, connected: true, color: i % 6 }));
  const host = new HostRoom({ restore: { code: 'ABCDEF', lobby: { code: 'ABCDEF', settings: { life: 20 }, seats }, game: null, defs: [] } });
  host.save = () => {};
  host.broadcast = () => {};
  return host;
}
function fakeConn(host, pid, out, peer = `peer-${pid}`) {
  const conn = { open: true, pid, peer, send: (raw) => out.push(JSON.parse(typeof raw === 'string' ? raw : JSON.stringify(raw))), close() {} };
  host.conns.set(pid, conn);
  return conn;
}
