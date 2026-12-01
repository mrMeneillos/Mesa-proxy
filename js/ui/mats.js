// Tapetes (Ajustes → «Tapete»): «Aleatorio» (por defecto), uno de los incluidos (con miniatura) o «Subir imagen».
// La imagen subida se comprueba con createImageBitmap, se reduce a 1600 px como mucho de lado, se pasa a WebP y se
// guarda en IndexedDB (en localStorage no cabe). Solo la ve su dueño: no viaja por la red (privacidad y ancho de
// banda); a los demás el anfitrión les pone uno de los incluidos al azar.
// «Oscurecer tapete»: una capa oscura encima (0-70 %, 35 % por defecto) para que se lean bien las cartas.
import { S, A, render, toast, afterRender } from './core.js';
import * as store from '../store.js';
import { esc } from '../util.js';
import { MATS, matUrl, isMat, matById } from '../mats.js';

export const MAX_MB = 10;
export const MAX_SIDE = 1600;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const settings = () => store.settings();
const save = (o) => store.saveSettings({ ...settings(), ...o });
export const matPref = () => settings().mat || 'random';
export const matDim = () => {
  const v = +settings().matDim;
  return Number.isFinite(v) ? Math.max(0, Math.min(70, v)) : 35;
};

// ---------- IndexedDB ----------
const DB = 'mesa-proxy';
const STORE = 'tapete';
function db() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((ok, ko) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = () => ko(tx.error);
  });
}
const idbGet = (k) => idb('readonly', (s) => s.get(k));
const idbPut = (k, v) => idb('readwrite', (s) => s.put(v, k));
const idbDel = (k) => idb('readwrite', (s) => s.delete(k));

let mine = null; // URL (en memoria) de tu imagen subida
let preview = null; // { blob, url } antes de aceptarla
(async () => {
  try {
    const b = await idbGet('mine');
    if (b) mine = URL.createObjectURL(b);
    if (mine && S.screen === 'game') render();
  } catch {}
})();

// El tapete que se ve en el lado de un jugador: el tuyo subido (solo en tu móvil) o el incluido que eligió el anfitrión
export function matFor(pid, view) {
  if (pid === view?.me && matPref() === 'upload' && mine) return { url: mine, pos: '50% 50%' };
  const id = view?.players?.find((p) => p.id === pid)?.mat;
  const m = matById(id);
  return m ? { url: matUrl(m.id), pos: m.pos } : null;
}
// Capa del tapete, dentro del plano inclinado (si la imagen no carga, se queda el color liso de respaldo)
export function matHtml(pid, view) {
  const m = matFor(pid, view);
  return `<div class="mat" aria-hidden="true">${m ? `<img src="${esc(m.url)}" alt="" style="object-position:${esc(m.pos)}" onerror="this.remove()" draggable="false">` : ''}</div>`;
}

// ---------- Ajustes ----------
export function matSettingsHtml() {
  const p = matPref();
  const dim = matDim();
  const item = (id, label, img) =>
    `<button type="button" class="mat-opt ${p === id ? 'on' : ''}" data-a="matPick" data-id="${esc(id)}" aria-pressed="${p === id}">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<span class="mat-ph">${label === 'Aleatorio' ? '🎲' : '⬆'}</span>`}<small>${esc(label)}</small></button>`;
  return `<fieldset class="mat-set"><legend>Tapete</legend>
    <p class="hint">Cubre tu lado del campo de batalla. Los demás ven tu tapete (si es uno de los incluidos).</p>
    <div class="mat-grid">${item('random', 'Aleatorio')}${MATS.map((m) => item(m.id, m.name, matUrl(m.id))).join('')}${mine ? item('upload', 'Tu imagen', mine) : ''}</div>
    ${preview
      ? `<div class="mat-preview"><img src="${esc(preview.url)}" alt="Vista previa de tu tapete"><div class="row2"><button type="button" class="btn primary" data-a="matAccept">Usar esta imagen</button><button type="button" class="btn" data-a="matCancel">Cancelar</button></div></div>`
      : `<label class="btn block mat-up">Subir imagen<input type="file" accept="image/jpeg,image/png,image/webp" data-ch="matFile" hidden></label>`}
    ${mine && !preview ? '<button type="button" class="btn block danger" data-a="matDelete">Borrar mi imagen</button>' : ''}
    <p class="hint">JPG, PNG o WebP de hasta ${MAX_MB} MB. Se guarda solo en este móvil y no se envía a nadie: los demás verán uno de los incluidos.</p>
    <label class="field"><span>Oscurecer tapete: <b class="mat-dim">${dim}%</b></span><input type="range" min="0" max="70" step="5" value="${dim}" data-in="matDimIn" aria-label="Oscurecer tapete"></label>
  </fieldset>`;
}

function tellHost() {
  // Si estás en una sala como invitado, el anfitrión apunta tu elección para la próxima partida
  try {
    if (S.room && !S.room.isHost) S.room.tx?.({ t: 'pref', mat: matPref() });
  } catch {}
}
A.matPick = (ds) => {
  if (ds.id !== 'random' && ds.id !== 'upload' && !isMat(ds.id)) return;
  save({ mat: ds.id });
  tellHost();
  render();
};
A.matDimIn = (v, el) => {
  save({ matDim: Math.max(0, Math.min(70, Math.round(+v || 0))) });
  applyDim();
  const b = el?.closest('.field')?.querySelector('.mat-dim');
  if (b) b.textContent = `${Math.round(+v)}%`;
};
A.matFile = async (_, el) => {
  const f = el.files?.[0];
  el.value = '';
  if (!f) return;
  if (!TYPES.includes(f.type)) return toast('Tiene que ser una imagen JPG, PNG o WebP', 'err');
  if (f.size > MAX_MB * 1024 * 1024) return toast(`La imagen pasa de ${MAX_MB} MB`, 'err');
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/webp', 0.85));
    if (!blob) throw new Error('sin WebP');
    if (preview) URL.revokeObjectURL(preview.url);
    preview = { blob, url: URL.createObjectURL(blob) };
    render();
  } catch {
    toast('No se ha podido leer esa imagen', 'err');
  }
};
A.matAccept = async () => {
  if (!preview) return;
  try {
    await idbPut('mine', preview.blob);
  } catch {
    return toast('No se ha podido guardar la imagen en este móvil', 'err');
  }
  if (mine) URL.revokeObjectURL(mine);
  mine = preview.url;
  preview = null;
  save({ mat: 'upload' });
  tellHost();
  toast('Tapete guardado (solo lo ves tú)');
  render();
};
A.matCancel = () => {
  if (preview) URL.revokeObjectURL(preview.url);
  preview = null;
  render();
};
A.matDelete = async () => {
  try {
    await idbDel('mine');
  } catch {}
  if (mine) URL.revokeObjectURL(mine);
  mine = null;
  if (matPref() === 'upload') save({ mat: 'random' });
  tellHost();
  toast('Imagen borrada');
  render();
};

function applyDim() {
  document.body.style.setProperty('--mat-dim', String(matDim() / 100));
}
afterRender.push(applyDim);
