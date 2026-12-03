"""YouTube simulado para las pruebas: la API del reproductor (iframe_api) y una página vacía para el vídeo.
Lo que la app pide al reproductor queda en window.__yt (volumen, vídeo cargado, si se destruyó).
También simula oEmbed (el título de un vídeo): nada de peticiones reales a YouTube."""
import json
import re

API = r"""
window.__yt = { players: 0, vol: null, played: 0, loads: [], destroyed: 0 };
window.YT = { PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 }, Player: class {
  constructor(el, o) {
    this.o = o; this.st = -1; window.__yt.players++; window.__yt.src = el.src || '';
    setTimeout(() => o.events?.onReady?.({ target: this }), 50);
  }
  setVolume(v) { window.__yt.vol = v; }
  playVideo() { window.__yt.played++; this.st = 1; this.o.events?.onStateChange?.({ target: this, data: 1 }); }
  getPlayerState() { return this.st; }
  loadVideoById(id) { window.__yt.loads.push(id); }
  pauseVideo() { window.__yt.paused = (window.__yt.paused || 0) + 1; this.st = 2; }
  loadPlaylist(p) { window.__yt.loads.push('list:' + p.list); }
  seekTo() {}
  destroy() { window.__yt.destroyed++; }
} };
setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 0);
"""


def is_youtube(u):
    return 'youtube.com/' in u or 'youtube-nocookie.com/' in u or 'ytimg.com/' in u


def handle_youtube(route):
    u = route.request.url
    # oEmbed (título de una pista que se añade a la lista): «Vídeo de prueba <id>»; el vídeo NoTitle0000 no tiene título
    if '/oembed' in u:
        vid = re.search(r'v%3D([\w-]{11})|v=([\w-]{11})', u)
        vid = vid and (vid.group(1) or vid.group(2))
        if not vid or vid == 'NoTitle0000':
            return route.fulfill(status=404, content_type='text/plain', body='Not Found')
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'title': f'Vídeo de prueba {vid}', 'author_name': 'Prueba'}))
    if 'iframe_api' in u:
        return route.fulfill(status=200, content_type='application/javascript', body=API)
    return route.fulfill(status=200, content_type='text/html', body='<!doctype html><body style="background:#000"></body>')


def mock_youtube(ctx):
    ctx.route(is_youtube, handle_youtube)
