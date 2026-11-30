// Lectura de enlaces de YouTube (sin DOM, para poder probarla con node --test)
export const DEFAULT_MUSIC = 'https://www.youtube.com/watch?v=B_OB2ExizMM';

// Saca el vídeo y la lista de un enlace de YouTube (watch, youtu.be, shorts, embed, music.youtube…).
// Las «mezclas» automáticas (listas RD…) no se pueden incrustar: se usa solo el vídeo, en bucle.
export function parseYouTube(url) {
  const s = String(url || '').trim();
  if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return { id: s, list: null };
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/)?.[1] || null;
  } else return null;
  let list = u.searchParams.get('list');
  if (list && (/^RD/.test(list) || !/^[\w-]{10,}$/.test(list))) list = null;
  if (id && !/^[\w-]{11}$/.test(id)) id = null;
  if (!id && !list) return null;
  return { id, list };
}
