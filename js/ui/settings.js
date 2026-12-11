// Ajustes por secciones (el engranaje): una ventana centrada con 5 pestañas. Se abre desde el menú ☰ de la partida,
// desde «Gestionar lista de música» del circulito de la música y desde Ajustes de la portada («Sonido, mesa, juego e
// interfaz»). Las opciones que ya existían se han movido aquí (no están repetidas en otro sitio). Todo se guarda en el
// móvil (localStorage, dentro de try/catch: store.js), salvo lo de la sala, que decide el anfitrión.
//   · Sonido: música en cada partida (aleatoria de la lista / sin música), volumen de la música y de los efectos, y la
//     lista de música editable (quitar con «Deshacer», añadir un enlace de YouTube, renombrar, restaurar).
//   · Mesa: tapete, oscurecer tapete, fondo, animaciones y reverso de tus cartas.
//   · Juego: modo Aprendiz, avisos de reglas, «Lanzar con» (móvil), combate visual, temporizador de la prioridad y,
//     para el anfitrión, «Avisos de acciones fuera de fase» de toda la sala.
//   · Interfaz: recordar el panel derecho, modo zurdo, tamaño de la mano y nombres bajo los iconos.
//   · Partida: la sala, reconectar, el enlace del Discord del grupo y el aviso de la Fan Content Policy.
//   · En Sonido también: chat de voz («Pulsar para hablar», «Bajar la música cuando alguien habla») y el sonido de los
//     mensajes del chat.
import { S, SHEETS, A, render, renderSheet, openSheet, topSheet, toast, confirmDlg, ask } from './core.js';
import * as store from '../store.js';
import { esc } from '../util.js';
import { ico, iconBtn } from './iconos.js';
import { musicSettings, setMusicChoice, setMusicVolume, trackSelect, musicList, saveMusicList } from './music.js';
import { sfxVol } from './sfx.js';
import { matSettingsHtml } from './mats.js';
import { addTrack, defaultList, MAX_TRACKS } from '../youtube.js';
import { backSettingsHtml } from './backs.js';
import { cambioPtt } from '../voz.js';
import { limpiarDiscord } from '../charla.js';

const TABS = [
  ['sonido', 'Sonido'],
  ['mesa', 'Mesa'],
  ['juego', 'Juego'],
  ['interfaz', 'Interfaz'],
  ['partida', 'Partida'],
];
const set = () => store.settings();
const save = (o) => {
  try {
    store.saveSettings({ ...set(), ...o });
  } catch {}
};

A.openSettings = ({ tab } = {}) => {
  const t = TABS.some(([k]) => k === tab) ? tab : S.setTab || 'sonido';
  if (topSheet()?.type === 'gset') {
    topSheet().tab = t;
    return renderSheet();
  }
  openSheet('gset', { tab: t, err: '' });
};
A.setTab = (ds) => {
  const sh = topSheet();
  if (sh?.type !== 'gset') return;
  sh.tab = S.setTab = ds.tab;
  sh.err = '';
  renderSheet();
};

const sw = (k, label, on, hint = '', extra = '') =>
  `<label class="set-row"><span><b>${esc(label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span><input type="checkbox" class="switch" data-ch="setOpt" data-k="${k}" ${on ? 'checked' : ''} ${extra}></label>`;
const seg = (k, label, opts, cur, hint = '') =>
  `<div class="set-row"><span><b>${esc(label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span><div class="seg" role="radiogroup" aria-label="${esc(label)}">${opts
    .map(([v, t]) => `<button type="button" class="btn ${String(cur) === String(v) ? 'on' : ''}" role="radio" aria-checked="${String(cur) === String(v)}" data-a="setSeg" data-k="${k}" data-v="${esc(v)}">${esc(t)}</button>`)
    .join('')}</div></div>`;
const stepper = (a, label, val, cls) =>
  `<div class="set-row"><span><b>${esc(label)}</b></span><div class="stepper">${iconBtn('minus', `Bajar ${label.toLowerCase()}`, `data-a="${a}" data-d="-1"`)}<output class="${cls}">${val} %</output>${iconBtn('plus', `Subir ${label.toLowerCase()}`, `data-a="${a}" data-d="1"`)}</div></div>`;

// ---------- Sonido ----------
function soundHtml(sh) {
  const m = musicSettings();
  const list = musicList();
  return `${`<label class="set-row"><span><b>Música en cada partida</b><small>Una pista al azar de tu lista, sin repetir la anterior</small></span>${trackSelect('data-ch="setMusic"')}</label>`}
    ${stepper('setMusicVol', 'Volumen de la música', m.vol, 'v-music')}
    ${stepper('setSfxVol', 'Volumen de efectos', sfxVol(), 'v-sfx')}
    <h4 class="set-h">Chat de voz y de texto</h4>
    ${sw('ptt', 'Pulsar para hablar', !!set().ptt, 'En el PC, mantén pulsada la tecla V; en el móvil, el botón del micrófono')}
    ${sw('vozDuck', 'Bajar la música cuando alguien habla', set().vozDuck !== false, 'Al 30 % mientras habla alguien; luego vuelve poco a poco')}
    ${sw('chatSound', 'Sonido al recibir mensajes', set().chatSound !== false, 'Con el volumen de los efectos')}
    <h4 class="set-h">Lista de música <small>(${list.length}/${MAX_TRACKS})</small></h4>
    <ol class="trk-list">${
      list.length
        ? list
            .map(
              (t, i) => `<li class="trk ${t.bad ? 'bad' : ''}">${ico('youtube', 'yt')}<button type="button" class="trk-n" data-a="trkRename" data-i="${i}" aria-label="Renombrar ${esc(t.name)}" title="Tocar para renombrar">${esc(t.name)}</button>${
                t.bad ? `<span class="trk-bad" title="${esc(t.bad)}" aria-label="No se puede reproducir: ${esc(t.bad)}">${ico('alert')}</span>` : ''
              }${iconBtn('trash', `Quitar ${t.name}`, `data-a="trkDel" data-i="${i}"`, { cls: 'sm' })}</li>`
            )
            .join('')
        : '<li class="hint">La lista está vacía: no sonará música.</li>'
    }</ol>
    <form class="trk-add" data-submit="trkAdd" novalidate>
      <input name="url" type="url" inputmode="url" placeholder="Pega un enlace de YouTube" aria-label="Enlace de YouTube" autocomplete="off" ${sh.err ? 'aria-invalid="true" aria-describedby="trkErr"' : ''}>
      <button class="btn primary">${ico('plus')} Añadir</button>
    </form>
    ${sh.err ? `<p class="trk-err" id="trkErr" role="alert">${esc(sh.err)}</p>` : ''}
    <button type="button" class="btn" data-a="trkReset">${ico('refresh')} Restaurar lista original</button>
    <p class="hint">La música es de YouTube y suena en su reproductor (el circulito). La lista es solo de tu móvil: no se envía a nadie.</p>`;
}
A.setMusic = (v) => setMusicChoice(v);
A.setMusicVol = (ds) => {
  const v = setMusicVolume(musicSettings().vol + parseInt(ds.d, 10));
  const o = document.querySelector('#sheet .v-music');
  if (o) o.textContent = `${v} %`;
};
A.setSfxVol = (ds) => {
  const v = Math.max(0, Math.min(100, sfxVol() + parseInt(ds.d, 10)));
  save({ sfxVol: v });
  const o = document.querySelector('#sheet .v-sfx');
  if (o) o.textContent = `${v} %`;
};

// Quitar una pista: aviso «Pista quitada · Deshacer» unos segundos
let undoT = 0;
function undoBar(text, fn) {
  document.getElementById('undoBar')?.remove();
  clearTimeout(undoT);
  const el = document.createElement('div');
  el.id = 'undoBar';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(text)}</span><button type="button" class="btn small">Deshacer</button>`;
  el.querySelector('button').onclick = () => {
    el.remove();
    fn();
  };
  document.body.appendChild(el);
  undoT = setTimeout(() => el.remove(), 5000);
}
A.trkDel = (ds) => {
  const list = musicList();
  const i = parseInt(ds.i, 10);
  const t = list[i];
  if (!t) return;
  const before = list.slice();
  list.splice(i, 1);
  saveMusicList(list);
  renderSheet();
  undoBar('Pista quitada', () => {
    saveMusicList(before);
    if (topSheet()?.type === 'gset') renderSheet();
  });
};
// Título con oEmbed de YouTube; si falla, «Pista N» (se puede renombrar tocándolo)
export async function oembedTitle(id) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`);
    if (!r.ok) return '';
    const j = await r.json();
    return String(j?.title || '').trim().slice(0, 80);
  } catch {
    return '';
  }
}
A.trkAdd = async (f) => {
  const sh = topSheet();
  const url = f.elements.url.value.trim();
  const r = addTrack(musicList(), url);
  if (r.error) {
    sh.err = r.error === 'dup' ? 'Esa pista ya está en la lista.' : r.error === 'full' ? `La lista ya tiene ${MAX_TRACKS} pistas.` : 'Enlace no válido: pega un enlace de un vídeo de YouTube.';
    renderSheet();
    document.querySelector('#sheet .trk-add input')?.focus();
    return;
  }
  sh.err = '';
  saveMusicList(r.list);
  renderSheet();
  const title = await oembedTitle(r.id);
  if (title) {
    const list = musicList();
    const t = list.find((x) => x.id === r.id);
    if (t) {
      t.name = title;
      saveMusicList(list);
      if (topSheet()?.type === 'gset') renderSheet();
    }
  }
  toast(title ? `Añadida: ${title}` : 'Pista añadida (toca su nombre para cambiarlo)');
};
A.trkRename = async (ds) => {
  const list = musicList();
  const t = list[parseInt(ds.i, 10)];
  if (!t) return;
  const r = await ask({ title: 'Nombre de la pista', fields: [{ k: 'n', label: 'Título', value: t.name }], ok: 'Guardar' });
  if (!r?.n?.trim()) return;
  t.name = r.n.trim().slice(0, 80);
  saveMusicList(list);
  renderSheet();
};
A.trkReset = async () => {
  if (!(await confirmDlg('¿Restaurar la lista original?', 'Se quitan las pistas que has añadido y vuelven las de siempre.', 'Restaurar'))) return;
  saveMusicList(defaultList());
  renderSheet();
};

// ---------- Mesa ----------
function tableHtml() {
  const s = set();
  return `${matSettingsHtml()}
    ${seg('bg', 'Fondo', [['space', 'Espacio'], ['plain', 'Liso']], s.bg === 'plain' ? 'plain' : 'space', 'Lo que se ve alrededor de la mesa')}
    ${sw('anim', 'Animaciones', s.anim !== false, 'Cartas que vuelan, giros, vidas que suben y bajan')}
    ${backSettingsHtml()}`;
}

// ---------- Juego ----------
function gameHtml() {
  const s = set();
  const r = S.room;
  const v = r?.view;
  const host = r?.isHost && v;
  return `${sw('learn', 'Modo Aprendiz', !!s.learn, 'Te explica cada paso y qué puedes hacer')}
    ${sw('ruleWarn', 'Avisos de reglas', s.ruleWarn !== false, 'Avisos breves cuando alguien hace algo fuera de su momento')}
    ${seg('oneTap', 'Lanzar con (móvil)', [['0', 'Dos toques'], ['1', 'Un toque']], s.oneTap ? '1' : '0', 'Con dos toques, el primero solo la eleva')}
    ${sw('fx', 'Combate visual', s.fx !== false, 'Brillos y flechas al atacar y bloquear')}
    ${v?.settings.prio === false ? '' : sw('prioTimer', 'Temporizador de la prioridad', s.prioTimer !== false, 'Si quien la tiene tarda, pasa sola tras una cuenta atrás')}
    ${
      v
        ? `<label class="set-row ${host ? '' : 'off'}"><span><b>Automatizaciones</b><small>${v.settings.auto !== false ? 'La app aplica efectos, disparos, maná y combate. Quítalo para jugar a mano' : 'Modo manual: todo se hace a mano'}${host ? '' : ' · Lo decide el anfitrión'}</small></span><input type="checkbox" class="switch" data-ch="roomAuto" ${v.settings.auto !== false ? 'checked' : ''} ${host ? '' : 'disabled'}></label>
          <label class="set-row ${host ? '' : 'off'}"><span><b>Prioridad</b><small>${v.settings.prio !== false ? 'Lo que se lanza espera en la pila a que todos pasen' : 'Lo que se lanza se resuelve al momento; los demás lo ven en grande'}${host ? '' : ' · Lo decide el anfitrión'}</small></span><input type="checkbox" class="switch" data-ch="roomPrio" ${v.settings.prio !== false ? 'checked' : ''} ${host ? '' : 'disabled'}></label>
          <label class="set-row ${host ? '' : 'off'}"><span><b>Avisos de acciones fuera de fase</b><small>${host ? 'Para toda la sala' : 'Lo decide el anfitrión para toda la sala'}</small></span><input type="checkbox" class="switch" data-ch="roomOffWarn" ${v.settings.offWarn !== false ? 'checked' : ''} ${host ? '' : 'disabled'}></label>`
        : ''
    }`;
}
A.roomAuto = (on) => {
  if (!S.room?.isHost) return;
  S.room.do({ type: 'roomSet', auto: !!on });
};
A.roomPrio = (on) => {
  if (!S.room?.isHost) return;
  store.saveSettings({ ...store.settings(), prio: !!on });
  S.room.do({ type: 'roomSet', prio: !!on });
};
A.roomOffWarn = (on) => {
  if (!S.room?.isHost) return;
  S.room.do({ type: 'roomSet', offWarn: !!on });
};

// ---------- Interfaz ----------
function uiHtml() {
  const s = set();
  return `${sw('rememberPanel', 'Recordar el panel derecho', s.rememberPanel !== false, 'Si lo dejaste minimizado o ampliado')}
    ${sw('lefty', 'Modo zurdo', !!s.lefty, 'Intercambia los lados de los paneles y de la barra de arriba')}
    ${seg('handSize', 'Tamaño de la mano', [['s', 'Pequeño'], ['m', 'Normal'], ['l', 'Grande']], ['s', 'l'].includes(s.handSize) ? s.handSize : 'm')}
    ${seg('grid4', 'Cuadrícula con 4 rivales (PC)', [['row', 'En fila'], ['2x2', '2 × 2']], s.grid4 === '2x2' ? '2x2' : 'row')}
    ${sw('iconNames', 'Nombres bajo los iconos', !!s.iconNames, 'Para ver el texto además del icono')}`;
}

// ---------- Partida ----------
function roomHtml() {
  const r = S.room;
  const v = r?.view;
  const legal = '<p class="legal">Mesa Proxy es contenido de fans no oficial permitido por la Fan Content Policy. No está aprobado ni respaldado por Wizards. Parte de los materiales usados son propiedad de Wizards of the Coast. ©Wizards of the Coast LLC. Datos e imágenes de cartas: Scryfall. Uso gratuito y sin ánimo de lucro.</p>';
  if (!r) return `<p class="hint">No estás en ninguna partida.</p>${discordHtml()}${legal}`;
  const players = v?.players || [];
  const st = r.isHost ? 'Eres el anfitrión: mantén la app abierta' : r.status === 'ready' ? 'Conectado con el anfitrión' : 'Reconectando con el anfitrión…';
  return `<dl class="room-info">
      ${r.offline ? '<dt>Partida</dt><dd>En solitario</dd>' : `<dt>Sala</dt><dd><b>${esc(r.code || '')}</b></dd>`}
      <dt>Jugadores</dt><dd>${players.map((p) => esc(p.name)).join(', ') || '—'}</dd>
      ${v ? `<dt>Formato</dt><dd>${v.settings.life} vidas · ${v.settings.mana !== false ? 'maná comprobado' : 'maná libre'} · ${v.settings.rules !== false ? 'reglas aplicadas' : 'reglas solo avisadas'}${v.settings.auto === false ? ' · modo manual' : ''}</dd>` : ''}
      ${r.offline ? '' : `<dt>Conexión</dt><dd>${esc(st)}</dd>`}
    </dl>
    ${r.offline ? '' : `<button type="button" class="btn" data-a="roomReconnect">${ico('refresh')} Reconectar</button>`}
    ${discordHtml()}
    ${legal}`;
}
// Discord del grupo: el enlace se guarda en este móvil; si eres el anfitrión, los demás de la sala también tienen el botón
function discordHtml() {
  const sh = topSheet();
  const cur = limpiarDiscord(set().discord);
  const host = S.room?.lobbyView?.discord && !S.room.isHost ? limpiarDiscord(S.room.lobbyView.discord) : '';
  return `<h4 class="set-h">${ico('discord')} Discord del grupo</h4>
    <form class="trk-add dc-form" data-submit="discordSave" novalidate>
      <input name="url" type="url" inputmode="url" value="${esc(cur)}" placeholder="https://discord.gg/…" aria-label="Enlace del Discord del grupo" autocomplete="off" ${sh?.dcErr ? 'aria-invalid="true" aria-describedby="dcErr"' : ''}>
      <button class="btn primary">${ico('check')} Guardar</button>
    </form>
    ${sh?.dcErr ? `<p class="trk-err" id="dcErr" role="alert">${esc(sh.dcErr)}</p>` : ''}
    <p class="hint">Una invitación (discord.gg/…) o el enlace de un canal (discord.com/channels/…). ${cur ? 'Sale un botón en el chat, en Menú › Voz y en la sala de espera; si eres el anfitrión, también lo tienen los demás.' : host ? 'Ahora se usa el del anfitrión de la sala.' : 'Si eres el anfitrión, los demás de la sala también tendrán el botón.'}</p>
    ${cur ? `<button type="button" class="btn" data-a="discordClear">${ico('trash')} Quitar el enlace</button>` : ''}`;
}
A.discordSave = (f) => {
  const sh = topSheet();
  const raw = f.elements.url.value.trim();
  const url = limpiarDiscord(raw);
  if (raw && !url) {
    sh.dcErr = 'Enlace no válido: pega una invitación de Discord (https://discord.gg/…) o el enlace de un canal.';
    renderSheet();
    return;
  }
  sh.dcErr = '';
  save({ discord: url });
  S.room?.changed?.(); // el anfitrión lo reparte a la sala
  renderSheet();
  render();
  toast(url ? 'Enlace del Discord guardado' : 'Enlace del Discord quitado');
};
A.discordClear = () => {
  save({ discord: '' });
  S.room?.changed?.();
  if (topSheet()) topSheet().dcErr = '';
  renderSheet();
  render();
};

// Reconectar: el invitado vuelve a llamar al anfitrión (con su token recupera su sitio); el anfitrión, al servidor
A.roomReconnect = () => {
  const r = S.room;
  if (!r) return;
  try {
    if (r.isHost) {
      if (r.peer?.disconnected && !r.peer.destroyed) r.peer.reconnect();
    } else {
      clearTimeout(r._retryT);
      r.retries = 0;
      r.status = 'reconnecting';
      try {
        r.conn?.close();
      } catch {}
      r.retry();
    }
  } catch {}
  toast('Reconectando…');
};

// ---------- opciones ----------
A.setOpt = (on, el) => {
  const k = el.dataset.k;
  save({ [k]: !!on });
  if (k === 'learn') S.guideMin = false;
  if (k === 'ptt') cambioPtt();
  render();
};
A.setSeg = (ds) => {
  const k = ds.k;
  const v = k === 'oneTap' ? ds.v === '1' : ds.v;
  save({ [k]: v });
  render();
};

SHEETS.gset = {
  form: true,
  cls: 'modal settings',
  title: () => 'Ajustes',
  html(sh) {
    const tab = sh.tab || 'sonido';
    const body = { sonido: soundHtml, mesa: tableHtml, juego: gameHtml, interfaz: uiHtml, partida: roomHtml }[tab](sh);
    return `<div class="set-wrap"><nav class="set-tabs" role="tablist" aria-label="Secciones de los ajustes">${TABS.map(
      ([k, t]) => `<button type="button" role="tab" class="set-tab ${k === tab ? 'on' : ''}" aria-selected="${k === tab}" data-a="setTab" data-tab="${k}">${esc(t)}</button>`
    ).join('')}</nav><section class="set-pane" role="tabpanel" aria-label="${esc(TABS.find(([k]) => k === tab)[1])}">${body}</section></div>`;
  },
};
