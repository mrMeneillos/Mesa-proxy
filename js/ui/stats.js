// Estadísticas de la partida (al estilo de Playgroup): se abren solas al terminar y desde el menú en cualquier
// momento. Salen de v.stats, que apunta el motor del anfitrión (solo números, nunca cartas ocultas).
import { S, SHEETS, A, openSheet, closeSheet, renderSheet, topSheet, afterRender } from './core.js';
import { esc } from '../util.js';
import { summary, fmtTime } from '../stats.js';

// Colores de los jugadores: orden fijo por asiento (paleta categórica validada sobre el fondo oscuro de la app)
const COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const view = () => S.room?.view;
const colorOf = (v, pid) => COLORS[Math.max(0, v.players.findIndex((p) => p.id === pid)) % COLORS.length];
const nameOf = (v, pid) => v.players.find((p) => p.id === pid)?.name || '—';
const HOW = { vidas: 'sin vidas', veneno: 'por veneno', comandante: 'por daño de comandante', biblioteca: 'al robar sin cartas', abandona: 'se rindió', otro: 'eliminado' };

A.statsOpen = (ds = {}) => openSheet('stats', { pt: null, auto: !!ds.auto });
A.statsPoint = (ds) => {
  const sh = topSheet();
  const k = parseInt(ds.k, 10);
  sh.pt = sh.pt === k ? null : k;
  renderSheet();
};

// Se abren solas una vez al terminar cada partida
// (si el anfitrión devuelve a alguien a la partida, la que se abrió sola se cierra y vuelve a abrirse al acabar)
afterRender.push(() => {
  const v = view();
  if (S.screen !== 'game' || !v?.stats) return;
  if (!v.over) {
    if (S.statsSeen === v.gid) S.statsSeen = null;
    if (topSheet()?.type === 'stats' && topSheet().auto) closeSheet();
    return;
  }
  if (S.statsSeen === v.gid) return;
  S.statsSeen = v.gid;
  if (!topSheet()) A.statsOpen({ auto: true });
});

// ---------- gráfica de vidas por turno ----------
function lifeChart(v, s, pt) {
  const pts = s.life;
  if (pts.length < 2) return '<p class="hint">La gráfica de vidas aparece cuando acaba el primer turno.</p>';
  const W = 320;
  const H = 150;
  const L = 30;
  const R = 10;
  const T = 10;
  const B = 22;
  const all = pts.flatMap((x) => Object.values(x.l));
  const max = Math.max(...all, 1);
  const min = Math.min(0, ...all);
  const x = (k) => L + ((W - L - R) * k) / (pts.length - 1);
  const y = (n) => T + (H - T - B) * (1 - (n - min) / (max - min || 1));
  // Rejilla discreta: 0, la mitad y el máximo
  const ticks = [...new Set([min, Math.round((max + min) / 2), max])];
  const grid = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="sc-grid"/><text x="${L - 5}" y="${y(t) + 4}" class="sc-ax" text-anchor="end">${t}</text>`).join('');
  const step = Math.max(1, Math.ceil(pts.length / 8));
  const xs = pts.map((p, k) => (k % step === 0 || k === pts.length - 1 ? `<text x="${x(k)}" y="${H - 6}" class="sc-ax" text-anchor="middle">${p.end ? 'fin' : `T${p.n}`}</text>` : '')).join('');
  const lines = v.players
    .map((p) => {
      const c = colorOf(v, p.id);
      const d = pts.map((q, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(q.l[p.id] ?? 0).toFixed(1)}`).join('');
      return `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    })
    .join('');
  const guide = pt != null && pts[pt] ? `<line x1="${x(pt)}" x2="${x(pt)}" y1="${T}" y2="${H - B}" class="sc-guide"/>${v.players.map((p) => `<circle cx="${x(pt)}" cy="${y(pts[pt].l[p.id] ?? 0)}" r="4" fill="${colorOf(v, p.id)}" stroke="var(--panel)" stroke-width="2"/>`).join('')}` : '';
  // Zonas de toque (más anchas que la marca): cada turno
  const hit = pts.map((q, k) => `<rect x="${x(k) - (W - L - R) / (pts.length - 1) / 2}" y="0" width="${(W - L - R) / (pts.length - 1)}" height="${H}" fill="transparent" data-a="statsPoint" data-k="${k}"/>`).join('');
  const legend = v.players.map((p) => `<span class="sc-key"><i style="background:${colorOf(v, p.id)}"></i>${esc(p.name)}</span>`).join('');
  const at =
    pt != null && pts[pt]
      ? `<div class="sc-at"><b>${pts[pt].end ? 'Al final' : `Al empezar el turno ${pts[pt].n}`}</b>${v.players.map((p) => `<span><i style="background:${colorOf(v, p.id)}"></i>${esc(p.name)}: <b>${pts[pt].l[p.id] ?? '—'}</b></span>`).join('')}</div>`
      : '<p class="hint sc-tip">Toca la gráfica para ver las vidas de cada turno.</p>';
  return `<div class="sc-legend">${legend}</div><div class="sc-wrap" style="aspect-ratio:${W}/${H}"><svg class="sc-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vidas de cada jugador por turno">${grid}${xs}${lines}${guide}${hit}</svg></div>${at}`;
}

// ---------- menciones (lo más destacado) ----------
function awards(v, s) {
  const rs = s.rows;
  const best = (key, min = 1, low = false) => {
    const xs = rs.filter((r) => (low ? r[key] > 0 : r[key] >= min));
    if (!xs.length) return null;
    return xs.sort((a, b) => (low ? a[key] - b[key] : b[key] - a[key]))[0];
  };
  const out = [];
  const add = (r, label, val) => r && out.push(`<li><i style="background:${colorOf(v, r.id)}"></i><span>${label}</span><b>${esc(r.name)}</b><em>${val}</em></li>`);
  const d = best('dmg');
  add(d, 'Más daño hecho', d && d.dmg);
  const k = best('kills');
  add(k, 'Más eliminaciones', k && k.kills);
  const g = best('gained');
  add(g, 'Más vidas ganadas', g && g.gained);
  const c = best('cmd');
  add(c, 'Más daño de comandante', c && c.cmd);
  const sp = best('spells');
  add(sp, 'Más hechizos', sp && sp.spells);
  const withTurns = rs.filter((r) => r.turns);
  if (withTurns.length > 1) {
    const fast = [...withTurns].sort((a, b) => a.avg - b.avg)[0];
    const slow = [...withTurns].sort((a, b) => b.longest - a.longest)[0];
    add(fast, 'Turnos más rápidos', `${fmtTime(fast.avg)} de media`);
    add(slow, 'Turno más largo', fmtTime(slow.longest));
  }
  return out.length ? `<ul class="sc-awards">${out.join('')}</ul>` : '';
}

// ---------- quién dañó a quién ----------
// Una barra por jugador con el daño que ha recibido, partida por colores según quién se lo hizo (también el que se
// hizo a sí mismo). Cuenta el daño de las cartas y los cambios de vida a mano en los que se dijo quién fue.
function dmgChart(v, s) {
  const rows = s.rows.map((r) => {
    const parts = s.rows.filter((a) => a.id !== r.id && a.to?.[r.id] > 0).map((a) => ({ id: a.id, n: a.to[r.id] }));
    if (r.self > 0) parts.push({ id: r.id, n: r.self, self: true });
    parts.sort((a, b) => b.n - a.n);
    return { r, parts, total: parts.reduce((t, x) => t + x.n, 0) };
  });
  const max = Math.max(...rows.map((x) => x.total), 0);
  if (!max) return '<p class="hint">Aún nadie ha hecho daño a nadie. Al quitar vidas a mano, elige «¿Quién lo hace?» para que cuente aquí.</p>';
  const seg = (r, x) =>
    `<span class="sd-seg ${x.self ? 'self' : ''}" style="flex:${x.n};--pc:${colorOf(v, x.id)}" title="${esc(x.self ? `${nameOf(v, r.id)} a sí mismo` : `${nameOf(v, x.id)} → ${nameOf(v, r.id)}`)}: ${x.n}">${x.n}</span>`;
  const bars = rows
    .map(
      ({ r, parts, total }) => `<li><span class="sd-name" style="--pc:${colorOf(v, r.id)}">${esc(r.name)}</span><span class="sd-track"><span class="sd-bar" style="width:${(total / max) * 100}%">${parts.map((x) => seg(r, x)).join('')}</span></span><b class="sd-n">${total}</b></li>`
    )
    .join('');
  const legend = s.rows.map((r) => `<span class="sd-key" style="--pc:${colorOf(v, r.id)}">${esc(r.name)}</span>`).join('');
  const heals = s.rows.flatMap((a) => Object.entries(a.heal || {}).filter(([, n]) => n > 0).map(([to, n]) => `${esc(a.name)} → ${esc(nameOf(v, to))}: +${n}`));
  return `<p class="hint">Daño recibido por cada jugador, según quién se lo hizo.</p><ul class="sc-dmg" role="list">${bars}</ul><p class="sd-legend">${legend}<span class="sd-key self">A sí mismo (rayado)</span></p>${heals.length ? `<p class="hint">Curaciones: ${heals.join(' · ')}</p>` : ''}`;
}

// ---------- una tarjeta por jugador ----------
function playerCard(v, r, k) {
  const place = r.win ? '🏆 Gana' : r.out ? `${HOW[r.out.how] || 'eliminado'} · turno ${r.out.n}${r.out.by ? ` · por ${esc(nameOf(v, r.out.by))}` : ''}` : v.over ? `${k + 1}º` : 'Sigue en juego';
  const st = (label, val) => `<div><dt>${label}</dt><dd>${val}</dd></div>`;
  return `<article class="sc-p ${r.win ? 'win' : ''} ${r.out ? 'out' : ''}" style="--pc:${colorOf(v, r.id)}">
    <header><b>${esc(r.name)}${r.id === v.me ? ' (tú)' : ''}</b><span>${place}</span></header>
    <dl>
      ${st('Vidas', `${r.life}${r.poison ? ` · ${r.poison} veneno` : ''}`)}
      ${st('Daño hecho', r.dmg)}
      ${st('Daño recibido', r.taken)}
      ${st('De comandante', r.cmd)}
      ${st('Vidas ganadas', r.gained)}
      ${r.healed ? st('Vidas dadas a otros', r.healed) : ''}
      ${st('Daño a sí mismo', r.self)}
      ${st('Eliminaciones', r.kills)}
      ${st('Hechizos', r.spells)}
      ${st('Tierras', r.lands)}
      ${st('Cartas robadas', r.drawn)}
      ${st('Fichas creadas', r.tokens)}
      ${st('Criaturas perdidas', r.deaths)}
      ${st('Mulligans', r.mull)}
      ${st('Turnos', r.turns)}
      ${st('Tiempo jugando', fmtTime(r.ms))}
      ${st('Turno medio', r.turns ? fmtTime(r.avg) : '—')}
    </dl>
    ${r.foe || r.nemesis ? `<p class="sc-rival">${r.foe ? `Más daño a <b>${esc(nameOf(v, r.foe.id))}</b> (${r.foe.n})` : ''}${r.foe && r.nemesis ? ' · ' : ''}${r.nemesis ? `Su némesis: <b>${esc(nameOf(v, r.nemesis.id))}</b> (${r.nemesis.n})` : ''}</p>` : ''}
  </article>`;
}

SHEETS.stats = {
  title: () => 'Estadísticas de la partida',
  wide: true,
  html(sh) {
    const v = view();
    const s = v && summary(v);
    if (!s) return '<p class="empty">Esta partida no tiene estadísticas (empezó con una versión anterior de la app).</p>';
    const win = s.rows.find((r) => r.win);
    const head = `<div class="sc-head">
      <p class="sc-big">${v.over ? (win ? `🏆 Gana ${esc(win.name)}` : 'Empate') : 'Partida en curso'}</p>
      <p class="hint">${fmtTime(s.ms)} · ${s.turns} turno${s.turns === 1 ? '' : 's'} (${Math.ceil(s.turns / Math.max(1, v.players.length))} ronda${Math.ceil(s.turns / Math.max(1, v.players.length)) === 1 ? '' : 's'})${s.first ? ` · empezó ${esc(nameOf(v, s.first))}` : ''}</p>
    </div>`;
    return `${head}${awards(v, s)}<h4 class="grp">Vidas por turno</h4>${lifeChart(v, s, sh.pt)}${v.players.length > 1 ? `<h4 class="grp">Quién dañó a quién</h4>${dmgChart(v, s)}` : ''}<h4 class="grp">Jugadores</h4><div class="sc-ps">${s.rows.map((r, k) => playerCard(v, r, k)).join('')}</div>`;
  },
};
