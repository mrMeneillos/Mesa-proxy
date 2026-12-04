// Música de fondo en la partida: el audio de un vídeo de YouTube, con su reproductor oficial (IFrame Player API).
// No se descarga ni se extrae el audio. Solo suena en la pantalla de la partida (en la de inicio, nada); al salir se
// para. Es de cada jugador y no se sincroniza por la red.
// - Un circulito siempre visible junto al menú ☰ (#music): es el propio reproductor, con el vídeo recortado dentro.
//   Sin música, el circulito sigue ahí (con la nota) para abrir sus opciones.
// - Al tocarlo se despliega debajo un panel (#musicPop): la pista que suena, anterior, pausa, siguiente, aleatoria,
//   el volumen de 1 en 1 % y «Gestionar lista de música» (Ajustes > Sonido).
// - La lista es editable (Ajustes > Sonido): al empezar cada partida suena una pista al azar, sin repetir la
//   anterior. Con la lista vacía o «Sin música», no suena nada. Si un vídeo no se puede reproducir, se salta al
//   siguiente y la pista queda marcada en la lista.
// - Mientras suena el audio del comandante (sfx.js), la música se calla.
// Sin conexión, la partida sigue sin música y sin avisos.
import { S, SHEETS, A, toast, openSheet, render, afterRender, escClosers } from './core.js';
import * as store from '../store.js';
import { esc } from '../util.js';
import { ico, iconBtn } from './iconos.js';
import { DEFAULT_MUSIC, parseYouTube, TRACKS, RANDOM, NO_MUSIC, normList, defaultList, pickFromList, addTrack } from '../youtube.js';
import { sfxVol } from './sfx.js';
import { factorMusica, pasoFundido, volumenMusica } from '../charla.js';
export { DEFAULT_MUSIC, parseYouTube };

// ---------- lista de música (localStorage: mtgprox.musicList) ----------
// Quien tenía un enlace propio (ajuste antiguo «musicUrl») lo encuentra al final de la lista.
export function musicList() {
  const saved = store.get('musicList', null);
  if (saved) return normList(saved);
  const list = defaultList();
  const old = store.settings().musicUrl;
  if (old) {
    const r = addTrack(list, old, 'Mi enlace');
    if (r.list) return r.list;
  }
  return list;
}
export function saveMusicList(list) {
  store.set('musicList', normList(list));
}

// choice: «random» (al azar de la lista) u «off». Una pista concreta del ajuste antiguo sigue sonando si está en la lista.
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

// La pista de esta partida: se elige una vez por partida (al azar de la lista, sin repetir la de la anterior)
let game = { gid: null, id: null };
function nowUrl() {
  return game.id ? `https://www.youtube.com/watch?v=${game.id}` : '';
}
function chooseFor(choice, last) {
  if (choice === NO_MUSIC) return null;
  const list = musicList();
  if (choice !== RANDOM && list.some((t) => t.id === choice)) return choice;
  return pickFromList(list, last);
}
function trackForGame() {
  const gid = S.room?.view?.gid || null;
  if (!gid) return null;
  if (game.gid !== gid) {
    game = { gid, id: chooseFor(musicSettings().choice, store.get('lastTrack', null)) };
    if (game.id) store.set('lastTrack', game.id);
  }
  return game.id;
}
// Cambia la elección (desde Ajustes): suena ya la nueva
export function setMusicChoice(choice) {
  const c = choice === NO_MUSIC || choice === RANDOM || TRACKS.some((t) => t.id === choice) || musicList().some((t) => t.id === choice) ? choice : RANDOM;
  save({ musicTrack: c, music: c !== NO_MUSIC });
  if (game.gid) {
    game.id = c === NO_MUSIC ? null : game.id && c === RANDOM ? game.id : chooseFor(c, game.id || store.get('lastTrack', null));
    if (game.id) store.set('lastTrack', game.id);
  }
  syncMusic();
}
export const trackName = (id) => musicList().find((t) => t.id === id)?.name || TRACKS.find((t) => t.id === id)?.name || '';
// El desplegable de Ajustes: «Aleatoria de la lista» o «Sin música»
export const trackSelect = (attr) => {
  const c = musicSettings().choice;
  const opt = (v, t, sel) => `<option value="${v}" ${sel ? 'selected' : ''}>${esc(t)}</option>`;
  return `<select ${attr} aria-label="Música en cada partida">${opt(RANDOM, 'Aleatoria de la lista', c !== NO_MUSIC)}${opt(NO_MUSIC, 'Sin música', c === NO_MUSIC)}</select>`;
};

let api = null; // promesa de la API de YouTube
let player = null;
let ready = false;
let current = ''; // enlace que está sonando
let blocked = false; // el navegador no dejó empezar sin un toque
let paused = false;
let ducked = false; // callada mientras suena el comandante
let box = null;
let pop = null;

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

// Llamado tras cada render: el circulito en la partida (siempre) y la música según los ajustes
export function syncMusic() {
  if (S.screen !== 'game') {
    closePop();
    stop();
    box?.remove();
    box = null;
    return;
  }
  container();
  place();
  const id = trackForGame();
  const m = { ...musicSettings(), url: nowUrl() };
  const want = !!id && !!parseYouTube(m.url);
  box.classList.toggle('silent', !want);
  if (!want) return stopPlayer();
  if (current === m.url && box.querySelector('iframe')) return; // ya suena (o está cargando) esta
  if (current && ready) return change(m.url);
  if (current) stopPlayer();
  start(m);
}

// El circulito va encima del hueco que le deja la barra de arriba (.music-slot). El iframe no se mueve de sitio en el
// DOM (moverlo lo recargaría y cortaría la música): solo cambia su posición fija.
function place() {
  if (!box) return;
  const r = document.querySelector('#app .music-slot')?.getBoundingClientRect();
  box.style.top = r ? `${Math.round(r.top)}px` : '';
  box.style.left = r ? `${Math.round(r.left)}px` : '';
  box.classList.toggle('free', !r);
  if (pop) placePop();
}
addEventListener('resize', () => requestAnimationFrame(place));

function container() {
  if (box?.isConnected) return box;
  box = document.createElement('div');
  box.id = 'music';
  box.innerHTML = `<div class="music-frame"></div><button class="music-tap" data-a="musicPop" aria-label="Música" aria-expanded="false">${ico('music', 'music-note')}</button>`;
  document.body.appendChild(box);
  return box;
}

function embedUrl(p) {
  const q = new URLSearchParams({ enablejsapi: '1', autoplay: '1', playsinline: '1', controls: '0', rel: '0', origin: location.origin, loop: '1', playlist: p.id });
  return `https://www.youtube.com/embed/${p.id}?${q}`;
}

async function start(m) {
  const p = parseYouTube(m.url);
  if (!p?.id) return;
  current = m.url;
  ready = false;
  blocked = false;
  paused = false;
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
          lastVol = volNow();
          e.target.setVolume(lastVol);
          e.target.playVideo();
          // Si el navegador no deja sonar sin tocar la pantalla, se pide un toque
          setTimeout(() => {
            const st = player?.getPlayerState?.();
            if (player && !paused && st !== 1 && st !== 3) setBlocked(true);
          }, 2500);
        },
        onStateChange: (e) => {
          if (e.data === 1) setBlocked(false);
          // Fin del vídeo: vuelve a empezar
          if (e.data === 0) {
            e.target.seekTo?.(0);
            e.target.playVideo();
          }
        },
        onError: (e) => {
          const why = { 2: 'el enlace no es válido', 5: 'no se puede reproducir aquí', 100: 'el vídeo no existe o es privado', 101: 'su autor no deja reproducirlo fuera de YouTube', 150: 'su autor no deja reproducirlo fuera de YouTube' }[e.data] || 'error de YouTube';
          skipBroken(why);
        },
      },
    });
  } catch (e) {
    // Sin conexión (o YouTube bloqueado): la partida sigue, sin música y sin avisos
    console.info('Música: no se pudo cargar YouTube', e?.message || e);
    stopPlayer();
  }
}

// Un vídeo que no se puede reproducir: se marca en la lista y se salta al siguiente que se pueda
function skipBroken(why) {
  const list = musicList();
  const bad = game.id;
  const i = list.findIndex((t) => t.id === bad);
  if (i >= 0) {
    list[i] = { ...list[i], bad: why };
    saveMusicList(list);
  }
  const rest = list.filter((t) => !t.bad);
  if (!rest.length) {
    toast(`Música: ${why}. No queda ninguna pista que se pueda reproducir.`, 'warn');
    game.id = null;
    return syncMusic();
  }
  const nxt = rest.find((t, k) => list.indexOf(t) > i) || rest[0];
  toast(`Música: «${list[i]?.name || 'la pista'}»: ${why}. Se salta a la siguiente.`, 'warn');
  playId(nxt.id);
}

function setBlocked(b) {
  blocked = b;
  box?.classList.toggle('blocked', b);
}

function change(url) {
  const p = parseYouTube(url);
  if (!p?.id || !player) return;
  current = url;
  if (!ready) {
    stopPlayer();
    return syncMusic();
  }
  player.loadVideoById(p.id);
  paused = false;
}

function stopPlayer() {
  try {
    player?.destroy?.();
  } catch {}
  player = null;
  ready = false;
  lastVol = -1;
  current = '';
  paused = false;
  box?.querySelector('.music-frame')?.replaceChildren();
}
function stop() {
  stopPlayer();
}

export function setMusicVolume(v) {
  const vol = Math.max(0, Math.min(100, Math.round(+v || 0)));
  save({ musicVol: vol });
  applyVol();
  return vol;
}

// Cambia la pista que suena ahora (anterior, siguiente, aleatoria)
function playId(id) {
  if (!id) return;
  game.id = id;
  store.set('lastTrack', id);
  if (musicSettings().choice === NO_MUSIC) save({ musicTrack: RANDOM, music: true });
  syncMusic();
  if (pop) paintPop();
}
function step(d) {
  const list = musicList().filter((t) => !t.bad);
  if (!list.length) return;
  const i = list.findIndex((t) => t.id === game.id);
  playId(list[(i + d + list.length) % list.length].id);
}

// ---------- silencio durante el audio del comandante (sfx.js avisa al empezar y al acabar) ----------
document.addEventListener('mesa:sfx', (e) => {
  ducked = e.detail?.on === true;
  applyVol();
});

// ---------- la música baja al 30 % mientras alguien habla en el chat de voz (voz.js avisa con «mesa:voz-habla») ----------
// Baja deprisa y vuelve con un fundido suave (js/charla.js: factorMusica, pasoFundido). Se puede quitar en Ajustes ›
// Sonido («Bajar la música cuando alguien habla»). El silencio del comandante manda sobre esto.
let vozHabla = false;
let factor = 1;
let fadeT = 0;
let lastVol = -1;
const volNow = () => volumenMusica({ vol: musicSettings().vol, factor, comandante: ducked });
function applyVol() {
  if (!ready || !player) return;
  const v = volNow();
  if (v === lastVol) return;
  lastVol = v;
  try {
    player.setVolume(v);
  } catch {}
}
function fade() {
  if (fadeT) return;
  let t = performance.now();
  fadeT = setInterval(() => {
    const now = performance.now();
    const goal = factorMusica({ alguienHabla: vozHabla, bajar: store.settings().vozDuck !== false });
    factor = pasoFundido(factor, goal, now - t);
    t = now;
    applyVol();
    if (factor === goal) {
      clearInterval(fadeT);
      fadeT = 0;
    }
  }, 50);
}
document.addEventListener('mesa:voz-habla', (e) => {
  vozHabla = e.detail?.on === true;
  fade();
});

// ---------- panel flotante de la música (debajo del circulito) ----------
function placePop() {
  const r = box?.getBoundingClientRect();
  if (!pop || !r) return;
  pop.style.top = `${Math.round(r.bottom + 8)}px`;
  const left = Math.min(Math.round(r.left), innerWidth - pop.offsetWidth - 8);
  pop.style.left = `${Math.max(8, left)}px`;
}
function paintPop() {
  if (!pop) return;
  const m = musicSettings();
  const on = !!game.id && m.on;
  const name = on ? trackName(game.id) || 'Pista sin nombre' : musicList().length ? 'Sin música' : 'Sin música: la lista está vacía';
  pop.innerHTML = `<p class="mp-now"><small>${on ? 'Sonando' : 'Música'}</small><b>${esc(name)}</b></p>
    <div class="mp-row">${iconBtn('prev', 'Anterior', 'data-a="musicPrev"')}${iconBtn(on && !paused ? 'pause' : 'play', on && !paused ? 'Pausa' : 'Reproducir', 'data-a="musicPlay"')}${iconBtn('next', 'Siguiente', 'data-a="musicNext"')}${iconBtn('shuffle', 'Pista aleatoria', 'data-a="musicShuffle"')}</div>
    <div class="mp-row mp-vol">${iconBtn('minus', 'Bajar volumen', 'data-a="musicVolStep" data-d="-1"')}<output class="mp-v" aria-live="polite" aria-label="Volumen de la música">${m.vol} %</output>${iconBtn('plus', 'Subir volumen', 'data-a="musicVolStep" data-d="1"')}</div>
    <button class="btn block mp-manage" data-a="musicManage">${ico('list')} Gestionar lista de música</button>`;
}
export function closePop() {
  if (!pop) return false;
  pop.remove();
  pop = null;
  box?.classList.remove('open');
  box?.querySelector('.music-tap')?.setAttribute('aria-expanded', 'false');
  return true;
}
export const musicPopOpen = () => !!pop;
A.musicPop = () => {
  // Si el navegador bloqueó el sonido, este toque sirve para empezar
  if (blocked && ready) {
    player.playVideo();
    setBlocked(false);
  }
  if (closePop()) return;
  pop = document.createElement('div');
  pop.id = 'musicPop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Música');
  document.body.appendChild(pop);
  paintPop();
  placePop();
  box?.classList.add('open');
  box?.querySelector('.music-tap')?.setAttribute('aria-expanded', 'true');
};
// Tocar fuera del panel (y del circulito) lo cierra
document.addEventListener(
  'pointerdown',
  (e) => {
    if (pop && !e.target.closest?.('#musicPop, #music')) closePop();
  },
  true
);
A.musicPrev = () => step(-1);
A.musicNext = () => step(1);
A.musicShuffle = () => playId(pickFromList(musicList(), game.id));
A.musicPlay = () => {
  if (!game.id || !musicSettings().on) {
    save({ musicTrack: RANDOM, music: true });
    game.id = game.id || pickFromList(musicList(), store.get('lastTrack', null));
    syncMusic();
    return paintPop();
  }
  if (!ready) return;
  if (paused) {
    player.playVideo();
    paused = false;
  } else {
    player.pauseVideo?.();
    paused = true;
  }
  paintPop();
};
A.musicVolStep = (ds) => {
  setMusicVolume(musicSettings().vol + parseInt(ds.d, 10));
  const o = pop?.querySelector('.mp-v');
  if (o) o.textContent = `${musicSettings().vol} %`;
};
// «Gestionar lista de música»: Ajustes > Sonido (o, si aún no está, la hoja de música)
A.musicManage = () => {
  closePop();
  if (A.openSettings) A.openSettings({ tab: 'sonido' });
  else openSheet('music');
};
escClosers.push({ p: 4, fn: closePop });

// ---------- compatibilidad: hoja «Música y sonido» (menú de la partida en vertical) ----------
A.musicSheet = () => {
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
      <label class="field"><span><b>Música en cada partida</b> <small>Solo en tu móvil. Ahora: ${esc(trackName(game.id) || 'ninguna')}</small></span>${trackSelect('data-ch="musicPick"')}</label>
      <label class="field"><span>Volumen de la música: <b class="music-vol">${m.vol}%</b></span><input type="range" min="0" max="100" step="1" value="${m.vol}" data-in="musicVol" aria-label="Volumen de la música"></label>
      <label class="field"><span>Efectos de sonido: <b class="sfx-vol">${fx}%</b></span><input type="range" min="0" max="100" step="5" value="${fx}" data-in="sfxVol" aria-label="Volumen de los efectos de sonido"></label>
      <p class="hint">La música es de YouTube y suena en su reproductor, el circulito de arriba. En cada partida, una pista al azar de tu lista.</p>
      ${blocked ? '<p class="check bad">Tu navegador no deja que suene sola: toca el circulito de la música.</p>' : ''}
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
