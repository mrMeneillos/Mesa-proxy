// Disparos de los rivales: un aviso arriba, con la carta, su texto y lo que va a hacer, para que todos puedan
// comprobar que se cumple y protestar si no. Solo informa: no tiene botones de acción (tocarlo lo cierra).
import { S, A, afterRender } from './core.js';
import { esc } from '../util.js';
import { imgOf } from '../cardinfo.js';

const SHOW_MS = 12000;
let notes = [];
let box = null;

export function trigNote(e, v) {
  const c = e.src && v.cards?.[e.src];
  const d = c && !c.down ? S.room?.getDef?.(c.def) : null;
  const name = (e.m.match(/^Disparo de ([^:(]+)/)?.[1] || '').trim();
  const what = e.m.replace(/^Disparo de [^:]+?(\s\([^)]*\))?:\s*/, '');
  const who = v.players.find((p) => p.id === e.trig)?.name || '';
  const now = Date.now();
  // El mismo disparo puede avisar dos veces (cuando su dueño elige objetivo): se actualiza el aviso
  const same = notes.find((n) => n.src && n.src === e.src && now - n.t < SHOW_MS);
  if (same) Object.assign(same, { what, t: now });
  else notes.push({ id: e.i, pid: e.trig, src: e.src, name, who, img: d ? imgOf(d, c.face || 0, 'small') : null, tt: e.tt || '', what, t: now });
  notes = notes.slice(-2);
  (window.__trigNotes ||= []).push(`${name} | ${e.tt || ''} | ${what}`); // para las pruebas (también sirve de historial)
  paint();
  setTimeout(paint, SHOW_MS + 50);
}

function paint() {
  const now = Date.now();
  notes = notes.filter((n) => now - n.t < SHOW_MS);
  if (S.screen !== 'game' || !notes.length) {
    box?.remove();
    box = null;
    return;
  }
  if (!box?.isConnected) {
    box = document.createElement('div');
    box.id = 'trigFeed';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  box.innerHTML = notes
    .map(
      (n) => `<div class="tn" data-a="trigNoteClose" data-k="${n.id}" title="Toca para cerrar">
        ${n.img ? `<img src="${esc(n.img)}" alt="">` : '<span class="tn-ic">⚡</span>'}
        <div><p class="tn-h">⚡ Disparo de <b>${esc(n.name)}</b>${n.who ? ` <small>· ${esc(n.who)}</small>` : ''}</p>
        ${n.tt ? `<p class="tn-tt">«${esc(n.tt)}»</p>` : ''}
        ${n.what ? `<p class="tn-w">${esc(n.what)}</p>` : ''}</div></div>`
    )
    .join('');
}

// Tocar el aviso lo cierra y enseña el tapete de ese rival
A.trigNoteClose = (ds) => {
  const n = notes.find((x) => String(x.id) === ds.k);
  notes = notes.filter((x) => String(x.id) !== ds.k);
  paint();
  if (n?.pid) A.viewP?.({ id: n.pid });
};

// Al salir de la partida se quitan
afterRender.push(() => {
  if (S.screen !== 'game' && box) {
    notes = [];
    paint();
  }
});
