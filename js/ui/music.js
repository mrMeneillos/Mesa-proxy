// Música de fondo en la partida: el audio de un vídeo (o lista) de YouTube, con su reproductor oficial.
// Solo suena en la pantalla de la partida; al salir se para. Cada jugador lo configura en su móvil
// (Ajustes o «Música» en el menú de la partida): activada, enlace y volumen (20 % por defecto).
// El reproductor se ve pequeño en una esquina, como pide YouTube para sus vídeos incrustados.
import { S, SHEETS, A, toast, openSheet, render, afterRender, topSheet } from './core.js';
import * as store from '../store.js';
import { esc } from '../util.js';

import { DEFAULT_MUSIC, parseYouTube } from '../youtube.js';
export { DEFAULT_MUSIC, parseYouTube };

export const musicSettings = () => {
  const s = store.settings();
  return { on: s.music !== false, url: s.musicUrl || DEFAULT_MUSIC, vol: Number.isFinite(+s.musicVol) ? Math.max(0, Math.min(100, +s.musicVol)) : 20 };
};
const save = (o) => store.saveSettings({ ...store.settings(), ...o });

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
  const m = musicSettings();
  const want = S.screen === 'game' && m.on && !!parseYouTube(m.url);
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
    console.warn('Música', e);
    toast('No se pudo cargar la música de YouTube (¿sin conexión?)', 'warn');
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
  title: () => 'Música de fondo',
  html: () => {
    const m = musicSettings();
    return `<div class="music-sheet">
      <label class="home-lang"><span><b>Música en la partida</b><small>El audio de un vídeo o una lista de YouTube mientras juegas. Solo en tu móvil.</small></span>
        <input type="checkbox" class="switch" data-ch="musicOn" ${m.on ? 'checked' : ''}></label>
      <label class="field"><span>Volumen: <b class="music-vol">${m.vol}%</b></span><input type="range" min="0" max="100" step="5" value="${m.vol}" data-in="musicVol" aria-label="Volumen de la música"></label>
      <form class="music-url" data-submit="musicUrl">
        <label class="field"><span>Enlace de YouTube</span><input name="url" type="text" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(m.url)}" placeholder="https://www.youtube.com/watch?v=…" required></label>
        <div class="row2"><button class="btn primary">Poner esta música</button><button type="button" class="btn" data-a="musicDefault">La de siempre</button></div>
      </form>
      ${blocked ? '<p class="check bad">Tu navegador no deja que suene sola: toca la nota ♪ de la esquina o el botón «Poner esta música».</p>' : ''}
    </div>`;
  },
};
A.musicOn = (on) => {
  save({ music: !!on });
  syncMusic();
};
A.musicVol = (v, el) => {
  setMusicVolume(v);
  const b = el?.closest('.field')?.querySelector('.music-vol');
  if (b) b.textContent = `${Math.round(+v)}%`;
};
A.musicUrl = (f) => {
  const url = f.elements.url.value.trim();
  if (!parseYouTube(url)) return toast('Ese enlace no es de un vídeo o una lista de YouTube', 'err');
  save({ musicUrl: url, music: true });
  if (player && ready) {
    change(url);
    player.playVideo();
    setBlocked(false);
  } else syncMusic();
  toast('Música cambiada');
  render();
};
A.musicDefault = () => {
  save({ musicUrl: DEFAULT_MUSIC });
  syncMusic();
  toast('Música de siempre');
  render();
};

afterRender.push(syncMusic);
