// Efectos de sonido de la partida (separados de la música): de momento, el del comandante que entra en el campo.
// El motor avisa con un contador (view.cmdIn); cada móvil lo hace sonar con su volumen de efectos (Ajustes →
// «Efectos de sonido»; a 0 %, en silencio). Si el navegador no deja sonar, no pasa nada.
import { S, afterRender } from './core.js';
import * as store from '../store.js';

export const SFX_CMD = 'assets/audio/Sonido_comandante.mp3';
export const sfxVol = () => {
  const v = +store.settings().sfxVol;
  return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 70;
};

let last = null; // { gid, n } del último aviso visto
let audio = null;

export function playSfx(src = SFX_CMD) {
  const vol = sfxVol();
  if (!vol) return;
  try {
    // Uno solo a la vez: si vuelve a entrar mientras suena, empieza de nuevo
    if (!audio || !audio.src.endsWith(src)) audio = new Audio(src);
    audio.volume = vol / 100;
    audio.currentTime = 0;
    // La música se calla mientras suena (music.js escucha «mesa:sfx»)
    const a = audio;
    const done = () => {
      clearTimeout(a._t);
      document.dispatchEvent(new CustomEvent('mesa:sfx', { detail: { on: false } }));
    };
    a.onended = a.onerror = a.onpause = done;
    clearTimeout(a._t);
    a._t = setTimeout(done, 15000);
    document.dispatchEvent(new CustomEvent('mesa:sfx', { detail: { on: true } }));
    audio.play()?.catch?.(done);
  } catch {}
}

afterRender.push(() => {
  const v = S.room?.view;
  if (!v || S.screen !== 'game') return;
  const n = v.cmdIn?.n || 0;
  const prev = last;
  last = { gid: v.gid, n };
  // Solo lo nuevo de esta partida (al entrar o reconectarse no suena lo que ya pasó)
  if (prev && prev.gid === v.gid && n > prev.n) playSfx();
});
