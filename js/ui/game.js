// Pantalla de partida: mesa, mano, pila, prioridad, jugadores y menús de carta
import { esc } from '../util.js';
import * as store from '../store.js';
import { PHASES, ZONE_NAMES, phaseIndex, manaBack } from '../engine.js';
import { imgOf, nameOf, face, isPermanentType, boardRow, ptOf, isLand, isCreature, hasKw, abilityLines, typeOf, creatureNow, typeNow, crewOf, PT_COUNTER } from '../cardinfo.js';
import { S, SCREENS, SHEETS, A, go, render, renderSheet, toast, openSheet, closeSheet, topSheet, ask, confirmDlg, choose, icon, symText, afterRender, lastPointer, escClosers } from './core.js';
import { opponentsInOrder, seatPlan, teamGroups, cardTilt, pileLayers, cmdLevel, shownOpponent, viewRule } from '../layout.js';
import { PALETTE, colorIndex } from '../colors.js';
import { matHtml, matFor } from './mats.js';
import { BACKGROUNDS } from '../backgrounds.js';
import { leaveRoom } from './room.js';
import { castEffects, activatedAbilities, triggeredAbilities, describe, matchTarget, xHint, kwName, castOptions, selfKeywords, entersWith } from '../effects.js';
import { bgAuthor } from '../backgrounds.js';
import { setArrowSource } from './arrows.js';
import { musicSettings } from './music.js';
import { trigNote } from './trigfeed.js';
import { MANA, parseCost, manaCostOf, manaSources, planPayment, costText, manaOptions, potential, poolSize, convokeApply, commanderIdentity, payEstimate } from '../mana.js';
import { autoOn, combatPreview, rulesOn, fieldStatics, charsOf, sourceOf, canTarget, blockIssue, spellCost, colorsOf, landIssues, castTiming, abilityTiming, attackIssues, tapIssues, maxHand } from '../rules.js';
import { guideTips, cardHelp, PHASE_HELP, KW_HELP, TYPE_HELP } from '../guide.js';
import { cardTextHtml, requestTr } from './cardview.js';
import { ico, iconBtn, phaseIco, PHASE_UI } from './iconos.js';
import { backCls } from './backs.js';
import { ctrBadges, ctrGlyph, ctrInfo, ptTrend, stateMark, logIcon, tokColorCls } from './simbolos.js';
import { comHtml, vozMarca, vozMenuHtml, abrirChat } from './charla.js';

const R = () => S.room;
const V = () => S.room?.view;
const def = (id) => (id ? S.room?.getDef(id) || store.getCard(id) : null);
const act = (a) => R()?.do(a);
const pl = (id) => V()?.players.find((p) => p.id === id);
const me = () => pl(V()?.me);

// Reglas: las mismas comprobaciones que hace el anfitrión, para avisar antes de actuar.
// Las estáticas (señores, equipos...) se calculan una vez por cada vista que llega.
let statMemo = { v: null, s: [] };
function statics() {
  const v = V();
  if (statMemo.v !== v) statMemo = { v, s: v ? fieldStatics(v, def) : [] };
  return statMemo.s;
}
const chars = (c) => charsOf(V(), c, def, statics());
const ptN = (c) => {
  const r = chars(c);
  return r.p == null ? null : { p: r.p, t: r.t, changed: r.changed };
};
const strict = () => rulesOn(V()?.settings);
// Si una jugada no cumple las reglas: con «Aplicar las reglas» se pregunta si hacerla igualmente
// (por si la app lee mal una carta) y se avisa a todos. Devuelve true si se sigue (y si hay que forzar).
async function overrule(title, why) {
  if (!strict()) return { go: true, force: false };
  const yes = await confirmDlg(title, `${why}. Si la app se equivoca con alguna carta, puedes hacerlo igualmente: se avisará a todos en el registro.`, 'Hacerlo igualmente', true);
  return { go: !!yes, force: !!yes };
}
const needPrio = () => {
  const v = V();
  return !!v.stack.length && v.turn.prio !== v.me;
};
const prioIssue = (what) => ({ code: 'prio', me: `Ahora la tiene ${pl(V().turn.prio)?.name || 'otro jugador'}: solo puedes ${what} cuando te la pasen` });
const GATE_TITLES = { prio: 'No tienes la prioridad', turn: 'No es tu turno', phase: 'No estás en tu fase principal', stack: 'Hay algo en la pila' };
const EARLY = ['untap', 'upkeep', 'draw'];
// Momento de lanzar o activar algo: si solo falta llegar a tu fase principal (estás al principio de tu
// turno), se ofrece pasar a ella y hacerlo; si no, se pregunta si hacerlo igualmente (y se avisa a todos).
async function timingGate(issues, verb) {
  if (!issues.length) return { go: true, force: false };
  if (strict() && issues.every((x) => x.code === 'phase') && EARLY.includes(PHASES[V().turn.phase].k)) {
    const ok = await confirmDlg('Aún no estás en tu fase principal', `${issues[0].me}. ¿Pasar a la fase principal 1 y ${verb}? (Si te toca robar, robas antes.)`, `Ir y ${verb}`);
    if (!ok) return { go: false };
    act({ type: 'phase', to: phaseIndex('main1') });
    return { go: true, force: false };
  }
  return overrule(GATE_TITLES[issues[0].code] || 'Ahora no puedes hacerlo', issues.map((x) => x.me).join('. '));
}

// ---------- piezas ----------
// Color de un jugador (el de su asiento, que asigna el anfitrión) y el reverso de sus cartas con ese color
export const colorOf = (pid) => colorIndex(V()?.players.find((p) => p.id === pid)?.color ?? seatOf(pid)?.color ?? 0);
// El reverso de un jugador: su color o, si lo ha elegido (Ajustes > Mesa), su diseño o su imagen (backs.js)
export const backHtml = (pid, cls = '', extra = '') => `<span class="back p${colorOf(pid)} ${backCls(pid)} ${cls}" ${extra}></span>`;
function cardFace(c, size = 'small') {
  const d = c.def ? def(c.def) : null;
  const hidden = !d || (c.down && c.ctrl !== V().me && c.owner !== V().me);
  if (hidden) return backHtml(c.owner, '', 'aria-label="Carta boca abajo"');
  const src = imgOf(d, c.face || 0, size);
  const nm = nameOf(d, c.face || 0);
  const pt = ptN(c);
  const body = src
    ? `<img src="${esc(src)}" alt="${esc(nm)}" loading="lazy" draggable="false">`
    : `<span class="txtcard ${c.tok ? `tok ${tokColorCls(d)}` : ''}"><b>${esc(nm)}</b><i>${esc(typeNow(d, c))}</i>${pt ? `<em>${esc(pt.p)}/${esc(pt.t)}</em>` : ''}</span>`;
  return body + (c.down ? `<span class="downmark">${stateMark('down')}</span>` : '');
}

// Nombre corto de una habilidad para la marca sobre la carta (el nombre entero va en el título)
const KW_SHORT = { indestructible: 'Indestr.', hexproof: 'Antimal.', unblockable: 'Imbloq.', flying: 'Volar', trample: 'Arrollar', 'first strike': '1.er golpe', 'double strike': 'Doble golpe', deathtouch: 'T. mortal', lifelink: 'V. vital', vigilance: 'Vigil.', haste: 'Prisa', menace: 'Amenaza', reach: 'Alcance' };
const kwShort = (k) => KW_SHORT[k] || kwName(k);
function badges(c) {
  const d = def(c.def);
  // Contadores con su símbolo: tu carta, toca para sumar uno y mantén pulsado (o clic derecho) para quitarlo
  const mineC = c.z === 'battlefield' && c.ctrl === V().me;
  const out = ctrBadges(c.ctr, {
    attrs: (k) => (mineC ? `data-a="ctrUp" data-lp="ctrDown" data-i="${esc(c.iid)}" data-k="${esc(k)}" role="button"` : ''),
    moreAttrs: mineC ? `data-a="ctrSheet" data-i="${esc(c.iid)}" role="button"` : '',
  });
  const ch = c.z === 'battlefield' && d ? chars(c) : null;
  const pt = ch && creatureNow(d, c) && ch.p != null ? ch : null;
  let extra = '';
  // Fuerza/resistencia de ahora: con efectos o contadores, y con el daño recibido restado de la resistencia
  const hurt = pt && c.dmg > 0 && Number.isFinite(parseInt(pt.t, 10)) ? Math.max(0, parseInt(pt.t, 10) - c.dmg) : null;
  // F/R de ahora: verde si ha subido, roja si ha bajado (contadores, efectos o daño)
  const f0 = pt && face(d, c.face || 0);
  const trend = f0 ? ptTrend(pt, { p: f0.power, t: f0.toughness }) : '';
  if (hurt != null) extra += `<b class="pt hurt down" title="${esc(`${pt.p}/${pt.t} con ${c.dmg} de daño`)}">${esc(pt.p)}/${hurt}</b>`;
  else if (pt?.changed) extra += `<b class="pt ${trend}">${esc(pt.p)}/${esc(pt.t)}</b>`;
  if (c.sick && d && creatureNow(d, c) && !ch?.kw.has('haste') && c.z === 'battlefield') extra += stateMark('sick');
  const host = c.attach && V().cards[c.attach];
  if (host) extra += `<b class="on">→ ${esc(host.def && !(host.down && host.ctrl !== V().me) ? nameOf(def(host.def), host.face) : 'boca abajo')}</b>`;
  if (c.att) extra += stateMark('att', 'flag att');
  if (c.blk) extra += stateMark('blk', 'flag blk');
  if (c.tok) extra += stateMark('tok', 'flag tok');
  if (c.tapped && c.z === 'battlefield') extra += stateMark('tapped');
  const exN = c.z === 'battlefield' ? exiledWith(c).length : 0;
  if (exN) extra += `<b class="flag exw" title="Ha exiliado ${exN} carta${exN === 1 ? '' : 's'}">Exilió ${exN}</b>`;
  if (c.crew && c.z === 'battlefield') extra += `<b class="flag crew" title="${esc(`Tripulado por ${c.crew.by.map((i) => nameOf(def(V().cards[i]?.def), V().cards[i]?.face || 0)).join(', ')}`)}">Tripulado</b>`;
  if (c.cmd) extra += `<b class="flag cmd">${icon('crown')}</b>`;
  // Lo que ha recibido hasta el final del turno (Acciones de un hechizo, efectos): habilidades y escudo
  if (c.z === 'battlefield' && c.gain?.length) {
    const ks = c.gain.filter((k) => !selfKeywords(d, c.face || 0).kw.includes(k));
    if (ks.length) extra += `<b class="flag gain" title="${esc(`Hasta el final del turno: ${ks.map(kwName).join(', ')}`)}">${esc(ks.map(kwShort).join(' · '))}</b>`;
  }
  if (c.z === 'battlefield' && (V().shields || []).some((x) => x.c === c.iid)) extra += '<b class="flag shield" title="Escudo: se previene el daño que se le haría este turno">🛡</b>';
  if (c.dbl && c.z === 'battlefield') extra += '<b class="flag dbl" title="Hace el doble de daño hasta el final del turno">×2</b>';
  if (c.note) extra += `<b class="note">${esc(c.note)}</b>`;
  if (c.dmg && c.z === 'battlefield' && hurt == null) extra += `<b class="dmg">${c.dmg} daño</b>`;
  return `${out}${extra}`;
}

// Un toque: la carta en grande (con su traducción si está en inglés); pulsación larga o clic derecho: sus acciones.
// En el combate visual, al elegir atacantes o bloqueadores, el toque sigue eligiendo.
function cardBtn(c, { a = 'cardZoom', extraCls = '', count = 0, ids = '', attrs = '', slotCls = '' } = {}) {
  const fx = a === 'cardZoom' ? fxCard(c) : null;
  if (fx) {
    a = fx.a || a;
    extraCls += ` ${fx.cls}`;
  }
  return `<div class="slot ${c.tapped ? 'tapped' : ''} ${count > 1 ? 'pile' : ''} ${slotCls}">
    <button class="cd ${c.att ? 'att' : ''} ${c.blk ? 'blk' : ''} ${extraCls}" data-a="${a}" data-lp="cardMenu" data-i="${esc(c.iid)}" ${ids ? `data-ids="${esc(ids)}"` : ''} ${attrs}>
      ${cardFace(c)}${badges(c)}${count > 1 ? `<b class="cnt">×${count}</b>` : ''}
    </button></div>`;
}

// Agrupa las tierras iguales en un montón (tuyas y del rival), aunque no se jugaran seguidas: cada una se une al
// montón de su misma carta y en el mismo estado (giradas con giradas). Si una deja de ser igual (con contadores, una
// nota, encantada, atacando, boca abajo, con daño…), sale sola del montón; cuando vuelve a ser igual, vuelve a él.
function landGroups(cards) {
  const v = V();
  const hosts = new Set();
  for (const c of Object.values(v.cards)) if (c?.z === 'battlefield' && c.attach) hosts.add(c.attach);
  const groups = [];
  const byKey = new Map();
  for (const c of cards) {
    const simple = !Object.keys(c.ctr || {}).length && !c.note && !c.att && !c.blk && !c.down && !c.attach && !c.dmg && !c.crew && !hosts.has(c.iid) && !exiledWith(c).length;
    const key = `${c.def}|${c.face || 0}|${c.tapped ? 't' : 'u'}`;
    const g = simple && byKey.get(key);
    if (g) g.items.push(c);
    else {
      const ng = { key, def: c.def, face: c.face, simple, items: [c] };
      groups.push(ng);
      if (simple) byKey.set(key, ng);
    }
  }
  return groups;
}
// Un montón de tierras: tocarlo lo despliega (para girar una sola, ponerle contadores o ver qué tiene anexado) y el
// botón «×N» del final lo vuelve a juntar. Se recuerda cuál está desplegado (S.openPile) hasta que se pliega.
function landPileHtml(pid, g) {
  if (g.items.length === 1) return cardBtn(g.items[0]);
  const k = `${pid}|${g.key}`;
  const ids = g.items.map((c) => c.iid).join(',');
  const nm = nameOf(def(g.def), g.face || 0) || 'Tierra';
  if (S.openPile === k)
    return `${g.items.map((c) => cardBtn(c, { slotCls: 'unpiled' })).join('')}<div class="slot pfold"><button class="btn pfold-b" data-a="pileOpen" data-k="${esc(k)}" aria-label="Juntar las ${g.items.length} ${esc(nm)}">×${g.items.length}</button></div>`;
  return cardBtn(g.items[0], { a: 'pileOpen', count: g.items.length, ids, attrs: `data-k="${esc(k)}" aria-label="${esc(`${g.items.length} × ${nm}${g.items[0].tapped ? ', giradas' : ''}: tocar para desplegar`)}"` });
}
A.pileOpen = (ds) => {
  S.openPile = S.openPile === ds.k ? null : ds.k;
  render();
};

// compact (en horizontal): dos filas, criaturas delante y el resto (tierras incluidas) detrás
function boardHtml(pid, { front = false } = {}) {
  const v = V();
  const z = v.zones[pid];
  const cs = z.battlefield.map((i) => v.cards[i]).filter(Boolean);
  const rows = { creature: [], other: [], land: [] };
  for (const c of cs) rows[c.crew ? 'creature' : c.def && !(c.down && c.ctrl !== v.me) ? boardRow(def(c.def), c.face) : 'creature'].push(c);
  // Un vehículo tripulado se coloca justo después de la última criatura que lo tripula
  for (const veh of rows.creature.filter((c) => c.crew?.by?.length)) {
    const row = rows.creature.filter((c) => c !== veh);
    const at = Math.max(...veh.crew.by.map((i) => row.findIndex((c) => c.iid === i)));
    if (at >= 0) rows.creature = [...row.slice(0, at + 1), veh, ...row.slice(at + 1)];
  }
  const mine = pid === v.me;
  const lands = landGroups(rows.land)
    .map((g) => landPileHtml(pid, g))
    .join('');
  const inc = mine ? incomingHtml() : '';
  // Filas con borde discontinuo, como en la mesa de verdad: criaturas hacia el centro y tierras hacia fuera
  // (en el campo del rival, al revés). Se ven aunque estén vacías.
  const empty = !cs.length && !inc ? `<p class="board-empty">${mine ? 'Juega una tierra desde tu mano' : 'Campo vacío'}</p>` : '';
  const row = (cls, label, html) => `<div class="brow zrow ${cls}" data-l="${label}">${html}</div>`;
  const others = rows.other.map((c) => cardBtn(c)).join('');
  // Disposición «Arena»: dos filas por lado; delante las criaturas y los demás permanentes, detrás las tierras
  if (front) {
    const fr = rows.creature.map((c) => cardBtn(c)).join('') + (others && rows.creature.length ? '<i class="rgap" aria-hidden="true"></i>' : '') + others;
    return `${inc}${row('cre front', 'Criaturas y otros permanentes', fr)}${row('lands', 'Tierras', lands)}`;
  }
  return `${inc}${row('cre', 'Criaturas', rows.creature.map((c) => cardBtn(c)).join(''))}${others ? row('oth', 'Otros permanentes', others) : ''}${row('lands', 'Tierras', lands || empty)}`;
}

// ---------- jugadores ----------
// Clases comunes de una ficha: turno activo, prioridad, el que estás mirando, eliminado, sin conexión
function seatOf(pid) {
  const seats = R().isHost ? R().lobby.seats : R().lobbyView?.seats || [];
  return seats.find((s) => s.id === pid);
}
function chipCls(p, viewed) {
  const v = V();
  const conn = seatOf(p.id)?.connected !== false;
  return [p.id === v.turn.active ? 'active' : '', p.id === v.turn.prio ? 'prio' : '', p.id === viewed ? 'viewed' : '', p.out ? 'out' : '', conn ? '' : 'off'].join(' ');
}
const chipState = (p) => (p.out ? (p.lost ? ' · ha perdido' : ' · se ha rendido') : seatOf(p.id)?.connected === false ? ' · sin conexión' : '');
const lifeBtn = (p) => `<button class="life ${p.life <= 0 ? 'dead' : ''}" data-a="pStats" data-id="${esc(p.id)}" aria-label="Vidas de ${esc(p.id === V().me ? 'ti' : p.name)}: ${p.life}">${p.life}</button>`;

// Daño de comandante que el rival pid te ha hecho (el mayor de sus comandantes)
function cmdToMe(pid) {
  const v = V();
  return Math.max(0, ...Object.entries(me()?.cmdDmg || {}).filter(([iid]) => v.cards[iid]?.owner === pid).map(([, n]) => n));
}
// Veneno, monarca, iniciativa y demás marcadores de un jugador
function marksHtml(p) {
  return [
    p.poison ? `<i class="poi cb ven" title="Veneno: ${p.poison}">${ctrGlyph('poison')}<b>${p.poison}</b></i>` : '',
    p.monarch ? `<i class="mk" title="Monarca">${ico('crown')}</i>` : '',
    p.initiative ? `<i class="mk" title="Iniciativa">${ico('flag')}</i>` : '',
    p.energy ? `<i class="cb ene" title="Energía: ${p.energy}">${ctrGlyph('energy')}<b>${p.energy}</b></i>` : '',
    p.exp ? `<i class="cb exp" title="Experiencia: ${p.exp}">${ctrGlyph('exp')}<b>${p.exp}</b></i>` : '',
  ].join('');
}
// Tira mínima con los permanentes del rival: miniaturas de lo que no es tierra y cuántas tierras tiene
function stripHtml(pid, max = 7) {
  const v = V();
  const cs = v.zones[pid].battlefield.map((i) => v.cards[i]).filter(Boolean);
  const lands = cs.filter((c) => c.def && !c.down && isLand(def(c.def), c.face) && !creatureNow(def(c.def), c));
  const rest = cs.filter((c) => !lands.includes(c));
  const pics = rest
    .slice(0, max)
    .map((c) => {
      const d = c.def && !(c.down && c.ctrl !== v.me) ? def(c.def) : null;
      const src = d && imgOf(d, c.face || 0, 'small');
      return `<i class="pm ${c.tapped ? 't' : ''}" ${src ? `style="background-image:url('${esc(src)}')"` : ''} title="${esc(d ? nameOf(d, c.face) : 'Boca abajo')}"></i>`;
    })
    .join('');
  const more = rest.length > max ? `<small>+${rest.length - max}</small>` : '';
  const ln = lands.length ? `<small class="pl" title="Tierras">⛰${lands.length}</small>` : '';
  return pics || ln ? `<span class="strip">${pics}${more}${ln}</span>` : '<span class="strip empty"><small>Sin permanentes</small></span>';
}
function gyThumb(pid) {
  const v = V();
  const gy = v.zones[pid].graveyard;
  const c = gy.length ? v.cards[gy[gy.length - 1]] : null;
  const d = c && def(c.def);
  const src = d && imgOf(d, c.face || 0, 'small');
  return gy.length ? `<i class="gyt" title="Cementerio: ${gy.length}">${src ? `<img src="${esc(src)}" alt="" style="rotate:${cardTilt(c.iid).toFixed(1)}deg">` : ''}<b>${gy.length}</b></i>` : '';
}

// Ficha de un rival: nombre, vida, cartas en mano y biblioteca, la última del cementerio, el daño de comandante que te
// ha hecho, sus marcadores y sus permanentes. mini: solo nombre y vida (cuando miras el campo de otro rival).
function oppToken(p, viewed, mini = false) {
  const z = V().zones[p.id];
  const cls = chipCls(p, viewed);
  const lbl = `Ver el campo de ${esc(p.name)}`;
  const mt = matFor(p.id, V());
  const pc = `style="--pcol:${PALETTE[colorOf(p.id)].c}${mt ? `;--omat:url('${esc(mt.url)}');--omat-pos:${esc(mt.pos)}` : ''}"`;
  if (mini) return `<div class="pchip otok mini ${cls}" ${pc} data-a="viewP" data-id="${esc(p.id)}" role="button" tabindex="0" aria-label="${lbl}"><span class="nm">${esc(p.name)}${vozMarca(p.id)}</span>${lifeBtn(p)}</div>`;
  const cmd = cmdToMe(p.id);
  const lv = cmdLevel(cmd);
  return `<div class="pchip otok ${cls}" ${pc} data-a="viewP" data-id="${esc(p.id)}" role="button" tabindex="0" aria-label="${lbl}">
      <span class="nm">${esc(p.name)}${chipState(p)}${vozMarca(p.id)}</span>
      ${lifeBtn(p)}
      <span class="mini">${icon('hand')}${z.handN} ${revMinis(p.id)}${icon('lib')}${z.lib}${gyThumb(p.id)}</span>
      <span class="mini marks">${cmd ? `<i class="cmdd ${lv}" title="Daño de comandante que te ha hecho${lv === 'lethal' ? ': 21 o más' : lv ? ': cerca de 21' : ''}">${icon('crown')}${cmd}</i>` : ''}${marksHtml(p)}</span>
      ${stripHtml(p.id)}
    </div>`;
}
// Tu ficha: vida, veneno y el mayor daño de comandante que has recibido
function meChip(viewed = S.viewPid) {
  const v = V();
  const p = me();
  if (!p) return '';
  const cmdMax = Math.max(0, ...Object.values(p.cmdDmg || {}));
  const lv = cmdLevel(cmdMax);
  return `<div class="pchip me ${chipCls(p, viewed)}" data-a="viewP" data-id="${esc(p.id)}" role="button" tabindex="0" aria-label="Tu campo">
      <span class="nm">Tú${chipState(p)}${vozMarca(p.id)}</span>
      ${lifeBtn(p)}
      <span class="mini">${icon('hand')}${v.zones[p.id].handN} ${icon('lib')}${v.zones[p.id].lib}${cmdMax ? ` <i class="cmdd ${lv}" title="Daño de comandante recibido">${icon('crown')}${cmdMax}</i>` : ''}${marksHtml(p)}</span>
    </div>`;
}
// Fichas de los rivales en el orden de turno; los del mismo equipo, juntos y con la vida compartida
function oppTokens(viewed = S.viewPid, mini = false) {
  const v = V();
  const opps = opponentsInOrder(v.players, v.me);
  return teamGroups(opps)
    .map((g) => {
      const html = g.ids.map((id) => oppToken(pl(id), viewed, mini)).join('');
      if (g.ids.length < 2) return html;
      const life = pl(g.ids[0])?.teamLife ?? pl(g.ids[0])?.life;
      return `<div class="team" role="group" aria-label="Equipo"><span class="team-life" title="Vida del equipo">${life}</span>${html}</div>`;
    })
    .join('');
}
// Para el resto de la app (sim y pruebas): todas las fichas, la tuya la primera
function playersHtml(viewed = S.viewPid) {
  return meChip(viewed) + oppTokens(viewed);
}

// ---------- pilas de cartas: biblioteca, cementerio, exilio y zona de mando ----------
// Un montón con grosor (una capa por carta, hasta 40). La biblioteca, boca abajo con el dorso de Mesa Proxy; el
// cementerio y el exilio, boca arriba con la de arriba a la vista y cada carta con su pequeño giro.
const ZLABEL = { library: 'Biblioteca', graveyard: 'Cementerio', exile: 'Exilio', command: 'Mando', stack: 'Pila' };
const ZICON = { library: 'book', graveyard: 'grave', exile: 'ban', command: 'crown', stack: 'stack' };
// Cada capa se desplaza un poco hacia arriba y hacia ti (Y/Z) según su sitio en la pila
const layerTr = (k, rot = 0) => `translate3d(0, ${(-k * 0.5).toFixed(1)}px, ${(k * 0.8).toFixed(1)}px) rotateZ(${rot.toFixed(1)}deg)`;
function pileHtml(pid, z, extra = '') {
  const v = V();
  const mine = pid === v.me;
  const zz = v.zones[pid];
  const ids = z === 'library' ? null : zz[z];
  const n = z === 'library' ? zz.lib : ids.length;
  const L = pileLayers(n);
  let layers = '';
  for (let k = 0; k < L; k++) {
    const top = k === L - 1;
    if (z === 'library') {
      layers += `<span class="pl" style="transform:${layerTr(k)}">${top ? backHtml(pid) : '<span class="bk"></span>'}</span>`;
      continue;
    }
    // Boca arriba: se ven las tres de arriba; las de debajo, solo su canto. Cada una con su pequeño giro.
    const iid = ids[ids.length - L + k];
    const c = v.cards[iid];
    const d = c && def(c.def);
    const src = k >= L - 3 && d && !c.down ? imgOf(d, c.face || 0, 'small') : null;
    const inner = src ? `<img src="${esc(src)}" alt="" draggable="false">` : c?.down || !d ? backHtml(c?.owner || pid) : '<span class="fc"></span>';
    layers += `<span class="pl" ${top ? `data-top="${esc(iid)}"` : ''} style="transform:${layerTr(k, z === 'command' ? 0 : cardTilt(iid))}">${inner}</span>`;
  }
  const a = z === 'library' ? (mine ? 'libMenu' : 'noop') : 'zone';
  const who = mine ? '' : ` de ${pl(pid)?.name || ''}`;
  const cls = `zone zpile z-${z} ${z === 'library' && mine ? 'lib' : ''} ${n ? '' : 'empty'} ${extra}`;
  return `<button class="${cls}" data-a="${a}" data-id="${esc(pid)}" data-z="${z}" aria-label="${ZLABEL[z]}${esc(who)}: ${n} carta${n === 1 ? '' : 's'}"><span class="pstack" style="--th:${L};--bk:${PALETTE[colorOf(pid)].c}">${layers}</span><span class="pcap">${ico(ZICON[z])}<small>${ZLABEL[z]}</small> <b>${n}</b></span></button>`;
}
// La pila de hechizos, junto a tus pilas: cuántos hay y el de arriba (tocarla la abre)
function stackPile() {
  const v = V();
  const n = v.stack.length;
  const it = n ? v.stack[n - 1] : null;
  const c = it?.iid ? v.cards[it.iid] : null;
  const d = c && def(c.def);
  const src = d && imgOf(d, c.face || 0, 'small');
  const face = it ? `<span class="pl" style="transform:${layerTr(0)}">${src ? `<img src="${esc(src)}" alt="">` : '<span class="fc ab"></span>'}</span>` : '';
  return `<button class="zone zpile z-stack ${n ? '' : 'empty'} ${n && v.turn.prio === v.me ? 'prio' : ''}" data-a="stackSheet" data-z="stack" data-id="${esc(v.me)}" aria-label="Pila: ${n} objeto${n === 1 ? '' : 's'}"><span class="pstack">${face}</span><span class="pcap"><small>Pila</small> <b>${n}</b></span></button>`;
}

// Un lado de la mesa en 3D: tus filas con tus pilas a la derecha y, abajo, tu zona de mando y tu vida; el rival, al
// revés (arriba su mando y su vida, sus pilas a la izquierda). chip: tu vida es tu ficha (en vertical).
function sideHtml(pid, { chip = false, front = false } = {}) {
  const v = V();
  const p = pl(pid);
  if (!p) return '';
  const mine = pid === v.me;
  const piles = mine ? `${stackPile()}${pileHtml(pid, 'exile')}${pileHtml(pid, 'graveyard')}${pileHtml(pid, 'library')}` : `${pileHtml(pid, 'library')}${pileHtml(pid, 'graveyard')}${pileHtml(pid, 'exile')}`;
  const cmd = mine ? 0 : cmdToMe(pid);
  const marks = `${cmd ? `<i class="cmdd ${cmdLevel(cmd)}" title="Daño de comandante que te ha hecho">${icon('crown')}${cmd}</i>` : ''}${marksHtml(p)}`;
  const avatar = `<div class="${mine && chip ? 'pchip me ' : ''}avatar ${mine ? 'mine' : 'op'} ${chipCls(p, S.viewPid)}" ${mine && chip ? `data-a="viewP" data-id="${esc(pid)}" role="button" tabindex="0" aria-label="Tu campo"` : ''}>${lifeBtn(p)}<span class="avl"><b class="nm">${mine ? 'Tu vida' : esc(p.name)}${chipState(p)}${vozMarca(pid)}</b>${marks ? `<span class="mini">${marks}</span>` : ''}</span></div>`;
  const strip = `<div class="bhead strip">${cmdPile(pid)}${avatar}</div>`;
  const board = `<div class="board ${mine ? 'me' : 'opp'}" data-id="${esc(pid)}">${boardHtml(pid, { front })}</div>`;
  const zones = `<div class="zones piles">${piles}</div>`;
  const grid = `<div class="sgrid">${mine ? board + zones : zones + board}</div>`;
  return `<section class="half side ${mine ? 'mine' : 'opp'}" data-id="${esc(pid)}">${matHtml(pid, v)}${mine ? grid + strip : strip + grid}</section>`;
}
// La mesa: un solo tapete inclinado con perspectiva; arriba el rival (si lo hay), una línea en medio y tu lado
function mesaHtml(pids, { chip = false, key = 'mesa' } = {}) {
  const v = V();
  const both = pids.length > 1;
  // Con los dos lados (vertical): dos filas por lado, como en la disposición «Arena»
  const parts = pids.map((pid) => sideHtml(pid, { chip: chip && pid === v.me, front: both }));
  return `<div class="mesa3d ${both ? 'both' : pids[0] === v.me ? 'only-me' : 'only-opp'}" data-keep="${esc(key)}"><div class="plane">${parts.join(both ? '<div class="midline" aria-hidden="true"></div>' : '')}</div></div>`;
}

// La mano de un rival: dorsos de su color y cuántas tiene; las que te ha revelado, boca arriba en su sitio (con la
// marca «Revelada»). Al revelarse se voltean (rotateY, 400 ms) y al dejar de estarlo vuelven a dorso con el volteo
// inverso; después el móvil olvida esa carta.
const revSeen = new Map(); // pid → Map(rid → { pos, def, face }) de lo que se vio la última vez
function revealedOf(pid) {
  return [...(V()?.zones[pid]?.shown || [])].sort((a, b) => a.pos - b.pos);
}
function revCardHtml(pid, r, cls = '') {
  const d = def(r.def);
  const src = (d && imgOf(d, r.face, 'small')) || r.src;
  const nm = d ? nameOf(d, r.face) : r.nm || 'Carta';
  return `<button class="rvc ${cls}" data-a="revZoom" data-id="${esc(pid)}" data-rid="${r.rid}" aria-label="${esc(nm)}, revelada: ver en grande"><span class="rvf">${src ? `<img src="${esc(src)}" alt="${esc(nm)}">` : `<i>${esc(nm)}</i>`}</span><span class="rvb">${backHtml(pid)}</span><b class="rvtag">Revelada</b></button>`;
}
function oppHandHtml(pid) {
  const n = V().zones[pid].handN;
  const shown = revealedOf(pid);
  const before = revSeen.get(pid) || new Map();
  // Se apunta su imagen para poder voltearla a dorso cuando acabe (para entonces el móvil ya ha olvidado la carta)
  const now = new Map(shown.map((r) => [r.rid, { ...r, src: imgOf(def(r.def), r.face, 'small'), nm: def(r.def) ? nameOf(def(r.def), r.face) : '' }]));
  const byPos = new Map(shown.map((r) => [r.pos, r]));
  // Las que dejaron de estar reveladas y siguen en la mano: se voltean a dorso una vez
  const gone = new Map([...before].filter(([rid, r]) => !now.has(rid) && r.pos < n).map(([, r]) => [r.pos, r]));
  revSeen.set(pid, now);
  const max = Math.max(9, ...shown.map((r) => r.pos + 1));
  let html = '';
  for (let k = 0; k < Math.min(n, max); k++) {
    const r = byPos.get(k);
    if (r) html += revCardHtml(pid, r, before.has(r.rid) ? '' : 'flip-in');
    else if (gone.has(k)) html += revCardHtml(pid, gone.get(k), 'flip-out');
    else html += backHtml(pid);
  }
  const lbl = `Mano de ${esc(pl(pid)?.name || '')}: ${n} carta${n === 1 ? '' : 's'}${shown.length ? `, ${shown.length} revelada${shown.length === 1 ? '' : 's'}` : ''}`;
  return `<span class="ohand ${shown.length ? 'has-rev' : ''}" aria-label="${lbl}">${html}<b>${n}</b></span>`;
}
// En la ficha de rival (móvil en vertical): miniaturas de las cartas reveladas junto al número de la mano
function revMinis(pid) {
  return revealedOf(pid)
    .map((r) => {
      const d = def(r.def);
      const src = d && imgOf(d, r.face, 'small');
      return `<i class="rvmini" data-a="revZoom" data-id="${esc(pid)}" data-rid="${r.rid}" role="button" tabindex="0" aria-label="${esc(d ? nameOf(d, r.face) : 'Carta')}, revelada">${src ? `<img src="${esc(src)}" alt="">` : ''}</i>`;
    })
    .join('');
}

// Barra fina entre los rivales y tu mesa: quién juega, la fase y lo que hay en la pila (tocarla la abre)
function pbarHtml() {
  const v = V();
  const ph = PHASES[v.turn.phase];
  const a = pl(v.turn.active);
  const n = v.stack.length;
  return `<div class="pbar ${v.turn.active === v.me ? 'mine' : ''}">
      <button class="phase" data-a="phaseSheet"><b>T${v.turn.n}</b><span>${esc(a?.id === v.me ? 'Tu turno' : a?.name || '')}</span><em>${esc(ph.n)}</em></button>
      <button class="stk ${n ? 'on' : ''} ${v.turn.prio === v.me && n ? 'prio' : ''}" data-a="stackSheet" aria-label="Pila: ${n} objeto${n === 1 ? '' : 's'}">${icon('stack')}<b>${n}</b><small>Pila</small></button>
    </div>`;
}

// Rival ampliado (en vertical y en el móvil girado): encima de la mesa, plano, su nombre, su mano (dorsos) y un botón
// para cerrar; su lado de la mesa se pone frente al tuyo en el mismo tapete. Deslizar el dedo de lado sobre su
// lado pasa al siguiente rival.
function rivalHtml(pid) {
  const p = pl(pid);
  if (!p) return '';
  return `<section class="rival" data-id="${esc(pid)}">
      <b>Campo de ${esc(p.name)}</b>${oppHandHtml(pid)}
    </section>`;
}

// ---------- Rivales: solo uno enfrente, con pestañas ----------
// Una pestaña por rival, en el orden de turno (PC: nombre y vida; móvil: inicial y vida, con el nombre en aria-label y
// al mantenerla pulsada). Un punto naranja marca al que juega su turno, unas espadas al último que te atacó y la del
// rival que se ve va resaltada. Con un solo rival no hay pestañas.
function rivalTabs(viewed) {
  const v = V();
  const opps = opponentsInOrder(v.players, v.me);
  if (opps.length < 2) return '';
  const full = S.layout === 'split';
  return `<div class="otabs players opps" role="tablist" aria-label="Rivales" data-keep="players">${opps
    .map((p) => {
      const turn = p.id === v.turn.active;
      const atk = p.id === S.lastAtk;
      const label = `${p.name}: ${p.life} vida${p.life === 1 ? '' : 's'}${turn ? ', juega su turno' : ''}${atk ? ', el último que te atacó' : ''}${chipState(p)}`;
      const mt = matFor(p.id, v);
      return `<button class="pchip otok tab ${chipCls(p, viewed)} ${atk ? 'atk' : ''}" role="tab" aria-selected="${p.id === viewed}" data-a="viewP" data-lp="tabName" data-id="${esc(p.id)}" aria-label="${esc(label)}" style="--pcol:${PALETTE[colorOf(p.id)].c}${mt ? `;--omat:url('${esc(mt.url)}')` : ''}">
        ${turn ? '<i class="tdot" aria-hidden="true"></i>' : ''}<span class="nm" aria-hidden="true">${esc(full ? p.name : initialOf(p))}</span>${vozMarca(p.id)}${atk ? `<i class="tatk" aria-hidden="true">${ico('swords')}</i>` : ''}<b class="tlife" aria-hidden="true">${p.life}</b>
      </button>`;
    })
    .join('')}</div>`;
}
// Mantener pulsada una pestaña (móvil): su nombre
A.tabName = (ds) => {
  const p = pl(ds.id);
  if (p) toast(`${p.name} · ${p.life} vida${p.life === 1 ? '' : 's'}${chipState(p)}`);
};

// Qué rival se ve en cada momento (lo decide cada móvil con lo que ya recibe; no viaja nada nuevo):
// · cuando empieza el turno de un rival, ese rival (aunque estuvieras viendo a otro);
// · cuando empieza tu turno, el último rival que te atacó (si nadie te ha atacado, el que estabas viendo);
// · si un rival te declara atacantes (a ti o a tus planeswalkers), ese rival.
// Mientras eliges objetivos, declaras atacantes o bloqueadores, repartes daño o tienes un panel o un diálogo abierto, la
// vista no cambia: se apunta (S.pendView) y cambia sola al terminar.
function viewBusy() {
  const v = V();
  if (!v) return true;
  if (S.sheets.length || document.getElementById('dialog')?.className === 'open' || S.drawer || S.pick || zoomEl) return true;
  if (document.body.classList.contains('hand-drag')) return true;
  if (fxOn() && blocksPendingFor(v, v.me)) return true;
  if (fxOn() && v.turn.active === v.me && PHASES[v.turn.phase]?.k === 'attack') return true;
  if ((v.dmgSplit?.need || []).some((x) => x.ctrl === v.me && !v.dmgSplit.plans?.[x.src])) return true;
  return false;
}
function autoView(v) {
  if (v.players.length < 2) return false;
  if (S.avGid !== v.gid) {
    S.avGid = v.gid;
    S.avTrack = null;
    S.lastAtk = null;
    S.pendView = null;
  }
  const r = viewRule(S.avTrack, v);
  S.avTrack = r.track;
  S.lastAtk = r.track.lastAtk;
  if (r.want) S.pendView = r.want;
  return applyPendingView();
}
function applyPendingView() {
  const v = V();
  if (!S.pendView || !v || viewBusy()) return false;
  const pid = S.pendView;
  S.pendView = null;
  if (pid === shownOpponent(v.players, v.me, S.viewPid)) return false;
  S.viewPid = pid;
  return true;
}
// La vista que esperaba (porque había un panel abierto, etc.) cambia en cuanto se termina. Mientras se eligen objetivos
// o a quién se ataca, las pestañas quedan por encima del panel para poder mirar a cualquier rival sin cancelar nada.
const PICK_SHEETS = new Set(['fx', 'attackTo', 'attach', 'blockOf', 'blocks', 'crew']);
setInterval(() => {
  if (S.screen !== 'game') return;
  document.body.classList.toggle('pick-tabs', !!S.pick || PICK_SHEETS.has(topSheet()?.type));
  if (S.pendView && applyPendingView()) render();
}, 250);

// ---------- Disposición «Arena» (móvil girado y PC; referencia: MTG Arena) ----------
// Un solo tapete a pantalla completa con una ligera perspectiva: arriba el rival que se está viendo y abajo tú, con
// dos filas por lado (delante las criaturas y demás permanentes, detrás las tierras). Lo que no es campo (retratos,
// vidas, pilas, mano y botones) va en capas planas por encima, en las esquinas y los bordes; fitAr() deja el campo en
// el hueco libre entre ellas, y las cartas toman el tamaño del alto de su fila (unidades cqh en el CSS).
// Indicador de fases a los lados del retrato: comienzo y principal 1 a la izquierda; principal 2 y final a la derecha.
// El combate se marca con unas espadas en el retrato. Solo se ilumina en el retrato de quien juega su turno.
const RAIL = {
  L: [['beg', 'Comienzo', ['untap', 'upkeep', 'draw'], 'upkeep'], ['m1', 'Principal 1', ['main1'], 'main1']],
  R: [['m2', 'Principal 2', ['main2'], 'main2'], ['end', 'Final', ['end', 'cleanup'], 'end']],
};
const COMBAT_K = ['combat', 'attack', 'block', 'damage', 'endcombat'];
function railHtml(pid, side) {
  const v = V();
  const k = PHASES[v.turn.phase].k;
  const act = v.turn.active === pid;
  return `<span class="rail r-${side.toLowerCase()} ${act ? 'act' : ''}" aria-hidden="true">${RAIL[side].map(([id, n, ks, ic]) => `<i class="ph-${id} ${act && ks.includes(k) ? 'on' : ''}" title="${n}">${phaseIco(ic)}</i>`).join('')}</span>`;
}
// Inicial del jugador en su retrato (con su color)
const initialOf = (p) => ((p?.name || '?').trim().charAt(0) || '?').toUpperCase();
function portraitHtml(pid, { rail = true } = {}) {
  const v = V();
  const p = pl(pid);
  if (!p) return '';
  const mine = pid === v.me;
  const fight = v.turn.active === pid && COMBAT_K.includes(PHASES[v.turn.phase].k);
  const cmd = mine ? 0 : cmdToMe(pid);
  const marks = `${cmd ? `<i class="cmdd ${cmdLevel(cmd)}" title="Daño de comandante que te ha hecho">${icon('crown')}${cmd}</i>` : ''}${marksHtml(p)}`;
  return `<div class="por avatar ${mine ? 'mine' : 'op'} ${chipCls(p, S.viewPid)} ${fight ? 'fight' : ''}" data-id="${esc(pid)}" style="--pcol:${PALETTE[colorOf(pid)].c}">
      ${rail ? railHtml(pid, 'L') : ''}<span class="pface" aria-hidden="true">${esc(initialOf(p))}${fight ? `<i class="pfight" title="Combate">${ico('swords')}</i>` : ''}</span>${lifeBtn(p)}${rail ? railHtml(pid, 'R') : ''}
      <span class="pname"><b class="nm">${mine ? 'Tú' : esc(p.name)}${chipState(p)}${vozMarca(pid)}</b>${marks ? `<span class="mini">${marks}</span>` : ''}</span>
    </div>`;
}
// Las pilas de un jugador en su esquina: la biblioteca como un dorso grande con el número, y al lado el cementerio y
// el exilio. En el móvil, solo biblioteca y cementerio (el exilio y las demás zonas, al tocar el cementerio).
function arPilesHtml(pid) {
  const v = V();
  const mine = pid === v.me;
  const ex = S.layout === 'wide' ? '' : pileHtml(pid, 'exile');
  const lib = pileHtml(pid, 'library', 'big');
  const gy = pileHtml(pid, 'graveyard');
  const nm = mine ? `<b class="arp-n">${esc(store.settings().name || me()?.name || 'Tú')}</b>` : '';
  return `<div class="arp ${mine ? 'mpiles' : 'opiles'}" data-id="${esc(pid)}"><div class="arp-row">${mine ? lib + gy + ex : ex + gy + lib}</div>${nm}</div>`;
}
// Un lado del tapete en la disposición «Arena»: solo sus filas (y su tapete)
function arSideHtml(pid) {
  const v = V();
  const mine = pid === v.me;
  return `<section class="half side ${mine ? 'mine' : 'opp'}" data-id="${esc(pid)}">${matHtml(pid, v)}<div class="board ${mine ? 'me' : 'opp'}" data-id="${esc(pid)}">${boardHtml(pid, { front: true })}</div></section>`;
}
function arMesaHtml(opp) {
  const v = V();
  const parts = [opp ? arSideHtml(opp) : '', arSideHtml(v.me)].filter(Boolean);
  return `<div class="mesa3d ar ${opp ? 'both' : 'only-me'}" data-keep="mesa"><div class="plane">${parts.join('<div class="midline" aria-hidden="true"></div>')}</div></div>`;
}
// El rival que se ve: arriba en el centro su retrato y, detrás, asomando, los dorsos de su mano (solo cuántas tiene);
// su zona de mando al lado del retrato
function arOppHudHtml(opp) {
  if (!opp) return '';
  return `<div class="ophud" data-id="${esc(opp)}"><div class="ohand-peek">${oppHandHtml(opp)}</div>${portraitHtml(opp, { rail: S.layout !== 'wide' })}${cmdPile(opp)}</div>`;
}
// Tú: retrato, vida, indicador de fases y tu zona de mando (abajo en el centro en el PC; en el móvil, abajo a la
// derecha encima de los botones, para no quedar debajo de la mano)
function arMeHudHtml() {
  const v = V();
  return `<div class="mhud">${cmdPile(v.me)}${portraitHtml(v.me, { rail: S.layout !== 'wide' })}</div>`;
}
// Botones de acción, abajo a la derecha y uno encima de otro: «Robar carta», «Pasar turno» y la acción principal (la
// más destacada). En el PC llevan icono y texto; en el móvil, solo icono (salvo «Pasar turno»). Con el panel
// ampliado, encima, el modo Aprendiz, el maná y el efecto global.
const passIconBtn = () => `<button class="btn pass" data-a="endTurn">${ico('skip')}<span>Pasar turno</span></button>`;
function arActHtml() {
  const b = barParts();
  const max = rpMax();
  const srcs = manaOn() ? mySources().length : 0;
  return `<div class="g-act rp ar-act" data-keep="act">
      <div class="rp-ex" ${max ? '' : 'inert'}>
        ${iconBtn('school', 'Modo Aprendiz', 'data-a="learnToggle"', { cls: `learn-btn ${learnOn() ? 'on' : ''}` })}
        ${manaOn() ? iconBtn('droplet', 'Maná disponible', 'data-a="manaSheet"', { cls: 'manabar rp-mana', badge: srcs }) : ''}
        ${iconBtn('burst', 'Efecto global', 'data-a="gGlobal"')}
      </div>
      <footer class="g-bar">${b.btns.map((x) => actBtn(x)).join('')}${b.draw ? drawBtn() : ''}${b.pass ? passIconBtn() : ''}${actBtn(b.main)}</footer>
    </div>`;
}

function stackHtml() {
  const v = V();
  if (!v.stack.length) return '';
  const prio = pl(v.turn.prio);
  const mine = v.turn.prio === v.me;
  const items = [...v.stack].reverse();
  const canForce = R().isHost;
  return `<section class="stackp ${mine ? 'mine' : ''}">
    <header><b>${icon('stack')} Pila (${v.stack.length})</b><span>${mine ? 'Tienes la prioridad' : `Prioridad: ${esc(prio?.name || '—')}`}</span>
    ${canForce ? '<button class="btn small ghost" data-a="forceResolve">Resolver ya</button>' : ''}</header>
    <ol data-keep="stack">${items
      .map((it, k) => {
        const c = it.iid ? v.cards[it.iid] : null;
        const d = c ? def(c.def) : null;
        const src = d ? imgOf(d, c.face, 'small') : null;
        const nm = it.kind === 'spell' ? (d ? nameOf(d, c.face) : 'Hechizo') : it.srcName;
        const insp = it.iid || it.src;
        return `<li><button data-a="stackItem" data-sid="${esc(it.sid)}" ${insp ? `data-insp="${esc(insp)}"` : ''} ${it.kind === 'spell' && it.iid ? `data-card="${esc(it.iid)}"` : ''} class="${k === 0 ? 'top' : ''}">
        ${src ? `<img src="${esc(src)}" alt="">` : `<span class="abil">${it.kind === 'trigger' ? 'Disparo' : 'Habilidad'}</span>`}
        <span><b>${esc(nm)}${it.copy ? ' (copia)' : ''}</b><small>${esc(pl(it.ctrl)?.name || '')}${k === 0 ? ' · se resuelve primero' : ''}</small>${it.fxText || it.text ? `<em>${esc(it.fxText || it.text)}</em>` : ''}</span></button></li>`;
      })
      .join('')}</ol>
  </section>`;
}

// ---------- botones de acción según el momento de la partida ----------
// Lo comparten la barra de abajo (móvil en vertical) y el panel derecho (horizontal y PC). Todos son iconos salvo
// «Pasar turno» y las elecciones que no tienen un icono claro (descartarse, contrarrestar, elegir leyenda): esas
// van con texto. El botón principal de avanzar muestra el icono de la SIGUIENTE fase con «›».
// Cada botón: { a, label, ic, badge, chev, text, primary, data }. msg: lo que se está esperando (va en la pastilla).
function barParts() {
  const v = V();
  const myTurn = v.turn.active === v.me;
  const ph = PHASES[v.turn.phase];
  const next = PHASES[v.turn.phase + 1];
  const out = { msg: '', btns: [], main: null, draw: false, pass: false };
  const P = me();
  const seguir = (a) => ({ a, label: 'Seguir sin esperar', ic: 'skip' });
  if (v.over) {
    out.msg = 'Partida terminada';
    out.main = { a: 'statsOpen', label: 'Estadísticas', ic: 'chart', primary: true };
    return out;
  }
  if (P?.out) {
    out.msg = P.lost ? 'Has perdido: puedes seguir mirando' : 'Te has rendido: puedes seguir mirando';
    out.btns.push({ a: 'statsOpen', label: 'Estadísticas', ic: 'chart' });
    return out;
  }
  // Elecciones de las reglas (leyendas, descartarse en la limpieza): van antes que nada
  const choices = v.pendingChoice || [];
  const myCh = choices.find((x) => x.pid === v.me);
  if (myCh) {
    out.main = { a: 'openChoice', text: true, primary: true, label: myCh.kind === 'discard' ? `Descartarte ${myCh.n === 1 ? 'una carta' : `${myCh.n} cartas`}` : myCh.kind === 'counter' ? `¿Contrarrestar ${myCh.name}?` : `Elegir con qué ${myCh.name} te quedas` };
    return out;
  }
  const otherCounter = choices.find((x) => x.kind === 'counter');
  if (otherCounter) {
    out.msg = `Esperando a que ${pl(otherCounter.pid)?.name || ''} decida si contrarresta ${otherCounter.name}…`;
    if (myTurn || R().isHost) out.btns.push(seguir('forceChoice'));
    return out;
  }
  if (v.stack.length && v.turn.prio === v.me) {
    out.btns.push({ a: 'respond', label: 'Responder', ic: 'bolt' });
    out.main = { a: 'passPrio', label: 'Pasar prioridad', ic: 'pass', primary: true };
    return out;
  }
  if (v.stack.length) {
    out.draw = true;
    out.msg = `Esperando a ${pl(v.turn.prio)?.name || '—'}…`;
    return out;
  }
  // Disparos pendientes: su dueño decide; los demás esperan
  const trigs = v.pendingTrig || [];
  const mine = trigs.filter((t) => t.pid === v.me).length;
  if (mine) {
    out.main = { a: 'openTrig', label: mine > 1 ? 'Decidir disparos' : 'Decidir disparo', ic: 'sparkles', primary: true, badge: mine > 1 ? mine : '' };
    return out;
  }
  if (trigs.length && !v.stack.length) {
    out.msg = `Esperando a que ${[...new Set(trigs.map((t) => pl(t.pid)?.name))].join(', ')} decida su disparo…`;
    return out;
  }
  if (choices.length) {
    out.msg = `Esperando a que ${pl(choices[0].pid)?.name || ''} ${choices[0].kind === 'discard' ? 'se descarte' : 'elija qué leyenda se queda'}…`;
    if (myTurn || R().isHost) out.btns.push(seguir('forceChoice'));
    return out;
  }
  // Bloqueos: el defensor decide; los demás esperan (el activo puede seguir sin esperar)
  if (blocksPendingFor(v, v.me)) {
    if (!fxOn()) {
      out.main = { a: 'openBlocks', label: 'Decidir bloqueos', ic: 'shield', primary: true };
      return out;
    }
    const n = Object.keys(blkPlan(v).assign).length;
    out.btns.push({ a: 'openBlocks', label: 'Lista de bloqueos', ic: 'list' });
    out.main = n ? { a: 'fxBlkGo', label: `Confirmar bloqueos (${n})`, ic: 'shieldCheck', badge: n, primary: true } : { a: 'fxBlkGo', label: 'No bloquear', ic: 'shieldOff', primary: true };
    return out;
  }
  const waiting = v.combat && ph?.k === 'block' ? v.combat.asked.filter((pid) => !v.combat.done.includes(pid)) : [];
  if (waiting.length) {
    out.msg = `Esperando los bloqueos de ${waiting.map((pid) => pl(pid)?.name).join(', ')}…`;
    if (myTurn || R().isHost) out.btns.push(seguir('forceNext'));
    return out;
  }
  out.draw = true;
  if (myTurn) {
    const u = next ? PHASE_UI[next.k] : null;
    out.main = next ? { a: 'nextPhase', label: u.go, ic: u.ic, bdPhase: u.bd || '', chev: true, primary: true } : { a: 'nextPhase', label: 'Fin de turno', ic: 'untap', chev: true, primary: true };
    out.pass = true;
    return out;
  }
  out.msg = `Turno de ${pl(v.turn.active)?.name || '—'} · ${ph.n}`;
  return out;
}

// Un botón de acción: de icono (con su nombre en aria-label y tooltip) o, si no tiene un icono claro, de texto
function actBtn(b, extraCls = '') {
  if (!b) return '';
  const data = `data-a="${b.a}"`;
  if (b.text) return `<button class="btn ${b.primary ? 'primary grow main' : ''} ${extraCls}" ${data}>${esc(b.label)}</button>`;
  const html = b.bdPhase ? `${ico(b.ic)}<span class="bd">${b.bdPhase}</span>` : '';
  return iconBtn(b.ic, b.label, data, { cls: `btn ${b.primary ? 'primary main' : ''} ${extraCls}`, badge: b.bdPhase ? '' : b.badge || '', chev: b.chev, html: html ? html : '' });
}
const drawBtn = () => iconBtn('hand', 'Robar carta', 'data-a="gDraw"', { cls: 'btn draw', badge: '+1' });
const passBtn = () => '<button class="btn pass" data-a="endTurn">Pasar turno</button>';

// Móvil en vertical: la barra de abajo
function barHtml() {
  const b = barParts();
  return `${b.msg ? `<span class="bar-msg">${esc(b.msg)}</span>` : ''}${b.btns.map((x) => actBtn(x)).join('')}${b.draw ? drawBtn() : ''}${actBtn(b.main)}${b.pass ? passBtn() : ''}`;
}

// Tu mano, al estilo de MTG Arena: cartas solapadas en abanico (cada una tapa más o menos el 55 % de la anterior; si
// no caben, se solapan más), con un ligero giro y una curva hacia abajo en los extremos. No se inclina con la mesa.
// Al pasar el ratón (o con el primer toque en el móvil) la que puedes pagar se eleva (ver «el maná que se gastaría»).
// .np: no la puedes pagar ahora (no se eleva); .cant: además apagada si no es su momento.
function handHtml() {
  const v = V();
  const z = v.zones[v.me];
  if (!z.hand.length) return '<p class="hand-empty">Mano vacía</p>';
  const n = z.hand.length;
  const step = Math.min(4, 24 / n);
  return z.hand
    .map((i, k) => {
      const c = v.cards[i];
      if (!c) return '';
      const d = def(c.def);
      // Apagada si no la puedes pagar ahora con tu reserva y tus fuentes sin girar, o si no es su momento
      // (al principio de tu turno no: se ofrece pasar a la fase principal); las tierras, si no puedes jugar
      // más este turno (o no es tu turno)
      const land = d && isLand(d, c.face);
      const ph = PHASES[v.turn.phase].k;
      const notNow = (list) => list.some((x) => x.code !== 'phase' || !EARLY.includes(ph));
      const np = !payOk(c);
      const cant = land ? strict() && landIssues(v, v.me, def, ph, statics()).some((x) => x.code !== 'phase') : np || (strict() && d && notNow(castTiming(v, v.me, c, def, ph)));
      const can = !cant && learnOn() && learn().can.has(i);
      const off = k - (n - 1) / 2;
      const nm = d ? nameOf(d, c.face) : 'Carta';
      return `<div class="hslot ${S.handSel === i ? 'sel' : ''}" data-hs="${esc(i)}" style="--fa:${(off * step).toFixed(2)}deg;--fy:${(off * off * Math.min(1.1, 7 / n)).toFixed(1)}px;--k:${k}">
        <button class="hcard ${cant ? 'cant' : ''} ${np ? 'np' : 'ok'} ${can ? 'can' : ''}" data-a="cardZoom" data-lp="handLp" data-i="${esc(i)}" aria-label="${esc(nm)}">${cardFace(c)}${(() => {
          const r = myShownOf(i);
          if (!r) return '';
          const who = r.to === 'all' ? 'todos' : r.to.map((id) => pl(id)?.name || '').join(', ');
          return `<b class="eye" title="Revelada a ${esc(who)}" aria-label="Revelada a ${esc(who)}">${icon('eye')}<small>${esc(r.to === 'all' ? 'Todos' : who)}</small></b>`;
        })()}</button>
        <button class="hzoom" data-a="handZoom" data-i="${esc(i)}" aria-label="Ver ${esc(nm)} en grande">${icon('search')}</button>
      </div>`;
    })
    .join('');
}
// ¿Se puede pagar ahora? Las tierras, siempre (no llevan maná); sin «Comprobar el maná», todo. El cálculo es el de
// js/mana.js (el pago automático o, si no, la estimación de payEstimate).
function payOk(c) {
  const d = def(c?.def);
  if (!d || isLand(d, c.face) || !manaOn()) return true;
  try {
    if (castable(c)) return true;
  } catch {}
  return !!payGlow(c.iid)?.ok;
}
A.handPayable = (iid) => {
  const c = V()?.cards[iid];
  return !!c && payOk(c);
};
// Pulsación larga en una carta de la mano: en el móvil, la carta en grande; con ratón (clic derecho), su menú
A.handLp = (ds) => (lastPointer() === 'mouse' ? A.cardMenu(ds) : A.handSelect(ds.i));
// Aviso pequeño encima de la mano («Toca otra vez o arrastra para lanzar», «Puede que no tengas maná suficiente»)
let hintT = 0;
A.handHint = (text, ms = 0) => {
  let el = document.getElementById('handHint');
  clearTimeout(hintT);
  if (!text) return el?.remove();
  if (!el) {
    el = document.createElement('div');
    el.id = 'handHint';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = text;
  // Encima de la mano y de la carta elevada (que crece 1,4× hacia arriba)
  const h = document.querySelector('#app .hand')?.getBoundingClientRect();
  const card = document.querySelector('#app .hand .hcard')?.getBoundingClientRect();
  if (h) {
    const top = Math.min(h.bottom, card ? card.top - card.height * 0.85 : h.top);
    el.style.left = `${Math.round(h.left + h.width / 2)}px`;
    el.style.bottom = `${Math.round(innerHeight - top + 6)}px`;
  }
  if (ms) hintT = setTimeout(() => el.remove(), ms);
};

// ---------- modo aprendiz ----------
// Cada jugador lo activa para sí (se guarda en su móvil). Explica el paso del turno, qué puede hacer
// ahora y hace brillar las cartas de la mano que puede jugar. Solo usa lo que este jugador ya ve.
const learnOn = () => !!store.settings().learn;
let learnMemo = { v: null, r: null };
function learn() {
  const v = V();
  if (learnMemo.v === v && learnMemo.fx === fxOn()) return learnMemo.r;
  const P = me();
  const ph = PHASES[v.turn.phase].k;
  const z = v.zones[v.me];
  const st = statics();
  const nm = (c) => nameOf(def(c.def), c.face);
  const cards = (ids) => ids.map((i) => v.cards[i]).filter((c) => c && def(c.def));
  const hand = cards(z.hand);
  const lands = hand.filter((c) => isLand(def(c.def), c.face));
  // Hechizos de la mano y comandantes en la zona de mando que puedes pagar y lanzar en este momento
  const spells = [...hand.filter((c) => !isLand(def(c.def), c.face)), ...cards(z.command)];
  const castNow = spells.filter((c) => (!manaOn() || castable(c)) && !castTiming(v, v.me, c, def, ph).length);
  const landNow = !!lands.length && !landIssues(v, v.me, def, ph, st).length;
  const field = cards(z.battlefield).filter((c) => !c.down && creatureNow(def(c.def), c));
  const attackers = field.filter((c) => !c.att && !attackIssues(v, v.me, c, def, 'attack', st).length);
  const facts = {
    over: !!v.over,
    out: !!P?.out,
    mull: !!P && !P.kept,
    myTurn: v.turn.active === v.me,
    phase: ph,
    activeName: pl(v.turn.active)?.name,
    stackN: v.stack.length,
    prioMine: v.turn.prio === v.me,
    prioName: pl(v.turn.prio)?.name,
    decide: (v.pendingChoice || []).some((x) => x.pid === v.me) || (v.pendingTrig || []).some((t) => t.pid === v.me),
    blockMine: blocksPendingFor(v, v.me),
    landNow,
    landPlayed: (P?.lands || 0) > 0,
    landInHand: !!lands.length,
    castNow: castNow.map(nm),
    instantsNow: castNow.map(nm),
    attackers: attackers.map(nm),
    attacking: field.filter((c) => c.att).length,
    handN: z.hand.length,
    handMax: maxHand(v, v.me, def, st),
    fx: fxOn(), // combate visual: se ataca y se bloquea tocando las cartas
  };
  const can = new Set([...castNow.filter((c) => c.z === 'hand').map((c) => c.iid), ...(landNow ? lands.map((c) => c.iid) : [])]);
  learnMemo = { v, fx: fxOn(), r: { facts, tips: guideTips(facts), can } };
  return learnMemo.r;
}
function guideHtml() {
  if (!learnOn() || !V()) return '';
  const g = learn().tips;
  if (!g) return '';
  const min = !!S.guideMin;
  return `<section class="guide ${min ? 'min' : ''} ${g.tight ? 'tight' : ''}" aria-live="polite">
    <header><button class="guide-t" data-a="guideMin">${icon('cap')}<b>${esc(g.title)}</b></button><button class="icon-btn" data-a="guideSheet" aria-label="Guía del aprendiz">${icon('help')}</button></header>
    ${min ? '' : `${g.text ? `<p>${esc(g.text)}</p>` : ''}${g.tips.length ? `<ul>${g.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`}
  </section>`;
}
const learnBtn = () =>
  `<button class="icon-btn learn-btn ${learnOn() ? 'on' : ''}" data-a="learnToggle" aria-pressed="${learnOn()}" aria-label="Modo aprendiz" title="Modo aprendiz">${icon('cap')}</button>`;
A.learnToggle = () => {
  const on = !learnOn();
  store.saveSettings({ ...store.settings(), learn: on });
  S.guideMin = false;
  closeSheet(true);
  toast(on ? 'Modo aprendiz activado: te iré explicando cada paso' : 'Modo aprendiz quitado');
  render();
};
A.guideMin = () => {
  S.guideMin = !S.guideMin;
  render();
};

// Explicación de una carta en el modo aprendiz: qué es, sus palabras clave y por qué no se puede jugar ahora
function learnCardHtml(c, d, mine) {
  const v = V();
  const ph = PHASES[v.turn.phase].k;
  const st = statics();
  const extra = c.z === 'battlefield' ? [...chars(c).kw] : [];
  const h = cardHelp(d, c.face, extra);
  const why = [];
  if (mine && (c.z === 'hand' || (c.z === 'command' && c.cmd))) {
    if (isLand(d, c.face)) why.push(...landIssues(v, v.me, def, ph, st).map((x) => x.me));
    else {
      why.push(...castTiming(v, v.me, c, def, ph).map((x) => x.me));
      if (manaOn() && !castable(c)) {
        const cost = face(d, c.face)?.mana_cost || '';
        const have = poolSize(me()?.pool || {}) + potential(mySources());
        why.push(`No te llega el maná: cuesta ${cost || 'lo que pone arriba a la derecha'} y ahora puedes conseguir ${have}`);
      }
    }
  } else if (mine && c.z === 'battlefield' && creatureNow(d, c) && !c.down) {
    const at = attackIssues(v, v.me, c, def, 'attack', st).filter((x) => ['sick', 'defender', 'noAttack'].includes(x.code));
    why.push(...at.map((x) => x.me));
  }
  if (!h.types.length && !h.kws.length && !why.length) return '';
  const item = (x) => `<li><b>${esc(x.name)}</b>: ${esc(x.text)}</li>`;
  return `<div class="learn-box">
    <h4>${icon('cap')} Para aprender</h4>
    ${h.types.length ? `<ul>${h.types.map(item).join('')}</ul>` : ''}
    ${h.kws.length ? `<p class="lb-t">Sus habilidades</p><ul>${h.kws.map(item).join('')}</ul>` : ''}
    ${why.length ? `<p class="lb-t">${c.z === 'battlefield' ? 'Ahora' : 'Por qué no puedes jugarla ahora'}</p><ul class="why">${why.map((t) => `<li>${symText(t)}</li>`).join('')}</ul>` : ''}
  </div>`;
}

A.guideSheet = () => openSheet('guide');
SHEETS.guide = {
  title: () => 'Guía del aprendiz',
  html() {
    const v = V();
    const g = v && learnOn() ? learn().tips : null;
    const cur = v ? PHASES[v.turn.phase].k : '';
    const kws = Object.values(KW_HELP).sort((a, b) => a[0].localeCompare(b[0], 'es'));
    return `<div class="guide-sheet">
      ${g ? `<h4 class="grp">Ahora: ${esc(g.title)}</h4>${g.text ? `<p>${esc(g.text)}</p>` : ''}<ul>${g.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <h4 class="grp">Cómo se gana</h4>
      <p>Cada jugador empieza con 20 vidas (40 en Commander). Pierde quien se queda sin vidas, quien tiene que robar sin cartas en la biblioteca o quien llega a 10 contadores de veneno.</p>
      <h4 class="grp">El turno, paso a paso</h4>
      <ol class="phases-help">${PHASES.map((p) => `<li class="${p.k === cur ? 'cur' : ''}"><b>${esc(p.n)}</b> ${esc(PHASE_HELP[p.k]?.mine || '')}</li>`).join('')}</ol>
      <h4 class="grp">El maná</h4>
      <p>Las cartas se pagan con maná. Las tierras dan maná al girarlas: toca una tierra de tu campo y se gira. Los símbolos de arriba a la derecha de cada carta son su coste: los de color piden maná de ese color y el número, maná de cualquier color.</p>
      <details><summary>Tipos de carta</summary><ul>${TYPE_HELP.map(([, n, t]) => `<li><b>${esc(n)}</b>: ${esc(t)}</li>`).join('')}</ul></details>
      <details><summary>Palabras clave</summary><ul>${kws.map(([n, t]) => `<li><b>${esc(n)}</b>: ${esc(t)}</li>`).join('')}</ul></details>
      <p class="hint">Toca cualquier carta para ver qué es y por qué no la puedes jugar.</p>
      <div class="actions">${B(learnOn() ? 'Quitar el modo aprendiz' : 'Activar el modo aprendiz', 'learnToggle')}</div>
    </div>`;
  },
};

// ---------- fondo de la mesa ----------
// Va en un elemento fijo detrás de todo (body::before), así no parpadea al redibujar la partida

// ---------- maná ----------
const manaOn = () => V()?.settings.mana !== false && autoOn(V()?.settings);
// Fuentes de maná sin girar del jugador (skip: carta que se gira como parte del coste)
function mySources(skip = null) {
  const v = V();
  return manaSources(v.zones[v.me].battlefield.map((i) => v.cards[i]), def, v.me, skip, commanderIdentity(v, v.me, def));
}
function canPay(costStr, srcs = mySources(), x = 0, extra = 0) {
  return planPayment(me()?.pool || {}, srcs, parseCost(costStr, x, extra));
}

// Coste de lanzar una carta ahora, con lo que la abarata o encarece, y cómo se pagaría.
// opt: { kick, evoke, convoke: [criaturas], delve: [cartas del cementerio], x, extraStr (guarda) }
function castPlan(c, opt = {}) {
  const v = V();
  const tax = c.z === 'command' && c.cmd ? (pl(c.owner)?.cmdTax?.[c.iid] || 0) * 2 : 0;
  const sc = spellCost(v, v.me, c, def, { from: c.z, kick: !!opt.kick, evoke: !!opt.evoke, tax }, statics());
  const str = sc.str + (opt.extraStr || '');
  let cost = parseCost(str, opt.x || 0, sc.extra, sc.reduce);
  const nDelve = Math.min((opt.delve || []).length, cost.generic);
  if (nDelve) cost = parseCost(str, opt.x || 0, sc.extra, sc.reduce + nDelve);
  let used = [];
  if (opt.convoke?.length) {
    const r = convokeApply(cost, opt.convoke.map((i) => ({ iid: i, colors: colorsOf(def(v.cards[i]?.def)) })));
    cost = r.cost;
    used = r.used;
  }
  return { sc, cost, nDelve, used, tax, plan: planPayment(me()?.pool || {}, mySources(used), cost) };
}
const myUntappedCreatures = () => {
  const v = V();
  return v.zones[v.me].battlefield.map((i) => v.cards[i]).filter((c) => c && !c.tapped && !c.down && creatureNow(def(c.def), c));
};
// ¿Se puede pagar de alguna forma (con todo lo que convoque o excave, o evocándola)?
function castable(c) {
  const v = V();
  const o = castOptions(def(c.def), c.face);
  const all = { delve: o.delve ? v.zones[v.me].graveyard.filter((i) => i !== c.iid) : [], convoke: o.convoke ? myUntappedCreatures().map((x) => x.iid) : [] };
  return castPlan(c, all).plan.ok || (!!o.evoke && castPlan(c, { ...all, evoke: true }).plan.ok);
}
function manaBarHtml(always = false) {
  const v = V();
  if (!manaOn() || (!always && S.viewPid !== v.me)) return '';
  const pool = me()?.pool || {};
  const pot = potential(mySources());
  const chips = MANA.filter((c) => pool[c])
    .map((c) => `${symText(`{${c}}`)}${pool[c] > 1 ? `<b>×${pool[c]}</b>` : ''}`)
    .join(' ');
  return `<button class="manabar" data-a="manaSheet"><span>${chips ? `Reserva: ${chips}` : 'Reserva vacía'}</span><small>${pot ? `${pot} más sin girar` : 'sin fuentes de maná libres'}</small></button>`;
}

// Tu comandante se puede lanzar ahora (te llega el maná, con su impuesto, y es el momento): la zona de
// mando brilla como las criaturas que pueden atacar (con el combate visual activado)
function cmdReady() {
  const v = V();
  if (!fxOn() || !manaOn() || v.over || me()?.out) return false;
  const ph = PHASES[v.turn.phase].k;
  return v.zones[v.me].command.some((i) => {
    const c = v.cards[i];
    const d = c && def(c.def);
    return d && !isLand(d, c.face) && !castTiming(v, v.me, c, def, ph).length && castable(c);
  });
}

// Zona de mando de un jugador (brilla si puedes lanzar tu comandante)
function cmdPile(pid) {
  const v = V();
  if (!v.zones[pid].command.length && !v.settings.commander) return '';
  return pileHtml(pid, 'command', pid === v.me && cmdReady() ? 'cmd-ready' : '');
}

// ---------- pantalla completa ----------
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const fsOk = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const standalone = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
const touchDevice = () => matchMedia('(pointer: coarse)').matches;
// Hueco en la cabecera donde music.js coloca la nota ♪ (así nunca tapa la mesa)
const musicSlot = () => '<span class="music-slot" aria-hidden="true"></span>';

function fsBtn() {
  if (!fsOk()) return '';
  const on = !!fsEl();
  const label = on ? 'Salir de pantalla completa' : 'Pantalla completa';
  return `<button class="icon-btn" data-a="fullscreen" aria-label="${label}" title="${label}">${icon(on ? 'shrink' : 'expand')}</button>`;
}
A.fullscreen = async () => {
  closeSheet(true);
  if (fsEl()) {
    try {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } catch {}
    return;
  }
  const el = document.documentElement;
  try {
    await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen());
  } catch {
    return toast('Tu navegador no deja poner la pantalla completa', 'err');
  }
  // En el móvil, además, gira la mesa a horizontal (Android lo permite; si no se puede, se gira a mano)
  if (touchDevice()) {
    try {
      await screen.orientation.lock('landscape');
    } catch {
      if (innerHeight > innerWidth) toast('Gira el móvil para jugar en horizontal');
    }
  }
};
const onFsChange = () => {
  if (!fsEl()) {
    try {
      screen.orientation?.unlock?.();
    } catch {}
  }
  if (S.screen === 'game') render({ fromNet: true });
};
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);

// ---------- barra superior, menú ☰ y panel derecho (móvil en horizontal y PC) ----------
// Ajustes de la interfaz de cada jugador (Ajustes > Interfaz): modo zurdo, tamaño de la mano, nombres bajo los iconos
const ui = () => store.settings();
function uiCls() {
  const s = ui();
  return [s.lefty ? 'lefty' : '', `hand-${['s', 'm', 'l'].includes(s.handSize) ? s.handSize : 'm'}`, s.iconNames ? 'names' : ''].join(' ');
}
// El panel derecho empieza minimizado; si así lo indica el ajuste, se recuerda cómo se dejó
function rpMax() {
  if (S.rpMax == null) S.rpMax = ui().rememberPanel !== false ? !!ui().rpMax : false;
  return S.rpMax;
}

// Arriba a la izquierda, siempre visibles: ☰, el circulito de la música (lo pone music.js sobre .music-slot) y la fase
function hudHtml() {
  const v = V();
  const ph = PHASES[v.turn.phase];
  const mine = v.turn.active === v.me;
  const who = mine ? 'tu turno' : `turno de ${pl(v.turn.active)?.name || 'otro jugador'}`;
  return `<div class="hud">
      <button class="rbtn" data-a="gDrawer" aria-label="Menú" data-tip="Menú" aria-expanded="${!!S.drawer}">${ico('menu')}</button>
      ${musicSlot()}
      ${comHtml('hud')}
      <button class="phase hud-phase ${mine ? 'mine' : ''}" data-a="phaseSheet" aria-label="Turno ${v.turn.n} · ${esc(ph.n)} · ${esc(who)}"><span class="pi">${phaseIco(ph.k)}</span><b>T${v.turn.n}</b><span class="sep" aria-hidden="true">·</span><em>${esc(ph.n)}</em>${mine ? '' : `<small>${esc(pl(v.turn.active)?.name || '')}</small>`}</button>
    </div>`;
}

// Las preguntas y avisos de la partida (mulligan, partida terminada, esperando a otro…): una pastilla compacta arriba
// Lo que se está esperando (en el móvil en vertical va en la barra de abajo). «Turno de X» no: ya lo dice la fase.
function barMsgPill() {
  const v = V();
  const m = v.over || me()?.out || (v.turn.active !== v.me && !v.stack.length && !(v.pendingTrig || []).length && !(v.pendingChoice || []).length && !v.combat) ? '' : barParts().msg;
  return m ? `<div class="bar-pill"><span>${esc(m)}</span></div>` : '';
}
function askHtml(...parts) {
  const html = parts.filter(Boolean).join('');
  return html ? `<div class="ask" role="status">${html}</div>` : '';
}

// Menú ☰: un panel de unos 220 px que se desliza por encima de la mesa, con una capa oscura detrás
function drawerHtml() {
  const v = V();
  const P = me();
  const z = v.zones[v.me];
  const mine = v.turn.active === v.me;
  const pc = !touchDevice();
  return `<div class="drawer-scrim ${S.drawer ? 'on' : ''}" data-a="gDrawer" data-close="1"></div>
    <aside class="drawer ${S.drawer ? 'on' : ''}" aria-label="Menú de la partida" ${S.drawer ? '' : 'inert'}>
      <header><b>Menú</b><button class="rbtn sm" data-a="gDrawer" data-close="1" aria-label="Cerrar el menú" data-tip="Cerrar">${ico('x')}</button></header>
      <div class="drow">
        ${iconBtn('undo', v.undo ? `Deshacer: ${v.undo}` : 'Deshacer', 'data-a="gUndo"', { cls: v.undo ? '' : 'off' })}
        ${iconBtn('history', 'Historial', 'data-a="logSheet"')}
        ${pc && fsOk() ? iconBtn(fsEl() ? 'minimize' : 'maximize', fsEl() ? 'Salir de pantalla completa' : 'Pantalla completa', 'data-a="fullscreen"') : ''}
        ${iconBtn('gear', 'Ajustes', 'data-a="gSettings"')}
        ${iconBtn('burst', 'Efecto global', 'data-a="gGlobal"')}
        ${iconBtn('tokenPlus', 'Crear ficha', 'data-a="qToken"')}
        ${iconBtn('circlePlus', 'Añadir contadores', 'data-a="qCtr"', { cls: S.pick?.kind === 'ctr' ? 'on' : '' })}
      </div>
      <div class="dcard"><p><b>T${v.turn.n}</b> ${esc(mine ? 'Tu turno' : `Turno de ${pl(v.turn.active)?.name || ''}`)} · ${P?.life ?? 0} vida${P?.life === 1 ? '' : 's'}</p>
        <p class="mu">Mano ${z.handN} · Biblioteca ${z.lib}${P?.poison ? ` · ${P.poison} veneno` : ''}</p></div>
      <button class="btn block dmore" data-a="gMenu">${ico('more')} Más acciones</button>
      ${vozMenuHtml()}
      <div class="dspace"></div>
      ${P && !P.out && !v.over ? `<button class="btn danger block" data-a="concede">${ico('flag')} Rendirse</button>` : ''}
      <button class="btn block" data-a="gLeave">${ico('logout')} Salir de la partida</button>
    </aside>`;
}
// Abrir y cerrar el menú sin repintar la pantalla (para que se deslice)
A.gDrawer = (ds) => {
  S.drawer = ds?.close ? false : !S.drawer;
  const on = !!S.drawer;
  document.querySelector('#app .drawer')?.classList.toggle('on', on);
  document.querySelector('#app .drawer')?.toggleAttribute('inert', !on);
  document.querySelector('#app .drawer-scrim')?.classList.toggle('on', on);
  document.querySelector('#app .hud [data-a=gDrawer]')?.setAttribute('aria-expanded', String(on));
};
export function closeDrawer() {
  if (!S.drawer) return false;
  A.gDrawer({ close: 1 });
  return true;
}
// Ajustes (el engranaje): la ventana de ajustes por secciones (settings.js); si no, el menú de la partida
A.gSettings = () => {
  closeDrawer();
  closeSheet(true);
  if (A.openSettings) A.openSettings({});
  else openSheet('gmenu');
};

// Panel derecho: minimizado (por defecto), una columna estrecha abajo con «Robar carta» y la acción principal;
// ampliado, además el Modo Aprendiz, el maná disponible y «Pasar turno». El botón redondo de arriba lo pliega o amplía.
function rpHtml() {
  const b = barParts();
  const max = rpMax();
  const srcs = manaOn() ? mySources().length : 0;
  return `<div class="hud-r">
      <button class="rbtn ph-help" data-a="phaseHelp" aria-label="Ayuda de la fase" data-tip="Ayuda de la fase" aria-expanded="false">${ico('help')}</button>
      <button class="rbtn rp-tog" data-a="rpToggle" aria-label="${max ? 'Minimizar panel' : 'Ampliar panel'}" data-tip="${max ? 'Minimizar panel' : 'Ampliar panel'}" aria-expanded="${max}">${ico(max ? 'panelClose' : 'panelOpen')}</button>
    </div>
    <div class="g-act rp" data-keep="act">
      <div class="rp-ex" ${max ? '' : 'inert'}>
        ${iconBtn('school', 'Modo Aprendiz', 'data-a="learnToggle"', { cls: `learn-btn ${learnOn() ? 'on' : ''}` })}
        ${manaOn() ? iconBtn('droplet', 'Maná disponible', 'data-a="manaSheet"', { cls: 'manabar rp-mana', badge: srcs }) : ''}
        ${iconBtn('burst', 'Efecto global', 'data-a="gGlobal"')}
        ${b.pass ? passBtn() : ''}
      </div>
      <div class="rp-sp"></div>
      <footer class="g-bar">${b.btns.map((x) => actBtn(x)).join('')}${b.draw ? drawBtn() : ''}${actBtn(b.main)}</footer>
    </div>`;
}
// Sin repintar: la mesa y la mano se ensanchan o estrechan con una transición de 250 ms
A.rpToggle = () => {
  S.rpMax = !rpMax();
  if (ui().rememberPanel !== false) store.saveSettings({ ...store.settings(), rpMax: S.rpMax });
  const g = document.querySelector('#app .game.arena');
  if (!g) return render();
  const max = S.rpMax;
  g.classList.toggle('rp-max', max);
  const t = g.querySelector('.rp-tog');
  const label = max ? 'Minimizar panel' : 'Ampliar panel';
  if (t) {
    t.innerHTML = ico(max ? 'panelClose' : 'panelOpen');
    t.setAttribute('aria-label', label);
    t.dataset.tip = label;
    t.setAttribute('aria-expanded', String(max));
  }
  g.querySelector('.rp-ex')?.toggleAttribute('inert', !max);
  setTimeout(() => requestAnimationFrame(fitPlanes), 270);
};

// ---------- vista ampliada (PC y tableta en horizontal) ----------
// Al pasar el ratón (o tocar) una carta se ve en grande en la columna de la izquierda
function inspectHtml() {
  const v = V();
  const c = S.inspect && v?.cards[S.inspect];
  if (!c) return `<p class="hint">${touchDevice() ? 'Toca' : 'Pasa el ratón por'} una carta para verla aquí en grande.</p>`;
  const d = def(c.def);
  const hidden = !d || (c.down && c.ctrl !== v.me && c.owner !== v.me);
  if (hidden) return backHtml(c.owner, 'big');
  const src = imgOf(d, c.face || 0, 'normal');
  const pt = c.z === 'battlefield' && creatureNow(d, c) ? ptN(c) : null;
  const left = pt && c.dmg && Number.isFinite(parseInt(pt.t, 10)) ? Math.max(0, parseInt(pt.t, 10) - c.dmg) : null;
  const notes = [left != null ? `Ahora ${pt.p}/${left} (${c.dmg} daño)` : pt?.changed ? `Ahora ${pt.p}/${pt.t}` : '', left == null && c.dmg && c.z === 'battlefield' ? `${c.dmg} daño` : '', c.note || ''].filter(Boolean);
  return `${src ? `<img src="${esc(src)}" alt="${esc(nameOf(d, c.face || 0))}">` : `<span class="txtcard big"><b>${esc(nameOf(d, c.face || 0))}</b><i>${esc(typeNow(d, c))}</i></span>`}
    ${notes.length ? `<p>${esc(notes.join(' · '))}</p>` : ''}`;
}
function showInspect(iid) {
  if (S.inspect === iid || !V()?.cards[iid]) return;
  S.inspect = iid;
  const box = document.getElementById('inspect');
  if (box) box.innerHTML = inspectHtml();
}


// ---------- teclado (PC) ----------
// Espacio pulsa el botón principal de abajo (pasar prioridad, siguiente fase, decidir bloqueos…)
window.addEventListener('keydown', (e) => {
  if (S.screen !== 'game' || e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (document.getElementById('dialog').className === 'open' || topSheet()) return;
  const b = document.querySelector('.g-bar .btn.primary');
  e.preventDefault();
  b?.click();
});

// ---------- PC: cuadrícula de rivales (punto 22) ----------
// Con 2 o más rivales, en el PC, la mitad de arriba se divide en un mini tapete por rival (en orden de turno). Un botón
// arriba en el centro cambia entre la cuadrícula y las pestañas (un rival); se recuerda en este navegador. En el
// móvil no cambia nada. Solo se pinta lo que cada jugador ya recibe: nada nuevo viaja por la red.
const rivView = () => (store.get('rivView') === 'tabs' ? 'tabs' : 'grid');
const vtogOn = (opps) => S.layout === 'split' && opps.length >= 2;
const gridOn = (opps) => vtogOn(opps) && rivView() === 'grid';
function vtogHtml(opps, grid) {
  if (!vtogOn(opps)) return '';
  const b = (k, t, on) => `<button class="btn small ${on ? 'on' : ''}" data-a="rivView" data-v="${k}" aria-pressed="${on}">${t}</button>`;
  return `<div class="vtog" role="group" aria-label="Vista de los rivales"><span>Vista:</span>${b('tabs', 'Un rival', !grid)}${b('grid', 'Cuadrícula', grid)}</div>`;
}
A.rivView = (ds) => {
  store.set('rivView', ds.v === 'tabs' ? 'tabs' : 'grid');
  S.gridZoom = null;
  render();
};
// 2-3 rivales en fila; 4 en fila o en 2 × 2 (Ajustes > Interfaz); 5 o más, en 2 filas
function gridCols(n) {
  if (n >= 5 || (n === 4 && ui().grid4 === '2x2')) return Math.ceil(n / 2);
  return n;
}
function ogridHtml(opps) {
  return `<div class="ogrid ${S.gridZoom ? 'has-zoom' : ''}" style="--gc:${gridCols(opps.length)}" role="group" aria-label="Rivales">${opps.map((p) => miniMatHtml(p.id)).join('')}</div>`;
}
// Un mini tapete: el tapete del rival a escala (cabecera con nombre, vida y cartas en mano; tierras agrupadas ×N,
// permanentes, biblioteca, cementerio y exilio). Borde naranja si juega su turno y espadas si fue el último que te
// atacó. Clic en un hueco: se amplía sobre la cuadrícula (o, eligiendo a quién atacar, se le ataca).
function miniMatHtml(pid) {
  const v = V();
  const p = pl(pid);
  if (!p) return '';
  const turn = v.turn.active === pid;
  const atk = S.lastAtk === pid;
  const zoom = S.gridZoom === pid;
  const nh = v.zones[pid].handN;
  const cmd = cmdToMe(pid);
  const marks = `${cmd ? `<i class="cmdd ${cmdLevel(cmd)}" title="Daño de comandante que te ha hecho">${icon('crown')}${cmd}</i>` : ''}${marksHtml(p)}`;
  const piles = `${pileHtml(pid, 'library')}${pileHtml(pid, 'graveyard')}${pileHtml(pid, 'exile')}`;
  return `<section class="omini ${chipCls(p, null)} ${turn ? 'turn' : ''} ${atk ? 'atk' : ''} ${zoom ? 'zoomed' : ''}" data-id="${esc(pid)}" data-a="gridOpen" aria-label="Tapete de ${esc(p.name)}" style="--pcol:${PALETTE[colorOf(pid)].c}">
      ${matHtml(pid, v)}
      <header class="om-h">${turn ? '<i class="tdot" title="Juega su turno"></i>' : ''}<b class="nm">${esc(p.name)}${chipState(p)}${vozMarca(pid)}</b>${atk ? `<i class="tatk" title="El último que te atacó">${ico('swords')}</i>` : ''}${marks ? `<span class="mini">${marks}</span>` : ''}<span class="om-hn" title="Cartas en mano">${nh} en mano</span>${cmdPile(pid)}${lifeBtn(p)}</header>
      <div class="om-body"><div class="board opp" data-id="${esc(pid)}">${boardHtml(pid, { front: true })}</div><div class="om-piles">${piles}</div></div>
      ${zoom ? `<button class="rbtn om-x" data-a="gridClose" aria-label="Cerrar" data-tip="Cerrar">${ico('x')}</button>` : ''}
    </section>`;
}
A.gridOpen = (ds) => {
  const v = V();
  if (!v || !pl(ds.id)) return;
  // Eligiendo a quién atacar: clic en el tapete de un rival = atacarle
  if (topSheet()?.type === 'attackTo' && attackOptions().some((o) => o.ref.p === ds.id)) return A.attTo({ r: refKey({ p: ds.id }) });
  if (S.gridZoom === ds.id) return;
  S.gridZoom = ds.id;
  render();
};
A.gridClose = () => {
  if (!S.gridZoom) return false;
  S.gridZoom = null;
  render();
  return true;
};
escClosers.push({ p: 2, fn: () => S.screen === 'game' && A.gridClose() });
// Clic fuera del tapete ampliado lo cierra (sin tocar hojas, diálogos ni la carta ampliada: no cancela nada)
addEventListener(
  'pointerdown',
  (e) => {
    if (!S.gridZoom || S.screen !== 'game') return;
    if (e.target?.closest?.('.omini.zoomed, #sheet, #dialog, .zoomv, #pickBar')) return;
    S.gridZoom = null;
    queueMicrotask(render);
  },
  true
);

// La pantalla de partida en la disposición «Arena»: el tapete a pantalla completa y, por encima, en capas planas, la
// barra de arriba, los rivales, los retratos, las pilas, la mano y los botones
function arHtml({ status, over, mull }) {
  const v = V();
  const opps = opponentsInOrder(v.players, v.me);
  const grid = gridOn(opps);
  if (!grid) S.gridZoom = null;
  const opp = grid ? null : shownOpponent(v.players, v.me, S.viewPid);
  const n = v.players.length - 1;
  const askBox = askHtml(over, mull, barMsgPill());
  // Al cambiar de rival, su lado aparece con una transición corta (sin animaciones, directo)
  const swap = opp && S.lastShown && S.lastShown !== opp && S.lastShownGid === v.gid;
  S.lastShown = opp;
  S.lastShownGid = v.gid;
  // Móvil girado: la mano se puede minimizar (se recuerda en el móvil); el campo ocupa entonces su sitio y las cartas
  // se ven más grandes, como con la mano vacía
  const wide = S.layout === 'wide';
  const hmin = wide && store.get('handMin') === true;
  const nh = v.zones[v.me].hand.length;
  const htog = wide ? iconBtn('hand', hmin ? `Enseñar la mano (${nh} carta${nh === 1 ? '' : 's'})` : 'Minimizar la mano', 'data-a="handMin"', { cls: `rbtn hand-tog ${hmin ? 'on' : ''}`, badge: hmin ? nh : '' }) : '';
  return `<div class="game ${S.layout} arena ar2 ${rpMax() ? 'rp-max' : ''} ${uiCls()} ${askBox ? 'asking' : ''} ${n > 1 ? 'multi' : ''} ${swap ? 'swap' : ''} ${hmin ? 'hand-min' : ''} ${grid ? 'grid' : ''} ${vtogOn(opps) ? 'has-vtog' : ''}">
      <div class="g-main">
        ${status}
        ${stackHtml()}
        ${guideHtml()}
        ${arMesaHtml(opp)}
      </div>
      ${vtogHtml(opps, grid)}
      ${grid ? ogridHtml(opps) : rivalTabs(opp)}
      ${arOppHudHtml(opp)}
      ${opp ? arPilesHtml(opp) : ''}
      ${arPilesHtml(v.me)}
      ${arMeHudHtml()}
      <div class="hand fan" data-keep="hand" style="--n:${v.zones[v.me].hand.length || 1}">${handHtml()}</div>
      ${htog}
      ${arActHtml()}
      ${hudHtml()}
      ${arHudRHtml()}
      ${askBox}
      ${drawerHtml()}
    </div>`;
}
A.handMin = () => {
  store.set('handMin', store.get('handMin') !== true);
  render();
};
// Arriba a la derecha: la ayuda de la fase, el botón del panel (amplía los botones de abajo) y los ajustes
function arHudRHtml() {
  const max = rpMax();
  return `<div class="hud-r">
      <button class="rbtn ph-help" data-a="phaseHelp" aria-label="Ayuda de la fase" data-tip="Ayuda de la fase" aria-expanded="false">${ico('help')}</button>
      <button class="rbtn rp-tog" data-a="rpToggle" aria-label="${max ? 'Minimizar panel' : 'Ampliar panel'}" data-tip="${max ? 'Minimizar panel' : 'Ampliar panel'}" aria-expanded="${max}">${ico(max ? 'panelClose' : 'panelOpen')}</button>
      ${S.layout === 'wide' ? '' : `<button class="rbtn" data-a="gSettings" aria-label="Ajustes" data-tip="Ajustes">${ico('gear')}</button>`}
    </div>`;
}

// ---------- pantalla ----------
SCREENS.game = {
  relayout: true,
  html() {
    const r = R();
    const v = V();
    if (!r || !v) return '<main class="pad"><p class="empty">No hay partida.</p></main>';
    if (!S.viewPid || !v.players.some((p) => p.id === S.viewPid)) S.viewPid = v.me;
    const P = me();
    const ph = PHASES[v.turn.phase];
    const need = P && !P.kept ? Math.max(0, P.mull - (v.settings.freeMull === 'always' || v.players.length > 2 ? 1 : 0)) : 0;
    const status = r.isHost ? '' : r.status === 'ready' ? '' : '<div class="netwarn">Reconectando con el anfitrión…</div>';
    const over = v.over
      ? `<div class="over"><b>${esc(overMsg(v))}</b>${r.isHost ? '<button class="btn small primary" data-a="rematch">Revancha</button>' : ''}<button class="btn small" data-a="gLeave">Salir</button></div>`
      : P?.out
        ? `<div class="over"><b>${P.lost ? `Has perdido: ${esc(P.lost)}` : 'Te has rendido'}</b><button class="btn small" data-a="gLeave">Salir</button></div>`
        : '';
    const mull = P && !P.kept && !P.out ? `<div class="mull"><span>${P.mull ? `Mulligan ${P.mull}: ${need ? `al quedarte pondrás ${need} carta${need > 1 ? 's' : ''} en el fondo` : 'gratis'}` : '¿Te quedas esta mano?'}</span><button class="btn small" data-a="mulligan">Mulligan</button><button class="btn small primary" data-a="keep">Quedarme</button></div>` : '';
    const menuBtn = `<button class="icon-btn" data-a="gMenu" aria-label="Menú" title="Menú">${icon('menu')}</button>`;
    const logBtn = `<button class="icon-btn" data-a="logSheet" aria-label="Historial" title="Historial">${icon('history')}</button>`;
    // Deshacer: solo aparece si tu última acción es la última de la partida
    const undoBtn = v.undo ? `<button class="icon-btn undo-btn" data-a="gUndo" aria-label="Deshacer: ${esc(v.undo)}" title="Deshacer: ${esc(v.undo)}">${icon('undo')}</button>` : '';
    const phase = `<button class="phase" data-a="phaseSheet"><b>T${v.turn.n}</b><span>${esc(pl(v.turn.active)?.id === v.me ? 'Tu turno' : pl(v.turn.active)?.name || '')}</span><em>${esc(ph.n)}</em></button>`;
    // El rival que se ve enfrente (uno solo; con varios, se elige con las pestañas)
    const n = v.players.length - 1;
    const focus = n ? shownOpponent(v.players, v.me, S.viewPid) : null;

    // Móvil en vertical: los rivales arriba en fichas, la barra de fase y la mesa en 3D: tu lado (y, si tocas una
    // ficha, el de ese rival enfrente, en el mismo tapete); debajo, tu maná, la mano en abanico y los botones
    if (S.layout === 'tall')
      return `<div class="game tall ${focus ? 'focus' : ''}">
      <header class="g-top">${menuBtn}<span class="g-title">Mesa Proxy</span>${learnBtn()}${undoBtn}${musicSlot()}${r.offline ? fsBtn() + logBtn : comHtml('top')}<button class="icon-btn ph-help" data-a="phaseHelp" aria-label="Ayuda de la fase" title="Ayuda de la fase" aria-expanded="false">${icon('help')}</button></header>
      ${status}
      ${over}
      ${rivalTabs(focus)}
      ${pbarHtml()}
      ${stackHtml()}
      ${mull}
      ${guideHtml()}
      ${focus ? rivalHtml(focus) : ''}
      ${mesaHtml(focus ? [focus, v.me] : [v.me], { chip: true })}
      <div class="mesa-slot" aria-hidden="true"></div>
      <div class="mebar">${manaBarHtml(true)}</div>
      <div class="hand fan" data-keep="hand" style="--n:${v.zones[v.me].hand.length || 1}">${handHtml()}</div>
      <footer class="g-bar">${barHtml()}</footer>
    </div>`;

    // En horizontal: fase y tu ficha a la izquierda, la mesa en el centro con los rivales sentados alrededor
    // (izquierda, enfrente y derecha) y maná y botones a la derecha. Con un solo rival en el PC, los dos lados en
    // el mismo tapete, como en la mesa de verdad. Con más, cada rival en su asiento con su lado de la mesa (PC) o
    // con su ficha (móvil girado; al tocarla, su lado frente al tuyo).
    // PC y móvil girado: disposición «Arena» (un rival enfrente)
    return arHtml({ status, over, mull });
    const split = S.layout === 'split';
    const opps = opponentsInOrder(v.players, v.me).map((p) => p.id);
    // Con un solo rival en el móvil girado, su ficha va a la izquierda y no arriba: el alto es lo que falta
    const plan = S.layout === 'wide' && opps.length === 1 ? { left: opps, top: [], right: [] } : seatPlan(opps);
    const oppSeat = (pid) =>
      split ? `<div class="seat-b" data-id="${esc(pid)}"><div class="ohand-row">${oppHandHtml(pid)}</div>${mesaHtml([pid], { key: `mesa-${pid}` })}</div>` : oppToken(pl(pid), S.viewPid);
    const side = (list, k) => (list.length ? `<div class="seat s${k} n${list.length}">${list.map(oppSeat).join('')}</div>` : '');
    let table;
    // Rival ampliado en el móvil girado: solo su lado (con los dos, en tan poco alto, las cartas quedaban diminutas);
    // el tuyo vuelve con ✕
    if (focus) table = `<div class="fhead"><div class="players opps mini">${oppTokens(S.viewPid, true)}</div>${rivalHtml(focus)}</div>${mesaHtml([focus])}`;
    else if (split && n === 1) table = `<div class="ohand-row">${oppHandHtml(opps[0])}</div>${mesaHtml([opps[0], v.me])}`;
    else table = `<div class="table seats-${n} ${plan.left.length ? 'has-l' : ''} ${plan.top.length ? 'has-t' : ''} ${plan.right.length ? 'has-r' : ''}">${side(plan.left, 'l')}${side(plan.top, 't')}${side(plan.right, 'r')}<div class="seat sm">${mesaHtml([v.me])}</div></div>`;
    // Planos (docs/planos): la columna izquierda desaparece. Arriba a la izquierda, el menú ☰, el circulito de la música
    // y la fase; las preguntas de la partida, en una pastilla arriba; la mesa ocupa casi todo; la mano abajo; a la
    // derecha, el panel de botones. El menú ☰ es un panel que se desliza por encima de la mesa.
    const askBox = askHtml(over, mull, barMsgPill());
    return `<div class="game ${S.layout} arena ${rpMax() ? 'rp-max' : ''} ${uiCls()} ${focus ? 'focus' : ''} ${askBox ? 'asking' : ''}">
      <div class="g-main">
        ${status}
        ${stackHtml()}
        ${guideHtml()}
        ${table}
      </div>
      <div class="hand fan" data-keep="hand" style="--n:${v.zones[v.me].hand.length || 1}">${handHtml()}</div>
      ${rpHtml()}
      ${hudHtml()}
      ${askBox}
      ${drawerHtml()}
    </div>`;
  },
  after() {
    const v = V();
    if (!v) return;
    if (autoView(v)) return setTimeout(render);
    if (v.turn.prio === v.me && S.lastPrio !== v.v && v.stack.length) {
      if (S.lastPrioState !== `${v.stack.length}:${v.turn.prio}:${v.stack.at(-1)?.sid}`) navigator.vibrate?.([30, 40, 30]);
    }
    S.lastPrioState = `${v.stack.length}:${v.turn.prio}:${v.stack.at(-1)?.sid}`;
    S.lastPrio = v.v;
    notifyTriggers(v);
    notifyCasts(v);
    notifyWarnings(v);
    const myTrig = (v.pendingTrig || []).find((t) => t.pid === v.me);
    if (myTrig && S.trigAsked !== myTrig.id && !S.sheets.length) {
      S.trigAsked = myTrig.id;
      navigator.vibrate?.(30);
      openTrig(myTrig);
    }
    const myCh = (v.pendingChoice || []).find((x) => x.pid === v.me);
    if (myCh && S.choiceAsked !== myCh.id && !S.sheets.length) {
      S.choiceAsked = myCh.id;
      navigator.vibrate?.(30);
      openSheet('choice', { id: myCh.id, sel: [] });
    }
    if (blocksPendingFor(v, v.me) && S.blockAsked !== `${v.turn.n}` && !S.sheets.length) {
      S.blockAsked = `${v.turn.n}`;
      navigator.vibrate?.([40, 60, 40]);
      if (!fxOn()) openSheet('blocks', {});
      else toast('Te atacan: toca una criatura tuya y luego al atacante para bloquear', 'warn');
    }
    keepAwake();
  },
};

// Cuando se cumple el disparo de una carta, todos lo ven en un aviso (y su dueño nota una vibración).
// Al entrar en la partida no se repiten los de antes.
function notifyTriggers(v) {
  const log = v.log || [];
  const last = log.length ? log[log.length - 1].i : 0;
  if (S.trigSeenGame !== v.gid || S.trigSeen == null) {
    S.trigSeenGame = v.gid;
    S.trigSeen = last;
    return;
  }
  const fresh = log.filter((e) => e.trig && e.i > S.trigSeen);
  S.trigSeen = Math.max(S.trigSeen, last);
  if (!fresh.length) return;
  // Los tuyos, en un aviso corto; los de los rivales, en un aviso arriba con el texto de la carta para comprobarlo
  for (const e of fresh.slice(-3)) {
    if (e.trig === v.me || R()?.offline) toast(e.m.replace(/^Disparo de /, ''), 'trig');
    else trigNote(e, v);
  }
  if (fresh.some((e) => e.trig === v.me)) navigator.vibrate?.([20, 30, 20]);
}

// Sin prioridad, cuando alguien lanza una carta, los demás la ven en grande con quién la lanza y su texto en
// castellano, hasta que la cierran (botón «Cerrar», clic fuera o Esc). Quien la lanza también la ve si no es un
// permanente (instantáneos, conjuros…), porque va directa al cementerio y no daría tiempo a leerla. Sale del registro
// (la carta lanzada es pública; las boca abajo no llevan su carta). Si se lanzan varias, salen una detrás de otra.
// Al entrar en la partida no se repiten las de antes.
let castEl = null;
let castCur = null;
const castQ = [];
const castFace = (e) => e.cast.face || 0;
function castNonPerm(e) {
  const d = def(e.cast.def);
  const f = d && (face(d, castFace(e)) || d);
  return !!f && !isPermanentType(f.type_line || d.type_line);
}
function notifyCasts(v) {
  const log = v.log || [];
  const last = log.length ? log[log.length - 1].i : 0;
  if (S.castSeenGame !== v.gid || S.castSeen == null) {
    S.castSeenGame = v.gid;
    S.castSeen = last;
    return;
  }
  const fresh = log.filter((e) => e.cast && e.i > S.castSeen && (e.by !== v.me || castNonPerm(e)));
  S.castSeen = Math.max(S.castSeen, last);
  // (con la prioridad activada ya se ve en la pila)
  if (v.settings.prio !== false) return;
  castQ.push(...fresh);
  if (!castEl) showCast(castQ.shift());
}
function showCast(e) {
  if (!e) return;
  const d = def(e.cast.def);
  if (!d) return showCast(castQ.shift());
  const mine = e.by === V()?.me;
  const who = mine ? 'Has' : esc(pl(e.by)?.name || '');
  const nm = nameOf(d, castFace(e));
  const src = imgOf(d, castFace(e), 'normal');
  castCur = e;
  castEl = document.createElement('div');
  castEl.className = 'castbig';
  castEl.setAttribute('role', 'dialog');
  castEl.setAttribute('aria-modal', 'true');
  castEl.setAttribute('aria-label', `${mine ? 'Has lanzado' : `${pl(e.by)?.name || ''} lanza`} ${nm}`);
  const more = castQ.length ? `<span class="cb-more">${castQ.length} más</span>` : '';
  // La imagen de Scryfall entera (sin recortar copyright ni artista); sin imagen, la carta de texto
  const img = src ? `<img class="cb-card" src="${esc(src)}" alt="${esc(nm)}">` : `<div class="cb-card txt"><span class="txtcard"><b>${esc(nm)}</b><i>${esc(typeOf(d, castFace(e)) || '')}</i></span></div>`;
  castEl.innerHTML = `<div class="cb-box">
      <p class="cb-who"><b>${who}</b> ${mine ? 'lanzado' : 'lanza'} <b>${esc(nm)}</b>${more}</p>
      <div class="cb-main">${img}<div class="cb-txt">${cardTextHtml(d, castFace(e))}</div></div>
      <div class="cb-acts">${mine && e.cast.iid && castNonPerm(e) ? `<button class="btn" data-cb="acts">Acciones</button>` : ''}<button class="btn primary" data-cb="close">${castQ.length ? 'Siguiente' : 'Cerrar'}</button></div>
    </div>`;
  castEl.addEventListener('click', (ev) => {
    // «Acciones»: aplicar a mano lo que hace la carta (cuenta para las estadísticas)
    if (ev.target.closest('[data-cb=acts]')) {
      ev.preventDefault();
      ev.stopPropagation();
      const iid = e.cast.iid;
      closeCast(false);
      return openSpellFx(iid);
    }
    // Cierra el botón o un clic fuera del cuadro; dentro (p. ej. «Texto oficial en inglés») no
    if (ev.target.closest('[data-cb=close]') || !ev.target.closest('.cb-box')) {
      ev.preventDefault();
      ev.stopPropagation();
      closeCast(true);
    }
  });
  document.body.appendChild(castEl);
  castEl.querySelector('[data-cb=close]')?.focus({ preventScroll: true });
}
// ---------- «Acciones» de un instantáneo o conjuro lanzado ----------
// Quien lo lanzó marca lo que hace (se pueden marcar varias: daño a un jugador o a una criatura, destruir, exiliar o
// devolver un permanente, ganar o perder vidas, robar, crear fichas), y en cada una a quién y cuánto. «Aplicar» las
// hace en orden; la ficha va la última, porque se elige en la hoja de fichas (con las de esta carta primero) y puede
// ser para ti o para otro jugador. Cuenta para las estadísticas. Las reglas no se bloquean: se avisa, como siempre.
const SFX = [
  { k: 'dmgP', t: 'damage', on: 'p', label: 'Daño a un jugador', n: true },
  { k: 'dmgC', t: 'damage', on: 'c', label: 'Daño a una criatura', n: true, cre: true },
  { k: 'destroy', t: 'destroy', on: 'c', label: 'Destruir un permanente' },
  { k: 'exile', t: 'exile', on: 'c', label: 'Exiliar un permanente' },
  { k: 'bounce', t: 'bounce', on: 'c', label: 'Devolver a la mano' },
  { k: 'gain', t: 'gain', on: 'p', label: 'Ganar vidas', n: true },
  { k: 'lose', t: 'lose', on: 'p', label: 'Perder vidas', n: true },
  { k: 'draw', t: 'draw', on: 'p', label: 'Robar cartas', n: true },
  { k: 'token', t: 'token', on: 'p', label: 'Crear ficha', n: true, me: true },
  { k: 'grant', t: 'grant', on: 'c', label: 'Dar habilidad', cre: true, kws: true },
  { k: 'pump', t: 'pump', on: 'c', label: '+X/+X', cre: true, pt: true },
  { k: 'shield', t: 'shield', on: 'pc', label: 'Escudo (prevenir el daño)' },
];
// Las que se pueden dar (hasta el final del turno), en el orden en que salen
const GRANTS = [
  ['indestructible', 'Indestructible'],
  ['hexproof', 'Antimaleficio'],
  ['unblockable', 'Imbloqueable'],
  ['flying', 'Volar'],
  ['trample', 'Arrollar'],
  ['first strike', 'Dañar primero'],
  ['double strike', 'Dañar dos veces'],
  ['deathtouch', 'Toque mortal'],
  ['lifelink', 'Vínculo vital'],
  ['vigilance', 'Vigilancia'],
  ['haste', 'Prisa'],
  ['menace', 'Amenaza'],
  ['reach', 'Alcance'],
];
function openSpellFx(iid) {
  const c = V()?.cards[iid];
  const d = c && def(c.def);
  if (!d) return;
  openSheet('spellFx', { iid, name: nameOf(d, c.face || 0), sel: [], done: [] });
}
const sfxOf = (k) => SFX.find((x) => x.k === k);
SHEETS.spellFx = {
  title: (sh) => `Acciones de ${sh.name}`,
  html(sh) {
    const v = V();
    const on = (k) => sh.sel.some((x) => x.k === k);
    const chips = `<p class="hint">Marca todo lo que hace la carta (puedes marcar varias).</p><div class="sfx-acts" role="group" aria-label="Qué hace">${SFX.map(
      (x) => `<button class="chip ${on(x.k) ? 'on' : ''}" data-a="sfxKind" data-k="${x.k}" aria-pressed="${on(x.k)}">${on(x.k) ? '✓ ' : ''}${x.label}</button>`
    ).join('')}</div>`;
    const block = (s, i) => {
      const a = sfxOf(s.k);
      const same = (r) => s.ref && (r.p ? s.ref.p === r.p : s.ref.c === r.c);
      const opt = (r, label, sub) =>
        `<button class="sfx-t ${same(r) ? 'on' : ''}" data-a="sfxTg" data-i="${i}" data-p="${esc(r.p || '')}" data-c="${esc(r.c || '')}" aria-pressed="${!!same(r)}"><b>${esc(label)}</b><small>${esc(sub)}</small></button>`;
      let tgs = '';
      const players = () => v.players.filter((p) => !p.out).map((p) => opt({ p: p.id }, p.id === v.me ? 'Tú' : p.name, `${p.life} vidas`)).join('');
      if (a.on === 'pc') tgs = players();
      if (a.on === 'p') tgs = v.players.filter((p) => !p.out).map((p) => opt({ p: p.id }, p.id === v.me ? 'Tú' : p.name, `${p.life} vidas`)).join('');
      if (a.on !== 'p')
        tgs += v.players
          .flatMap((p) => v.zones[p.id].battlefield.map((x) => v.cards[x]))
          .filter((c) => {
            const d = c && def(c.def);
            if (!d || (c.down && c.ctrl !== v.me)) return false;
            if (a.pt || a.kws) return creatureNow(d, c);
            return !a.cre || creatureNow(d, c) || /\b(Planeswalker|Battle)\b/.test(typeNow(d, c));
          })
          .map((c) => opt({ c: c.iid }, nameOf(def(c.def), c.face), c.ctrl === v.me ? 'tuya' : `de ${pl(c.ctrl)?.name || ''}`))
          .join('');
      const unit = a.t === 'draw' ? 'Cartas' : a.t === 'damage' ? 'Daño' : a.t === 'token' ? 'Fichas' : 'Vidas';
      const num = a.n ? `<div class="sfx-n"><span>${unit}</span><button class="qty" data-a="sfxN" data-i="${i}" data-d="-1" aria-label="Menos">−</button><b>${s.n}</b><button class="qty" data-a="sfxN" data-i="${i}" data-d="1" aria-label="Más">+</button></div>` : '';
      const q = a.t === 'token' ? '¿Para quién?' : a.on === 'p' ? '¿A quién?' : a.on === 'pc' ? '¿A quién o a qué?' : a.cre && (a.pt || a.kws) ? '¿A qué criatura?' : '¿A qué permanente?';
      const kws = a.kws
        ? `<p class="hint">Hasta el final del turno (puedes marcar varias):</p><div class="sfx-acts sfx-kw">${GRANTS.map(([k, label]) => `<button class="chip ${s.kw?.includes(k) ? 'on' : ''}" data-a="sfxKw" data-i="${i}" data-k="${esc(k)}" aria-pressed="${!!s.kw?.includes(k)}">${s.kw?.includes(k) ? '✓ ' : ''}${label}</button>`).join('')}</div>`
        : '';
      const step = (f, label) => `<div class="sfx-n"><span>${label}</span><button class="qty" data-a="sfxPt" data-i="${i}" data-f="${f}" data-d="-1" aria-label="${label}: menos">−</button><b>${s[f] > 0 ? '+' : ''}${s[f]}</b><button class="qty" data-a="sfxPt" data-i="${i}" data-f="${f}" data-d="1" aria-label="${label}: más">+</button></div>`;
      const pts = a.pt ? `<p class="hint">Hasta el final del turno:</p>${step('p', 'Fuerza')}${step('tt', 'Resistencia')}` : '';
      return `<section class="sfx-b"><h4 class="grp">${a.label} · ${q}</h4>${kws}${pts}<div class="sfx-tgs">${tgs || '<p class="hint">No hay ninguno.</p>'}</div>${num}${a.t === 'token' ? '<p class="hint">La ficha la eliges al aplicar.</p>' : ''}</section>`;
    };
    const ready = sh.sel.length && sh.sel.every((s) => s.ref && (s.k !== 'grant' || s.kw?.length) && (s.k !== 'pump' || s.p || s.tt));
    return `${chips}${sh.sel.map(block).join('')}${sfxDone(sh)}
      <div class="actions"><button class="btn primary" data-a="sfxGo" ${ready ? '' : 'disabled'}>Aplicar${sh.sel.length > 1 ? ` (${sh.sel.length})` : ''}</button><button class="btn" data-a="sfxEnd">Hecho</button></div>`;
  },
};
const sfxDone = (sh) => (sh.done.length ? `<ul class="sfx-done">${sh.done.map((t) => `<li>✓ ${esc(t)}</li>`).join('')}</ul>` : '');
A.sfxKind = (ds) => {
  const sh = topSheet();
  const i = sh.sel.findIndex((x) => x.k === ds.k);
  if (i >= 0) sh.sel.splice(i, 1);
  else {
    // En el orden de la lista; la ficha, para ti si no dices otra cosa
    sh.sel.push({ k: ds.k, ref: sfxOf(ds.k).me ? { p: V().me } : null, n: 1, kw: [], p: 1, tt: 1 });
    sh.sel.sort((a, b) => SFX.findIndex((x) => x.k === a.k) - SFX.findIndex((x) => x.k === b.k));
  }
  renderSheet();
};
A.sfxTg = (ds) => {
  const s = topSheet().sel[+ds.i];
  if (!s) return;
  s.ref = ds.p ? { p: ds.p } : { c: ds.c };
  renderSheet();
};
A.sfxKw = (ds) => {
  const s = topSheet().sel[+ds.i];
  if (!s) return;
  s.kw = s.kw?.includes(ds.k) ? s.kw.filter((k) => k !== ds.k) : [...(s.kw || []), ds.k];
  renderSheet();
};
A.sfxPt = (ds) => {
  const s = topSheet().sel[+ds.i];
  if (!s) return;
  s[ds.f] = Math.max(-20, Math.min(20, (s[ds.f] || 0) + parseInt(ds.d, 10)));
  renderSheet();
};
A.sfxN = (ds) => {
  const s = topSheet().sel[+ds.i];
  if (!s) return;
  s.n = Math.max(1, Math.min(99, s.n + parseInt(ds.d, 10)));
  renderSheet();
};
A.sfxGo = async () => {
  const sh = topSheet();
  if (!sh?.sel.length || !sh.sel.every((s) => s.ref && (s.k !== 'grant' || s.kw?.length) && (s.k !== 'pump' || s.p || s.tt))) return;
  const v = V();
  const whoOf = (r) => (r.p ? (r.p === v.me ? 'ti' : pl(r.p)?.name) : nameOf(def(v.cards[r.c]?.def), v.cards[r.c]?.face || 0));
  let tok = null;
  // (si el anfitrión rechaza alguna, sale su aviso como en cualquier acción)
  for (const s of sh.sel) {
    const a = sfxOf(s.k);
    if (a.t === 'token') {
      tok = s;
      continue;
    }
    await act({ type: 'spellFx', iid: sh.iid, t: a.t, n: s.n, ref: s.ref, ...(a.kws ? { kw: s.kw } : {}), ...(a.pt ? { p: s.p, tt: s.tt } : {}) });
    const what = a.kws ? `Gana ${s.kw.map(kwName).join(', ')}` : a.pt ? `${s.p >= 0 ? '+' : ''}${s.p}/${s.tt >= 0 ? '+' : ''}${s.tt}` : a.n ? `${a.label}: ${s.n}` : a.label;
    sh.done.push(`${what} — ${whoOf(s.ref)}`);
  }
  sh.sel = [];
  if (tok) {
    sh.done.push(`Crear ${tok.n === 1 ? 'una ficha' : `${tok.n} fichas`} para ${whoOf(tok.ref)} (elígela)`);
    // Encima de esta hoja: al crearla se vuelve aquí
    openSheet('tokens', { iid: sh.iid, forPid: tok.ref.p, n: tok.n, fromFx: true });
    return;
  }
  renderSheet();
};
A.sfxEnd = () => closeSheet();

// El texto traducido llega más tarde: se actualiza al repintar
afterRender.push(() => {
  if (!castEl || !castCur) return;
  const d = def(castCur.cast.def);
  const box = castEl.querySelector('.cb-txt');
  const html = d ? cardTextHtml(d, castFace(castCur)) : '';
  if (box && box.dataset.h !== html) {
    box.innerHTML = html;
    box.dataset.h = html;
  }
});
function closeCast(next = false) {
  if (!castEl) return false;
  castEl.remove();
  castEl = null;
  castCur = null;
  if (next && S.screen === 'game') showCast(castQ.shift());
  else castQ.length = 0;
  return true;
}
escClosers.push({ p: 0, fn: () => closeCast(true) });
afterRender.push(() => S.screen !== 'game' && closeCast());

// Avisos de acciones fuera de fase (los apunta el anfitrión en el registro con «ow»): a los demás, una notificación
// breve con ⚠ (si no los han quitado en Ajustes > Juego > Avisos de reglas); a quien la hizo, que se ha avisado y
// que puede deshacerla. Al entrar en la partida no se repiten los de antes.
function notifyWarnings(v) {
  const log = v.log || [];
  const last = log.length ? log[log.length - 1].i : 0;
  if (S.owSeenGame !== v.gid || S.owSeen == null) {
    S.owSeenGame = v.gid;
    S.owSeen = last;
    return;
  }
  const fresh = log.filter((e) => (e.ow || e.gfx) && e.i > S.owSeen);
  S.owSeen = Math.max(S.owSeen, last);
  for (const e of fresh.slice(-3)) {
    // Efecto global: todos reciben la notificación
    if (e.gfx) toast(e.gfx, 'warn', { pid: e.by !== v.me ? e.by : null });
    else if (e.by === v.me) toast(v.undo ? 'Se ha avisado al resto de jugadores (si fue un error, puedes deshacerlo)' : 'Se ha avisado al resto de jugadores', 'warn');
    else if (store.settings().ruleWarn !== false) toast(`⚠ ${e.ow}`, 'ow', { pid: e.by });
  }
}

function overMsg(v) {
  const w = pl(v.over?.winner);
  if (w) return w.id === v.me ? '¡Has ganado la partida!' : `${w.name} gana la partida`;
  const P = me();
  if (v.players.length === 1) return P?.lost ? `Fin de la partida: ${P.lost}` : 'Fin de la partida';
  return 'Empate: nadie gana';
}

let wakeLock = null;
async function keepAwake() {
  if (wakeLock || !navigator.wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => (wakeLock = null));
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.screen === 'game') keepAwake();
});

// ---------- acciones generales ----------
A.noop = () => {};
// Ver a un rival (pestaña, notificación). No cancela lo que se esté haciendo (objetivos, atacantes…)
A.viewP = (ds) => {
  const v = V();
  if (!v || ds.id === v.me || !v.players.some((p) => p.id === ds.id)) return;
  S.viewPid = ds.id;
  S.pendView = null;
  render();
};
// La pila en una hoja (desde la barra de fase)
A.stackSheet = () => openSheet('stackList');
SHEETS.stackList = {
  title: () => 'Pila',
  html() {
    const v = V();
    if (!v?.stack.length) return '<p class="hint">La pila está vacía. Aquí se ven los hechizos y las habilidades que esperan a resolverse (el de arriba, primero).</p>';
    return stackHtml();
  },
};
// Deslizar el dedo de lado sobre el campo ampliado de un rival pasa al siguiente (o al anterior). Con el dedo se usan
// los eventos táctiles (el navegador podría quedarse el gesto de puntero para desplazar); con ratón, los de puntero.
let swipe = null;
const swipeStart = (x, y, target) => {
  // Sobre la cabecera del rival ampliado o dentro de su lado del tapete (por posición: los huecos del tapete no
  // reciben toques y el toque llega al contenedor que desplaza la mesa)
  const side = (S.screen === 'game' && target?.closest?.('#app .mesa3d.both') && document.querySelector('#app .mesa3d.both .side.opp')) || null;
  const r = side?.getBoundingClientRect();
  const inSide = r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  swipe = S.screen === 'game' && (target?.closest?.('#app .rival') || inSide) ? { x, y, t: Date.now() } : null;
};
function swipeEnd(x, y) {
  const w = swipe;
  swipe = null;
  if (!w || Date.now() - w.t > 2500) return;
  const dx = x - w.x;
  const dy = y - w.y;
  if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
  const v = V();
  const opps = opponentsInOrder(v.players, v.me).map((p) => p.id);
  const i = opps.indexOf(S.viewPid);
  if (i < 0 || opps.length < 2) return;
  S.viewPid = opps[(i + (dx < 0 ? 1 : -1) + opps.length) % opps.length];
  render();
}
document.addEventListener('touchstart', (e) => e.touches.length === 1 && swipeStart(e.touches[0].clientX, e.touches[0].clientY, e.target), { passive: true });
document.addEventListener('touchend', (e) => e.changedTouches[0] && swipeEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY), { passive: true });
document.addEventListener('pointerdown', (e) => e.pointerType !== 'touch' && swipeStart(e.clientX, e.clientY, e.target));
document.addEventListener('pointerup', (e) => e.pointerType !== 'touch' && swipeEnd(e.clientX, e.clientY));
// Robar a mano: en tu paso de robar (la app ya roba sola al llegar). Fuera de él se pregunta, porque
// una carta puede hacerte robar.
A.gDraw = async () => {
  const v = V();
  let force = false;
  if (strict() && !(v.turn.active === v.me && PHASES[v.turn.phase].k === 'draw')) {
    const yes = await confirmDlg('No te toca robar', `${v.turn.active === v.me ? 'Solo se roba en tu paso de robar' : 'No es tu turno: solo se roba en tu paso de robar'} (la app ya roba sola al llegar a él). Si una carta te hace robar, puedes robar igualmente: se avisará a todos en el registro.`, 'Robar igualmente', true);
    if (!yes) return;
    force = true;
  }
  act({ type: 'draw', n: 1, force });
};
A.passPrio = () => act({ type: 'pass' });
A.forceResolve = async () => {
  if (await confirmDlg('¿Resolver ya lo de arriba de la pila?', 'Úsalo si alguien no responde o se ha desconectado.')) act({ type: 'resolve' });
};
A.nextPhase = () => act({ type: 'next' });
A.endTurn = () => act({ type: 'endTurn' });
A.mulligan = () => act({ type: 'mulligan' });
A.keep = () => {
  const v = V();
  const P = me();
  const need = Math.max(0, P.mull - (v.settings.freeMull === 'always' || v.players.length > 2 ? 1 : 0));
  if (!need) return act({ type: 'keep', bottom: [] });
  openSheet('bottom', { need, sel: [] });
};
A.rematch = async () => {
  if (await confirmDlg('¿Empezar una revancha?', 'Se reparte de nuevo con los mismos mazos.')) {
    const e = R().rematch();
    if (e) toast(e, 'err');
  }
};
// Salir de la partida: un invitado puede volver a entrar con el mismo código (la reconexión de siempre); si sale el
// anfitrión, la sala se cierra para todos
A.gLeave = async () => {
  closeDrawer();
  const r = R();
  const host = r?.isHost && !r.offline;
  const text = r?.offline ? 'Se acaba esta partida en solitario.' : host ? 'Eres el anfitrión: si sales, la partida se cerrará para todos.' : 'Saldrás de la sala. Podrás volver a entrar con el mismo código mientras la partida siga.';
  if (!(await confirmDlg('¿Salir de la partida?', text, 'Salir', true))) return;
  if (await leaveRoom(true)) go('home');
};

// Toque rápido en tus tierras: gira una para añadir su maná (o endereza una si están todas giradas)
A.landTap = async (ds) => {
  const v = V();
  const ids = (ds.ids || ds.i).split(',');
  const cs = ids.map((i) => v.cards[i]).filter(Boolean);
  // Para enderezar, mejor una que no haya entrado girada este turno
  const target = cs.find((c) => !c.tapped) || cs.find((c) => !justTapped(c)) || cs[0];
  if (!target) return;
  const d = def(target.def);
  const n = !target.tapped && manaOn() && d && !target.down ? activatedAbilities(d, target.face).findIndex((ab) => ab.mana && ab.cost.tap && !ab.cost.mana && !ab.cost.sacSelf && !ab.cost.life && !ab.cost.other.length) : -1;
  if (n >= 0) return manaTapFlow(target, n);
  untapGo(target);
};
// Girar para sacar maná: si la carta tiene varias habilidades de maná ({C} y la de color de una tierra de
// dolor), se elige entre todas; si solo hay una, como siempre (con su elección de color si la tiene)
function manaTapFlow(c, n) {
  const abs = activatedAbilities(def(c.def), c.face);
  const idxs = abs.map((ab, i) => (ab.mana && ab.cost.tap && !ab.cost.mana && !ab.cost.sacSelf && !ab.cost.life && !ab.cost.other.length ? i : -1)).filter((i) => i >= 0);
  if (idxs.length < 2) return activateFlow(c.iid, n);
  const items = manaItems(c, idxs);
  // Antes se comprueba lo mismo que al activar (mareo, ya girada...): se usa la primera para eso
  return activateFlow(c.iid, n, { pick: items });
}

// Tierra que ha entrado girada este turno: no da maná hasta tu próximo paso de enderezar
const justTapped = (c) => !!c?.tapped && c.etbT === V().turn.n && isLand(def(c.def), c.face);
async function untapGo(c, close = false) {
  let force = false;
  if (justTapped(c)) {
    const r = await overrule('Esta tierra ha entrado girada', `${nameOf(def(c.def), c.face)} ha entrado girada este turno: no se endereza ni da maná hasta tu próximo paso de enderezar`);
    if (!r.go) return;
    force = r.force;
  }
  (close ? doClose : act)({ type: 'tap', iid: c.iid, force });
}

// ---------- hoja de carta ----------
A.cardMenu = (ds) => {
  payHi = payGlow(ds.i);
  if (S.handSel && S.handSel !== ds.i) S.handSel = null;
  openSheet('gcard', { iid: ds.i });
};

// ---------- tocar una carta ----------
// Un clic (ratón) o un toque (móvil) la enseña en grande (ver «carta ampliada»). Las acciones, con clic derecho o
// manteniéndola pulsada (en la mano, mantenerla pulsada la enseña en grande; sus acciones, desde ahí).
// Una tierra tuya girada pregunta si quieres recuperar el maná que dio (te equivocaste al girarla).
A.cardZoom = (ds) => {
  const v = V();
  const c = v?.cards[ds.i];
  if (!c) return;
  // Doble clic (o doble toque) en una carta tuya del campo: se gira o se endereza
  if (landDouble(c)) return;
  // (una tierra tuya girada: se espera un momento por si es un doble clic, que la endereza sin preguntar)
  if (c.z === 'battlefield' && c.ctrl === v.me && c.tapped && isLand(def(c.def), c.face)) {
    clearTimeout(landT);
    landT = setTimeout(() => landBack(ds), 350);
    return;
  }
  // PC: carta pública de un rival (campo, cementerio o exilio): imagen y texto, sin botones; otro clic la cierra
  if (pcView() && rivalPublic(ds.i)) {
    if (zoomEl?.dataset.i === ds.i) return closeZoom();
    return showZoom(ds.i, { info: true, rival: true });
  }
  // PC, carta de tu mano: su información a la izquierda y su ventana de acciones (otro clic en la misma, se cierran)
  if (c.z === 'hand' && c.owner === v.me && pcView()) return S.handPin === ds.i ? pinClose() : pinOpen(ds.i);
  // Con ratón: la carta en grande; otro clic en la misma la oculta
  if (zoomEl?.dataset.i === ds.i) return closeZoom();
  showZoom(ds.i);
};

// Doble clic o doble toque en una carta tuya del campo (menos de 350 ms entre los dos): la gira o, si está girada, la
// endereza. El primer clic hace lo de siempre (verla en grande; con una tierra girada, preguntar por su maná).
// Girar una carta que da maná lo añade, como desde su menú.
let lastLand = null; // { iid, t }
let landT = 0;
const ownPerm = (c) => !!c && c.z === 'battlefield' && c.ctrl === V()?.me;
function landDouble(c) {
  if (!ownPerm(c)) return false;
  const now = Date.now();
  const prev = lastLand;
  if (prev && prev.iid === c.iid && now - prev.t < 350) {
    lastLand = null;
    clearTimeout(landT);
    closeZoom();
    A.gTap({ i: c.iid });
    return true;
  }
  lastLand = { iid: c.iid, t: now };
  return false;
}
// Carta pública de un rival: en el campo (boca arriba), en su cementerio o en su exilio. Las ocultas, nunca.
function rivalPublic(iid) {
  const v = V();
  const c = iid && v?.cards[iid];
  if (!c || !c.def || c.down || !def(c.def)) return false;
  if (c.z === 'battlefield') return c.ctrl !== v.me;
  return ['graveyard', 'exile'].includes(c.z) && c.owner !== v.me;
}
// La carta de un rival bajo el ratón: una del campo o la de arriba de su cementerio o su exilio
function rivalCardAt(t) {
  const cd = t?.closest?.('#app .cd[data-i]');
  if (cd) return rivalPublic(cd.dataset.i) ? cd.dataset.i : null;
  const top = t?.closest?.('#app .zpile:is(.z-graveyard, .z-exile)')?.querySelector('[data-top]')?.dataset.top;
  return top && rivalPublic(top) ? top : null;
}

// ---------- el maná que se gastaría ----------
// Al pasar el ratón por una carta de tu mano (o con el primer toque en el móvil, o al tocarla para verla) que puedes
// pagar ahora con lo que hay en tu campo y en tu reserva, la carta se eleva y se iluminan, con su color, las fuentes
// que se girarían (y la reserva, si se usa). Si no se puede pagar, no se eleva ni se ilumina nada.
// Se calcula solo en tu móvil (la mano es tuya y el campo es público) y no se envía a nadie.
const MANA_HUE = { W: '#f5ecc2', U: '#4fb0ff', B: '#b48cff', R: '#ff6a4a', G: '#4fd27a', C: '#d6dbe6' };
let payHi = null; // { iid, ok, taps: Set, color: { iid: '#hex' }, pool, names }
function payGlow(iid) {
  const v = V();
  const c = v?.cards[iid];
  if (!c || c.owner !== v.me || !['hand', 'command'].includes(c.z) || !c.def) return null;
  const d = def(c.def);
  if (!d || isLand(d, c.face)) return null;
  let taps = null;
  let usesPool = false;
  try {
    // Lo que haría el pago automático (con impuestos y rebajas que la app entiende)...
    const cp = castPlan(c);
    if (cp.plan.ok) {
      taps = cp.plan.taps;
      usesPool = taps.reduce((n, t) => n + t.bundle.length, 0) + (cp.plan.life ? cp.plan.life / 2 : 0) < cp.cost.total;
    } else {
      // ...o la estimación de js/mana.js (la otra cara de una carta modal, {2/W}, X = 0...)
      const tax = c.z === 'command' && c.cmd ? (pl(c.owner)?.cmdTax?.[c.iid] || 0) * 2 : 0;
      const e = payEstimate(d, { pool: me()?.pool || {}, sources: mySources(), life: me()?.life ?? 0, extra: tax });
      if (e?.ok) {
        taps = e.taps;
        usesPool = taps.reduce((n, t) => n + t.bundle.length, 0) + e.life / 2 < e.cost.total;
      }
    }
  } catch {
    return null;
  }
  if (!taps) return { iid, ok: false };
  const names = {};
  const color = {};
  for (const t of taps) {
    const x = v.cards[t.iid];
    const nm = nameOf(def(x?.def), x?.face || 0);
    (names[nm] ||= { n: 0, c: x }).n++;
    color[t.iid] = MANA_HUE[t.bundle[0]] || MANA_HUE.C;
  }
  return { iid, ok: true, taps: new Set(taps.map((t) => t.iid)), color, pool: usesPool, names };
}
function paintPayHi() {
  document.querySelectorAll('.pay-hi').forEach((el) => {
    el.classList.remove('pay-hi');
    el.style.removeProperty('--pc');
  });
  document.querySelectorAll('#app .hcard.lift').forEach((el) => el.classList.remove('lift'));
  document.querySelectorAll('#app .hslot.sel').forEach((el) => el.classList.remove('sel'));
  if (S.handSel) document.querySelector(`#app .hand .hcard[data-i="${CSS.escape(S.handSel)}"]`)?.parentElement?.classList.add('sel');
  // PC: la carta elegida con un clic queda elevada y resaltada mientras su información y sus acciones estén abiertas
  document.querySelectorAll('#app .hand').forEach((h) => h.classList.toggle('has-pin', !!S.handPin));
  document.querySelectorAll('#app .hand .hslot').forEach((el) => el.classList.toggle('pin', !!S.handPin && el.dataset.hs === S.handPin));
  if (!payHi?.ok) return;
  document.querySelector(`#app .hand .hcard[data-i="${CSS.escape(payHi.iid)}"]`)?.classList.add('lift');
  document.querySelectorAll('#app .board.me .cd[data-i], #app .half.mine .cd[data-i]').forEach((el) => {
    const ids = (el.dataset.ids || el.dataset.i).split(',');
    const hit = ids.find((i) => payHi.taps.has(i));
    if (!hit) return;
    el.classList.add('pay-hi');
    el.style.setProperty('--pc', payHi.color[hit]);
  });
  if (payHi.pool) document.querySelectorAll('#app .manabar').forEach((el) => el.classList.add('pay-hi'));
}
A.payHint = (iid, { drag = false } = {}) => {
  // Sin carta (se suelta un arrastre, el ratón sale de la mano...), vuelve la elegida con un clic, si la hay
  payHi = iid ? payGlow(iid) : S.handPin ? payGlow(S.handPin) : null;
  paintPayHi();
  dragShort(drag && !payHi?.ok ? iid : null);
  return payHi;
};
// Móvil: el primer toque en una carta de la mano solo la selecciona (se eleva si la puedes pagar); el segundo, la
// lanza (handgest.js). Tocar fuera la suelta.
A.handSelect = (iid) => {
  S.handSel = iid || null;
  A.payHint(S.handSel);
  if (!iid && document.getElementById('handHint')?.textContent.startsWith('Toca otra vez')) A.handHint('');
  // La carta elegida se eleva (sin repintar la pantalla)
  document.querySelectorAll('#app .hand .hslot').forEach((x) => x.classList.toggle('sel', !!iid && x.dataset.hs === iid));
  // Móvil: con la carta elevada, su información encima de la mano (en el PC se ve al hacer clic)
  if (iid && lastPointer() !== 'mouse' && V()?.cards[iid]?.z === 'hand') requestAnimationFrame(() => S.handSel === iid && showZoom(iid, { peek: true }));
  else if (zoomEl?.classList.contains('peek')) closeZoom();
};
A.handZoom = (ds) => showZoom(ds.i);
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!S.handSel || e.target.closest?.('#app .hand .hslot.sel, .zoomv')) return;
    A.handSelect(null);
  },
  true
);
// Arrastrando una carta que no puedes pagar: tus tierras se oscurecen y se dice qué falta
function dragShort(iid) {
  document.body.classList.remove('pay-short');
  document.getElementById('payMsg')?.remove();
  const v = V();
  const c = iid && v?.cards[iid];
  const d = c && def(c.def);
  if (!c || !d || !manaOn() || c.z !== 'hand' || isLand(d, c.face)) return;
  let cp;
  try {
    cp = castPlan(c);
  } catch {
    return;
  }
  if (cp.plan.ok || castable(c) || payGlow(iid)?.ok) return;
  document.body.classList.add('pay-short');
  const m = document.createElement('div');
  m.id = 'payMsg';
  m.setAttribute('role', 'status');
  m.innerHTML = `Puede que no tengas maná suficiente${cp.plan.missing ? ` · te falta ${symText(costText(cp.plan.missing))}` : ''}`;
  document.body.appendChild(m);
}
// En el ordenador, al pasar el ratón por una carta de la mano, esa carta sube, se endereza y queda por encima (.hov);
// si se puede pagar, además se iluminan sus fuentes. La carta se elige con el sitio de cada una SIN elevar (las cajas
// de las cartas, giradas con el abanico): de las que contienen el puntero, la de más arriba en el abanico. Así la
// carta elevada, que es más grande, no le roba el ratón a sus vecinas. Encima de la parte que sobresale de la
// elevada, sigue siendo esa.
let hoverIid = null;
function handCardAt(x, y) {
  const hand = document.querySelector('#app .hand');
  if (!hand) return null;
  const hr = hand.getBoundingClientRect();
  // La carta elegida con un clic está elevada (y derecha) por encima de sus vecinas: donde se ve, es ella
  const pr = S.handPin && hand.querySelector('.hslot.pin .hcard > :is(img, .txtcard)')?.getBoundingClientRect();
  if (pr && x >= pr.left && x <= pr.right && y >= pr.top && y <= pr.bottom) return S.handPin;
  let best = null;
  [...hand.querySelectorAll(':scope > .hslot')].forEach((slot, k) => {
    // El punto, pasado a las coordenadas de la carta sin girar (deshaciendo el giro del abanico)
    const st = getComputedStyle(slot);
    const m = st.transform && st.transform !== 'none' ? new DOMMatrix(st.transform) : new DOMMatrix();
    const [ox, oy] = st.transformOrigin.split(' ').map(parseFloat);
    const L = hr.left + hand.clientLeft + slot.offsetLeft - hand.scrollLeft;
    const T = hr.top + hand.clientTop + slot.offsetTop;
    const p = new DOMPoint(x - L - ox, y - T - oy).matrixTransform(m.inverse());
    const lx = p.x + ox;
    const ly = p.y + oy;
    if (lx >= 0 && lx <= slot.offsetWidth && ly >= 0 && ly <= slot.offsetHeight && (!best || k > best.k)) best = { iid: slot.dataset.hs, k };
  });
  if (best) return best.iid;
  // Sobre la parte de la carta elevada que sobresale de su sitio, sigue siendo esa
  const up = hoverIid && hand.querySelector('.hslot.hov .hcard > :is(img, .txtcard)')?.getBoundingClientRect();
  return up && x >= up.left && x <= up.right && y >= up.top && y <= up.bottom ? hoverIid : null;
}
function setHover(iid) {
  if (iid === hoverIid) return;
  const was = hoverIid;
  hoverIid = iid;
  document.querySelectorAll('#app .hand .hslot').forEach((x) => x.classList.toggle('hov', !!iid && x.dataset.hs === iid));
  // Con una carta elegida con un clic, las demás solo se elevan: su maná y la ventana de información siguen con la elegida
  if (iid) {
    if (!S.handPin && (!payHi || payHi.iid !== iid)) A.payHint(iid);
  } else if (payHi?.iid === was && !lookingAt(was)) A.payHint(null);
  pvWant(iid);
}
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || S.screen !== 'game' || document.body.classList.contains('hand-drag')) return;
  const hand = document.querySelector('#app .hand');
  if (!hand) return setHover(null);
  setHover(handCardAt(e.clientX, e.clientY));
});
document.addEventListener('pointerleave', () => setHover(null));
// Si la mano se repinta con el ratón encima, la carta elevada sigue elevada
afterRender.push(() => {
  if (!hoverIid) return;
  const el = document.querySelector(`#app .hand .hslot[data-hs="${CSS.escape(hoverIid)}"]`);
  if (el) el.classList.add('hov');
  else hoverIid = null;
});
// Se apaga cuando ya no se está mirando esa carta
const lookingAt = (iid) => zoomEl?.dataset.i === iid || topSheet()?.iid === iid || document.body.classList.contains('hand-drag');
afterRender.push(() => {
  if (S.handSel && V()?.cards[S.handSel]?.z !== 'hand') S.handSel = null;
  pinCheck();
  pvCheck();
  if (S.handPin) payHi = payGlow(S.handPin);
  else if (payHi) payHi =lookingAt(payHi.iid) || payHi.iid === hoverIid || payHi.iid === S.handSel ? payGlow(payHi.iid) : null;
  else if (hoverIid && V()?.cards[hoverIid]?.z === 'hand') payHi = payGlow(hoverIid);
  else if (S.handSel) payHi = payGlow(S.handSel);
  paintPayHi();
  paintTargets();
  placePin();
});

// ---------- PC: la mano con ratón (hover = imagen; clic = información y acciones) ----------
// Lo más alto que llega la mano con una carta elevada (las ventanas de la izquierda acaban encima, sin taparla)
function handLiftTop() {
  const rs = [...document.querySelectorAll('#app .hand .hslot')].map((s) => s.getBoundingClientRect()).filter((r) => r.height);
  if (!rs.length) return innerHeight - 12;
  const h = Math.max(...rs.map((r) => r.height));
  return Math.min(...rs.map((r) => r.top)) - 30 - 0.15 * h - 8;
}
const hudBottom = () => Math.max(52, ...[...document.querySelectorAll('#app .hud > *')].map((e) => e.getBoundingClientRect()).filter((r) => r.height).map((r) => r.bottom + 8));

// 1. Hover: solo la IMAGEN de la carta, a la izquierda (donde sale la carta ampliada) y centrada en vertical. No
// recibe el ratón (pointer-events: none). Sale tras 120 ms encima de la mano; al pasar a otra carta cambia al momento;
// se va 100 ms después de salir de la mano. Mientras carga la imagen se ve un marcador del tamaño de la carta.
const PV_IN = 120;
const PV_OUT = 100;
let pvEl = null;
let pvIid = null; // la carta que enseña (null: oculta)
let pvT = 0;
function pvAllowed(iid) {
  const v = V();
  const c = iid && v?.cards[iid];
  return !!c && c.z === 'hand' && c.owner === v.me && S.screen === 'game' && pcView() && !S.handPin && !zoomEl && !topSheet() && !document.querySelector('#dialog.open') && !document.body.classList.contains('hand-drag');
}
function pvWant(iid) {
  clearTimeout(pvT);
  if (!pvAllowed(iid)) {
    if (!pvIid) return;
    // Al salir de la mano espera un poco (por si vuelve); si no se puede enseñar (p. ej. se ha hecho clic), al momento
    if (iid || S.handPin || zoomEl || topSheet()) pvHide();
    else pvT = setTimeout(pvHide, PV_OUT);
    return;
  }
  if (pvIid) return pvShow(iid); // ya se ve: cambia al instante
  pvT = setTimeout(() => hoverIid === iid && pvAllowed(iid) && pvShow(iid), PV_IN);
}
function pvShow(iid) {
  const v = V();
  const c = v.cards[iid];
  const d = c && def(c.def);
  if (!d) return pvHide();
  if (!pvEl) {
    pvEl = document.createElement('div');
    pvEl.id = 'handPv';
    pvEl.className = 'hpv';
    pvEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(pvEl);
  }
  // Tamaño: el de la carta ampliada (56 % del alto como mucho), sin tapar la barra de arriba ni la mano elevada
  const top = hudBottom();
  const bottom = handLiftTop();
  const maxW = Math.min(300, Math.max(210, innerWidth * 0.19)) - 8;
  let h = Math.max(140, Math.min(innerHeight * 0.56, bottom - top));
  const w = Math.min(maxW, (h * 488) / 680);
  h = (w * 680) / 488;
  const main = document.querySelector('#app .game > .g-main')?.getBoundingClientRect();
  const lefty = !!document.querySelector('#app .game.lefty');
  const x = lefty && main ? main.right - w - 16 : (main?.left || 0) + 16;
  Object.assign(pvEl.style, { left: `${Math.round(x)}px`, top: `${Math.round(top + Math.max(0, (bottom - top - h) / 2))}px`, width: `${Math.round(w)}px`, height: `${Math.round(h)}px` });
  if (pvIid !== iid || pvEl.dataset.i !== iid) {
    const src = imgOf(d, c.face || 0, 'normal');
    pvEl.dataset.i = iid;
    pvEl.classList.remove('ok');
    // La imagen de Scryfall entera (sin recortar copyright ni artista); sin imagen, la carta de texto
    pvEl.innerHTML = `<div class="zv-shadow"></div><div class="hpv-ph"></div>${src ? `<img src="${esc(src)}" alt="">` : `<div class="hpv-txt">${cardFace({ ...c, face: c.face || 0 }, 'normal')}</div>`}`;
    const img = pvEl.querySelector('img');
    if (!img || img.complete) pvEl.classList.add('ok');
    else img.onload = () => pvEl?.dataset.i === iid && pvEl.classList.add('ok');
  }
  pvIid = iid;
  pvEl.classList.add('on');
}
function pvHide() {
  clearTimeout(pvT);
  pvIid = null;
  pvEl?.classList.remove('on');
}
// Cartas públicas de los rivales (PC, en las dos vistas): al pasar el ratón, solo su imagen, a la izquierda. También
// mientras se eligen objetivos (ahí el clic elige el objetivo).
let rHov = null;
const rpvAllowed = (iid) => !!iid && rivalPublic(iid) && S.screen === 'game' && pcView() && !S.handPin && !zoomEl && !document.querySelector('#dialog.open') && !document.body.classList.contains('hand-drag');
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || S.screen !== 'game' || hoverIid) return;
  const iid = rivalCardAt(e.target);
  if (iid === rHov) return;
  rHov = iid;
  clearTimeout(pvT);
  if (rpvAllowed(iid)) {
    if (pvIid) pvShow(iid);
    else pvT = setTimeout(() => rHov === iid && rpvAllowed(iid) && pvShow(iid), PV_IN);
  } else if (pvIid && !hoverIid) pvT = setTimeout(pvHide, PV_OUT);
});
function pvCheck() {
  if (pvIid && pvIid === rHov && !hoverIid) {
    if (!rpvAllowed(pvIid)) pvHide();
    return;
  }
  if (pvIid && (!pvAllowed(pvIid) || hoverIid !== pvIid)) pvWant(hoverIid);
}

// 2. Clic en una carta de tu mano: su información (imagen y texto en castellano) a la izquierda y su ventana de
// acciones al lado. Mientras están abiertas, la carta queda elevada y resaltada (con su maná iluminado) y pasar el
// ratón por las demás solo las eleva. Clic en otra carta de la mano: cambian a esa; en la misma: se cierran.
function pinOpen(iid) {
  pvHide();
  closeZoom();
  S.handPin = iid;
  S.sheets = [{ type: 'gcard', iid, pin: true }];
  showZoom(iid, { pc: true, info: true });
  renderSheet();
}
function pinClose() {
  if (!S.handPin) return;
  S.handPin = null;
  closeZoom();
  S.sheets = S.sheets.filter((s) => !s.pin);
  renderSheet();
  pvWant(hoverIid);
}
// Se acaban solas si la carta deja la mano (se ha lanzado...), si una acción abre otra hoja o si cambia la pantalla
function pinCheck() {
  if (!S.handPin) return;
  const sh = topSheet();
  const c = V()?.cards[S.handPin];
  if (S.screen === 'game' && c?.z === 'hand' && sh?.pin && sh.iid === S.handPin && pcView()) return;
  const iid = S.handPin;
  S.handPin = null;
  if (zoomEl?.dataset.i === iid && zoomEl.classList.contains('info')) closeZoom();
  const topPin = !!sh?.pin;
  S.sheets = S.sheets.filter((s) => !s.pin);
  if (topPin) queueMicrotask(() => renderSheet());
}
// La ventana de acciones, junto a la de información (al otro lado del panel derecho) y por encima de la mano
function placePin() {
  const box = document.querySelector('#sheet.pin .sheet');
  if (!box) return;
  const z = zoomEl?.classList.contains('info') ? zoomEl.getBoundingClientRect() : null;
  const top = z ? z.top : hudBottom();
  const rp = document.querySelector('#app .game > .rp')?.getBoundingClientRect();
  const rightLim = rp?.width && rp.left > innerWidth / 2 ? rp.left - 10 : innerWidth - 10;
  const lefty = !!z && z.left > innerWidth / 2;
  const room = lefty ? z.left - 20 : rightLim - (z ? z.right + 10 : 16);
  const w = Math.round(Math.max(240, Math.min(360, room)));
  const left = lefty ? z.left - 10 - w : z ? z.right + 10 : 16;
  Object.assign(box.style, { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, width: `${w}px`, maxHeight: `${Math.round(Math.max(200, handLiftTop() - top))}px` });
}
addEventListener('resize', () => {
  placePin();
  if (pvIid) pvShow(pvIid);
});

// 3. Con las dos ventanas abiertas, un clic en cualquier otro sitio las cierra, y SOLO las cierra: no hace además lo
// que había debajo (seleccionar una carta del campo, pulsar un botón de la mesa), para no jugar nada sin querer.
// Los botones de siempre (barra de arriba y panel derecho) cierran las ventanas y hacen lo suyo con un solo clic.
// Un único escuchador de pointerdown, en la ventana y en captura (antes que los de la página), sin capas por encima
// de la mesa (punto 17: sin barreras invisibles).
const PIN_KEEP = '.zoomv.info, #sheet.pin .sheet, #dialog.open, #app .hand .hslot';
const PIN_PASS = '#app .hud button, #app .hud-r button, #app .rp button, #music';
let eatClick = false;
let eatT = 0;
addEventListener(
  'pointerdown',
  (e) => {
    eatClick = false;
    if (!S.handPin) return;
    const t = e.target;
    if (t?.closest?.(PIN_KEEP)) return;
    pinClose();
    if (t?.closest?.(PIN_PASS)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    eatClick = true;
    clearTimeout(eatT);
  },
  true
);
addEventListener('pointerup', () => eatClick && (clearTimeout(eatT), (eatT = setTimeout(() => (eatClick = false), 400))), true);
// El clic (o el menú del clic derecho) de ese mismo gesto tampoco llega a nada
for (const type of ['click', 'auxclick', 'contextmenu', 'dblclick'])
  addEventListener(
    type,
    (e) => {
      if (!eatClick) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true
  );
// Esc las cierra a la vez (antes que la carta ampliada y las hojas)
escClosers.push({ p: 0, fn: () => (S.handPin ? (pinClose(), true) : false) });
afterRender.push(() => S.screen !== 'game' && pvHide());

// ---------- Punto 17b: el tapete entero en la pantalla, sin desplazarse ----------
// El tapete (el plano inclinado en 3D) se dibuja en toda la pantalla, por detrás de la barra de arriba, del panel
// derecho y de la mano, que son capas encima. Lo que hay dentro (filas, pilas, vida y zona de mando) va en un «área
// útil» que deja libres la barra (--alto-barra) y la mano plegada (--alto-mano). Como rotateX y perspective cambian
// el tamaño que se ve, se mide el tapete ya transformado (getBoundingClientRect) y se ajusta en unos pasos: su alto
// mínimo para que llene la pantalla y, si lo de dentro no cabe, una escala (scale) para que quepa entero. Ningún
// contenedor del campo hace scroll.
const MAT_M = 4; // margen alrededor del tapete
const setVar = (el, k, v) => el.style.getPropertyValue(k) !== v && el.style.setProperty(k, v);
const setSt = (el, k, v) => el.style[k] !== v && (el.style[k] = v);
// Alto de la barra de arriba y de la mano plegada, medidos (cambian con el tamaño de la mano, la orientación, etc.)
function measureBars(g) {
  const gr = g.getBoundingClientRect();
  let top = 0;
  let bot = 0;
  if (g.classList.contains('tall')) {
    // En vertical las barras van en columna: el hueco libre es .mesa-slot
    const sr = g.querySelector(':scope > .mesa-slot')?.getBoundingClientRect();
    if (!sr) return;
    top = sr.top - gr.top;
    bot = gr.bottom - sr.bottom;
  } else {
    for (const el of g.querySelectorAll(':scope > :is(.hud, .hud-r) > *')) {
      const r = el.getBoundingClientRect();
      if (r.height) top = Math.max(top, r.bottom - gr.top + 4);
    }
    // La mano en reposo: el borde de arriba de sus cartas (la elegida o bajo el ratón sube, pero eso no cuenta)
    let ht = Infinity;
    for (const el of g.querySelectorAll(':scope > .hand .hslot')) ht = Math.min(ht, el.getBoundingClientRect().top);
    bot = Number.isFinite(ht) ? gr.bottom - ht + 4 : 12;
  }
  setVar(g, '--alto-barra', `${Math.max(0, Math.round(top))}px`);
  setVar(g, '--alto-mano', `${Math.max(0, Math.round(bot))}px`);
}
// Dónde tiene que caber el tapete (B) y cuánto ocupan por dentro la barra, la mano y lo que haya a los lados (ins)
function matBox(pl) {
  const m = pl.parentElement;
  const g = m.closest('.game');
  if (!g) return null;
  const cell = m.getBoundingClientRect();
  const M = MAT_M;
  if (g.classList.contains('tall')) {
    const gr = g.getBoundingClientRect();
    const cs = getComputedStyle(g);
    const B = { left: gr.left + M, top: gr.top + M, right: gr.right - M, bottom: gr.bottom - M };
    const at = parseFloat(cs.getPropertyValue('--alto-barra')) || 0;
    const ab = parseFloat(cs.getPropertyValue('--alto-mano')) || 0;
    return { B, ins: { t: Math.max(0, gr.top + at - B.top), b: Math.max(0, B.bottom - (gr.bottom - ab)), l: 0, r: 0 } };
  }
  // Los tapetes de los rivales en sus asientos (PC con varios rivales): en su sitio
  if (m.closest('.seat-b')) return { B: { left: cell.left + 2, top: cell.top + 2, right: cell.right - 2, bottom: cell.bottom - 2 }, ins: { t: 0, b: 0, l: 0, r: 0 } };
  // El tuyo (o los dos lados): de arriba abajo de la pantalla y, a los lados, hasta el borde si no hay un rival sentado
  const gm = m.closest('.g-main')?.getBoundingClientRect();
  if (!gm) return null;
  const t = m.closest('.table');
  const has = (k) => t?.classList.contains(k);
  const B = {
    left: has('has-l') ? cell.left : gm.left + M,
    right: has('has-r') ? cell.right : gm.right - M,
    top: has('has-t') ? cell.top : gm.top + M,
    bottom: gm.bottom - M,
  };
  return { B, ins: { t: Math.max(0, cell.top - B.top), b: Math.max(0, B.bottom - cell.bottom), l: Math.max(0, cell.left - B.left), r: Math.max(0, B.right - cell.right) } };
}
// Unión de los rectángulos de lo que hay dentro del tapete (los lados), ya transformados
function innerRect(pl) {
  let r = null;
  for (const el of pl.children) {
    if (!el.classList.contains('side')) continue;
    const b = el.getBoundingClientRect();
    r = r ? { top: Math.min(r.top, b.top), bottom: Math.max(r.bottom, b.bottom) } : { top: b.top, bottom: b.bottom };
  }
  return r;
}
function fitMat(pl, B, ins) {
  const W = B.right - B.left;
  const H = B.bottom - B.top;
  if (W < 40 || H < 40) return;
  const PAD = 6;
  // Más pequeño no: las cartas dejarían de leerse. Si ni así cabe en el área útil (un hueco muy pequeño, por
  // ejemplo con la guía del aprendiz en vertical), lo de dentro se acerca un poco a los bordes (insT/insB)
  const SMIN = 0.3;
  let relax = 1;
  let sFix = 0;
  let flips = 0;
  let dPrev = 0;
  let insT = ins.t;
  let insB = ins.b;
  const f0 = pl._fit && pl._fit.s >= SMIN ? pl._fit : {};
  let s = f0.s || 1;
  let L = f0.L || H;
  let pt = f0.pt ?? ins.t + PAD;
  let pb = f0.pb ?? ins.b + PAD;
  let tap = f0.tap || 44;
  // Dónde empieza el plano sin transformar (el contenido de .mesa3d): con eso, su borde de abajo (que no se inclina)
  // y su centro se colocan exactos; solo el alto y el área útil se ajustan por pasos
  const box = pl.parentElement;
  const br = box.getBoundingClientRect();
  const bcs = getComputedStyle(box);
  const cl = br.left + box.clientLeft + parseFloat(bcs.paddingLeft);
  const ct = br.top + box.clientTop + parseFloat(bcs.paddingTop);
  const cap = (x) => Math.max(PAD, Math.min(x, (3 * H) / s));
  for (let k = 0; k < 14; k++) {
    // 1) El plano sin transformar: márgenes interiores, ancho y alto mínimo
    setVar(pl, '--pt', `${pt.toFixed(1)}px`);
    setVar(pl, '--pb', `${pb.toFixed(1)}px`);
    setVar(pl, '--pl', `${((ins.l + PAD) / s).toFixed(1)}px`);
    setVar(pl, '--pr', `${((ins.r + PAD) / s).toFixed(1)}px`);
    setSt(pl, 'width', `${(W / s).toFixed(1)}px`);
    setVar(pl, '--tap', `${tap.toFixed(1)}px`);
    pl.style.minHeight = '0px';
    const C = pl.offsetHeight;
    pl.style.minHeight = `${L.toFixed(1)}px`;
    const lay = pl.offsetHeight;
    if (!lay) return;
    // 2) Su borde de abajo pegado al de B y centrado de lado: exacto
    const dx = B.left + W / 2 - cl - W / (2 * s);
    const pull = (B.bottom - ct - lay) / s;
    setSt(pl, 'left', `${dx.toFixed(1)}px`);
    setVar(pl, '--pull', `${pull.toFixed(1)}px`);
    setSt(pl, 'scale', s === 1 ? '' : s.toFixed(4));
    // 3) Cómo se ve ya transformado
    const R = pl.getBoundingClientRect();
    const Z = innerRect(pl);
    if (!R.height) return;
    // Las pilas y la vida se siguen pudiendo tocar (44 px) aunque el tapete se encoja: se agrandan lo que haga falta
    let r = 1;
    for (const el of pl.querySelectorAll(':scope :is(.zpile, button.life)')) {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) continue;
      const q = el.getBoundingClientRect();
      r = Math.min(r, q.width / w, q.height / h);
    }
    const tap2 = Math.min(45.5 / (SMIN * 0.7), Math.max(44, 45.5 / r));
    const ok = Math.abs(R.top - B.top) < 1.5 && tap2 <= tap + 1 && (sFix || tap - tap2 < 1) && (!Z || (Z.top - R.top >= insT - 1.5 && R.bottom - Z.bottom >= insB - 1.5));
    if (ok || k === 13) break;
    tap = sFix ? Math.max(tap, tap2) : tap2;
    // 4) Cuánto encoge el alto al inclinarlo (y escalarlo): alto mínimo para llenar B o, si lo de dentro no cabe,
    // una escala para que quepa entero
    const f = R.height / (s * lay);
    const need = H / (C * f);
    let want = Math.max(SMIN, Math.min(1, need));
    // Al cambiar la escala cambia el ancho y las filas de cartas se reparten de otra forma (y el alto con ellas): si
    // la escala va y viene, se queda en la menor de las dos (con esa, cabe)
    if (sFix) want = sFix;
    else {
      const d = want - s;
      if (Math.abs(d) > 0.002 && d * dPrev < 0 && ++flips >= 2) want = sFix = Math.min(want, s);
      if (Math.abs(d) > 0.002) dPrev = d;
    }
    s = want;
    // Alto mínimo para llenar B (si lo de dentro es más alto, manda lo de dentro)
    L = Math.max(C, H / (f * s));
    // Si ni con la escala mínima cabe, el área útil crece un poco hacia los bordes (y vuelve si sobra sitio)
    if (need < SMIN) relax = Math.max(0, relax * Math.sqrt(need / SMIN));
    else if (relax < 1) relax = Math.min(1, relax * 1.05);
    insT = ins.t * relax;
    insB = ins.b * relax;
    // Lo de dentro, fuera de la barra y de la mano (con un poco de freno, para que no se dispare si el hueco es muy
    // pequeño: arriba el tapete se ve encogido y cada píxel de margen cuenta menos)
    if (Z) {
      const gt = Z.top - R.top;
      const gb = R.bottom - Z.bottom;
      const nt = gt > 1 ? (pt * (insT + PAD)) / gt : pt + (insT + PAD) / (f * s);
      const nb = gb > 1 ? (pb * (insB + PAD)) / gb : pb + (insB + PAD) / (f * s);
      pt = cap(pt + 0.85 * (nt - pt));
      pb = cap(pb + 0.85 * (nb - pb));
    }
  }
  pl._fit = Number.isFinite(s + L + pt + pb + tap) ? { s, L, pt, pb, tap } : null;
}
let fitting = false;
function fitPlanes() {
  if (fitting) return;
  const g = document.querySelector('#app .game');
  if (!g) return;
  fitting = true;
  try {
    if (g.classList.contains('ar2')) return fitAr(g);
    measureBars(g);
    for (const pl of g.querySelectorAll('.mesa3d > .plane')) {
      const box = matBox(pl);
      if (box) fitMat(pl, box.B, box.ins);
    }
  } finally {
    fitting = false;
    watchSizes(g);
  }
}
// Disposición «Arena»: el tapete inclinado cubre toda la pantalla (su borde de abajo, pegado al de la pantalla, no se
// inclina) y sus filas van en el hueco que dejan las capas planas: arriba la barra, las pestañas y el retrato del
// rival; abajo la mano en reposo y tu retrato; a los lados, las pilas y los botones. Como rotateX y perspective
// cambian lo que se ve, se mide el plano ya transformado y se ajusta en unos pasos.
function arBands(g) {
  const gr = g.getBoundingClientRect();
  // Dónde asoma la mano en reposo (si está subida porque el ratón está encima, se deja lo de antes)
  const hand = g.querySelector(':scope > .hand');
  if (hand) {
    // (el sitio de cada carta: el de la elegida o bajo el ratón no cambia aunque su imagen suba)
    let ht = Infinity;
    for (const el of hand.querySelectorAll(':scope > .hslot .hcard')) ht = Math.min(ht, el.getBoundingClientRect().top);
    setVar(g, '--hand-top', `${Math.round(Number.isFinite(ht) ? Math.max(0, gr.bottom - ht) : 24)}px`);
  }
  const rect = (sel) => [...g.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
  let top = 0;
  for (const r of rect(':scope > :is(.hud, .hud-r) > *, :scope > .otabs, :scope > .vtog, :scope > .ogrid, :scope > .ophud > :not(.ohand-peek)')) top = Math.max(top, r.bottom - gr.top);
  // Hasta dónde llega la barra de la izquierda (en el móvil, el retrato del rival se aparta si no cabe en el centro)
  let hx = 0;
  for (const r of rect(':scope > .hud > *')) hx = Math.max(hx, r.right - gr.left);
  setVar(g, '--hud-x', `${Math.round(hx)}px`);
  let bot = 0;
  // Abajo: la mano y, en el PC, tu retrato (en el móvil va a la derecha, encima de los botones)
  for (const r of rect(`:scope > .hand > .hslot${g.classList.contains('wide') ? '' : ', :scope > .mhud'}`)) bot = Math.max(bot, gr.bottom - r.top);
  // En el PC la mano asoma desde el borde: cuenta su parte visible, no la que queda fuera de la pantalla
  // En el móvil tu retrato va encima de los botones: se mide su alto
  const mh = g.querySelector(':scope > .mhud')?.getBoundingClientRect();
  if (mh?.height) setVar(g, '--mhud-h', `${Math.round(mh.height)}px`);
  const bar = g.querySelector(':scope > .rp');
  if (bar) setVar(g, '--rp-h', `${Math.round(bar.getBoundingClientRect().height)}px`);
  // A los lados: arriba, las pilas del rival; abajo, tus pilas, tus botones (y en el móvil tu retrato)
  let so = 0;
  let sm = 0;
  for (const r of rect(':scope > .opiles')) so = Math.max(so, gr.right - r.left);
  for (const r of rect(':scope > .mpiles')) sm = Math.max(sm, r.right - gr.left);
  for (const r of rect(':scope > .rp > .g-bar, :scope > .rp > .rp-ex')) sm = Math.max(sm, gr.right - r.left);
  if (g.classList.contains('wide')) for (const r of rect(':scope > .mhud')) sm = Math.max(sm, gr.right - r.left);
  return { top: top + 6, bot: Math.min(bot, gr.height * 0.45) + 4, so: so + 8, side: sm + 8 };
}
function fitAr(g) {
  const gm = g.querySelector(':scope > .g-main');
  const box = gm?.querySelector('.mesa3d');
  const pl = box?.querySelector(':scope > .plane');
  if (!pl) return;
  const W = gm.clientWidth;
  const H = gm.clientHeight;
  if (W < 40 || H < 40) return;
  const B = arBands(g);
  const gmr = gm.getBoundingClientRect();
  const br = box.getBoundingClientRect();
  const ct = br.top + box.clientTop;
  const cs = getComputedStyle(pl);
  const tilt = (parseFloat(cs.getPropertyValue('--tilt')) || 13) * (Math.PI / 180);
  const P = parseFloat(getComputedStyle(box).perspective) || 1000;
  // 1) Alto del plano para que, inclinado, llene la pantalla (su borde de abajo, en el de la pantalla) y ancho para
  // que su borde de arriba, que se ve más estrecho por la perspectiva, llegue también a los dos lados
  let Hp = pl._ar?.Hp || H * 1.1;
  let Wp = W;
  for (let k = 0; k < 8; k++) {
    Wp = W * (1 + (Hp * Math.sin(tilt)) / P) + 4;
    setSt(pl, 'width', `${Wp.toFixed(1)}px`);
    setSt(pl, 'left', `${((W - Wp) / 2).toFixed(1)}px`);
    setSt(pl, 'height', `${Hp.toFixed(1)}px`);
    setVar(pl, '--pull', `${(gmr.bottom - ct - Hp).toFixed(1)}px`);
    const R = pl.getBoundingClientRect();
    if (!R.height) return;
    if (Math.abs(R.height - H) < 0.5) break;
    Hp *= H / R.height;
  }
  // 2) Márgenes interiores: las filas, fuera de las capas de arriba, de abajo y de los lados. El borde de arriba del
  // primer lado y el de abajo del último solo dependen de su margen; se ajustan por pasos midiéndolos ya inclinados
  setVar(g, '--side', `${Math.round(B.side)}px`);
  setVar(pl, '--ps', `${((Wp - W) / 2 + B.side).toFixed(1)}px`);
  setVar(pl, '--pso', `${((Wp - W) / 2 + B.so).toFixed(1)}px`);
  const boards = pl.querySelectorAll(':scope > .side > .board');
  const first = boards[0];
  const last = boards[boards.length - 1];
  if (!first) return;
  let pt = pl._ar?.pt ?? B.top;
  let pb = pl._ar?.pb ?? B.bot;
  for (let k = 0; k < 8; k++) {
    setVar(pl, '--apt', `${pt.toFixed(1)}px`);
    setVar(pl, '--apb', `${pb.toFixed(1)}px`);
    const a = first.getBoundingClientRect();
    const z = last.getBoundingClientRect();
    const dt = gmr.top + B.top - a.top;
    const db = z.bottom - (gmr.bottom - B.bot);
    if (Math.abs(dt) < 1 && Math.abs(db) < 1) break;
    // Cuánto se encoge lo de dentro cerca de cada borde (arriba, más por la perspectiva)
    const sa = a.height / (first.offsetHeight || 1);
    const sz = z.height / (last.offsetHeight || 1);
    pt = Math.max(0, pt + dt / Math.max(0.3, sa * 0.9));
    pb = Math.max(0, pb + db / Math.max(0.3, sz));
  }
  pl._ar = { Hp, pt, pb };
}
// Se vuelve a ajustar al cambiar de tamaño la pantalla, la barra, la mano o el sitio del tapete (girar el móvil,
// aparecer o desaparecer la barra del navegador, abrir el panel derecho…)
let fitRaf = 0;
const refit = () => {
  cancelAnimationFrame(fitRaf);
  fitRaf = requestAnimationFrame(fitPlanes);
};
const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(refit) : null;
let watched = [];
function watchSizes(g) {
  if (!ro) return;
  const els = [g, ...g.querySelectorAll(':scope > :is(.hud, .hud-r, .hand, .g-main, .mesa-slot, .otabs, .vtog, .ogrid, .ophud, .mhud, .mpiles, .opiles, .rp), .mesa3d')];
  if (els.length === watched.length && els.every((e, k) => e === watched[k])) return;
  ro.disconnect();
  for (const e of els) ro.observe(e);
  watched = els;
}
addEventListener('resize', refit);
addEventListener('orientationchange', () => setTimeout(refit, 150));
window.visualViewport?.addEventListener('resize', refit);
afterRender.push(fitPlanes);

// Al elegir objetivos (hoja de lanzar o activar), las fichas y los campos de los rivales que son objetivo válido
// se resaltan, y también las cartas del campo que se pueden elegir
function paintTargets() {
  document.querySelectorAll('#app .tgt-ok').forEach((el) => el.classList.remove('tgt-ok'));
  const sh = topSheet();
  const v = V();
  if (!v || S.screen !== 'game' || sh?.type !== 'fx' || !sh.fx) return;
  const ok = [];
  sh.fx.forEach((e, i) => {
    if (e.tg && sh.on?.[i]) ok.push(...candidates(e.tg, sh.src).filter((x) => x.ok));
  });
  const pids = new Set();
  for (const x of ok) {
    if (x.ref.p) pids.add(x.ref.p);
    if (x.ref.c) {
      const c = v.cards[x.ref.c];
      if (c) pids.add(c.ctrl);
      document.querySelectorAll(`#app .board .cd[data-i="${CSS.escape(x.ref.c)}"]`).forEach((el) => el.classList.add('tgt-ok'));
    }
  }
  for (const pid of pids) document.querySelectorAll(`#app .pchip[data-id="${CSS.escape(pid)}"], #app .omini[data-id="${CSS.escape(pid)}"], #app .board.opp[data-id="${CSS.escape(pid)}"]`).forEach((el) => el.classList.add('tgt-ok'));
}

async function landBack(ds) {
  const v = V();
  const cs = (ds.ids || ds.i).split(',').map((i) => v.cards[i]).filter((c) => c?.tapped);
  const back = cs.find((c) => manaBack(v, c));
  if (back) {
    const m = manaBack(v, back).map((x) => `{${x}}`).join('');
    const yes = await confirmDlg('¿Recuperar el maná?', `${nameOf(def(back.def), back.face)} se endereza y ${m} sale de tu reserva de maná.`, 'Recuperar');
    if (yes) act({ type: 'unmana', iid: back.iid });
    return;
  }
  // Su maná ya se gastó (o cambió el paso y la reserva se vació): se avisa, pero se puede enderezar igualmente
  const c = cs.find((x) => !justTapped(x)) || cs[0];
  if (!c) return;
  if (justTapped(c)) return untapGo(c);
  const yes = await confirmDlg('¿Recuperar el maná?', `El maná de ${nameOf(def(c.def), c.face)} ya no está en tu reserva: se ha gastado o se perdió al cambiar de paso. Puedes enderezarla igualmente; se verá en el registro.`, 'Enderezar igualmente', true);
  if (yes) untapGo(c);
}

let zoomEl = null;
export function closeZoom() {
  if (!zoomEl) return;
  zoomEl.remove();
  zoomEl = null;
  if (payHi) {
    payHi = null;
    paintPayHi();
  }
}
// ---------- carta ampliada (la misma para el móvil y el PC) ----------
// PC (ratón, en horizontal): aparece a la izquierda, por encima de la mesa (donde estaba la vista ampliada), al hacer
// clic en una carta de la mano, del campo o de la pila; otro clic en la misma, «Cerrar» o Esc la ocultan.
// Móvil: centrada, al mantener pulsada la carta; se cierra con «Cerrar» o tocando fuera.
// Lleva debajo una sombra suave, la imagen completa de Scryfall (sin recortar copyright ni artista), el texto en
// castellano (cardview.js) y, si está en tu mano y la puedes pagar, «Lanzar». Nunca enseña una carta oculta de otro.
const pcView = () => lastPointer() === 'mouse' && S.layout !== 'tall';
function showZoom(iid, { pc = pcView(), peek = false, info = false, rival = false } = {}) {
  closeZoom();
  pvHide();
  if (peek) pc = false;
  // info: la ventana de información de una carta de tu mano en el PC (solo imagen y texto; las acciones van aparte)
  if (info) pc = true;
  const v = V();
  const c = v.cards[iid];
  const d = c && def(c.def);
  if (!c || !d || (c.down && c.ctrl !== v.me && c.owner !== v.me)) return;
  const z = { face: c.face || 0 };
  const el = document.createElement('div');
  el.className = `zoomv ${pc ? 'pcv' : ''} ${peek ? 'peek' : ''} ${info ? 'info' : ''} ${rival ? 'rinfo' : ''}`;
  el._t = Date.now();
  el.dataset.i = iid;
  el.dataset.z = c.z;
  payHi = payGlow(iid);
  const mineHand = c.z === 'hand' && c.owner === v.me;
  const land = isLand(d, c.face);
  // En el móvil la mesa queda detrás: lo que se giraría se enseña aquí también, iluminado
  const pay = !pc && !info && payHi?.ok && (payHi.taps.size || payHi.pool)
    ? `<div class="zv-pay"><p>Se pagaría con ${[...Object.entries(payHi.names).map(([n, g]) => `<b>${esc(n)}${g.n > 1 ? ` ×${g.n}` : ''}</b>`), ...(payHi.pool ? ['tu reserva'] : [])].join(', ').replace(/, ([^,]*)$/, ' y $1')}</p><div class="zv-src">${Object.entries(payHi.names)
        .map(([n, g]) => {
          const src = imgOf(def(g.c?.def), g.c?.face || 0, 'small');
          return `<span class="zv-mini">${src ? `<img src="${esc(src)}" alt="${esc(n)}">` : `<i>${esc(n)}</i>`}${g.n > 1 ? `<b>×${g.n}</b>` : ''}</span>`;
        })
        .join('')}${payHi.pool ? `<span class="zv-mini pool">${symText(Object.entries(me()?.pool || {}).filter(([, k]) => k).map(([m]) => `{${m}}`).join(''))}</span>` : ''}</div></div>`
    : '';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${nameOf(d, z.face)} en grande`);
  const draw = () => {
    const src = imgOf(d, z.face, 'normal');
    const big = src ? `<img class="zv-card" src="${esc(src)}" alt="${esc(nameOf(d, z.face))}">` : `<div class="zv-card txt">${cardFace({ ...c, face: z.face }, 'normal')}</div>`;
    // El texto en castellano: el mismo componente en el móvil y en el PC (cardview.js)
    const tr = cardTextHtml(d, z.face, iid);
    const flip = d.faces?.length > 1 ? `<p class="zv-hint">${pc ? 'Haz clic' : 'Toca'} en la carta para ver la otra cara</p>` : '';
    const cast = mineHand && V().cards[iid]?.z === 'hand' && payOk(V().cards[iid]) ? `<button class="btn primary" data-a="zoomCast" data-i="${esc(iid)}">${land ? 'Jugar tierra' : 'Lanzar'}</button>` : '';
    const acts = `<div class="zv-acts">${cast}<button class="btn" data-a="zoomMenu" data-i="${esc(iid)}">Acciones</button><button class="btn" data-a="zoomClose">Cerrar</button></div>`;
    if (peek) {
      // Móvil, primer toque en una carta de la mano: su información en un panel encima de la mano
      const ok = payOk(V().cards[iid] || c);
      const hint = `<p class="pk-h ${ok ? '' : 'no'}">${ok ? `Toca otra vez o arrastra para ${land ? 'jugarla' : 'lanzarla'}` : 'Puede que no tengas maná suficiente'}</p>`;
      const pacts = `<div class="zv-acts">${cast}<button class="btn" data-a="zoomMenu" data-i="${esc(iid)}">Acciones</button><button class="btn" data-a="peekClose">Cerrar</button></div>`;
      el.innerHTML = `<div class="pk"><div class="zv-box">${big}</div><div class="pk-t">${hint}${tr}</div>${pacts}</div>`;
      return;
    }
    el.innerHTML = `<div class="zv-box"><div class="zv-shadow" aria-hidden="true"></div>${big}</div>${flip}${pay}${info ? '' : acts}${tr}`;
  };
  el.addEventListener('click', (e) => {
    // Móvil: el segundo toque de un doble toque en una carta tuya del campo cae ya sobre la carta ampliada
    if (!pc && !peek && Date.now() - el._t < 350 && landDouble(V()?.cards[iid])) return;
    if (e.target === el && !pc) return closeZoom();
    if (e.target.closest('.zv-card') && d.faces?.length > 1) {
      z.face = (z.face + 1) % d.faces.length;
      return draw();
    }
  });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el._draw = draw;
  draw();
  document.body.appendChild(el);
  zoomEl = el;
  if (rival) placePcZoom(el, iid);
  else if (info) {
    // A la izquierda (a la derecha con el modo zurdo), sin bajar hasta la mano: así nunca tapa la carta elegida
    if (document.querySelector('#app .game.lefty')) placePcZoom(el, iid);
    el.style.maxHeight = `${Math.round(Math.max(220, handLiftTop() - el.getBoundingClientRect().top))}px`;
  } else if (pc) placePcZoom(el, iid);
  if (peek) placePeek(el, iid);
  paintPayHi();
}
// El panel del primer toque (móvil): encima de la mano y sin tapar la carta elevada. Si encima de la mano no hay
// sitio (móvil en horizontal), al lado contrario de la carta, también por encima de la mano.
function placePeek(el, iid) {
  const vw = innerWidth;
  const top = (document.querySelector('#app .hud, #app .g-top')?.getBoundingClientRect().bottom || 0) + 6;
  const cards = [...document.querySelectorAll('#app .hand .hslot:not(.sel) .hcard')].map((x) => x.getBoundingClientRect()).filter((r) => r.height);
  const handTop = cards.length ? Math.min(...cards.map((r) => r.top)) : innerHeight - 160;
  // Dónde queda la carta ya elevada (la animación aún no ha terminado): su sitio sin girar, 1,3× desde abajo y un 30 % más arriba
  const slot = document.querySelector(`#app .hand .hslot[data-hs="${CSS.escape(iid)}"]`);
  const hr = slot?.offsetParent?.getBoundingClientRect();
  let lifted = null;
  if (slot && hr) {
    const w = slot.offsetWidth;
    const h = slot.offsetHeight;
    const cx = hr.left + slot.offsetLeft + w / 2;
    const bottom = hr.top + slot.offsetTop + h - 0.3 * h;
    lifted = { left: cx - 0.65 * w, right: cx + 0.65 * w, top: bottom - 1.3 * h, width: 1.3 * w };
    // En vertical la mano se desplaza de lado y recorta lo que sobresale por arriba
    const hand = slot.closest('.hand');
    if (hand && getComputedStyle(hand).overflowY !== 'visible') lifted.top = Math.max(lifted.top, hand.getBoundingClientRect().top);
  }
  const rp = document.querySelector('#app .game.arena > .rp')?.getBoundingClientRect();
  const maxR = rp && rp.width && rp.left > vw / 2 ? rp.left - 6 : vw - 8;
  const box = { left: 8, right: maxR, top, bottom: handTop - 6 };
  if (lifted && lifted.top < box.bottom) {
    // La carta elevada sube por encima de la mano: o el panel acaba encima de ella, o va a su lado
    if (lifted.top - 6 - top >= 150) box.bottom = lifted.top - 6;
    else if (lifted.left + lifted.width / 2 < vw / 2) box.left = lifted.right + 8;
    else box.right = lifted.left - 8;
  }
  const w = Math.max(160, Math.min(box.right - box.left, 460));
  const h = Math.max(110, Math.min(box.bottom - box.top, 300));
  const left = Math.max(4, Math.min(vw - w - 4, box.left + (box.right - box.left - w) / 2));
  Object.assign(el.style, { left: `${Math.round(left)}px`, top: `${Math.round(Math.max(top, box.bottom - h))}px`, width: `${Math.round(w)}px`, height: `${Math.round(h)}px` });
  // La imagen de la carta mide lo que el alto de la ventana (un alto en %, dentro de la rejilla, no siempre lo coge el
  // navegador: con imágenes grandes, como las de Scryfall en castellano, salía a su tamaño real)
  el.style.setProperty('--pk-h', `${Math.round(h)}px`);
  // Estrecho (móvil en horizontal): sin la imagen, que ya se ve en grande en la propia carta elevada
  el.classList.toggle('narrow', w < 330);
}
A.peekClose = () => A.handSelect(null);
// En el PC la carta ampliada va a la izquierda, por encima de la mesa (con el modo zurdo, a la derecha). Si así tapara
// la carta en la que se ha hecho clic, se pone al otro lado de la mesa: un segundo clic en esa carta tiene que poder
// ocultarla.
function placePcZoom(el, iid) {
  const main = document.querySelector('#app .game > .g-main')?.getBoundingClientRect();
  if (!main) return;
  const z = el.getBoundingClientRect();
  const leftX = Math.round(main.left + 8);
  const rightX = Math.round(Math.max(leftX, main.right - z.width - 12));
  const lefty = !!document.querySelector('#app .game.lefty');
  const src = document.querySelector(`#app :is(.board, .hand, .stackp) [data-i="${CSS.escape(iid)}"]`)?.getBoundingClientRect();
  const covers = (x) => !!src && src.left < x + z.width && src.right > x && src.top < z.bottom && src.bottom > z.top;
  let x = lefty ? rightX : null;
  if (covers(x ?? z.left)) x = x === rightX ? leftX : rightX;
  if (x != null) el.style.left = `${x}px`;
}
A.zoomClose = () => closeZoom();
A.zoomMenu = (ds) => {
  closeZoom();
  A.cardMenu(ds);
};
A.zoomCast = (ds) => {
  const c = V()?.cards[ds.i];
  const d = c && def(c.def);
  closeZoom();
  if (!c || c.z !== 'hand') return;
  if (d && isLand(d, c.face) && !creatureNow(d, c)) A.gPlay({ i: ds.i });
  else A.gCast({ i: ds.i });
};
// Si la carta que se está mirando cambia de zona (se ha lanzado, ha muerto…), la vista se cierra
afterRender.push(() => {
  if (zoomEl && V()?.cards[zoomEl.dataset.i]?.z !== zoomEl.dataset.z) closeZoom();
});
// Traducir (o reintentar) el texto de una carta; al llegar la traducción se repinta lo que la enseña
A.cardTr = (ds) => {
  const c = V()?.cards[ds.i];
  const d = c && def(c.def);
  if (d) requestTr(d, { retry: true });
  refreshCardText();
};
function refreshCardText() {
  zoomEl?._draw?.();
  if (['gcard', 'stackItem'].includes(topSheet()?.type)) renderSheet();
  const box = document.getElementById('inspect');
  if (box && S.inspect) box.innerHTML = inspectHtml();
}
document.addEventListener('mesa:tr', () => S.screen === 'game' && refreshCardText());
addEventListener(
  'pointerdown',
  (e) => {
    if (!zoomEl?.classList.contains('rinfo')) return;
    const t = e.target;
    if (t?.closest?.('.zoomv') || rivalCardAt(t)) return;
    closeZoom();
  },
  true
);
escClosers.push({ p: 1, fn: () => (zoomEl ? (zoomEl.classList.contains('peek') ? A.handSelect(null) : closeZoom(), true) : false) }, { p: 5, fn: () => S.screen === 'game' && closeDrawer() });
afterRender.push(() => S.screen !== 'game' && closeZoom());

function sheetCard() {
  const sh = topSheet();
  return sh && V()?.cards[sh.iid];
}

const B = (label, a, data = {}, cls = '') =>
  `<button class="btn ${cls}" data-a="${a}" ${Object.entries(data)
    .map(([k, v]) => `data-${k}="${esc(v)}"`)
    .join(' ')}>${label}</button>`;

SHEETS.gcard = {
  wide: true,
  // pin: la ventana de acciones de una carta de tu mano en el PC (al lado de su información, sin capa oscura)
  cls: (sh) => (sh.pin ? 'pin-acts' : ''),
  title(sh) {
    const c = V()?.cards[sh.iid];
    const d = c && def(c.def);
    if (!c) return 'Carta';
    if (!d || (c.down && c.ctrl !== V().me && c.owner !== V().me)) return 'Carta boca abajo';
    return nameOf(d, c.face);
  },
  html(sh) {
    const v = V();
    const c = v?.cards[sh.iid];
    if (!c) return '<p class="empty">Esta carta ya no está aquí.</p>';
    const d = def(c.def);
    const hidden = !d || (c.down && c.ctrl !== v.me && c.owner !== v.me);
    const f = hidden ? null : face(d, c.face);
    const mine = c.ctrl === v.me || (c.z !== 'battlefield' && c.owner === v.me);
    const z = c.z;
    const ph = PHASES[v.turn.phase].k;
    const combat = ['combat', 'attack', 'block', 'damage'].includes(ph);
    const owner = pl(c.owner);
    const acts = [];
    const moves = [];
    // Habilidades activadas leídas del texto de la carta: un botón de texto por habilidad
    const abs = !hidden && d && z === 'battlefield' && !c.down ? activatedAbilities(d, c.face) : [];
    const abBtns = abs.map((ab, n) => B(abilityLabel(ab, nameOf(d, c.face)), 'gAct', { n }, 'left'));
    // El resto de acciones son iconos (ver actTiles): aquí solo se apuntan
    const Bt = (label, a, data = {}, cls = '') => ({ label, a, data, cls });
    const mv = (to, label, extra = {}) => moves.push(Bt(label, 'gMove', { to, ...extra }));
    if (z === 'hand') {
      if (isLand(d, c.face)) acts.push(Bt('Jugar tierra', 'gPlay', {}, 'primary'));
      else acts.push(Bt('Lanzar', 'gCast', {}, 'primary'));
      if (d?.dfc) acts.push(Bt('Ver la otra cara', 'gFlip'));
      const shownMine = myShownOf(c.iid);
      acts.push(Bt(shownMine ? 'Cambiar a quién la revelas' : 'Revelar', 'gReveal'));
      if (shownMine) acts.push(Bt('Ocultar', 'gUnshow'));
      acts.push(Bt('Habilidad desde la mano', 'gAbil'));
      mv('battlefield', 'Al campo sin lanzar');
      mv('battlefield', 'Al campo boca abajo', { down: 1 });
      mv('graveyard', 'Descartar');
      mv('exile', 'Exiliar');
      mv('exile', 'Exiliar boca abajo', { down: 1 });
      mv('library', 'Arriba de la biblioteca', { pos: 'top' });
      mv('library', 'Fondo de la biblioteca', { pos: 'bottom' });
    } else if (z === 'battlefield') {
      // Lo que da maná al girarse (tierras, Llanowar Elves, Sol Ring...): «Girar» añade su maná
      const manaTap = mine && manaOn() && !c.tapped && abs.some((ab) => ab.mana && ab.cost.tap && !ab.cost.mana && !ab.cost.sacSelf && !ab.cost.life && !ab.cost.other.length);
      // Vehículos: tripularlos con tus criaturas (se convierten en criatura hasta el final del turno)
      const crewN = mine && !hidden && d && !c.down ? crewOf(d, c.face) : null;
      if (crewN != null) acts.push(Bt(c.crew ? `Tripular otra vez (fuerza ${crewN})` : `Tripular (fuerza ${crewN})`, 'gCrew', {}, c.crew ? '' : 'primary'));
      acts.push(Bt(c.tapped ? 'Enderezar' : manaTap ? 'Girar y añadir su maná' : 'Girar', 'gTap', {}, 'primary'));
      if (manaTap) acts.push(Bt('Girar sin añadir maná', 'gTapPlain'));
      if (mine && creatureNow(d, c) && !c.down) {
        if (combat || c.att) acts.push(Bt(c.att ? 'Retirar del ataque' : 'Atacar', 'gAttack', {}, c.att ? '' : 'warn'));
        if (combat || c.blk) acts.push(Bt(c.blk ? 'No bloquear' : 'Bloquear', 'gBlock'));
      }
      // Efectos que la app no aplica sola (duplicar el daño, golpear otra vez...): repetir el daño que ya hizo en
      // este combate o, antes de que lo haga, duplicarlo hasta el final del turno
      const hit = v.combatFx?.turn === v.turn.n && v.combatFx.hits.some((h) => h.s === c.iid && h.n > 0);
      if (mine && hit) acts.push(Bt('Repetir su daño (volver a atacar)', 'gRedamage', {}, 'warn'));
      if (mine && !hidden && d) acts.push(Bt(c.dbl ? 'Dejar de duplicar su daño' : 'Duplicar su daño', 'gDouble'));
      // Permanentes que exilian «con» ellos (Duplicant, Oblivion Ring...): se elige qué carta y queda enlazada
      if (mine && !hidden && d && /\bexile/i.test(face(d, c.face)?.oracle_text || d.oracle_text || '')) acts.push(Bt(`Exiliar una carta con ${nameOf(d, c.face)}`, 'gExWith'));
      if (!hidden && d && (creatureNow(d, c) || /\bPlaneswalker\b/.test(typeNow(d, c)))) acts.push(Bt('Hacer daño', 'gHurt'));
      if (mine) acts.push(Bt('Sacrificar', 'gSac'));
      acts.push(Bt('Contadores', 'gCtr'));
      if (mine && !hidden && /\b(Aura|Equipment)\b/.test(typeNow(d, c))) {
        acts.push(Bt(c.attach ? 'Anexar a otra…' : 'Anexar a…', 'gAttach'));
        if (c.attach) acts.push(Bt('Desanexar', 'gUnattach'));
      }
      if (!hidden && d) acts.push(Bt(abs.length ? 'Otra habilidad o disparo' : 'Habilidad a la pila', 'gAbil'));
      if (!hidden && d?.faces && d.faces.length > 1) acts.push(Bt(d.dfc ? 'Transformar' : 'Cambiar cara', 'gFlip'));
      acts.push(Bt(c.down ? 'Poner boca arriba' : 'Poner boca abajo', 'gDown'));
      acts.push(Bt('Copiar (ficha)', 'gCopy'));
      acts.push(Bt(c.note ? 'Cambiar nota' : 'Añadir nota', 'gNote'));
      if (v.players.length > 1) acts.push(Bt('Dar el control…', 'gControl'));
      mv('hand', 'A la mano');
      mv('graveyard', c.tok ? 'Al cementerio (desaparece)' : 'Al cementerio');
      mv('exile', 'Exiliar');
      mv('library', 'Arriba de la biblioteca', { pos: 'top' });
      mv('library', 'Fondo de la biblioteca', { pos: 'bottom' });
      if (c.cmd) mv('command', 'A la zona de mando');
    } else {
      // cementerio, exilio, zona de mando
      if (!(isLand(d, c.face) && !creatureNow(d, c))) acts.push(Bt(z === 'command' ? `Lanzar${taxLabel(c)}` : 'Lanzar', 'gCast', {}, 'primary'));
      if (!hidden && d) acts.push(Bt('Habilidad a la pila', 'gAbil'));
      if (z === 'exile' && c.down && (c.owner === v.me || c.ctrl === v.me)) acts.push(Bt('Poner boca arriba', 'gDown'));
      const exSrc = z === 'exile' && v.cards[c.exBy || c.exWas];
      if (exSrc && (exSrc.ctrl === v.me || exSrc.owner === v.me) && c.owner !== v.me) acts.push(Bt(`Devolver al campo de ${pl(c.owner)?.name || 'su dueño'}`, 'gUnexile', {}, 'primary'));
      mv('battlefield', 'Al campo');
      mv('hand', 'A la mano');
      if (z !== 'graveyard') mv('graveyard', 'Al cementerio');
      if (z !== 'exile') mv('exile', 'Exiliar');
      mv('library', 'Arriba de la biblioteca', { pos: 'top' });
      mv('library', 'Fondo de la biblioteca', { pos: 'bottom' });
      if (c.cmd && z !== 'command') mv('command', 'A la zona de mando');
    }
    if (!hidden && d?.tokens?.length) acts.push(Bt(`Crear sus fichas (${d.tokens.length})`, 'gTokens'));
    const ch = z === 'battlefield' && !hidden ? chars(c) : null;
    const ptNow = f && creatureNow(d, c) ? (ch ? (ch.p != null ? ch : null) : ptOf(c, d)) : null;
    // Lo que tiene ahora sin ponerlo en su texto (señores, equipos, auras, «hasta el final del turno»)
    const gained = ch ? [...ch.kw].filter((k) => !selfKeywords(d, c.face).kw.includes(k)) : [];
    const host = c.attach && v.cards[c.attach];
    const onIt = z === 'battlefield' ? Object.values(v.cards).filter((x) => x.attach === c.iid && x.z === 'battlefield') : [];
    // PC, carta de tu mano elegida con un clic: solo sus acciones (la imagen y el texto están en la ventana de información)
    if (sh.pin) return `<div class="card-detail ingame pin-acts">${actTiles(c, acts, moves, sh)}${learnOn() && !hidden && d ? learnCardHtml(c, d, mine) : ''}</div>`;
    const where = `${ZONE_NAMES[z] || z}${owner && owner.id !== v.me ? ` de ${owner.name}` : ''}${c.ctrl !== c.owner && z === 'battlefield' ? ` · controlada por ${pl(c.ctrl)?.name}` : ''}`;
    return `<div class="card-detail ingame">
      <div class="imgs">${hidden ? backHtml(c.owner, 'big') : imgOf(d, c.face, 'normal') ? `<img class="card-img" src="${esc(imgOf(d, c.face, 'normal'))}" alt="${esc(nameOf(d, c.face))}">` : `<span class="txtcard big"><b>${esc(nameOf(d, c.face))}</b><i>${esc(f.ptype || f.type_line)}</i></span>`}</div>
      <div class="txt">
        <p class="where">${esc(where)}${c.tok ? ' · ficha' : ''}${c.cmd ? ' · comandante' : ''}</p>
        ${f ? cardTextHtml(d, c.face || 0, c.iid) : '<p class="ot">No puedes ver esta carta.</p>'}
        ${ptNow ? `<p class="ptx">${esc(ptNow.p)}/${esc(ptNow.t)}${ptNow.changed ? ` (con ${[Object.keys(c.ctr || {}).some((k) => PT_COUNTER.test(k)) ? 'contadores' : '', ch?.by.length || c.pump ? 'efectos' : ''].filter(Boolean).join(' y ') || 'cambios'})` : ''}</p>` : ''}
        ${gained.length ? `<p class="hint">Ahora tiene: ${esc(gained.map(kwName).join(', '))}</p>` : ''}
        ${ch?.by.length ? `<p class="hint">Mejorada por: ${esc([...new Set(ch.by)].join(', '))}</p>` : ''}
        ${ch?.noBlock || ch?.noAttack ? `<p class="hint warn-t">${ch.noAttack && ch.noBlock ? 'No puede atacar ni bloquear' : ch.noBlock ? 'No puede bloquear' : 'No puede atacar'}</p>` : ''}
        ${host ? `<p class="hint">Anexada a ${esc(host.def && !(host.down && host.ctrl !== v.me) ? nameOf(def(host.def), host.face) : 'una carta boca abajo')}</p>` : ''}
        ${onIt.length ? `<p class="hint">Lleva: ${esc(onIt.map((x) => nameOf(def(x.def), x.face)).join(', '))}</p>` : ''}
        ${exiledWith(c).length ? `<p class="hint">Ha exiliado (toca para verla):</p><div class="tgs">${exiledWith(c).map((x) => `<button class="tgc" data-a="exOpen" data-i="${esc(x.iid)}">${esc(nameOf(def(x.def), x.face))}<small>de ${esc(pl(x.owner)?.name || '')}</small></button>`).join('')}</div>` : ''}
        ${ch?.copied ? `<p class="hint">Tiene la fuerza y la resistencia de ${esc(ch.copied)}</p>` : ''}
        ${z === 'exile' && v.cards[c.exBy] ? `<p class="hint">Exiliada con ${esc(nameOf(def(v.cards[c.exBy].def), v.cards[c.exBy].face))}</p>` : ''}
        ${Object.keys(c.ctr || {}).length ? `<p class="hint">Contadores: ${Object.entries(c.ctr).map(([k, n]) => `${esc(k === 'loyalty' ? 'lealtad' : k)} ${n}`).join(', ')}</p>` : ''}
        ${c.note ? `<p class="hint">Nota: ${esc(c.note)}</p>` : ''}
        ${c.dmg ? `<p class="hint warn-t">Daño recibido este turno: ${c.dmg}${ptNow && Number.isFinite(parseInt(ptNow.t, 10)) ? ` · le queda${Math.max(0, parseInt(ptNow.t, 10) - c.dmg) === 1 ? '' : 'n'} ${Math.max(0, parseInt(ptNow.t, 10) - c.dmg)} de resistencia (se cura al final del turno)` : ''}</p>` : ''}
        ${c.att ? `<p class="hint">Ataca ${esc(attackLabel(c))}</p>` : ''}
        ${c.blk && v.cards[c.blkOf] ? `<p class="hint">Bloquea a ${esc(nameOf(def(v.cards[c.blkOf].def), v.cards[c.blkOf].face))}</p>` : ''}
      </div>
      ${learnOn() && !hidden && d ? learnCardHtml(c, d, mine) : ''}
      ${abBtns.length ? `<h4 class="grp">Habilidades</h4><div class="actions">${abBtns.join('')}</div>` : ''}
      ${actTiles(c, acts, moves, sh)}
    </div>`;
  },
};

// ---------- menú de una carta con iconos ----------
// Las acciones más usadas en una barra de iconos (con su nombre pequeño debajo) y el resto tras «Más acciones».
// Mismos data-a que antes: solo cambia cómo se ven.
const MAIN_ACTS = {
  hand: ['gPlay', 'gCast', 'gFlip', 'gReveal', 'gUnshow', 'graveyard'],
  battlefield: ['gCrew', 'gTap', 'gTapPlain', 'gAttack', 'gBlock', 'gRedamage', 'gHurt', 'gCtr', 'gSac'],
  other: ['gCast', 'gUnexile', 'gDown', 'battlefield', 'hand'],
};
function actIcon(x, c) {
  if (x.a === 'gMove') {
    const t = x.data.to;
    if (t === 'library') return x.data.pos === 'bottom' ? 'libBottom' : 'libTop';
    if (t === 'battlefield') return x.data.down ? 'eyeOff' : 'cards';
    return { hand: 'hand', graveyard: 'grave', exile: 'ban', command: 'crown' }[t] || 'cards';
  }
  if (x.a === 'gTap') return c.tapped ? 'untap' : 'tap';
  if (x.a === 'gDown') return c.down ? 'eye' : 'eyeOff';
  return (
    {
      gPlay: 'mountain',
      gCast: 'play',
      gFlip: 'refresh',
      gReveal: 'eye',
      gUnshow: 'eyeOff',
      gAbil: 'sparkles',
      gCrew: 'wheel',
      gTapPlain: 'tap',
      gAttack: 'swords',
      gBlock: 'shield',
      gRedamage: 'repeat',
      gExWith: 'ban',
      gHurt: 'flame',
      gSac: 'skull',
      gCtr: 'circlePlus',
      gAttach: 'link',
      gUnattach: 'unlink',
      gCopy: 'copy',
      gNote: 'edit',
      gControl: 'transfer',
      gTokens: 'tokenPlus',
      gUnexile: 'transfer',
    }[x.a] || 'dot'
  );
}
function actTiles(c, acts, moves, sh) {
  const zk = c.z === 'hand' || c.z === 'battlefield' ? c.z : 'other';
  const main = MAIN_ACTS[zk];
  const isMain = (x) => main.includes(x.a) || (x.a === 'gMove' && main.includes(x.data.to) && !x.data.down && !x.data.pos);
  const tile = (x) => {
    const glyph = x.a === 'gDouble' ? '<span class="ini">×2</span>' : ico(actIcon(x, c));
    const data = Object.entries(x.data)
      .map(([k, v]) => `data-${k}="${esc(v)}"`)
      .join(' ');
    return `<button class="ia ${x.cls}" data-a="${x.a}" ${data} aria-label="${esc(x.label)}">${glyph}<span>${esc(x.label)}</span></button>`;
  };
  const all = [...acts, ...moves];
  const first = all.filter(isMain);
  const rest = all.filter((x) => !isMain(x));
  return `<div class="ibar" role="toolbar" aria-label="Acciones">${first.map(tile).join('')}</div>${
    rest.length
      ? `<details class="amore" ${sh.more ? 'open' : ''}><summary data-a="gMore" aria-label="Más acciones">${ico('more')}<span>Más acciones</span></summary><div class="ibar">${rest.map(tile).join('')}</div></details>`
      : ''
  }`;
}
A.gMore = () => {
  const sh = topSheet();
  if (!sh) return;
  sh.more = !sh.more;
  renderSheet();
};

function taxLabel(c) {
  const owner = pl(c.owner);
  const n = owner?.cmdTax?.[c.iid] || 0;
  return n ? ` (impuesto +${n * 2})` : '';
}

const curIid = (ds) => ds?.i || topSheet()?.iid;
// Cierra las hojas antes de actuar: en el anfitrión la respuesta (p. ej. «buscar») llega al instante
const doClose = (a) => {
  closeSheet(true);
  act(a);
};
A.gTapPlain = (ds) => doClose({ type: 'tap', iid: curIid(ds) });
A.gTap = (ds) => {
  const v = V();
  const c = v?.cards[curIid(ds)];
  if (c?.tapped) return untapGo(c, true);
  // Girar algo tuyo que da maná al girarse (una criatura como Llanowar Elves, un artefacto...): añade su maná
  const d = c && def(c.def);
  const n = c && c.ctrl === v.me && manaOn() && d && !c.down ? activatedAbilities(d, c.face).findIndex((ab) => ab.mana && ab.cost.tap && !ab.cost.mana && !ab.cost.sacSelf && !ab.cost.life && !ab.cost.other.length) : -1;
  if (n >= 0) {
    closeSheet(true);
    return manaTapFlow(c, n);
  }
  doClose({ type: 'tap', iid: curIid(ds) });
};
// Jugar una tierra: una por turno, en tu fase principal y con la pila vacía. Al principio de tu turno
// (mantenimiento o robar) se ofrece pasar a la fase principal y jugarla; si no se puede, se pregunta.
A.gPlay = async (ds) => {
  const iid = curIid(ds);
  closeSheet(true);
  const v = V();
  const ph = PHASES[v.turn.phase].k;
  const issues = strict() ? landIssues(v, v.me, def, ph, statics()) : [];
  if (issues.length && issues.every((x) => x.code === 'phase') && ['upkeep', 'draw'].includes(ph)) {
    const ok = await confirmDlg('Aún no estás en tu fase principal', `Las tierras se juegan en la fase principal. ¿Pasar a la fase principal 1 y jugarla? (Si te toca robar, robas antes.)`, 'Ir y jugarla');
    if (!ok) return;
    act({ type: 'phase', to: phaseIndex('main1') });
    return act({ type: 'play', iid });
  }
  let force = false;
  if (issues.length) {
    const count = issues.find((x) => x.code === 'count');
    const why = issues.filter((x) => x !== count).map((x) => x.me);
    if (count) why.push(count.max === 1 ? 'En cada turno solo puedes jugar una tierra, salvo que alguna carta te deje jugar más' : `Este turno puedes jugar ${count.max} tierras y ya las has jugado`);
    const r = await overrule(count ? 'Ya has jugado tu tierra de este turno' : 'Ahora no puedes jugar tierras', why.join('. '));
    if (!r.go) return;
    force = r.force;
  }
  act({ type: 'play', iid, force });
};
A.gCast = (ds) => castFlow(curIid(ds));

// Lanzar: primero la prioridad; después, si la carta tiene estímulo, evocar, convocar o excavar, cómo
// se paga; luego se comprueba el maná y, si hay efectos, se eligen objetivos (y X).
async function castFlow(iid, { free = false, force = false, pay = null } = {}) {
  const v = V();
  const c = v.cards[iid];
  const d = c && def(c.def);
  if (!c || !d) return doClose({ type: 'cast', iid });
  const name = nameOf(d, c.face);
  if (!force) {
    // Prioridad y momento (lo que no es instantáneo ni tiene destello, en tu fase principal con la pila vacía)
    const issues = needPrio() ? [prioIssue('lanzar')] : [];
    if (strict()) issues.push(...castTiming(v, v.me, c, def, PHASES[v.turn.phase].k));
    if (issues.length) {
      closeSheet(true);
      const r = await timingGate(issues, 'lanzarla');
      if (!r.go) return;
      force = r.force;
    }
  }
  const o = castOptions(d, c.face);
  if (!pay && !free && (o.kicker || o.evoke || (manaOn() && (o.convoke || o.delve)))) {
    closeSheet(true);
    return openSheet('pay', { iid, kick: false, evoke: false, convoke: [], delve: [], force });
  }
  pay ||= {};
  const cp = castPlan(c, pay);
  const cost = cp.sc.str + (cp.tax ? ` +{${cp.tax}}` : '');
  const hasX = /\{X\}/.test(cp.sc.str);
  let payTxt = '';
  if (manaOn() && !free) {
    if (!cp.plan.ok) return openSheet('nomana', { kind: 'cast', iid, name, cost, missing: costText(cp.plan.missing), force, pay });
    payTxt = payPreview(cp.plan, cp);
  }
  const parsed = !c.down && autoOn(v.settings) ? castEffects(d, c.face) : null;
  const src = { ctrl: v.me, colors: colorsOf(d), typeLine: typeNow(d, c) };
  if (parsed?.fx.length) return openFx({ mode: 'cast', iid, parsed, d, c, free, force, pay, src, costX: hasX, cost, payTxt, notes: cp.sc.notes.filter((n) => !/^impuesto/.test(n)) });
  let x;
  if (hasX) {
    const r = await ask({ title: `Valor de X para ${name}`, fields: [{ k: 'x', label: 'X', type: 'number', value: 0 }] });
    if (!r) return;
    x = parseInt(r.x, 10) || 0;
  }
  const zero = await zeroChoice(d, c, x);
  if (zero === null) return;
  doClose({ type: 'cast', iid, free, x, force, ...pay, ...(zero ? { zero } : {}) });
}

// Criatura 0/0: si entra así, muere al momento (resistencia 0), pero hay criaturas 0/0 que se juegan igualmente
// (entran con contadores que la app no lee, algo les da resistencia...). Al lanzarla se pregunta si al resolverse se
// queda en el campo o va al cementerio. No pregunta si entra con contadores +1/+1 que la app sí lee (con X > 0).
// Devuelve 'field', 'grave', undefined (no es 0/0) o null (se cancela el lanzamiento).
function isZeroZero(d, c, x = 0) {
  if (!d || c.down || !/\bCreature\b/.test(typeNow(d, c))) return false;
  const f = d.card_faces?.[c.face || 0];
  const p = f?.power ?? d.power;
  const t = f?.toughness ?? d.toughness;
  if (String(p) !== '0' || String(t) !== '0') return false;
  const plus = entersWith(d, c.face || 0).counters.filter((k) => k.k === '+1/+1').reduce((s, k) => s + (k.n === 'x' ? parseInt(x, 10) || 0 : k.n), 0);
  return plus <= 0;
}
async function zeroChoice(d, c, x = 0) {
  if (!isZeroZero(d, c, x)) return undefined;
  closeSheet(true);
  return choose({
    title: `${nameOf(d, c.face)} es una criatura 0/0`,
    text: 'Si entra así en el campo, muere al momento por tener resistencia 0. Hay criaturas 0/0 que se juegan igualmente (entran con contadores, algo les da resistencia…). ¿Adónde va al resolverse?',
    options: [
      { v: 'grave', label: 'Al cementerio' },
      { v: 'field', label: 'Al campo de batalla', primary: true },
    ],
  });
}

// «Se paga girando Mountain, Taiga» / «Se paga con tu reserva» (y lo que convoca o excava)
function payPreview(plan, cp = null) {
  const v = V();
  const nm = (i) => nameOf(def(v.cards[i]?.def), v.cards[i]?.face || 0);
  const parts = [];
  if (plan.taps.length) parts.push(`girando ${plan.taps.map((t) => nm(t.iid)).join(', ')}`);
  if (cp?.used.length) parts.push(`convocando con ${cp.used.map(nm).join(', ')}`);
  if (cp?.nDelve) parts.push(`exiliando ${cp.nDelve} carta${cp.nDelve === 1 ? '' : 's'} del cementerio`);
  if (plan.life) parts.push(`pagando ${plan.life} vidas`);
  // Lo que duele al pagar: tierras de dolor y talismanes (maná de color) y las que disparan al girarse (City of Brass)
  const pain = plan.taps.reduce((n, t) => n + (t.pain || 0), 0);
  const onTap = plan.taps.filter((t) => { const c = v.cards[t.iid]; const d = c && def(c.def); return d && triggeredAbilities(d, c.face).some((tr) => tr.specs.some((sp) => sp.ev === 'tapped')); });
  const hurt = [pain ? `te hace ${pain} de daño` : '', onTap.length ? `se dispara ${onTap.map((t) => nm(t.iid)).join(', ')} al girarse` : ''].filter(Boolean).join(' y ');
  return (parts.length ? `Se paga ${parts.join(', ')}.` : 'Se paga con tu reserva.') + (hurt ? ` Ojo: ${hurt}.` : '');
}

// Cómo se paga: estímulo, evocar, convocar (girar criaturas) y excavar (exiliar del cementerio)
SHEETS.pay = {
  title: (sh) => `Lanzar ${nameOf(def(V()?.cards[sh.iid]?.def), V()?.cards[sh.iid]?.face || 0)}`,
  wide: true,
  html(sh) {
    const v = V();
    const c = v.cards[sh.iid];
    if (!c) return '<p class="empty">La carta ya no está.</p>';
    const d = def(c.def);
    const o = castOptions(d, c.face);
    const cp = castPlan(c, sh);
    const chip = (a, i, on, label, sub = '') => `<button class="tgc ${on ? 'on' : ''}" data-a="${a}" data-i="${esc(i)}">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
    const rows = [];
    if (o.kicker) rows.push(`<label class="check-l"><input type="checkbox" data-ch="payKick" ${sh.kick ? 'checked' : ''}><span>Pagar el estímulo ${symText(o.kicker.mana || '')}${o.kicker.other.length ? ` (${esc(o.kicker.other.join(', '))}: a mano)` : ''}</span></label>`);
    if (o.evoke) rows.push(`<label class="check-l"><input type="checkbox" data-ch="payEvoke" ${sh.evoke ? 'checked' : ''}><span>Evocar por ${symText(o.evoke.mana || '{0}')}${o.evoke.other.length ? ` y ${esc(o.evoke.other.join(', '))} (a mano)` : ''}: se sacrifica al entrar</span></label>`);
    if (!manaOn()) return `${rows.join('')}<div class="actions"><button class="btn primary block" data-a="payGo">Seguir</button></div>`;
    if (o.convoke) {
      const cs = myUntappedCreatures();
      rows.push(`<h4 class="grp">Convocar: gira criaturas para pagar</h4><p class="hint">Cada una paga {1} o un maná de su color.</p><div class="tgs">${cs.map((x) => chip('payConv', x.iid, sh.convoke.includes(x.iid), nameOf(def(x.def), x.face), sh.convoke.includes(x.iid) && !cp.used.includes(x.iid) ? 'no hace falta' : '')).join('') || '<p class="hint">No tienes criaturas sin girar.</p>'}</div>`);
    }
    if (o.delve) {
      const gy = v.zones[v.me].graveyard.filter((i) => i !== c.iid);
      rows.push(`<h4 class="grp">Excavar: exilia cartas de tu cementerio</h4><p class="hint">Cada una paga {1} del coste genérico.</p><div class="tgs">${gy.map((i) => chip('payDelve', i, sh.delve.includes(i), nameOf(def(v.cards[i]?.def), v.cards[i]?.face || 0))).join('') || '<p class="hint">Tu cementerio está vacío.</p>'}</div>`);
    }
    const left = costText(cp.cost);
    // Estímulo y evocar ya se ven en las casillas; aquí, lo demás (afinidad, lo que abaratan tus permanentes...)
    const notes = cp.sc.notes.filter((n) => !/^(impuesto|estímulo|evocar)/.test(n));
    return `${rows.join('')}
      <div class="check ${cp.plan.ok ? '' : 'bad'}">Coste: ${symText(cp.sc.str || '{0}')}${cp.tax ? ` +${cp.tax} de impuesto` : ''}${notes.length ? ` · ${esc(notes.join(', '))}` : ''}<br>
      ${cp.plan.ok ? esc(payPreview(cp.plan, cp)) : `Te falta: ${symText(costText(cp.plan.missing))}`}${left && left !== costText(parseCost(cp.sc.str)) ? `<br><small>Queda por pagar con maná: ${symText(left)}</small>` : ''}</div>
      <div class="actions"><button class="btn primary block" data-a="payGo">Seguir</button></div>`;
  },
};
A.payKick = (val) => {
  topSheet().kick = val;
  renderSheet();
};
A.payEvoke = (val) => {
  topSheet().evoke = val;
  renderSheet();
};
const toggleIn = (list, i) => (list.includes(i) ? list.filter((x) => x !== i) : [...list, i]);
A.payConv = (ds) => {
  const sh = topSheet();
  sh.convoke = toggleIn(sh.convoke, ds.i);
  renderSheet();
};
A.payDelve = (ds) => {
  const sh = topSheet();
  sh.delve = toggleIn(sh.delve, ds.i);
  renderSheet();
};
A.payGo = () => {
  const sh = topSheet();
  closeSheet(true);
  const c = V()?.cards[sh.iid];
  // Solo se mandan las criaturas y cartas que de verdad pagan algo
  const cp = c ? castPlan(c, sh) : null;
  const pay = { kick: sh.kick, evoke: sh.evoke, convoke: cp ? cp.used : [], delve: cp ? sh.delve.slice(0, cp.nDelve) : [] };
  castFlow(sh.iid, { force: sh.force, pay });
};

// No llega el maná: se explica qué falta y se deja lanzar igualmente (avisando a todos)
SHEETS.nomana = {
  title: () => 'Puede que no tengas maná suficiente',
  html: (sh) => `<div class="nomana"><p>${esc(sh.kind === 'cast' ? 'Lanzar' : 'Activar')} <b>${esc(sh.name)}</b> cuesta ${symText(sh.cost)}.</p>
    <p>Te falta: ${symText(sh.missing)}</p>
    <p class="hint">Cuenta tu reserva y las tierras y fuentes de maná sin girar. Las criaturas con mareo de invocación no pueden girarse para dar maná.</p>
    <div class="actions"><button class="btn primary block" data-a="sheetClose">Entendido</button>
    <button class="btn block" data-a="nmGo">${sh.kind === 'cast' ? 'Lanzar' : 'Activar'} igualmente (se avisa a todos)</button></div></div>`,
};
A.nmGo = () => {
  const sh = topSheet();
  closeSheet(true);
  if (sh.kind === 'cast') castFlow(sh.iid, { free: true, force: sh.force, pay: sh.pay });
  else activateFlow(sh.iid, sh.n, { free: true, force: sh.force });
};

// Reserva de maná: ver y corregir a mano
A.manaSheet = () => openSheet('pool');
SHEETS.pool = {
  title: () => 'Tu reserva de maná',
  html() {
    const pool = me()?.pool || {};
    return `<p class="hint">El maná se añade al girar tus tierras y fuentes, y se gasta al pagar. Lo que no uses se pierde al cambiar de paso o de fase. Aquí puedes corregirlo a mano.</p>
      <ul class="poolrows">${MANA.map((c) => `<li>${symText(`{${c}}`)}<b>${pool[c] || 0}</b><button class="btn small" data-a="poolAdj" data-c="${c}" data-d="-1" aria-label="Quitar">−</button><button class="btn small" data-a="poolAdj" data-c="${c}" data-d="1" aria-label="Añadir">+</button></li>`).join('')}</ul>`;
  },
};
A.poolAdj = (ds) => act({ type: 'pool', c: ds.c, d: parseInt(ds.d, 10) });
// Atacar: si hay varios rivales (o planeswalkers), se elige a quién
A.gAttack = async (ds) => {
  const iid = curIid(ds);
  const v = V();
  const c = v?.cards[iid];
  if (c?.att) return doClose({ type: 'attack', iid });
  // En tu turno, al declarar atacantes, y sin girar, sin mareo, sin defensor... (se puede forzar)
  let force = false;
  const issues = c && strict() ? attackIssues(v, v.me, c, def, PHASES[v.turn.phase].k, statics()) : [];
  if (issues.length) {
    closeSheet(true);
    const when = issues.some((x) => x.code === 'turn' || x.code === 'phase');
    const r = await overrule(when ? 'Ahora no puedes atacar' : `${nameOf(def(c.def), c.face)} no puede atacar`, issues.map((x) => x.me).join('. '));
    if (!r.go) return;
    force = r.force;
  }
  const opts = attackOptions();
  if (opts.length <= 1) return doClose({ type: 'attack', iid, to: opts[0]?.ref, force });
  closeSheet(true);
  openSheet('attackTo', { iid, force });
};
// Bloquear desde la carta: si atacan varias criaturas, se elige a cuál
A.gBlock = (ds) => {
  const iid = curIid(ds);
  if (V()?.cards[iid]?.blk) return doClose({ type: 'block', iid });
  const atts = attackersOn(V().me);
  if (atts.length <= 1) return blockOne(iid, atts[0]?.iid);
  closeSheet(true);
  openSheet('blockOf', { iid });
};
// Bloquear con una criatura desde su menú: si no puede, se pregunta si hacerlo igualmente
async function blockOne(iid, of) {
  closeSheet(true);
  const v = V();
  const b = v.cards[iid];
  const at = of && v.cards[of];
  const why = b && at ? blockIssue(v, at, b, def, statics()) : null;
  let force = false;
  if (why) {
    const r = await overrule('Ese bloqueo no es legal', `${nameOf(def(b.def), b.face)} no puede bloquear a ${nameOf(def(at.def), at.face)}: ${why}`);
    if (!r.go) return;
    force = r.force;
  }
  act({ type: 'block', iid, of, force });
}
A.gFlip = (ds) => {
  act({ type: 'flip', iid: curIid(ds) });
};
A.gDown = (ds) => doClose({ type: 'facedown', iid: curIid(ds) });
A.gCopy = (ds) => doClose({ type: 'copy', iid: curIid(ds) });
// Revelar una carta de la mano (o toda): a quién y hasta cuándo
A.gReveal = (ds) => {
  const iid = curIid(ds);
  closeSheet(true);
  openSheet('revealOpts', { iid });
};
A.gUnshow = (ds) => doClose({ type: 'unshow', iid: curIid(ds) });
SHEETS.revealOpts = {
  title: (sh) => (sh.iid ? `Revelar ${(() => {
    const c = V()?.cards[sh.iid];
    return c ? nameOf(def(c.def), c.face) : '';
  })()}` : 'Revelar mi mano'),
  html(sh) {
    const v = V();
    const opps = opponentsInOrder(v.players, v.me).filter((p) => !p.out);
    const r = (name, val, label, on) => `<label class="check-l"><input type="radio" name="${name}" value="${esc(val)}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
    return `<form class="stack-f reveal-opts" data-submit="doReveal">
      <fieldset><legend>A quién</legend>${r('to', 'all', 'A todos', true)}${opps.map((p) => r('to', p.id, `Solo a ${p.name}`, false)).join('')}</fieldset>
      <fieldset><legend>Hasta cuándo</legend>${r('until', 'hide', 'Hasta que la oculte', true)}${r('until', 'eot', 'Hasta el final del turno', false)}${r('until', 'hand', 'Mientras esté en mi mano', false)}</fieldset>
      <p class="hint">Solo esa carta llega a quien la tenga que ver; el resto de tu mano sigue boca abajo. Deja de verse si sale de tu mano.</p>
      ${sh.iid ? '<button class="btn primary block" name="what" value="one">Revelar esta carta</button>' : ''}
      <button class="btn block ${sh.iid ? '' : 'primary'}" name="what" value="all">Revelar toda la mano</button>
    </form>`;
  },
};
A.doReveal = (f, e) => {
  const sh = topSheet();
  const all = e?.submitter?.value === 'all' || !sh?.iid;
  const to = f.elements.to.value || 'all';
  const until = f.elements.until.value || 'hide';
  doClose(all ? { type: 'show', all: true, to, until } : { type: 'show', iid: sh.iid, to, until });
};
// ¿Tengo revelada esta carta? ({ to, until } o nada)
function myShownOf(iid) {
  const v = V();
  return (v?.zones[v.me]?.myShown || []).find((r) => r.iid === iid) || null;
}
// Una carta que un rival te ha revelado: se ve en grande, con la imagen completa de Scryfall
A.revZoom = (ds) => openSheet('revCard', { pid: ds.id, rid: +ds.rid });
SHEETS.revCard = {
  title: (sh) => `Revelada por ${pl(sh.pid)?.name || ''}`,
  html(sh) {
    const r = (V()?.zones[sh.pid]?.shown || []).find((x) => x.rid === sh.rid);
    const d = r && def(r.def);
    if (!d) return '<p class="empty">Ya no está revelada.</p>';
    const src = imgOf(d, r.face, 'normal');
    return `<div class="card-detail"><div class="imgs">${src ? `<img class="card-img" src="${esc(src)}" alt="${esc(nameOf(d, r.face))}">` : `<div class="txt">${esc(nameOf(d, r.face))}</div>`}</div><p class="hint">Está en su mano (es la ${r.pos + 1}.ª carta).</p></div>`;
  },
};
A.gMove = (ds) => doClose({ type: 'move', iid: curIid(ds), to: ds.to, pos: ds.pos, down: !!ds.down });
A.gNote = async () => {
  const c = sheetCard();
  const r = await ask({ title: 'Nota en la carta', text: 'Por ejemplo: +2/+2 hasta el final del turno', fields: [{ k: 't', label: 'Nota', value: c?.note || '' }] });
  if (r) act({ type: 'note', iid: c.iid, text: r.t });
};
A.gControl = () => openSheet('control', { iid: topSheet().iid });
SHEETS.control = {
  title: () => 'Dar el control a…',
  html: (sh) =>
    `<div class="actions">${V()
      .players.map((p) => B(esc(p.id === V().me ? 'Ti' : p.name), 'gCtrlTo', { id: p.id, i: sh.iid }))
      .join('')}</div>`,
};
A.gCtrlTo = (ds) => doClose({ type: 'control', iid: ds.i, to: ds.id });

// Anexar a mano un aura o un equipo (sin pagar: para equipar pagando, usa su habilidad «Equipar»)
// ---------- hacer daño a mano ----------
// Se escribe el daño y se ve el cálculo antes de hacerlo: resistencia − daño que ya tiene − el nuevo
A.gHurt = () => openSheet('hurt', { iid: topSheet().iid, n: 1 });
A.gDouble = () => {
  const c = sheetCard();
  if (c) doClose({ type: 'double', iid: c.iid });
};
A.gRedamage = async () => {
  const c = sheetCard();
  if (!c) return;
  const v = V();
  const hits = v.combatFx.hits.filter((h) => h.s === c.iid && h.n > 0);
  const to = hits.map((h) => `${h.n} a ${h.p ? (h.p === v.me ? 'ti' : pl(h.p)?.name) : nameOf(def(v.cards[h.c]?.def), v.cards[h.c]?.face || 0)}`).join(', ');
  if (!(await confirmDlg(`¿Repetir el daño de ${nameOf(def(c.def), c.face)}?`, `Vuelve a hacer el mismo daño de combate: ${to}. Úsalo para lo que la app no aplica sola (duplicar su daño, golpear otra vez…).`, 'Repetir'))) return;
  doClose({ type: 'redamage', iid: c.iid });
};
A.gSac = async () => {
  const c = sheetCard();
  if (!c) return;
  const nm = nameOf(def(c.def), c.face);
  if (!(await confirmDlg(`¿Sacrificar ${nm}?`, c.tok ? 'Es una ficha: deja de existir.' : 'Va a tu cementerio (lo que dispare al morir o al dejar el campo, se dispara).', 'Sacrificar'))) return;
  doClose({ type: 'sacrifice', iid: c.iid });
};
function hurtCalc(c, n) {
  const d = def(c.def);
  const nm = nameOf(d, c.face);
  if (!creatureNow(d, c)) {
    const loy = c.ctr?.loyalty || 0;
    const left = loy - n;
    return { dies: left <= 0, html: `<b>${esc(nm)}</b>: lealtad ${loy} − ${n} = <b>${left}</b> → ${left <= 0 ? '<strong>va al cementerio</strong>' : `se queda con ${left}`}` };
  }
  const ch = chars(c);
  const t = ch.tn;
  const had = c.dmg || 0;
  const left = t - had - n;
  const ind = ch.kw.has('indestructible');
  const dies = left <= 0 && !ind;
  return {
    dies,
    html: `<b>${esc(nm)}</b> ${esc(ch.p)}/${esc(ch.t)}: resistencia ${t}${had ? ` − ${had} que ya tiene` : ''} − ${n} = <b>${left}</b> → ${ind && left <= 0 ? 'no muere: es indestructible' : dies ? '<strong>muere y va al cementerio</strong>' : `sobrevive (le queda${left === 1 ? '' : 'n'} ${left})`}`,
  };
}
SHEETS.hurt = {
  title: (sh) => `Hacer daño a ${nameOf(def(V()?.cards[sh.iid]?.def), V()?.cards[sh.iid]?.face || 0)}`,
  form: true,
  html(sh) {
    const c = V()?.cards[sh.iid];
    if (!c || c.z !== 'battlefield') return '<p class="empty">La carta ya no está en el campo.</p>';
    const r = hurtCalc(c, sh.n);
    return `<div class="hurt-row"><button class="qty" data-a="hurtStep" data-d="-1" aria-label="Menos daño">${icon('minus')}</button>
        <input type="number" inputmode="numeric" min="1" max="999" value="${sh.n}" data-in="hurtN" aria-label="Puntos de daño">
        <button class="qty" data-a="hurtStep" data-d="1" aria-label="Más daño">${icon('plus')}</button></div>
      <p class="check hurt-calc ${r.dies ? 'bad' : ''}">${r.html}</p>
      <div class="actions"><button class="btn primary block" data-a="hurtGo">Hacer ${sh.n} de daño</button></div>`;
  },
};
A.hurtStep = (ds) => {
  const sh = topSheet();
  sh.n = Math.max(1, Math.min(999, sh.n + parseInt(ds.d, 10)));
  renderSheet();
};
A.hurtN = (val) => {
  const sh = topSheet();
  sh.n = Math.max(1, Math.min(999, parseInt(val, 10) || 1));
  // Solo el cálculo y el botón (redibujar la hoja quitaría el teclado)
  const c = V()?.cards[sh.iid];
  if (!c) return;
  const r = hurtCalc(c, sh.n);
  const p = document.querySelector('#sheet .hurt-calc');
  if (p) {
    p.innerHTML = r.html;
    p.classList.toggle('bad', r.dies);
  }
  const b = document.querySelector('#sheet [data-a=hurtGo]');
  if (b) b.textContent = `Hacer ${sh.n} de daño`;
};
A.hurtGo = () => {
  const sh = topSheet();
  doClose({ type: 'hurt', iid: sh.iid, n: sh.n });
};

// ---------- exiliar «con» un permanente (Duplicant, Oblivion Ring, Banisher Priest...) ----------
function exiledWith(c) {
  const v = V();
  return Object.values(v.cards).filter((x) => x.exBy === c.iid && x.z === 'exile' && x.def);
}
A.gExWith = () => openSheet('exWith', { by: topSheet().iid });
SHEETS.exWith = {
  title: (sh) => `Exiliar con ${nameOf(def(V()?.cards[sh.by]?.def), V()?.cards[sh.by]?.face || 0)}`,
  wide: true,
  html(sh) {
    const v = V();
    const groups = [];
    for (const p of v.players) {
      const chips = (ids) =>
        ids
          .map((i) => v.cards[i])
          .filter((x) => x && x.iid !== sh.by && x.def && !(x.down && x.ctrl !== v.me))
          .map((x) => `<button class="tgc" data-a="exWithGo" data-i="${esc(x.iid)}">${esc(nameOf(def(x.def), x.face))}<small>${esc(typeNow(def(x.def), x).split(' — ')[0])}</small></button>`)
          .join('');
      const bf = chips(v.zones[p.id].battlefield);
      const gy = chips(v.zones[p.id].graveyard);
      const mine = p.id === v.me;
      if (bf) groups.push(`<h4 class="grp">${mine ? 'Tu campo' : `Campo de ${esc(p.name)}`}</h4><div class="tgs">${bf}</div>`);
      if (gy) groups.push(`<h4 class="grp">${mine ? 'Tu cementerio' : `Cementerio de ${esc(p.name)}`}</h4><div class="tgs">${gy}</div>`);
    }
    return `<p class="hint">Toca la carta que exilia. Quedará enlazada: se verá en su ficha y, si vuelve (como con Oblivion Ring), podrás devolverla desde el exilio.</p>${groups.join('') || '<p class="hint">No hay cartas que exiliar.</p>'}`;
  },
};
A.exWithGo = (ds) => doClose({ type: 'exileWith', by: topSheet().by, iid: ds.i });
A.gUnexile = () => doClose({ type: 'unexile', iid: topSheet().iid });
A.exOpen = (ds) => openSheet('gcard', { iid: ds.i });

// ---------- tripular (Crew N) ----------
// Se eligen criaturas tuyas sin girar que sumen la fuerza pedida. Se proponen primero las que tienen mareo de
// invocación (no pueden atacar, pero sí tripular) y las de menos fuerza que basten.
function crewPick(iid, n) {
  const v = V();
  const cand = v.zones[v.me].battlefield.map((i) => v.cards[i]).filter((x) => x && x.iid !== iid && !x.tapped && !x.down && creatureNow(def(x.def), x));
  const pw = (x) => Math.max(0, chars(x).pn);
  const rank = (x) => (x.sick ? 0 : 1000) + pw(x);
  const one = cand.filter((x) => pw(x) >= n).sort((a, b) => rank(a) - rank(b))[0];
  if (one) return [one.iid];
  const out = [];
  let sum = 0;
  for (const x of [...cand].sort((a, b) => (b.sick ? 1 : 0) - (a.sick ? 1 : 0) || pw(b) - pw(a))) {
    if (sum >= n) break;
    out.push(x.iid);
    sum += pw(x);
  }
  return out;
}
A.gCrew = () => {
  const iid = topSheet().iid;
  const c = V().cards[iid];
  const n = crewOf(def(c.def), c.face);
  openSheet('crew', { iid, n, sel: crewPick(iid, n) });
};
SHEETS.crew = {
  title: (sh) => `Tripular ${nameOf(def(V()?.cards[sh.iid]?.def), V()?.cards[sh.iid]?.face || 0)}`,
  html(sh) {
    const v = V();
    const mine = v.zones[v.me].battlefield.map((i) => v.cards[i]).filter((x) => x && x.iid !== sh.iid && !x.down && creatureNow(def(x.def), x));
    const pw = (x) => Math.max(0, chars(x).pn);
    const sum = mine.filter((x) => sh.sel.includes(x.iid)).reduce((s, x) => s + pw(x), 0);
    const chip = (x) => {
      const on = sh.sel.includes(x.iid);
      const sub = [`fuerza ${pw(x)}`, x.tapped ? 'girada' : '', x.sick ? 'recién llegada' : ''].filter(Boolean).join(' · ');
      return `<button class="tgc ${on ? 'on' : ''} ${x.tapped ? 'off' : ''}" data-a="crewSel" data-i="${esc(x.iid)}">${esc(nameOf(def(x.def), x.face))}<small>${esc(sub)}</small></button>`;
    };
    return `<p class="hint">Gira criaturas tuyas que sumen fuerza <b>${sh.n}</b> o más: el vehículo será una criatura hasta el final del turno y se colocará junto a ellas. Las que acaban de llegar también pueden tripular.</p>
      <div class="tgs">${mine.map(chip).join('') || '<p class="hint">No tienes criaturas en el campo.</p>'}</div>
      <p class="check ${sum >= sh.n ? '' : 'bad'}">Fuerza elegida: <b>${sum}</b> de ${sh.n}</p>
      <div class="actions"><button class="btn primary block" data-a="crewGo" ${sh.sel.length ? '' : 'disabled'}>Tripular</button></div>`;
  },
};
A.crewSel = (ds) => {
  const sh = topSheet();
  sh.sel = sh.sel.includes(ds.i) ? sh.sel.filter((i) => i !== ds.i) : [...sh.sel, ds.i];
  renderSheet();
};
A.crewGo = async () => {
  const sh = topSheet();
  const v = V();
  const cs = sh.sel.map((i) => v.cards[i]).filter(Boolean);
  const sum = cs.reduce((s, x) => s + Math.max(0, chars(x).pn), 0);
  const nm = nameOf(def(v.cards[sh.iid]?.def), v.cards[sh.iid]?.face || 0);
  const why = [needPrio() ? prioIssue('tripular').me : '', cs.some((x) => x.tapped) ? 'Alguna de las elegidas ya está girada' : '', sum < sh.n ? `Para tripular ${nm} hace falta fuerza ${sh.n} y las elegidas suman ${sum}` : ''].filter(Boolean);
  let force = false;
  if (why.length) {
    const r = await overrule('No se puede tripular así', why.join('. '));
    if (!r.go) return;
    force = r.force;
  }
  doClose({ type: 'crew', iid: sh.iid, crew: sh.sel, force });
};

A.gAttach = () => openSheet('attach', { iid: topSheet().iid });
A.gUnattach = () => doClose({ type: 'attach', iid: topSheet().iid, to: null });
SHEETS.attach = {
  title: () => 'Anexar a…',
  html(sh) {
    const v = V();
    const list = [];
    for (const p of v.players)
      for (const iid of v.zones[p.id].battlefield) {
        const c = v.cards[iid];
        const d = c && def(c.def);
        if (!c || iid === sh.iid || !d || (c.down && c.ctrl !== v.me) || !creatureNow(d, c)) continue;
        list.push(`<button class="tgc" data-a="attTo2" data-i="${esc(iid)}">${esc(nameOf(d, c.face))}<small>${c.ctrl === v.me ? 'tuya' : `de ${esc(pl(c.ctrl)?.name || '')}`}</small></button>`);
      }
    return `<p class="hint">Se anexa sin pagar nada. Para equipar pagando su coste, usa el botón «Equipar» de la carta.</p><div class="tgs">${list.join('') || '<p class="hint">No hay criaturas en el campo.</p>'}</div>`;
  },
};
A.attTo2 = (ds) => doClose({ type: 'attach', iid: topSheet().iid, to: ds.i });

// ---------- contadores ----------
A.gCtr = () => openSheet('ctr', { iid: topSheet().iid });
SHEETS.ctr = {
  title: () => 'Contadores',
  html(sh) {
    const c = V()?.cards[sh.iid];
    if (!c) return '<p class="empty">La carta ya no está.</p>';
    // Siempre a mano los de fuerza/resistencia (+1/+1, -1/-1, +1/+0, +0/+1, -1/-0, -0/-1) y los que ya tenga
    const keys = [...new Set(['+1/+1', '-1/-1', '+1/+0', '+0/+1', '-1/-0', '-0/-1', ...Object.keys(c.ctr || {})])];
    const lbl = (k) => (k === 'loyalty' ? 'Lealtad' : k);
    return `<ul class="ctr-list">${keys
      .map(
        (k) => `<li><span>${esc(lbl(k))}</span>
      <button class="qty" data-a="ctrD" data-k="${esc(k)}" data-d="-1" aria-label="Quitar">${icon('minus')}</button><b>${c.ctr?.[k] || 0}</b>
      <button class="qty" data-a="ctrD" data-k="${esc(k)}" data-d="1" aria-label="Añadir">${icon('plus')}</button></li>`
      )
      .join('')}</ul>
      <div class="actions inline">${['loyalty', 'carga', 'escudo', 'tiempo', 'aturdimiento', 'oro']
        .filter((k) => !(k in (c.ctr || {})))
        .map((k) => B(`+ ${lbl(k)}`, 'ctrD', { k, d: 1 }, 'small'))
        .join('')}${B('Otro…', 'ctrOther', {}, 'small')}</div>`;
  },
};
A.ctrD = (ds) => act({ type: 'counter', iid: topSheet().iid, k: ds.k, d: parseInt(ds.d, 10) });
// Marcas de contadores en la carta: toque +1, pulsación larga o clic derecho -1 (a 0 desaparece); «+N» abre la lista
A.ctrUp = (ds) => act({ type: 'counter', iid: ds.i, k: ds.k, d: 1 });
A.ctrDown = (ds) => act({ type: 'counter', iid: ds.i, k: ds.k, d: -1 });
A.ctrSheet = (ds) => openSheet('ctr', { iid: ds.i });
A.ctrOther = async () => {
  const iid = topSheet().iid;
  const r = await ask({ title: 'Nuevo tipo de contador', fields: [{ k: 'k', label: 'Nombre', placeholder: 'p. ej. ingenio' }, { k: 'n', label: 'Cantidad', type: 'number', value: 1 }] });
  if (r?.k) act({ type: 'counter', iid, k: r.k, d: parseInt(r.n, 10) || 1 });
};

// ---------- habilidades a la pila ----------
A.gAbil = () => openSheet('abil', { iid: topSheet()?.iid || null });
SHEETS.abil = {
  title: () => 'Habilidad o disparo a la pila',
  form: true,
  html(sh) {
    const c = sh.iid ? V()?.cards[sh.iid] : null;
    const d = c && def(c.def);
    const lines = d ? abilityLines(d, c.face) : [];
    return `${lines.length ? `<p class="hint">Toca una habilidad de la carta:</p><div class="actions">${lines.map((l, i) => B(`${l.kind === 'trigger' ? '<em>Disparo</em> ' : ''}${symText(l.text)}`, 'abilPick', { n: i }, 'left')).join('')}</div>` : ''}
      <form class="stack-f" data-submit="abilFree"><label class="field"><span>${lines.length ? 'U otra cosa' : 'Qué hace'}</span><textarea name="t" rows="3" placeholder="Ej.: Al entrar, roba una carta"></textarea></label>
      <label class="check-l"><input type="checkbox" name="trig"> Es una habilidad disparada</label>
      <button class="btn primary block">Poner en la pila</button></form>`;
  },
};
// Las habilidades activadas necesitan la prioridad (los disparos no)
async function abilityGo(iid, text, trigger) {
  let force = false;
  if (!trigger && needPrio()) {
    const r = await overrule('No tienes la prioridad', `Ahora la tiene ${pl(V().turn.prio)?.name || 'otro jugador'}: solo puedes activar habilidades cuando te la pasen`);
    if (!r.go) return;
    force = r.force;
  }
  doClose({ type: 'ability', iid, text, trigger, force });
}
A.abilPick = (ds) => {
  const sh = topSheet();
  const c = V()?.cards[sh.iid];
  const l = abilityLines(def(c.def), c.face)[parseInt(ds.n, 10)];
  if (l) abilityGo(sh.iid, l.text, l.kind === 'trigger');
};
A.abilFree = (f) => {
  const t = f.elements.t.value.trim();
  if (!t) return toast('Escribe qué hace', 'err');
  abilityGo(topSheet().iid, t, f.elements.trig.checked);
};

// ---------- efectos: objetivos, habilidades y responder ----------

// Texto de un botón de habilidad: «{T}: Añade {C}{C}»
function abilityLabel(ab, name) {
  const what = ab.fx.length && !ab.rest.length ? ab.fx.map((e) => describe(e)).join('. ') : ab.effText.replace(/~/g, name);
  return `${symText(ab.costText.replace(/~/g, name))}: ${symText(what)}`;
}

const refKey = (r) => (r ? (r.p ? 'p:' + r.p : r.c ? 'c:' + r.c : 's:' + r.s) : '');
const keyRef = (k) => {
  const [t, ...id] = String(k).split(':');
  return { [t]: id.join(':') };
};

// Posibles objetivos: jugadores y permanentes del campo, u objetos de la pila.
// src: la fuente (para antimaleficio, velo, protección y guarda). ok: encaja y se puede elegir.
function candidates(spec, src = null) {
  const v = V();
  const out = [];
  const prot = (ref) => (src ? canTarget(v, src, ref, def, statics()) : { ok: true });
  const sub = (base, r) => (!r.ok ? `${base} · ${r.why}` : r.ward ? `${base} · guarda ${r.ward.mana || (r.ward.life ? `${r.ward.life} vidas` : '')}` : base);
  if (spec.stack) {
    for (const it of [...v.stack].reverse()) {
      const c = it.iid ? v.cards[it.iid] : null;
      const d = c && def(c.def);
      const cand = { item: { ability: it.kind !== 'spell', type_line: d ? typeNow(d, c) : '' } };
      out.push({ ref: { s: it.sid }, label: it.kind === 'spell' ? (d ? nameOf(d, c.face) : 'Hechizo') : `Habilidad de ${it.srcName}`, sub: it.ctrl === v.me ? 'tuyo' : `de ${pl(it.ctrl)?.name || ''}`, ok: matchTarget(spec, cand), mine: it.ctrl === v.me });
    }
    return out;
  }
  for (const p of v.players)
    if (!p.out) {
      const r = prot({ p: p.id });
      out.push({ ref: { p: p.id }, label: p.id === v.me ? 'Tú' : p.name, sub: sub(`${p.life} vidas`, r), ok: r.ok && matchTarget(spec, { player: { isMe: p.id === v.me } }), fits: matchTarget(spec, { player: { isMe: p.id === v.me } }), why: r.why, mine: p.id === v.me });
    }
  for (const p of v.players)
    for (const iid of v.zones[p.id].battlefield) {
      const c = v.cards[iid];
      const d = c && def(c.def);
      const hidden = !d || (c.down && c.ctrl !== v.me);
      const fits = !hidden && matchTarget(spec, { card: { type_line: typeNow(d, c), mine: c.ctrl === v.me } });
      const r = fits ? prot({ c: iid }) : { ok: true };
      out.push({ ref: { c: iid }, label: hidden ? 'Carta boca abajo' : nameOf(d, c.face), sub: sub(c.ctrl === v.me ? 'tuya' : `de ${pl(c.ctrl)?.name || ''}`, r), ok: fits && r.ok, fits, why: r.why, mine: c.ctrl === v.me });
    }
  return out;
}

// Objetivo propuesto: el último hechizo de otro jugador (para contrarrestar) o el único oponente
function defaultTarget(spec, src) {
  const ok = candidates(spec, src).filter((x) => x.ok);
  if (spec.stack) return (ok.find((x) => !x.mine) || ok[0])?.ref || null;
  if (spec.players === 'opp' && !spec.types.length) return ok.length === 1 ? ok[0].ref : null;
  return null;
}

const needsX = (p) => p.fx.some((e) => e.n === 'x' || /x/.test(`${e.p || ''}${e.tt || ''}`)) || p.cost?.loyalty === '-x' || p.cost?.loyalty === 'x';

// Fichas: las crea el motor como fichas de texto y el anfitrión las cambia por las de la misma colección que la
// carta (net.js, fixTokens). Aquí ya no se manda ninguna para no saltarse esa regla.
function tokenDefs() {
  return {};
}

function openFx({ mode, iid, idx, parsed, d, c, free = false, force = false, pay = null, src = null, notes = [], costX = false, cost = '', payTxt = '', trigId = null }) {
  closeSheet(true);
  const fx = parsed.fx;
  const type = xHint(face(d, c.face)?.oracle_text || d.oracle_text);
  let x = '';
  if (type) {
    // «where X is the number of Goblins you control»: se cuenta lo que controlas de ese tipo
    const v = V();
    x = v.zones[v.me].battlefield.filter((i) => new RegExp(`\\b${type}\\b`).test(typeOf(def(v.cards[i]?.def), v.cards[i]?.face || 0))).length;
  }
  openSheet('fx', {
    mode,
    iid,
    idx,
    name: nameOf(d, c.face),
    fx,
    rest: parsed.rest.filter((r) => pay?.kick || !/^if ~ was kicked\b/i.test(r)),
    modal: parsed.modal,
    costText: cost || (parsed.costText ? parsed.costText.replace(/~/g, nameOf(d, c.face)) : ''),
    payTxt,
    free,
    trigId,
    force,
    pay,
    src,
    notes,
    trigText: mode === 'trig' ? parsed.text.replace(/~/g, nameOf(d, c.face)) : '',
    optional: !!parsed.optional || !!parsed.cond,
    on: fx.map(() => !parsed.modal),
    tg: fx.map((e) => (e.tg ? defaultTarget(e.tg, src) : null)),
    needX: needsX(parsed) || costX,
    x,
    xType: type,
    tokDefs: tokenDefs(d, fx),
  });
}

SHEETS.fx = {
  form: true,
  title: (sh) => (sh.mode === 'cast' ? `Lanzar ${sh.name}` : sh.mode === 'trig' ? `Disparo de ${sh.name}` : `Activar ${sh.name}`),
  html(sh) {
    const v = V();
    const nameOfRef = (r) => {
      if (!r) return null;
      const all = sh.fx.flatMap((e) => (e.tg ? candidates(e.tg) : []));
      return all.find((x) => refKey(x.ref) === refKey(r))?.label || null;
    };
    const items = sh.fx
      .map((e, i) => {
        const on = sh.on[i];
        let tgs = '';
        if (e.tg && on) {
          const all = candidates(e.tg, sh.src);
          const good = all.filter((x) => x.ok);
          // Si no hay nada que encaje, se enseña todo (por si la app lee mal la carta); los protegidos, apagados
          const list = good.length ? [...good, ...all.filter((x) => x.fits && !x.ok)] : all;
          const why = all.some((x) => x.fits && !x.ok) ? 'que se pueda elegir' : 'que encaje';
          tgs = `${good.length ? '' : `<p class="hint warn-t">No hay ${esc(e.tg.label)} ${why}: puedes elegir otra cosa.</p>`}<div class="tgs">${
            list.length
              ? list.map((x) => `<button class="tgc ${refKey(sh.tg[i]) === refKey(x.ref) ? 'on' : ''} ${x.fits && !x.ok ? 'dim' : ''}" data-a="fxTg" data-e="${i}" data-r="${esc(refKey(x.ref))}">${esc(x.label)}<small>${esc(x.sub)}</small></button>`).join('')
              : '<p class="hint">No hay nada a lo que apuntar.</p>'
          }</div>`;
        }
        return `<li class="${on ? '' : 'off'}"><label class="check-l"><input type="checkbox" data-ch="fxOn" data-e="${i}" ${on ? 'checked' : ''}><span>${symText(describe(e, nameOfRef(sh.tg[i])))}${e.may ? ' <small>(opcional)</small>' : ''}</span></label>${tgs}</li>`;
      })
      .join('');
    const prio = needPrio() ? `<p class="hint warn-t">No tienes la prioridad${sh.force ? ': se avisará a todos' : ''}.</p>` : '';
    if (sh.mode === 'trig') {
      return `<p class="hint">${symText(sh.trigText)}</p>${sh.optional ? '<p class="hint">Es opcional o depende de una condición: úsalo solo si toca.</p>' : ''}
      ${sh.modal ? '<p class="hint">Elige el modo: marca solo lo que vayas a usar.</p>' : ''}
      <ul class="fxl">${items}</ul>
      ${sh.needX ? `<label class="field"><span>Valor de X</span><input type="number" inputmode="numeric" min="0" max="99" value="${esc(sh.x)}" data-in="fxX"></label>` : ''}
      ${sh.rest.length ? `<div class="check bad"><b>Esto lo tienes que hacer a mano:</b><ul>${sh.rest.map((r) => `<li>${esc(r.replace(/~/g, sh.name))}</li>`).join('')}</ul></div>` : ''}
      <div class="actions"><button class="btn primary block" data-a="fxGo">Poner en la pila</button>
      <button class="btn block" data-a="fxGo" data-manual="1">${sh.optional ? 'No usarlo' : 'No ponerlo: lo hago a mano'}</button></div>`;
    }
    return `${sh.costText ? `<p class="hint">Coste: ${symText(sh.costText)}${sh.notes?.length ? ` (${esc(sh.notes.join(', '))})` : ''}${sh.payTxt ? ` · ${esc(sh.payTxt)}` : ''}${sh.free ? ' · <span class="warn-t">sin pagar el maná</span>' : ''}</p>` : ''}${prio}
      ${sh.modal ? '<p class="hint">Elige el modo: marca solo lo que vayas a usar.</p>' : ''}
      <ul class="fxl">${items}</ul>
      ${sh.needX ? `<label class="field"><span>Valor de X${sh.xType ? ` (controlas ${sh.x} ${esc(sh.xType)})` : ''}</span><input type="number" inputmode="numeric" min="0" max="99" value="${esc(sh.x)}" data-in="fxX"></label>` : ''}
      ${sh.rest.length ? `<div class="check bad"><b>Esto lo tienes que hacer a mano:</b><ul>${sh.rest.map((r) => `<li>${esc(r.replace(/~/g, sh.name))}</li>`).join('')}</ul></div>` : ''}
      <div class="actions"><button class="btn primary block" data-a="fxGo">${sh.mode === 'cast' ? 'Lanzar' : 'Activar'}</button>
      <button class="btn block" data-a="fxGo" data-manual="1">${sh.mode === 'cast' ? 'Lanzar' : 'Activar'} sin efectos automáticos</button></div>`;
  },
};
A.fxOn = (val, el) => {
  topSheet().on[parseInt(el.dataset.e, 10)] = val;
  renderSheet();
};
A.fxTg = (ds) => {
  const sh = topSheet();
  const i = parseInt(ds.e, 10);
  sh.tg[i] = refKey(sh.tg[i]) === ds.r ? null : keyRef(ds.r); // tocar otra vez lo quita
  renderSheet();
};
A.fxX = (val) => {
  topSheet().x = val;
};
A.fxGo = async (ds) => {
  const sh = topSheet();
  if (sh.mode === 'trig' && ds.manual) return doClose({ type: 'trigger', id: sh.trigId, skip: true });
  const a = sh.mode === 'cast' ? { type: 'cast', iid: sh.iid, ...(sh.pay || {}) } : sh.mode === 'trig' ? { type: 'trigger', id: sh.trigId } : { type: 'activate', iid: sh.iid, idx: sh.idx };
  if (sh.free) a.free = true;
  if (sh.force) a.force = true;
  if (ds.manual) {
    a.auto = false;
    if (sh.needX) a.x = parseInt(sh.x, 10) || 0;
    if (!(await addZero(a))) return;
    return doClose(a);
  }
  if (sh.modal && !sh.on.some(Boolean)) return toast('Marca el modo que vas a usar', 'err');
  const miss = sh.fx.findIndex((e, i) => sh.on[i] && e.tg && !e.opt && !sh.tg[i]);
  if (miss >= 0) return toast(`Elige el objetivo: ${sh.fx[miss].tg.label}`, 'err');
  if (sh.needX && String(sh.x).trim() === '') return toast('Pon el valor de X', 'err');
  // Objetivos que no se pueden elegir: antimaleficio, velo, protección
  if (!a.force && sh.src) {
    const bad = [];
    sh.fx.forEach((e, i) => {
      if (!sh.on[i] || !e.tg || !sh.tg[i] || sh.tg[i].s) return;
      const r = canTarget(V(), sh.src, sh.tg[i], def, statics());
      if (!r.ok) bad.push(`${candidates(e.tg).find((x) => refKey(x.ref) === refKey(sh.tg[i]))?.label || 'Ese objetivo'} ${r.why}`);
    });
    if (bad.length) {
      const r = await overrule('Ese objetivo no se puede elegir', bad.join('. '));
      if (!r.go) return;
      if (r.force) a.force = true;
    }
  }
  Object.assign(a, {
    targets: sh.tg,
    off: sh.on.map((on, i) => (on ? -1 : i)).filter((i) => i >= 0),
    x: parseInt(sh.x, 10) || 0,
    tokDefs: sh.tokDefs,
  });
  if (!(await addZero(a))) return;
  doClose(a);
};
// Al lanzar una criatura 0/0 desde la hoja de efectos: adónde va al resolverse (false si se cancela)
async function addZero(a) {
  if (a.type !== 'cast') return true;
  const c = V().cards[a.iid];
  const zero = c ? await zeroChoice(def(c.def), c, a.x) : undefined;
  if (zero === null) return false;
  if (zero) a.zero = zero;
  return true;
}

// Disparo pendiente (con objetivo, opcional...): se abre la hoja para decidirlo
function openTrig(pt) {
  const d = def(pt.def);
  const t = d && triggeredAbilities(d, pt.face)[pt.tidx];
  if (!t) return act({ type: 'trigger', id: pt.id, skip: true });
  const v = V();
  const src = sourceOf(v, v.cards[pt.src] || { def: pt.def, face: pt.face, z: 'graveyard' }, def, v.me, statics());
  openFx({ mode: 'trig', trigId: pt.id, iid: pt.src, parsed: t, d, c: { face: pt.face }, src });
}
A.openTrig = () => {
  const pt = (V()?.pendingTrig || []).find((t) => t.pid === V().me);
  if (pt) openTrig(pt);
};

// Activar una habilidad: directa si no hay nada que elegir; si no, con la hoja de objetivos.
// Las de maná no necesitan la prioridad; las demás sí.
async function activateFlow(iid, n, { free = false, force = false, pick = null } = {}) {
  const v = V();
  const c = v?.cards[iid];
  const d = c && def(c.def);
  const ab = d && activatedAbilities(d, c.face)[n];
  if (!ab) return toast('Esa habilidad ya no está', 'err');
  if (!force) {
    // Prioridad (las de maná no la usan) y momento (lealtad y «solo como un conjuro»)
    const issues = !ab.mana && needPrio() ? [prioIssue('activar habilidades')] : [];
    if (strict()) issues.push(...abilityTiming(v, v.me, ab, PHASES[v.turn.phase].k, nameOf(d, c.face)));
    if (strict() && c.ctrl === v.me) issues.push(...tapIssues(v, c, ab, def, statics()));
    if (issues.length) {
      closeSheet(true);
      const tapIt = issues.find((x) => x.code === 'tapped' || x.code === 'sick');
      if (tapIt && issues.length === 1) {
        const r = await overrule(tapIt.code === 'sick' ? 'Tiene mareo de invocación' : 'Ya está girada', tapIt.me);
        if (!r.go) return;
        return activateFlow(iid, n, { free, force: r.force, pick });
      }
      const r = await timingGate(issues, 'activarla');
      if (!r.go) return;
      force = r.force;
    }
  }
  // Coste de maná de la habilidad: si no llega, se avisa (la propia carta no cuenta si se gira)
  if (ab.cost.mana && manaOn() && !free) {
    const plan = canPay(ab.cost.mana, mySources(ab.cost.tap ? iid : null));
    if (!plan.ok) return openSheet('nomana', { kind: 'act', iid, n, name: nameOf(d, c.face), cost: ab.cost.mana, missing: costText(plan.missing), force });
  }
  if (ab.mana) {
    // Si da a elegir (tierra doble, «cualquier color»), se pregunta el color
    const items = pick || manaItems(c, [n]);
    if (items.length > 1 && manaOn()) return openSheet('manaPick', { iid, name: nameOf(d, c.face), items, free, force });
    return doClose({ type: 'activate', iid, idx: n, free, force });
  }
  if (!autoOn(v.settings) || !(ab.fx.some((e) => e.tg) || needsX(ab) || ab.modal)) return doClose({ type: 'activate', iid, idx: n, free, force, tokDefs: tokenDefs(d, ab.fx) });
  openFx({ mode: 'act', iid, idx: n, parsed: ab, d, c, free, force, src: sourceOf(v, c, def, v.me, statics()) });
}
// Las opciones de maná de una carta: cada color de cada habilidad de maná (las de «tu comandante», solo sus colores)
function manaItems(c, idxs) {
  const v = V();
  const d = def(c.def);
  const abs = activatedAbilities(d, c.face);
  const ident = commanderIdentity(v, v.me, def);
  return idxs.flatMap((n) => {
    const ab = abs[n];
    const pain = ab.side ? ab.fx.filter((e) => e.t === 'damage' && e.who === 'you').reduce((s, e) => s + (e.n || 0), 0) : 0;
    return manaOptions(ab.fx.find((e) => e.t === 'mana').mana, ident).map((b, o) => ({ n, o, b, pain }));
  });
}
SHEETS.manaPick = {
  title: (sh) => `${sh.name}: ¿qué maná añades?`,
  html: (sh) => `<div class="actions inline manapick">${sh.items.map((it, i) => B(`${symText(it.b.map((m) => `{${m}}`).join(''))}${it.pain ? ` <small>(${it.pain} de daño)</small>` : ''}`, 'manaOpt', { k: i }, 'big')).join('')}</div>`,
};
A.manaOpt = (ds) => {
  const sh = topSheet();
  const it = sh.items[parseInt(ds.k, 10)];
  doClose({ type: 'activate', iid: sh.iid, idx: it.n, opt: it.o, free: sh.free, force: sh.force });
};
A.gAct = (ds) => activateFlow(topSheet().iid, parseInt(ds.n, 10));

// Responder: lo que puedes lanzar o activar ahora, con lo que hay arriba de la pila a la vista
A.respond = () => openSheet('respond');
SHEETS.respond = {
  title: () => 'Responder',
  wide: true,
  html() {
    const v = V();
    const top = v.stack[v.stack.length - 1];
    let topTxt = '';
    if (top) {
      const c = top.iid ? v.cards[top.iid] : null;
      const d = c && def(c.def);
      const nm = top.kind === 'spell' ? (d ? nameOf(d, c.face) : 'Hechizo') : `Habilidad de ${top.srcName}`;
      topTxt = `<div class="check resp-top">Respondes a <b>${esc(nm)}</b> de ${esc(top.ctrl === v.me ? 'ti' : pl(top.ctrl)?.name || '')}${top.fxText || top.text ? `<br><small>${esc(top.fxText || top.text)}</small>` : ''}</div>`;
    }
    const hand = (v.zones[v.me].hand || []).map((i) => v.cards[i]).filter((c) => c && def(c.def));
    const fast = hand.filter((c) => /\bInstant\b/.test(typeNow(def(c.def), c)) || hasKw(def(c.def), 'Flash'));
    const slow = hand.filter((c) => !fast.includes(c) && !isLand(def(c.def), c.face));
    const abil = [];
    for (const iid of v.zones[v.me].battlefield) {
      const c = v.cards[iid];
      const d = c && def(c.def);
      if (!d || c.down) continue;
      activatedAbilities(d, c.face).forEach((ab, n) => !ab.mana && abil.push({ c, d, ab, n }));
    }
    const srcs = manaOn() ? mySources() : null;
    const card = (c) => {
      const d = def(c.def);
      const src = imgOf(d, c.face, 'small');
      const cant = srcs && !castable(c);
      return `<button class="gcard ${cant ? 'cant' : ''}" data-a="respCast" data-i="${esc(c.iid)}">${src ? `<img src="${esc(src)}" alt="${esc(nameOf(d, c.face))}" loading="lazy">` : ''}<span>${esc(nameOf(d, c.face))}</span></button>`;
    };
    return `${topTxt}
      <h4 class="grp">Puedes lanzar ahora</h4>
      ${fast.length ? `<div class="grid small">${fast.map(card).join('')}</div>` : '<p class="hint">No tienes instantáneos ni cartas con destello en la mano.</p>'}
      ${abil.length ? `<h4 class="grp">Habilidades de tus permanentes</h4><div class="actions">${abil.map((x) => B(`<b>${esc(nameOf(x.d, x.c.face))}</b> ${abilityLabel(x.ab, nameOf(x.d, x.c.face))}`, 'respAb', { i: x.c.iid, n: x.n }, 'left')).join('')}</div>` : ''}
      ${slow.length ? `<details><summary>Otras cartas de tu mano (${slow.length})</summary><p class="hint">Normalmente no se pueden lanzar en respuesta. Úsalas solo si alguna carta lo permite.</p><div class="grid small">${slow.map(card).join('')}</div></details>` : ''}
      <button class="btn block" data-a="respPass">No respondo: pasar prioridad</button>`;
  },
};
A.respCast = (ds) => A.gCast({ i: ds.i });
A.respAb = (ds) => activateFlow(ds.i, parseInt(ds.n, 10));
A.respPass = () => {
  closeSheet(true);
  act({ type: 'pass' });
};

// ---------- combate ----------
// Habilidades que importan en combate (las de ahora: con equipos, señores, etc.)
const COMBAT_KW = ['flying', 'reach', 'trample', 'first strike', 'double strike', 'deathtouch', 'lifelink', 'menace', 'vigilance', 'indestructible', 'infect', 'shadow', 'fear', 'intimidate', 'skulk', 'plainswalk', 'islandwalk', 'swampwalk', 'mountainwalk', 'forestwalk'];
const kwText = (c) => {
  const ch = chars(c);
  return [...COMBAT_KW.filter((k) => ch.kw.has(k)), ...ch.prot.map((q) => `protection from ${q}`)].map(kwName).join(', ');
};
const ptText = (c) => {
  const pt = ptN(c);
  return pt ? `${pt.p}/${pt.t}` : '';
};

// A quién se puede atacar: rivales y sus planeswalkers y batallas
function attackOptions() {
  const v = V();
  const out = [];
  for (const p of v.players) {
    if (p.out || p.id === v.me) continue;
    out.push({ ref: { p: p.id }, label: p.name, sub: `${p.life} vidas` });
    for (const iid of v.zones[p.id].battlefield) {
      const c = v.cards[iid];
      const d = c && def(c.def);
      if (d && !c.down && /\b(Planeswalker|Battle)\b/.test(typeNow(d, c))) out.push({ ref: { c: iid }, label: nameOf(d, c.face), sub: `de ${p.name}${c.ctr?.loyalty != null ? ` · lealtad ${c.ctr.loyalty}` : ''}` });
    }
  }
  return out;
}
SHEETS.attackTo = {
  title: () => 'Atacar a…',
  html: () => `<p class="hint">En Magic se ataca a un jugador o a sus planeswalkers. Sus criaturas pueden bloquear.</p><div class="tgs">${attackOptions().map((o) => `<button class="tgc" data-a="attTo" data-r="${esc(refKey(o.ref))}">${esc(o.label)}<small>${esc(o.sub)}</small></button>`).join('')}</div>`,
};
A.attTo = (ds) => doClose({ type: 'attack', iid: topSheet().iid, to: keyRef(ds.r), force: !!topSheet().force });

// Atacantes que van contra un jugador (o contra sus planeswalkers)
function attackersOn(pid) {
  const v = V();
  return Object.values(v.cards).filter((c) => c.att && c.z === 'battlefield' && (c.attTo?.p === pid || (c.attTo?.c && v.cards[c.attTo.c]?.ctrl === pid)));
}
const attackLabel = (c) => {
  const v = V();
  if (c.attTo?.p) return c.attTo.p === v.me ? 'a ti' : `a ${pl(c.attTo.p)?.name || ''}`;
  const t = v.cards[c.attTo?.c];
  return t ? `a ${nameOf(def(t.def), t.face)}` : '';
};
SHEETS.blockOf = {
  title: () => '¿A qué criatura bloqueas?',
  html: () => `<div class="tgs">${attackersOn(V().me).map((c) => `<button class="tgc" data-a="blockOf" data-i="${esc(c.iid)}">${esc(nameOf(def(c.def), c.face))} ${esc(ptText(c))}<small>ataca ${esc(attackLabel(c))}</small></button>`).join('')}</div>`,
};
A.blockOf = (ds) => blockOne(topSheet().iid, ds.i);

// Hoja de bloqueos: se abre sola al defensor. Para cada atacante, eliges con qué criaturas lo bloqueas
const blocksPendingFor = (v, pid) => v.combat && PHASES[v.turn.phase]?.k === 'block' && v.combat.asked.includes(pid) && !v.combat.done.includes(pid);
A.openBlocks = () => openSheet('blocks', { assign: fxOn() ? { ...blkPlan(V()).assign } : {} });
// Vista previa de un bloqueo: lo que recibe cada criatura y si muere (dañar primero, toque mortal, arrollar...)
function blockPreview(att, blockers) {
  const v = V();
  return combatPreview(v, att, blockers, def, statics());
}
function blockPreviewHtml(att, blockers) {
  const v = V();
  const r = blockPreview(att, blockers);
  const nm = (iid) => nameOf(def(v.cards[iid].def), v.cards[iid].face);
  const line = (u) => `<li class="${u.dies ? 'dies' : 'lives'}"><b>${esc(nm(u.iid))}</b> <small>${esc(u.pt)}</small> recibe ${u.taken} de daño → ${u.dies ? '<strong>muere</strong>' : `sobrevive${u.taken ? ` (le queda${u.left === 1 ? '' : 'n'} ${u.left} de resistencia)` : ''}`}</li>`;
  const extra = [r.fog ? 'se previene todo el daño de combate (niebla)' : '', r.att.toPlayer ? `${r.att.toPlayer} de daño pasa${r.att.toPlayer === 1 ? '' : 'n'} al jugador (arrollar)` : '', r.life ? `se ganan ${r.life} vidas (vínculo vital)` : ''].filter(Boolean);
  return `<div class="blk-prev"><p>Si bloqueas así:</p><ul>${[r.att, ...r.blk].map(line).join('')}${extra.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
}

SHEETS.blocks = {
  title: () => 'Te atacan: ¿bloqueas?',
  wide: true,
  html(sh) {
    const v = V();
    sh.assign ||= {};
    const atts = attackersOn(v.me);
    const mine = v.zones[v.me].battlefield.map((i) => v.cards[i]).filter((c) => c && !c.tapped && !c.down && creatureNow(def(c.def), c));
    let dmg = 0;
    const rows = atts
      .map((a) => {
        const d = def(a.def);
        const blockedBy = mine.filter((b) => sh.assign[b.iid] === a.iid);
        if (!blockedBy.length && a.attTo?.p === v.me) dmg += parseInt(ptN(a)?.p, 10) || 0;
        else if (blockedBy.length && a.attTo?.p === v.me) dmg += blockPreview(a, blockedBy).att.toPlayer; // arrollar
        const kws = kwText(a);
        const chips = mine
          .map((b) => {
            const other = sh.assign[b.iid] && sh.assign[b.iid] !== a.iid;
            const on = sh.assign[b.iid] === a.iid;
            const bd = def(b.def);
            const why = blockIssue(v, a, b, def, statics());
            // Motivo corto: «está girada», «no puede bloquear» o «no puede: vuela»
            const short = !why ? '' : /^(no |está|solo |las )/.test(why) ? why.split(':')[0] : `no puede: ${why.split(':')[0]}`;
            return `<button class="tgc ${on ? 'on' : ''} ${on && why ? 'bad' : ''} ${other || why ? 'dim' : ''}" data-a="blkPick" data-b="${esc(b.iid)}" data-at="${esc(a.iid)}">${esc(nameOf(bd, b.face))} ${esc(ptText(b))}<small>${on ? (why ? esc(short) : 'bloquea') : other ? 'ya bloquea a otra' : why ? esc(short) : 'tocar para bloquear'}</small></button>`;
          })
          .join('');
        const menace = blockedBy.length === 1 && chars(a).kw.has('menace') ? '<p class="hint warn-t">Tiene amenaza: hacen falta dos o más criaturas para bloquearla.</p>' : '';
        return `<li><div class="att-h"><b>${esc(nameOf(d, a.face))}</b> ${esc(ptText(a))} <span>ataca ${esc(attackLabel(a))}</span>${kws ? `<small>${esc(kws)}</small>` : ''}</div><div class="tgs">${chips || '<p class="hint">No tienes criaturas sin girar.</p>'}</div>${menace}${blockedBy.length ? blockPreviewHtml(a, blockedBy) : ''}</li>`;
      })
      .join('');
    const life = me()?.life ?? 0;
    return `<ul class="fxl">${rows}</ul>
      <p class="check ${dmg ? 'bad' : ''}">${dmg ? `Así recibes <b>${dmg}</b> de daño (te quedarías en ${life - dmg} vidas).` : 'Así no recibes daño de combate.'}</p>
      <div class="actions"><button class="btn primary block" data-a="blkGo">Confirmar bloqueos</button>
      <button class="btn block" data-a="blkNone">No bloquear: recibir el daño</button></div>`;
  },
};
A.blkPick = (ds) => {
  const sh = topSheet();
  sh.assign[ds.b] = sh.assign[ds.b] === ds.at ? undefined : ds.at;
  // Si no puede bloquear a esa, se dice ya (al confirmar se puede hacer igualmente)
  const v = V();
  const why = sh.assign[ds.b] && blockIssue(v, v.cards[ds.at], v.cards[ds.b], def, statics());
  if (why && strict()) toast(`${nameOf(def(v.cards[ds.b].def), v.cards[ds.b].face)} no puede: ${why}`, 'warn');
  renderSheet();
};
A.blkGo = () => submitBlocks(Object.fromEntries(Object.entries(topSheet().assign || {}).filter(([, a]) => a)));
async function submitBlocks(assign) {
  // Las mismas comprobaciones que hace el anfitrión: volar, alcance, amenaza, protección...
  const v = V();
  const nm = (c) => nameOf(def(c.def), c.face);
  const bad = [];
  const count = {};
  for (const [bi, ai] of Object.entries(assign)) {
    const b = v.cards[bi];
    const at = v.cards[ai];
    if (!b || !at) continue;
    count[ai] = (count[ai] || 0) + 1;
    const why = blockIssue(v, at, b, def, statics());
    if (why) bad.push(`${nm(b)} no puede bloquear a ${nm(at)}: ${why}`);
  }
  for (const [ai, n] of Object.entries(count)) if (n === 1 && chars(v.cards[ai]).kw.has('menace')) bad.push(`${nm(v.cards[ai])} tiene amenaza: hacen falta dos o más criaturas`);
  let force = false;
  if (bad.length) {
    const r = await overrule('Esos bloqueos no son legales', bad.join('. '));
    if (!r.go) return;
    force = r.force;
  }
  doClose({ type: 'blocks', assign, force });
}
A.blkNone = () => doClose({ type: 'blocks', assign: {} });
A.forceNext = async () => {
  if (await confirmDlg('¿Seguir sin esperar los bloqueos?', 'Úsalo si el otro jugador no responde. Sus criaturas no bloquearán.')) act({ type: 'next', force: true });
};

// ---------- elecciones de las reglas: regla de leyendas y descartarse en la limpieza ----------
A.openChoice = () => {
  const ch = (V()?.pendingChoice || []).find((x) => x.pid === V().me);
  if (ch) openSheet('choice', { id: ch.id, sel: [] });
};
A.forceChoice = async () => {
  if (await confirmDlg('¿Seguir sin esperar?', 'Úsalo si el otro jugador no responde: se queda la última leyenda que entró, se descarta de las últimas cartas que robó o se contrarresta lo que estaba pendiente.')) act({ type: 'settle' });
};
SHEETS.choice = {
  title(sh) {
    const ch = (V()?.pendingChoice || []).find((x) => x.id === sh.id);
    if (!ch) return 'Elección';
    return ch.kind === 'discard' ? `Descártate ${ch.n === 1 ? 'una carta' : `${ch.n} cartas`}` : ch.kind === 'counter' ? '¿Contrarrestar?' : 'Regla de leyendas';
  },
  wide: true,
  html(sh) {
    const v = V();
    const ch = (v.pendingChoice || []).find((x) => x.id === sh.id);
    if (!ch) return '<p class="empty">Ya está hecho.</p>';
    if (ch.kind === 'counter')
      return `<p>Se va a resolver <b>${esc(ch.src)}</b>. ¿Contrarrestas <b>${esc(ch.name)}</b>?</p>
        <p class="hint">Si dices que no, ${esc(ch.src)} se resuelve sin contrarrestar (y hace lo demás que diga).</p>
        <div class="actions grid2">${B('No, dejarlo', 'chooseCounter', { y: 0 })}${B('Sí, contrarrestar', 'chooseCounter', { y: 1 }, 'primary')}</div>`;
    if (ch.kind === 'legend')
      return `<p class="hint">Controlas varios permanentes legendarios llamados <b>${esc(ch.name)}</b>. Elige con cuál te quedas: los demás van al cementerio.</p>
        <div class="grid">${ch.iids.map((i) => (v.cards[i] ? `<button class="gcard" data-a="chooseKeep" data-i="${esc(i)}">${cardFace(v.cards[i])}<span>Quedármela</span></button>` : '')).join('')}</div>`;
    const hand = v.zones[v.me].hand || [];
    return `<p class="hint">Al final del turno tu mano no puede tener más de ${ch.max} cartas. Elige ${ch.n === 1 ? 'la que descartas' : `las ${ch.n} que descartas`}.</p>
      <div class="grid">${hand.map((i) => `<button class="gcard ${sh.sel.includes(i) ? 'sel' : ''}" data-a="chooseSel" data-i="${esc(i)}">${cardFace(v.cards[i])}</button>`).join('')}</div>
      <button class="btn primary block" data-a="chooseDiscard" ${sh.sel.length !== ch.n ? 'disabled' : ''}>Descartar (${sh.sel.length}/${ch.n})</button>`;
  },
};
A.chooseKeep = (ds) => doClose({ type: 'choose', id: topSheet().id, keep: ds.i });
A.chooseCounter = (ds) => doClose({ type: 'choose', id: topSheet().id, yes: ds.y === '1' });
A.chooseSel = (ds) => {
  const sh = topSheet();
  const ch = (V()?.pendingChoice || []).find((x) => x.id === sh.id);
  if (sh.sel.includes(ds.i)) sh.sel = sh.sel.filter((x) => x !== ds.i);
  else if (ch && sh.sel.length < ch.n) sh.sel.push(ds.i);
  renderSheet();
};
A.chooseDiscard = () => doClose({ type: 'choose', id: topSheet().id, iids: topSheet().sel });

// ---------- fichas: en js/ui/rapido.js (panel «Crear fichas») ----------

// ---------- pila ----------
A.stackItem = (ds) => openSheet('stackItem', { sid: ds.sid });
SHEETS.stackItem = {
  title: () => 'En la pila',
  wide: true,
  html(sh) {
    const v = V();
    const it = v.stack.find((s) => s.sid === sh.sid);
    if (!it) return '<p class="empty">Ya se ha resuelto.</p>';
    const c = it.iid ? v.cards[it.iid] : null;
    const d = c && def(c.def);
    const f = d && face(d, c.face);
    return `<div class="card-detail ingame">
      ${f ? `<div class="imgs">${imgOf(d, c.face, 'normal') ? `<img class="card-img" src="${esc(imgOf(d, c.face, 'normal'))}" alt="">` : ''}</div>` : ''}
      <div class="txt">
        <p class="where">${it.kind === 'spell' ? 'Hechizo' : it.kind === 'trigger' ? 'Habilidad disparada' : 'Habilidad'} de ${esc(pl(it.ctrl)?.name || '')}</p>
        ${f ? cardTextHtml(d, c.face || 0, c.iid) : `<p class="tl"><b>${esc(it.srcName)}</b></p><p class="ot">${symText(it.text)}</p>`}
      </div>
      <div class="actions grid2">
        ${d?.tokens?.length ? B(`Crear sus fichas (${d.tokens.length})`, 'stackTokens', { i: it.iid }) : ''}
        ${it.kind === 'spell' ? B('Contrarrestar (al cementerio)', 'stackRm', { to: 'graveyard' }, 'warn') + B('Exiliar', 'stackRm', { to: 'exile' }) + B('Devolver a la mano', 'stackRm', { to: 'hand' }) + B('Copiar', 'stackCopy') : B('Contrarrestar la habilidad', 'stackRm', { to: 'graveyard' }, 'warn')}
      </div></div>`;
  },
};
A.stackRm = (ds) => doClose({ type: 'stackRemove', sid: topSheet().sid, to: ds.to });
A.stackCopy = () => {
  const it = V().stack.find((s) => s.sid === topSheet().sid);
  if (it?.iid) doClose({ type: 'copy', iid: it.iid });
};

// ---------- jugadores: vidas, veneno, daño de comandante ----------
A.pStats = (ds) => openSheet('pstats', { pid: ds.id });
SHEETS.pstats = {
  title: (sh) => (sh.pid === V()?.me ? 'Tus contadores' : `Contadores de ${pl(sh.pid)?.name || ''}`),
  html(sh) {
    const v = V();
    const p = pl(sh.pid);
    if (!p) return '';
    const row = (label, k, val, steps = [-1, 1]) => `<li><span>${label}</span>${steps
      .filter((s) => s < 0)
      .map((s) => `<button class="qty" data-a="pAdj" data-k="${k}" data-d="${s}">${s}</button>`)
      .join('')}<b>${val}</b>${steps
      .filter((s) => s > 0)
      .map((s) => `<button class="qty" data-a="pAdj" data-k="${k}" data-d="${s}">+${s}</button>`)
      .join('')}</li>`;
    const cmds = Object.values(v.cards).filter((c) => c.cmd && c.owner !== p.id && c.def);
    const back = p.out && p.lost && R().isHost ? `<div class="check bad">${esc(p.id === v.me ? 'Has' : `${p.name} ha`)} perdido: ${esc(p.lost)}.<div class="actions"><button class="btn block" data-a="revive">Ha sido un error: devolver a la partida</button></div></div>` : p.out && p.lost ? `<p class="check bad">Ha perdido: ${esc(p.lost)}.</p>` : '';
    // ¿Quién le quita o le da las vidas? (para las estadísticas: quién atacó más a quién). Se queda elegido
    // mientras la hoja está abierta; «Sin indicar» no cuenta para nadie.
    const who = (id, label) => `<button class="chip ${(sh.src || '') === id ? 'on' : ''}" data-a="lifeSrc" data-id="${esc(id)}" aria-pressed="${(sh.src || '') === id}">${label}</button>`;
    const srcRow = v.players.length > 1 ? `<div class="life-src" role="group" aria-label="Quién lo hace"><span>¿Quién lo hace?</span>${who('', 'Sin indicar')}${v.players
      .filter((o) => o.id !== p.id)
      .map((o) => who(o.id, esc(o.id === v.me ? `${o.name} (tú)` : o.name)))
      .join('')}${who(p.id, p.id === v.me ? 'Yo mismo' : 'Él mismo')}</div>` : '';
    return `${back}<div class="life-big ${p.life <= 0 ? 'dead' : ''}">${p.life}<small>vidas</small></div>
      ${srcRow}
      <ul class="ctr-list">
        ${row('Vidas', 'life', p.life, [-5, -1, 1, 5])}
        ${row('Veneno', 'poison', p.poison)}
        ${row('Energía', 'energy', p.energy)}
        ${row('Experiencia', 'exp', p.exp)}
      </ul>
      ${cmds.length ? `<h4 class="grp">Daño de comandante recibido</h4><ul class="ctr-list">${cmds.map((c) => `<li><span>${esc(nameOf(def(c.def), 0))} <small>(${esc(pl(c.owner)?.name || '')})</small></span><button class="qty" data-a="cmdAdj" data-src="${esc(c.iid)}" data-d="-1">-1</button><b class="${(p.cmdDmg?.[c.iid] || 0) >= 21 ? 'dead' : ''}">${p.cmdDmg?.[c.iid] || 0}</b><button class="qty" data-a="cmdAdj" data-src="${esc(c.iid)}" data-d="1">+1</button></li>`).join('')}</ul><p class="hint">Al sumar daño de comandante también se restan las vidas.</p>` : ''}`;
  },
};
A.pAdj = (ds) => {
  const pid = topSheet().pid;
  const d = parseInt(ds.d, 10);
  if (ds.k === 'life') act({ type: 'life', to: pid, d, ...(topSheet().src ? { src: topSheet().src } : {}) });
  else act({ type: 'stat', to: pid, k: ds.k, d });
};
A.lifeSrc = (ds) => {
  const sh = topSheet();
  if (sh?.type !== 'pstats') return;
  sh.src = ds.id || null;
  renderSheet();
};
A.cmdAdj = (ds) => act({ type: 'cmdDmg', to: topSheet().pid, src: ds.src, d: parseInt(ds.d, 10) });
A.revive = async () => {
  const pid = topSheet().pid;
  if (await confirmDlg('¿Devolverlo a la partida?', 'Vuelve con al menos 1 vida (y menos de 10 de veneno y de 21 de comandante). Después corregid a mano lo que estuviera mal.')) doClose({ type: 'revive', pid });
};

// ---------- zonas ----------
A.zone = (ds) => openSheet('zone', { pid: ds.id, z: ds.z });
// Pestañas para pasar del cementerio al exilio y a la zona de mando sin cerrar la hoja (en el móvil girado el exilio
// no tiene pila propia: se llega desde el cementerio)
function zoneTabs(sh) {
  const v = V();
  const zs = ['graveyard', 'exile', ...(v.zones[sh.pid]?.command?.length || v.settings.commander ? ['command'] : [])];
  if (!zs.includes(sh.z)) return '';
  return `<div class="ztabs" role="tablist">${zs
    .map((z) => {
      const n = (v.zones[sh.pid]?.[z] || []).length;
      return `<button class="chip ${z === sh.z ? 'on' : ''}" role="tab" aria-selected="${z === sh.z}" data-a="zoneTab" data-z="${z}">${ico(ZICON[z])} ${ZLABEL[z]} <b>${n}</b></button>`;
    })
    .join('')}</div>`;
}
A.zoneTab = (ds) => {
  const sh = topSheet();
  if (!sh || sh.type !== 'zone') return;
  sh.z = ds.z;
  renderSheet();
};
SHEETS.zone = {
  title: (sh) => `${ZONE_NAMES[sh.z][0].toUpperCase() + ZONE_NAMES[sh.z].slice(1)}${sh.pid !== V()?.me ? ` de ${pl(sh.pid)?.name || ''}` : ''}`,
  html(sh) {
    const v = V();
    const ids = [...(v.zones[sh.pid]?.[sh.z] || [])].reverse();
    if (!ids.length) return `${zoneTabs(sh)}<p class="empty">Vacío.</p>`;
    return `${zoneTabs(sh)}<div class="grid">${ids
      .map((i) => {
        const c = v.cards[i];
        if (!c) return '';
        const extra = sh.z === 'command' && c.cmd ? `<span>${esc(taxLabel(c).trim() || 'Sin impuesto')}</span>` : '';
        return `<button class="gcard" data-a="cardMenu" data-i="${esc(i)}">${cardFace(c)}${extra}</button>`;
      })
      .join('')}</div>`;
  },
};

A.libMenu = () => openSheet('lib');
SHEETS.lib = {
  title: () => 'Tu biblioteca',
  html: () => `<p class="hint">${V().zones[V().me].lib} cartas</p><div class="actions grid2">
    ${B('Robar 1', 'libDo', { t: 'draw', n: 1 }, 'primary')}${B('Robar varias…', 'libAsk', { t: 'draw' })}
    ${B('Mirar las primeras…', 'libAsk', { t: 'look' })}${B('Buscar una carta', 'libDo', { t: 'search' })}
    ${B('Barajar', 'libDo', { t: 'shuffle' })}${B('Moler…', 'libAsk', { t: 'mill' })}
    ${B('Revelar la primera', 'libDo', { t: 'revealTop' })}</div>`,
};
A.libDo = (ds) => {
  if (ds.t === 'revealTop') return doClose({ type: 'reveal', what: 'top' });
  doClose({ type: ds.t, n: parseInt(ds.n, 10) || 1 });
};
A.libAsk = async (ds) => {
  const titles = { draw: '¿Cuántas cartas robas?', look: '¿Cuántas cartas miras?', mill: '¿Cuántas cartas mueles?' };
  const r = await ask({ title: titles[ds.t], fields: [{ k: 'n', label: 'Cantidad', type: 'number', value: ds.t === 'look' ? 3 : 2 }] });
  if (r) doClose({ type: ds.t, n: parseInt(r.n, 10) || 1 });
};

// Mirar las primeras cartas (adivinar, vigilar...) y recolocarlas
SHEETS.look = {
  title: (sh) => (sh.msg?.why ? `${sh.msg.why}: coloca las cartas` : 'Coloca las cartas'),
  wide: true,
  html(sh) {
    const ids = sh.msg.iids;
    sh.plan ||= {};
    sh.order ||= [...ids];
    const opts = [
      ['top', 'Arriba'],
      ['bottom', 'Fondo'],
      ['grave', 'Cementerio'],
      ['hand', 'Mano'],
    ];
    return `<p class="hint">La primera de la lista queda encima. Usa las flechas para ordenar.</p><ol class="look">${sh.order
      .map((i, k) => {
        const c = sh.msg.cards[i];
        const d = c && def(c.def);
        const where = sh.plan[i] || 'top';
        return `<li><img src="${esc(imgOf(d, c?.face || 0, 'small') || '')}" alt="${esc(d ? nameOf(d, c?.face || 0) : '')}" data-a="lookZoom" data-i="${esc(i)}">
        <div><b>${esc(d ? nameOf(d, c?.face || 0) : '')}</b><div class="seg">${opts.map(([k, l]) => `<button class="${where === k ? 'on' : ''}" data-a="lookSet" data-i="${esc(i)}" data-w="${k}">${l}</button>`).join('')}</div>
        <div class="seg"><button data-a="lookMove" data-k="${k}" data-d="-1" ${k === 0 ? 'disabled' : ''}>Subir</button><button data-a="lookMove" data-k="${k}" data-d="1" ${k === sh.order.length - 1 ? 'disabled' : ''}>Bajar</button></div></div></li>`;
      })
      .join('')}</ol><button class="btn primary block" data-a="lookDone">Confirmar</button>`;
  },
};
A.lookSet = (ds) => {
  topSheet().plan[ds.i] = ds.w;
  renderSheet();
};
A.lookMove = (ds) => {
  const sh = topSheet();
  const k = parseInt(ds.k, 10);
  const j = k + parseInt(ds.d, 10);
  [sh.order[k], sh.order[j]] = [sh.order[j], sh.order[k]];
  renderSheet();
};
A.lookZoom = (ds) => {
  const sh = topSheet();
  const c = sh.msg.cards[ds.i];
  openSheet('zoom', { def: c.def, face: c.face });
};
A.lookDone = () => {
  const sh = topSheet();
  const pick = (w) => sh.order.filter((i) => (sh.plan[i] || 'top') === w);
  doClose({ type: 'arrange', top: pick('top'), bottom: pick('bottom'), grave: pick('grave'), hand: pick('hand') });
};

SHEETS.zoom = {
  title: (sh) => (def(sh.def) ? nameOf(def(sh.def)) : ''),
  html: (sh) => {
    const d = def(sh.def);
    const f = face(d, sh.face || 0);
    return `<div class="card-detail"><div class="imgs"><img class="card-img" src="${esc(imgOf(d, sh.face || 0, 'normal') || '')}" alt=""></div><div class="txt"><p class="ty">${esc(f?.type_line || '')}</p><p class="ot">${symText(f?.oracle_text || '')}</p></div></div>`;
  },
};

// Buscar en la biblioteca
SHEETS.searchLib = {
  title: () => 'Buscar en tu biblioteca',
  wide: true,
  form: true,
  html(sh) {
    const ids = sh.msg.iids.filter((i) => !(sh.taken || []).includes(i));
    const q = (sh.q || '').toLowerCase();
    const list = ids
      .map((i) => ({ i, c: sh.msg.cards[i], d: def(sh.msg.cards[i]?.def) }))
      .filter((x) => x.d && (!q || [x.d.name, x.d.printed, x.d.type_line, x.d.ptype].some((t) => (t || '').toLowerCase().includes(q))))
      .sort((a, b) => nameOf(a.d).localeCompare(nameOf(b.d), 'es'));
    return `<input class="filter" placeholder="Filtrar por nombre o tipo (tierra, criatura…)" value="${esc(sh.q || '')}" data-in="libFilter">
      <div class="grid" id="libGrid">${list.map((x) => `<button class="gcard" data-a="libPick" data-i="${esc(x.i)}"><img src="${esc(imgOf(x.d, 0, 'small') || '')}" alt="${esc(nameOf(x.d))}" loading="lazy"><span>${esc(nameOf(x.d))}</span></button>`).join('')}</div>
      <div class="row sticky-b"><button class="btn primary grow" data-a="libClose" data-shuffle="1">Barajar y cerrar</button><button class="btn" data-a="libClose">Cerrar</button></div>`;
  },
};
A.libFilter = (v) => {
  const sh = topSheet();
  sh.q = v;
  const el = document.getElementById('libGrid');
  const box = document.createElement('div');
  box.innerHTML = SHEETS.searchLib.html(sh);
  el.replaceWith(box.querySelector('#libGrid'));
};
A.libPick = (ds) => openSheet('libDest', { i: ds.i });
SHEETS.libDest = {
  title: () => '¿A dónde va?',
  html: () => `<div class="actions grid2">${B('A la mano', 'libTo', { to: 'hand' }, 'primary')}${B('Al campo', 'libTo', { to: 'battlefield' })}${B('Al cementerio', 'libTo', { to: 'graveyard' })}${B('Al exilio', 'libTo', { to: 'exile' })}${B('Arriba de la biblioteca', 'libTo', { to: 'library', pos: 'top' })}</div>`,
};
A.libTo = (ds) => {
  const dest = S.sheets.pop();
  const sh = topSheet();
  act({ type: 'move', iid: dest.i, to: ds.to, pos: ds.pos });
  sh.taken = [...(sh.taken || []), dest.i];
  renderSheet();
};
A.libClose = (ds) => {
  if (ds.shuffle) act({ type: 'shuffle' });
  closeSheet(true);
};

// Elegir cartas para el fondo tras el mulligan
SHEETS.bottom = {
  title: (sh) => `Elige ${sh.need} carta${sh.need > 1 ? 's' : ''} para el fondo`,
  html(sh) {
    const v = V();
    return `<div class="grid">${v.zones[v.me].hand
      .map((i) => `<button class="gcard ${sh.sel.includes(i) ? 'sel' : ''}" data-a="bottomSel" data-i="${esc(i)}">${cardFace(v.cards[i])}</button>`)
      .join('')}</div><button class="btn primary block" data-a="bottomDone" ${sh.sel.length !== sh.need ? 'disabled' : ''}>Quedarme (${sh.sel.length}/${sh.need})</button>`;
  },
};
A.bottomSel = (ds) => {
  const sh = topSheet();
  if (sh.sel.includes(ds.i)) sh.sel = sh.sel.filter((x) => x !== ds.i);
  else if (sh.sel.length < sh.need) sh.sel.push(ds.i);
  renderSheet();
};
A.bottomDone = () => doClose({ type: 'keep', bottom: topSheet().sel });

// Cartas reveladas por otro jugador
SHEETS.reveal = {
  title: () => `${pl(V()?.reveal?.by)?.name || ''} revela`,
  wide: true,
  html() {
    const r = V()?.reveal;
    if (!r) return '';
    return `<div class="grid">${r.list.map((x) => `<div class="gcard"><img src="${esc(imgOf(def(x.def), x.face || 0, 'normal') || '')}" alt="${esc(nameOf(def(x.def), x.face || 0))}"><span>${esc(nameOf(def(x.def), x.face || 0))}</span></div>`).join('')}</div>`;
  },
};

// ---------- fases ----------
A.phaseSheet = () => openSheet('phases');
SHEETS.phases = {
  title: () => `Turno ${V().turn.n} · ${pl(V().turn.active)?.name || ''}`,
  html() {
    const v = V();
    const mine = v.turn.active === v.me;
    return `<ol class="phases">${PHASES.map((p, i) => {
      const cls = i === v.turn.phase ? 'cur' : i < v.turn.phase ? 'past' : '';
      return `<li class="${cls}">${mine && i > v.turn.phase && !v.stack.length ? `<button data-a="jumpPhase" data-to="${i}">${esc(p.n)}<small>Ir aquí</small></button>` : `<span>${esc(p.n)}</span>`}</li>`;
    }).join('')}</ol>
    ${mine ? `<button class="btn block" data-a="endTurnS">Pasar el turno</button>` : '<p class="hint">Solo el jugador activo avanza las fases.</p>'}
    <p class="hint">Al pasar a «Robar» se roba automáticamente. Al empezar tu turno se enderezan tus permanentes.</p>`;
  },
};
A.jumpPhase = (ds) => doClose({ type: 'phase', to: parseInt(ds.to, 10) });
A.endTurnS = () => doClose({ type: 'endTurn' });

// ---------- menú y registro ----------
A.gMenu = () => openSheet('gmenu');
SHEETS.gmenu = {
  title: () => 'Menú de la partida',
  html() {
    const r = R();
    // Los dos botones rápidos (solo su símbolo), como en el menú ☰ del móvil girado y del PC
    return `<div class="drow qrow">${iconBtn('tokenPlus', 'Crear ficha', 'data-a="qToken"')}${iconBtn('circlePlus', 'Añadir contadores', 'data-a="qCtr"')}</div>
    <div class="actions grid2">
      ${B('Historial', 'logSheet')}${B('Estadísticas', 'statsOpen')}
      ${B(r.offline ? 'Mensaje' : 'Chat', 'chat')}
      ${B('Moneda', 'roll', { s: 2 })}${B('Dado de 6', 'roll', { s: 6 })}
      ${B('Dado de 20', 'roll', { s: 20 })}${B('Enderezar lo mío', 'untapAll')}
      ${B('Crear ficha', 'gTokensFree')}${B('Efecto a la pila', 'gAbilFree')}
      ${V()?.undo ? B('Deshacer mi última acción', 'gUndo') : ''}${B('Revelar mi mano', 'revealHand')}${r.isHost ? B('Revancha', 'rematch') : ''}
      ${B(`${icon('gear')} Ajustes`, 'gSettings')}${B('Efecto global', 'gGlobal')}
      ${fsOk() ? B(fsEl() ? 'Salir de pantalla completa' : touchDevice() ? 'Pantalla completa en horizontal' : 'Pantalla completa', 'fullscreen') : ''}
    </div>
    ${!fsOk() && touchDevice() && !standalone() ? '<p class="hint">Para jugar sin barras en iPhone: en Safari pulsa Compartir › «Añadir a pantalla de inicio», abre Mesa Proxy desde ese icono y gira el móvil.</p>' : ''}
    ${!r.offline ? `<p class="hint">Sala ${esc(r.code)}${r.isHost ? ' · eres el anfitrión: no cierres la app' : ''}</p>` : ''}
    ${vozMenuHtml()}
    <div class="actions grid2">${B('Rendirse', 'concede', {}, 'danger')}${B('Salir', 'gLeave')}</div>
    ${(() => {
      // Créditos de los tapetes que hay en la mesa
      const ids = [...new Set((V()?.players || []).map((p) => p.mat).filter(Boolean))];
      const list = ids.map((id) => BACKGROUNDS.find((b) => b.id === id)).filter(Boolean).map((b) => `${esc(b.name)}, de ${b.link ? `<a href="${esc(b.link)}" target="_blank" rel="noopener">${esc(b.author)}</a>` : esc(bgAuthor(b))}`);
      return `<p class="hint bg-credit">${list.length ? `Tapetes: ${list.join(' · ')}` : 'Tapetes de la mesa'} · <a href="#" data-a="help" data-open="credits" data-close="1">Créditos</a></p>`;
    })()}
    <div class="actions">${B(`${icon('help')} Ayuda`, 'help', { close: 1, open: 'turn' })}</div>`;
  },
};
A.gAbilFree = () => {
  closeSheet(true);
  openSheet('abil', { iid: null });
};
A.roll = (ds) => doClose({ type: 'roll', sides: parseInt(ds.s, 10) });
A.untapAll = () => doClose({ type: 'untapAll' });
A.revealHand = () => {
  closeSheet(true);
  openSheet('revealOpts', {});
};
A.concede = async () => {
  closeDrawer();
  if (await confirmDlg('¿Rendirte?', 'Pierdes la partida. Los demás jugadores seguirán jugando.', 'Rendirse', true)) doClose({ type: 'concede' });
};
// Chat: en una sala, el chat de texto (js/ui/charla.js); en solitario, una nota en el historial, como siempre
A.chat = async () => {
  if (!R()?.offline) {
    closeSheet(true);
    return abrirChat();
  }
  const r = await ask({ title: 'Mensaje para la mesa', fields: [{ k: 't', label: 'Mensaje', placeholder: '¿Respondes?' }] });
  if (r?.t) act({ type: 'chat', text: r.t });
};
A.logSheet = () => openSheet('log');
SHEETS.log = {
  title: () => 'Historial',
  html: () =>
    `<ol class="log">${[...(V()?.log || [])]
      .reverse()
      .map((e) => `<li class="k-${esc(e.k)} ${e.ow ? 'k-ow' : ''}"><time>${new Date(e.t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</time><span class="li-ic li-${logIcon(e)}" aria-hidden="true">${ico(logIcon(e))}</span>${e.ow ? '<b class="ow-i" aria-label="Aviso">⚠</b> ' : ''}${esc(e.m)}</li>`)
      .join('')}</ol>`,
};

// ---------- combate visual (estilo MTG Arena) ----------
// Al declarar atacantes se iluminan tus criaturas que pueden atacar; al tocarlas atacan, se elevan y una
// flecha naranja señala a quién. Al bloquear se iluminan las tuyas: tocas una y luego al atacante, y una
// flecha azul los une; «Confirmar bloqueos» los envía. Todo pasa en este móvil (cada jugador lo activa o
// lo quita en la sala de espera o en el menú); el anfitrión recibe las mismas acciones que sin él.
const fxOn = () => store.settings().fx !== false;
const defenderOf = (c) => c.attTo?.p || V().cards[c.attTo?.c]?.ctrl;

// Bloqueos marcados en la mesa y aún sin confirmar (se olvidan al cambiar de turno)
function blkPlan(v) {
  const key = `${v.gid}:${v.turn.n}`;
  if (S.blkPlan?.key !== key) S.blkPlan = { key, assign: {}, sel: null };
  for (const [b, at] of Object.entries(S.blkPlan.assign)) if (!v.cards[b] || v.cards[b].z !== 'battlefield' || !v.cards[at]?.att) delete S.blkPlan.assign[b];
  return S.blkPlan;
}

// Qué hace el toque en una carta de la mesa y cómo se ve. null: lo de siempre (su menú)
function fxCard(c) {
  if (!fxOn() || c.z !== 'battlefield') return null;
  const v = V();
  const d = c.def && def(c.def);
  const cre = !!d && !c.down && creatureNow(d, c);
  const mine = c.ctrl === v.me;
  if (blocksPendingFor(v, v.me)) {
    const P = blkPlan(v);
    if (mine && cre && !c.tapped) return { a: 'fxBlk', cls: P.assign[c.iid] ? 'lev blkp' : P.sel === c.iid ? 'lev sel' : 'can-blk' };
    if (c.att && defenderOf(c) === v.me) return { a: 'fxBlkAt', cls: `lev ${P.sel ? 'tgt' : ''}` };
  }
  if (mine && cre && v.turn.active === v.me && PHASES[v.turn.phase].k === 'attack') {
    if (c.att) return { a: 'fxAtt', cls: 'lev' };
    // Sin brillo también se puede tocar: sale el aviso de siempre y se puede atacar igualmente
    return { a: 'fxAtt', cls: !attackIssues(v, v.me, c, def, 'attack', statics()).length ? 'can-att' : '' };
  }
  return c.att || c.blk ? { cls: 'lev' } : null;
}

// Encima de tu campo: las criaturas que te atacan (en el móvil no se ve a la vez el campo del rival)
function incomingHtml() {
  const v = V();
  if (!fxOn()) return '';
  // En el PC con un solo rival, sus atacantes ya se ven en su campo, enfrente
  const opp = S.layout === 'split' && v.players.length === 2 ? v.players.find((p) => p.id !== v.me)?.id : null;
  const atts = attackersOn(v.me).filter((c) => c.ctrl !== opp);
  if (!atts.length) return '';
  // Bloqueos elegidos (aún sin confirmar): vista previa del daño de cada combate
  let prev = '';
  if (blocksPendingFor(v, v.me)) {
    const P = blkPlan(v);
    prev = atts
      .map((a) => {
        const bs = Object.entries(P.assign).filter(([, at]) => at === a.iid).map(([b]) => v.cards[b]).filter(Boolean);
        return bs.length ? blockPreviewHtml(a, bs) : '';
      })
      .join('');
  }
  return `<div class="incoming"><span class="inc-h">Te atacan</span><div class="brow">${atts.map((c) => cardBtn(c)).join('')}</div>${prev}</div>`;
}

A.fxAtt = (ds) => A.gAttack({ i: ds.i });
A.fxBlk = (ds) => {
  const v = V();
  const P = blkPlan(v);
  const iid = ds.i;
  if (P.assign[iid]) delete P.assign[iid];
  else if (P.sel === iid) P.sel = null;
  else {
    const atts = attackersOn(v.me);
    if (atts.length === 1) return fxAssign(iid, atts[0].iid);
    P.sel = iid;
    if (!S.fxHint) {
      S.fxHint = 1;
      toast('Ahora toca la criatura a la que bloquea');
    }
  }
  render();
};
A.fxBlkAt = (ds, el) => {
  const P = blkPlan(V());
  if (!P.sel) return A.cardMenu(ds, el);
  fxAssign(P.sel, ds.i);
};
function fxAssign(b, at) {
  const v = V();
  const P = blkPlan(v);
  P.assign[b] = at;
  P.sel = null;
  navigator.vibrate?.(15);
  // Si no puede bloquearla se dice ya; al confirmar se puede hacer igualmente
  const why = blockIssue(v, v.cards[at], v.cards[b], def, statics());
  if (why && strict()) toast(`${nameOf(def(v.cards[b].def), v.cards[b].face)} no puede: ${why}`, 'warn');
  render();
}
A.fxBlkGo = () => submitBlocks({ ...blkPlan(V()).assign });
A.fxMenu = () => {
  const on = !fxOn();
  store.saveSettings({ ...store.settings(), fx: on });
  closeSheet(true);
  toast(on ? 'Combate visual activado' : 'Combate visual quitado');
  render();
};

// Las flechas: atacante → jugador o planeswalker (naranja), bloqueador → atacante (azul; a trazos si
// aún no está confirmado). Solo se dibujan las que tienen los dos extremos a la vista.
setArrowSource(() => {
  const v = V();
  if (S.screen !== 'game' || !v || !fxOn()) return [];
  const game = document.querySelector('#app .game');
  if (!game) return [];
  const el = (iid) => (iid ? game.querySelector(`.board .cd[data-i="${CSS.escape(iid)}"]`) : null);
  // Un jugador: su retrato (disposición «Arena»), su pestaña o su ficha, o su vida en el tapete (vertical)
  const chip = (pid) => {
    if (!pid) return null;
    const q = CSS.escape(pid);
    return game.querySelector(`.omini[data-id="${q}"] .om-h .life`) || game.querySelector(`.por[data-id="${q}"] .pface`) || game.querySelector(`.pchip[data-id="${q}"]`) || game.querySelector(`.side[data-id="${q}"] .avatar .life`);
  };
  const out = [];
  for (const c of Object.values(v.cards)) {
    if (c.z !== 'battlefield') continue;
    if (c.att && c.attTo) {
      const to = c.attTo.c ? el(c.attTo.c) || chip(v.cards[c.attTo.c]?.ctrl) : chip(c.attTo.p);
      out.push({ kind: 'att', key: `${c.iid}>${c.attTo.c || c.attTo.p}`, from: el(c.iid), to });
    }
    if (c.blk && c.blkOf) out.push({ kind: 'blk', key: `${c.iid}>${c.blkOf}`, from: el(c.iid), to: el(c.blkOf) });
  }
  if (blocksPendingFor(v, v.me)) for (const [b, at] of Object.entries(blkPlan(v).assign)) out.push({ kind: 'plan', key: `${b}>${at}`, from: el(b), to: el(at) });
  return out;
});

// ---------- deshacer ----------
// Vuelve la partida a como estaba antes de tu última acción (si nadie ha jugado después). Lo hace el
// anfitrión, que guarda una copia antes de cada acción, y todos ven en el registro qué se deshizo.
A.gUndo = async () => {
  const what = V()?.undo;
  if (!what) return toast('No hay nada tuyo que deshacer');
  closeSheet(true);
  if (!(await confirmDlg('¿Deshacer?', `Se deshace: ${what.replace(/\.+$/, '')}. Todos lo verán en el registro.`, 'Deshacer'))) return;
  act({ type: 'undo' });
};
