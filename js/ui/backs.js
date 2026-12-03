// Reversos de carta personalizados (Ajustes > Mesa > «Reverso de mis cartas»): el color del jugador (por defecto), uno
// de los diseños incluidos (CSS, ninguno es el dorso oficial de Magic) o una imagen subida. La imagen se recorta a
// proporción de carta (63:88) con una vista previa que se puede mover y ampliar, se reduce a 300 × 418 px en WebP (como
// mucho unos 60 KB) y se guarda en IndexedDB. El reverso es el MISMO para todas las cartas de un jugador.
// Los demás lo ven: se envía al anfitrión, que lo reparte (net.js: setBack). «Ver reversos personalizados de otros
// jugadores: No» enseña los de los demás con su color. Si una imagen falla o tarda, se ve el reverso de color (está
// debajo, en el mismo fondo).
import { S, A, afterRender, render, renderSheet, topSheet, toast } from './core.js';
import * as store from '../store.js';
import { esc } from '../util.js';
import { BACK_DESIGNS, cleanBack } from '../reversos.js';
import { colorIndex } from '../colors.js';

export const BACK_W = 300;
export const BACK_H = 418;
export const BACK_KB = 60;
const MAX_MB = 10;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const set = () => store.settings();
const save = (o) => store.saveSettings({ ...set(), ...o });
const pref = () => set().cardBack || 'color';
export const seeOthers = () => set().seeBacks !== false;

// ---------- IndexedDB (la misma base que el tapete propio) ----------
function db() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('mesa-proxy', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('tapete');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((ok, ko) => {
    const tx = d.transaction('tapete', mode);
    const req = fn(tx.objectStore('tapete'));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = () => ko(tx.error);
  });
}
const toDataUrl = (blob) =>
  new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => ko(r.error);
    r.readAsDataURL(blob);
  });

let mineData = null; // la imagen subida, como data: URL (para enseñarla y enviarla)
(async () => {
  try {
    const b = await idb('readonly', (s) => s.get('back'));
    if (b) mineData = await toDataUrl(b);
    sent = null;
    if (S.screen === 'game') render();
  } catch {}
})();

// Mi reverso tal como viaja: { k: 'd', id } o { k: 'img', data }; el color, null
export function myBack() {
  const p = pref();
  if (p.startsWith('d:')) return cleanBack({ k: 'd', id: p.slice(2) });
  if (p === 'img' && mineData) return cleanBack({ k: 'img', data: mineData });
  return null;
}

// ---------- cómo se pinta el reverso de cada jugador ----------
let cssKey = '';
function syncCss(map) {
  const imgs = [...map].filter(([, b]) => b?.k === 'img');
  const key = imgs.map(([pid, b]) => `${pid}:${b.data.length}`).join('|');
  if (key === cssKey) return;
  cssKey = key;
  let el = document.getElementById('backsCss');
  if (!el) {
    el = document.createElement('style');
    el.id = 'backsCss';
    document.head.appendChild(el);
  }
  el.textContent = imgs.map(([pid, b]) => `.back.bk-p-${CSS.escape(pid)} { --bkimg: url("${b.data}"); }`).join('\n');
}
function backsMap() {
  const r = S.room;
  const map = new Map(r?.backs || []);
  const me = r?.view?.me ?? r?.pid;
  if (me) {
    const b = myBack();
    if (b) map.set(me, b);
    else map.delete(me);
  }
  return { map, me };
}
// Clases extra del reverso de un jugador (vacío: su color)
export function backCls(pid) {
  const { map, me } = backsMap();
  syncCss(map);
  const b = pid === me || seeOthers() ? map.get(pid) : null;
  if (!b) return '';
  if (b.k === 'd') return `bk-d bk-${b.id}`;
  return `bk-img bk-p-${pid}`;
}

// ---------- se envía al anfitrión (o, si eres el anfitrión, a todos) al entrar y cuando cambia ----------
let sent = null; // { room, key }
function sendMine(force = false) {
  const r = S.room;
  if (!r || r.offline) return;
  const b = myBack();
  const key = b ? (b.k === 'd' ? `d:${b.id}` : `img:${b.data.length}:${b.data.slice(-24)}`) : 'color';
  if (!force && sent?.room === r && sent.key === key) return;
  const pid = r.isHost ? r.pid : r.pid || null;
  if (!r.isHost && r.status !== 'ready') return;
  sent = { room: r, key };
  r.setBack?.(pid, b);
}
afterRender.push(() => sendMine());

// ---------- Ajustes > Mesa ----------
export function backSettingsHtml() {
  const p = pref();
  const me = S.room?.view?.me ?? S.room?.pid;
  const col = colorIndex(S.room?.view?.players?.find((x) => x.id === me)?.color ?? 0);
  const opt = (id, label, cls) =>
    `<button type="button" class="bk-opt ${p === id ? 'on' : ''}" data-a="backPick" data-id="${esc(id)}" aria-pressed="${p === id}"><span class="back p${col} ${cls}"></span><small>${esc(label)}</small></button>`;
  return `<fieldset class="bk-set"><legend>Reverso de mis cartas</legend>
      <div class="bk-grid">${opt('color', 'Color del jugador', '')}${BACK_DESIGNS.map((d) => opt(`d:${d.id}`, d.name, `bk-d bk-${d.id}`)).join('')}${
        mineData ? opt('img', 'Tu imagen', 'bk-img bk-mine') : ''
      }</div>
      <label class="btn block bk-up">Subir imagen<input type="file" accept="image/jpeg,image/png,image/webp" data-ch="backFile" hidden></label>
      ${mineData ? '<button type="button" class="btn block danger" data-a="backDelete">Borrar mi imagen</button>' : ''}
      <p class="hint">El mismo reverso en todas tus cartas boca abajo. Los demás lo ven (JPG, PNG o WebP de hasta ${MAX_MB} MB; se recorta a tamaño de carta y se reduce a ${BACK_W} × ${BACK_H} px).</p>
    </fieldset>
    <label class="set-row"><span><b>Ver reversos personalizados de otros jugadores</b><small>Con «No», los ves con su color de jugador</small></span><input type="checkbox" class="switch" data-ch="setOpt" data-k="seeBacks" ${seeOthers() ? 'checked' : ''}></label>`;
}
function refresh() {
  if (topSheet()?.type === 'gset') renderSheet();
  render();
}
A.backPick = (ds) => {
  const id = ds.id;
  if (id !== 'color' && id !== 'img' && !BACK_DESIGNS.some((d) => `d:${d.id}` === id)) return;
  save({ cardBack: id });
  sendMine();
  refresh();
};
A.backDelete = async () => {
  try {
    await idb('readwrite', (s) => s.delete('back'));
  } catch {}
  mineData = null;
  if (pref() === 'img') save({ cardBack: 'color' });
  sendMine(true);
  toast('Imagen del reverso borrada');
  refresh();
};

// ---------- recortar la imagen (63:88), moverla y ampliarla ----------
let crop = null; // { bmp, el, x, y, z }
A.backFile = async (_, el) => {
  const f = el.files?.[0];
  el.value = '';
  if (!f) return;
  if (!TYPES.includes(f.type)) return toast('Tiene que ser una imagen JPG, PNG o WebP', 'err');
  if (f.size > MAX_MB * 1024 * 1024) return toast(`La imagen pasa de ${MAX_MB} MB`, 'err');
  let bmp;
  try {
    bmp = await createImageBitmap(f);
  } catch {
    return toast('No se ha podido leer esa imagen', 'err');
  }
  openCrop(bmp);
};
function openCrop(bmp) {
  closeCrop();
  const el = document.createElement('div');
  el.id = 'backCrop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Recortar el reverso');
  el.innerHTML = `<div class="bc-box"><h2>Recorta tu reverso</h2><p class="hint">Arrastra la imagen para moverla y usa el control para ampliarla.</p>
    <div class="bc-frame"><canvas width="${BACK_W}" height="${BACK_H}"></canvas></div>
    <label class="field"><span>Zoom</span><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"></label>
    <div class="row end"><button type="button" class="btn" data-x="0">Cancelar</button><button type="button" class="btn primary" data-x="1">Usar esta imagen</button></div></div>`;
  document.body.appendChild(el);
  crop = { bmp, el, x: 0, y: 0, z: 1 };
  const cv = el.querySelector('canvas');
  const draw = () => drawCrop(cv.getContext('2d'));
  el.querySelector('input[type=range]').oninput = (e) => {
    crop.z = +e.target.value;
    clampCrop();
    draw();
  };
  let drag = null;
  cv.onpointerdown = (e) => {
    drag = { x: e.clientX, y: e.clientY, ox: crop.x, oy: crop.y, k: BACK_W / cv.getBoundingClientRect().width };
    cv.setPointerCapture?.(e.pointerId);
  };
  cv.onpointermove = (e) => {
    if (!drag) return;
    crop.x = drag.ox + (e.clientX - drag.x) * drag.k;
    crop.y = drag.oy + (e.clientY - drag.y) * drag.k;
    clampCrop();
    draw();
  };
  cv.onpointerup = cv.onpointercancel = () => (drag = null);
  el.querySelector('[data-x="0"]').onclick = closeCrop;
  el.querySelector('[data-x="1"]').onclick = useCrop;
  draw();
}
// La imagen cubre siempre el marco: escala mínima para cubrirlo y desplazamiento dentro de los bordes
function base() {
  const { bmp } = crop;
  return Math.max(BACK_W / bmp.width, BACK_H / bmp.height);
}
function clampCrop() {
  const s = base() * crop.z;
  const w = crop.bmp.width * s;
  const h = crop.bmp.height * s;
  const mx = Math.max(0, (w - BACK_W) / 2);
  const my = Math.max(0, (h - BACK_H) / 2);
  crop.x = Math.max(-mx, Math.min(mx, crop.x));
  crop.y = Math.max(-my, Math.min(my, crop.y));
}
function drawCrop(g) {
  const s = base() * crop.z;
  const w = crop.bmp.width * s;
  const h = crop.bmp.height * s;
  g.clearRect(0, 0, BACK_W, BACK_H);
  g.drawImage(crop.bmp, (BACK_W - w) / 2 + crop.x, (BACK_H - h) / 2 + crop.y, w, h);
}
function closeCrop() {
  crop?.el.remove();
  crop?.bmp.close?.();
  crop = null;
}
async function useCrop() {
  const cv = document.createElement('canvas');
  cv.width = BACK_W;
  cv.height = BACK_H;
  drawCrop(cv.getContext('2d'));
  // WebP de como mucho ~60 KB: se baja la calidad hasta que quepa
  let blob = null;
  for (const q of [0.82, 0.72, 0.62, 0.5, 0.4, 0.3]) {
    blob = await new Promise((ok) => cv.toBlob(ok, 'image/webp', q));
    if (blob && blob.size <= BACK_KB * 1024) break;
  }
  if (!blob) return toast('Tu navegador no puede preparar la imagen', 'err');
  try {
    await idb('readwrite', (s) => s.put(blob, 'back'));
    mineData = await toDataUrl(blob);
  } catch {
    return toast('No se ha podido guardar la imagen en este móvil', 'err');
  }
  closeCrop();
  save({ cardBack: 'img' });
  sendMine(true);
  toast('Reverso guardado: los demás lo verán en tus cartas boca abajo');
  refresh();
}
// Mi propia imagen en las opciones de Ajustes
afterRender.push(() => {
  let el = document.getElementById('backsMine');
  if (!mineData) return el?.remove();
  if (!el) {
    el = document.createElement('style');
    el.id = 'backsMine';
    document.head.appendChild(el);
  }
  const t = `.back.bk-mine { --bkimg: url("${mineData}"); }`;
  if (el.textContent !== t) el.textContent = t;
});
