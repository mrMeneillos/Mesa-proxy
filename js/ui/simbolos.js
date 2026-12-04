// Símbolos de la mesa: contadores, estados de las cartas y entradas del historial. Sin DOM (se prueba en Node).
// Cada contador tiene un dibujo, un color (clase CSS) y un nombre en castellano; los desconocidos llevan sus iniciales.
import { ico } from './iconos.js';
import { esc } from '../util.js';

// k: clave del contador tal como la guarda el motor (las cartas en inglés y los botones en castellano)
const DEFS = [
  [['+1/+1'], 'arrowUp', 'mas', '+1/+1'],
  [['-1/-1'], 'arrowDown', 'menos', '−1/−1'],
  [['loyalty', 'lealtad'], 'loyalty', 'leal', 'Lealtad'],
  [['poison', 'veneno'], 'droplet', 'ven', 'Veneno'],
  [['energy', 'energía', 'energia'], 'bolt', 'ene', 'Energía'],
  [['exp', 'experience', 'experiencia'], 'star', 'exp', 'Experiencia'],
  [['charge', 'carga'], 'battery', 'carga', 'Carga'],
  [['time', 'tiempo'], 'hourglass', 'tiempo', 'Tiempo'],
  [['shield', 'escudo'], 'shieldCheck', 'esc', 'Escudo'],
  [['stun', 'aturdimiento'], 'moon', 'otro', 'Aturdimiento'],
  [['oil', 'aceite'], 'droplet', 'otro', 'Aceite'],
  [['lore', 'saga', 'gesta'], 'book', 'otro', 'Gesta'],
];
const BY_KEY = new Map();
for (const [keys, ic, cls, name] of DEFS) for (const k of keys) BY_KEY.set(k.toLowerCase(), { ic, cls, name });

const PT = /^([+-])(\d+)\/([+-])(\d+)$/;

// Información de un contador: { ic (icono o null), txt (iniciales si no hay icono), cls, name }
export function ctrInfo(k) {
  const key = String(k || '').trim();
  const known = BY_KEY.get(key.toLowerCase());
  if (known) return { ...known, txt: '' };
  const m = key.match(PT);
  if (m) {
    // +1/+0, -0/-1...: mejora en verde, empeora en rojo, con el número escrito
    const up = (m[1] === '+' ? 1 : -1) * +m[2] + (m[3] === '+' ? 1 : -1) * +m[4] >= 0;
    return { ic: null, txt: key.replace(/-/g, '−'), cls: up ? 'mas' : 'menos', name: key.replace(/-/g, '−') };
  }
  const ini = key
    .split(/\s+/)
    .map((w) => w[0] || '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return { ic: null, txt: ini || '?', cls: 'otro', name: key ? key[0].toUpperCase() + key.slice(1) : 'Contador' };
}

// Orden en que se enseñan: fuerza/resistencia y lealtad primero, luego el resto por cantidad
const FIRST = ['+1/+1', '-1/-1', 'loyalty'];
export function ctrOrder(ctr) {
  return Object.entries(ctr || {})
    .filter(([, n]) => n > 0)
    .sort(([a, x], [b, y]) => {
      const ia = FIRST.indexOf(a);
      const ib = FIRST.indexOf(b);
      if (ia !== ib) return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
      return y - x;
    });
}

// Dibujo de un contador (svg o iniciales)
export const ctrGlyph = (k) => {
  const i = ctrInfo(k);
  return i.ic ? ico(i.ic) : `<span class="ini">${esc(i.txt)}</span>`;
};

// Marcas de contadores de una carta: hasta 3 tipos sueltos; con más, los 2 primeros y «+N».
// attrs(k): atributos extra de cada marca (acciones al tocarla), o '' si no se puede tocar.
export function ctrBadges(ctr, { attrs = () => '', moreAttrs = '' } = {}) {
  const list = ctrOrder(ctr);
  if (!list.length) return '';
  const shown = list.length > 3 ? list.slice(0, 2) : list;
  const rest = list.length - shown.length;
  const one = ([k, n]) => {
    const i = ctrInfo(k);
    return `<i class="cb ${i.cls}" ${attrs(k)} title="${esc(`${i.name}: ${n}`)}" aria-label="${esc(`${i.name}: ${n}`)}">${ctrGlyph(k)}<b>${n}</b></i>`;
  };
  const more = rest ? `<i class="cb more" ${moreAttrs} title="${esc(list.slice(2).map(([k, n]) => `${ctrInfo(k).name} ${n}`).join(', '))}" aria-label="${rest} tipos de contador más">+${rest}</i>` : '';
  return `<span class="cbs">${shown.map(one).join('')}${more}</span>`;
}

// Fuerza/resistencia de ahora frente a la impresa: 'up' (verde), 'down' (rojo) o ''
export function ptTrend(now, base) {
  const n = (x) => parseInt(x, 10);
  if (!now || !base) return '';
  const dp = n(now.p) - n(base.p);
  const dt = n(now.t) - n(base.t);
  if (!Number.isFinite(dp) || !Number.isFinite(dt)) return '';
  if (dp < 0 || dt < 0) return 'down';
  if (dp > 0 || dt > 0) return 'up';
  return '';
}

// Estados de una carta en el campo
export const STATE_UI = {
  tapped: { ic: 'tap', name: 'Girada' },
  sick: { txt: 'zZ', name: 'Mareo de invocación' },
  att: { ic: 'swords', name: 'Ataca' },
  blk: { ic: 'shield', name: 'Bloquea' },
  down: { ic: 'eyeOff', name: 'Boca abajo' },
  tok: { ic: 'coin', name: 'Ficha' },
};
export const stateMark = (k, cls = '') => {
  const s = STATE_UI[k];
  return `<b class="st st-${k} ${cls}" title="${esc(s.name)}" aria-label="${esc(s.name)}">${s.ic ? ico(s.ic) : esc(s.txt)}</b>`;
};

// Icono de una entrada del historial (por su tipo y su texto)
export function logIcon(e) {
  const m = e.m || '';
  if (e.ow || e.k === 'warn' || /^Aviso/.test(m)) return 'alert';
  if (e.trig || /^Disparo/.test(m)) return 'bolt';
  if (/^↶/.test(m)) return 'undo';
  if (e.k === 'chat') return 'msg';
  if (e.k === 'turn') return 'refresh';
  const ct = m.match(/contadores (.+?) = /);
  if (ct) return ctrInfo(ct[1]).ic || 'circlePlus';
  if (/: veneno /.test(m)) return 'droplet';
  if (/: energía /.test(m)) return 'bolt';
  if (/: experiencia /.test(m)) return 'star';
  if (/\bvidas\b/.test(m)) return 'heart';
  if (/\breparte\b/.test(m)) return 'swords';
  if (/\bbloque/.test(m)) return 'shield';
  if (e.k === 'combat' || /\batac/.test(m)) return 'swords';
  if (/\bficha/.test(m)) return 'coin';
  if (/\bsacrifica\b/.test(m)) return 'skull';
  if (/\broba\b/.test(m)) return 'cards';
  if (/\bendereza\b/.test(m)) return 'untap';
  if (/\bgira\b/.test(m)) return 'tap';
  if (/\bjuega\b/.test(m)) return 'mountain';
  if (/\blanza\b/.test(m)) return 'play';
  if (/\bexilia\b/.test(m)) return 'ban';
  if (e.k === 'stack' || /\bpila\b/.test(m)) return 'stack';
  return 'dot';
}

// Leyenda de la ayuda: [icono o texto, significado]
export const LEGEND = [
  ['arrowUp', 'Contador +1/+1 (verde) · la F/R sube'],
  ['arrowDown', 'Contador −1/−1 (rojo) · la F/R baja. Un +1/+1 y un −1/−1 se anulan'],
  ['loyalty', 'Lealtad (planeswalkers)'],
  ['droplet', 'Veneno (con 10 se pierde)'],
  ['bolt', 'Energía · también los disparos'],
  ['star', 'Experiencia'],
  ['battery', 'Carga'],
  ['hourglass', 'Tiempo'],
  ['shieldCheck', 'Escudo'],
  ['', 'Iniciales: otros contadores. «+N»: hay más tipos (tócalo para verlos)'],
  ['tap', 'Carta girada'],
  ['zZ', 'Mareo de invocación: aún no puede atacar ni girarse'],
  ['swords', 'Atacando · combate'],
  ['shield', 'Bloqueando'],
  ['eyeOff', 'Boca abajo'],
  ['coin', 'Ficha'],
];

// Color de una ficha sin imagen (diseño propio): blanco, azul, negro, rojo, verde, multicolor o incolora
export const tokColorCls = (d) => {
  const cs = d?.colors || [];
  return cs.length === 1 ? `tc-${cs[0]}` : cs.length > 1 ? 'tc-M' : 'tc-C';
};
