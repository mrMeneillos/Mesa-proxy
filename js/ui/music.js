// Música de fondo en la partida: el audio de un vídeo de YouTube, con su reproductor oficial (IFrame Player API).
// No se descarga ni se extrae el audio. Solo suena en la pantalla de la partida (en la de inicio, nada); al salir se
// para. Cada jugador la elige en su móvil (Ajustes o «Música» en el menú de la partida) y no se sincroniza por la red:
// «Aleatoria» (por defecto: una pista al azar en cada partida, sin repetir la anterior), una pista o «Sin música»;
// y el volumen (20 % por defecto). Empieza al entrar en la partida (tras el toque de «Empezar partida»).
// El reproductor se ve pequeño en una esquina (plegable), como pide YouTube para sus vídeos incrustados.
// Sin conexión, la partida sigue sin música y sin avisos.
import { S, SHEETS, A, toast, openSheet, render, afterRender, topSheet } from './core.js';
import * as store from '../store.js';
import { esc } from '../util.js';

import { DEFAULT_MUSIC, parseYouTube, TRACKS, RANDOM, NO_MUSIC, trackFor } from '../youtube.js';
import { sfxVol } from './sfx.js';
export { DEFAULT_MUSIC, parseYouTube };

// choice: «random», el id de una pista o «off». (Quien la tenía quitada con el ajuste antiguo, sigue sin música.)
export const musicSettings = () => {
  const s = store.settings();
  const choice = s.musicTrack || (s.music === false ? NO_MUSIC : RANDOM);
  return { choice, on: choice !== NO_MUSIC, url: nowUrl(), vol: Number.isFinite(+s.musicVol) ? Math.max(0, Math.min(100, +s.musicVol)) : 20 };
};
const save = (o) => {
  try {
    store.saveSettings({ ...store.settings(), ...o });
  } catch {}
};

// La pista de esta partida: se elige una vez por partida (al azar, sin repetir la de la anterior, o la elegida)
let game = { gid: null, id: null };
function nowUrl() {
  return game.id ? `https://www.youtube.com/watch?v=${game.id}` : '';
}
function trackForGame() {
  const gid = S.room?.view?.gid || null;
  if (!gid) return null;
  if (game.gid !== gid) {
    const s = store.settings();
    const choice = s.musicTrack || (s.music === false ? NO_MUSIC : RANDOM);
    game = { gid, id: trackFor(choice, store.get('lastTrack', null)) };
    if (game.id) store.set('lastTrack', game.id);
  }
  return game.id;
}
// Cambia la elección (desde Ajustes o el panel «Música»): suena ya la nueva
export function setMusicChoice(choice) {
  const c = choice === NO_MUSIC || choice === RANDOM || TRACKS.some((t) => t.id === choice) ? choice : RANDOM;
  save({ musicTrack: c, music: c !== NO_MUSIC });
  if (game.gid) {
    game.id = trackFor(c, game.id || store.get('lastTrack', null));
    if (game.id) store.set('lastTrack', game.id);
  }
  syncMusic();
}
export const trackName = (id) => TRACKS.find((t) => t.id === id)?.name || '';
// El desplegable: «Aleatoria», una opción por pista y «Sin música»
export const trackSelect = (attr) => {
  const c = musicSettings().choice;
  const opt = (v, t) => `<option value="${v}" ${c === v ? 'selected' : ''}>${esc(t)}</option>`;
  return `<select ${attr} aria-label="Música de fondo">${opt(RANDOM, 'Aleatoria')}${TRACKS.map((t) => opt(t.id, t.name)).join('')}${opt(NO_MUSIC, 'Sin música')}</select>`;
};

let api = null; // promesa de la API de YouTube
let player = null;
let ready = false;
let current = ''; // enlace que está sonando
let blocked = false; // el navegador no dejó empezar sin un toque
let box = null;

function loadApi() {
  if (api) return api;
  api = new Promise((ok, ko) => {
    if (window.YT?.Player) return ok(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      ok(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      api = null;
      ko(new Error('No se pudo cargar YouTube'));
    };
    document.head.appendChild(s);
  });
  return api;
}

// Llamado tras cada render: pone o quita la música según la pantalla y los ajustes
export function syncMusic() {
  const id = S.screen === 'game' ? trackForGame() : null;
  const m = { ...musicSettings(), url: nowUrl() };
  const want = !!id && !!parseYouTube(m.url);
  if (!want) return stop();
  place();
  if (current === m.url && box?.isConnected) return; // ya suena (o está cargando) esta
  if (current && ready) return change(m.url);
  if (current) stop();
  start(m);
}

// Plegada: una nota ♪ redonda encima del hueco que le deja la cabecera de la partida (.music-slot),
// así no tapa nada. Con el panel «Música» abierto se ve el vídeo, arriba, por encima de la hoja.
// (El iframe no se mueve de sitio en el DOM: moverlo lo recargaría y cortaría la música.)
function place() {
  if (!box) return;
  const big = topSheet()?.type === 'music';
  box.classList.toggle('big', big);
  const r = document.querySelector('#app .music-slot')?.getBoundingClientRect();
  box.style.top = !big && r ? `${Math.round(r.top)}px` : '';
  box.style.left = !big && r ? `${Math.round(r.left)}px` : '';
}

function container() {
  if (box?.isConnected) return box;
  box = document.createElement('div');
  box.id = 'music';
  box.innerHTML = `<div class="music-frame"></div><button class="music-tap" data-a="musicSheet" aria-label="Música de fondo"><span class="music-note">♪</span></button>`;
  document.body.appendChild(box);
  place();
  return box;
}

function embedUrl(p) {
  const q = new URLSearchParams({ enablejsapi: '1', autoplay: '1', playsinline: '1', controls: '0', rel: '0', origin: location.origin });
  if (p.list) {
    q.set('listType', 'playlist');
    q.set('list', p.list);
    q.set('loop', '1');
  } else {
    q.set('loop', '1');
    q.set('playlist', p.id); // con un solo vídeo, «loop» necesita la lista con ese vídeo
  }
  return `https://www.youtube.com/embed/${p.id || 'videoseries'}?${q}`;
}

async function start(m) {
  const p = parseYouTube(m.url);
  if (!p) return;
  current = m.url;
  ready = false;
  blocked = false;
  const el = container();
  const frame = document.createElement('iframe');
  frame.title = 'Música de fondo (YouTube)';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture';
  frame.src = embedUrl(p);
  el.querySelector('.music-frame').replaceChildren(frame);
  el.classList.remove('blocked');
  try {
    const YT = await loadApi();
    if (!box?.isConnected || current !== m.url) return;
    player = new YT.Player(frame, {
      events: {
        onReady: (e) => {
          ready = true;
          e.target.setVolume(musicSettings().vol);
          e.target.playVideo();
          // Si el navegador no deja sonar sin tocar la pantalla, se pide un toque
          setTimeout(() => {
            const st = player?.getPlayerState?.();
            if (player && st !== 1 && st !== 3) setBlocked(true);
          }, 2500);
        },
        onStateChange: (e) => {
          if (e.data === 1) setBlocked(false);
          // Fin de un vídeo suelto: vuelve a empezar
          if (e.data === 0 && !p.list) {
            e.target.seekTo(0);
            e.target.playVideo();
          }
        },
        onError: (e) => {
          const why = { 2: 'el enlace no es válido', 5: 'no se puede reproducir aquí', 100: 'el vídeo no existe o es privado', 101: 'su autor no deja reproducirlo fuera de YouTube', 150: 'su autor no deja reproducirlo fuera de YouTube' }[e.data] || 'error de YouTube';
          toast(`Música: ${why}. Cambia el enlace en «Música».`, 'warn');
        },
      },
    });
  } catch (e) {
    // Sin conexión (o YouTube bloqueado): la partida sigue, sin música y sin avisos
    console.info('Música: no se pudo cargar YouTube', e?.message || e);
    stop();
  }
}

function setBlocked(b) {
  blocked = b;
  box?.classList.toggle('blocked', b);
}

function change(url) {
  const p = parseYouTube(url);
  if (!p || !player) return;
  current = url;
  if (!ready) {
    stop();
    return syncMusic();
  }
  if (p.list) player.loadPlaylist({ list: p.list, listType: 'playlist', index: 0 });
  else player.loadVideoById(p.id);
}

function stop() {
  try {
    player?.destroy?.();
  } catch {}
  player = null;
  ready = false;
  current = '';
  box?.remove();
  box = null;
}

export function setMusicVolume(v) {
  const vol = Math.max(0, Math.min(100, Math.round(+v || 0)));
  save({ musicVol: vol });
  if (ready) player.setVolume(vol);
}

// ---------- panel «Música» (desde la esquina o el menú de la partida) ----------
A.musicSheet = () => {
  // Si el navegador bloqueó el sonido, este toque sirve para empezar
  if (blocked && ready) {
    player.playVideo();
    setBlocked(false);
  }
  openSheet('music');
};
SHEETS.music = {
  form: true, // con campos: no se redibuja con cada novedad de la red (cortaría el deslizador)
  title: () => 'Música y sonido',
  html: () => {
    const m = musicSettings();
    const fx = sfxVol();
    return `<div class="music-sheet">
      <label class="field"><span><b>Música de fondo</b> <small>Solo en tu móvil. Ahora: ${esc(trackName(game.id) || 'ninguna')}</small></span>${trackSelect('data-ch="musicPick"')}</label>
      <label class="field"><span>Volumen de la música: <b class="music-vol">${m.vol}%</b></span><input type="range" min="0" max="100" step="5" value="${m.vol}" data-in="musicVol" aria-label="Volumen de la música"></label>
      <label class="field"><span>Efectos de sonido: <b class="sfx-vol">${fx}%</b></span><input type="range" min="0" max="100" step="5" value="${fx}" data-in="sfxVol" aria-label="Volumen de los efectos de sonido"></label>
      <p class="hint">La música es de YouTube y suena en su reproductor, pequeño en la esquina. Con «Aleatoria», cada partida una distinta.</p>
      ${blocked ? '<p class="check bad">Tu navegador no deja que suene sola: toca la nota ♪ de la esquina.</p>' : ''}
    </div>`;
  },
};
A.musicPick = (v) => {
  setMusicChoice(v);
  if (player && ready) {
    player.playVideo();
    setBlocked(false);
  }
  render();
};
// Compatibilidad: el interruptor antiguo de «música sí o no»
A.musicOn = (on) => setMusicChoice(on ? RANDOM : NO_MUSIC);
A.musicVol = (v, el) => {
  setMusicVolume(v);
  const b = el?.closest('.field')?.querySelector('.music-vol');
  if (b) b.textContent = `${Math.round(+v)}%`;
};
A.sfxVol = (v, el) => {
  save({ sfxVol: Math.max(0, Math.min(100, Math.round(+v || 0))) });
  const b = el?.closest('.field')?.querySelector('.sfx-vol');
  if (b) b.textContent = `${Math.round(+v)}%`;
};

afterRender.push(syncMusic);
