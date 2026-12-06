"""Punto 17b: el tapete se ve entero y no se desplaza. Partida a dos: Ana en el PC (1920 × 1080, anfitriona) y Luis en
el móvil, que pasa por 640 × 360, 844 × 390 y 360 × 740. Con varias filas de permanentes y zona de mando, en cada
tamaño:
· el tapete (el plano 3D, ya transformado) está entero dentro de la pantalla;
· no hay scroll: ni la página ni ningún elemento de la partida con overflow auto o scroll;
· deslizar el dedo (o la rueda del ratón) sobre el tapete no lo mueve;
· en el centro de la vida, de la zona de mando, del cementerio y de la biblioteca está ese elemento (no la mano ni
  la barra de arriba);
· un toque en un hueco de la mano o de la barra llega al campo (punto 17).
Uso: python3 tests/e2e/tapete.py (como run.py).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(os.path.join(HERE, 'interfaz.py'), encoding='utf-8').read().split("\nif __name__ == '__main__':")[0])

SHOTS = '/tmp/shots-tapete'
os.makedirs(SHOTS, exist_ok=True)

# El tapete principal (el tuyo, o los dos lados) y lo que hay que poder tocar
MAT_JS = r"""() => {
  const pl = document.querySelector('#app .mesa3d:has(.side.mine) > .plane');
  const r = pl.getBoundingClientRect();
  const se = document.scrollingElement;
  // Elementos de la partida que se pueden desplazar y tienen algo que desplazar (salvo los paneles con listas largas
  // que se abren encima: el menú ☰, la pila abierta, la guía y la carta ampliada)
  const scrollers = [...document.querySelectorAll('#app .game, #app .game *')].filter((e) => {
    if (e.closest('.drawer, .stackp, .guide, .zoomv')) return false;
    const cs = getComputedStyle(e);
    return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1 && e.getClientRects().length;
  }).map((e) => e.className.toString().slice(0, 60));
  const hits = {};
  // En horizontal y en el PC (disposición «Arena») la vida, el mando y las pilas son capas planas encima del tapete
  for (const [k, sel] of Object.entries({ vida: ':is(.side.mine .avatar, .mhud .por) .life', mando: ':is(.side.mine, .mhud) .zpile.z-command', cementerio: ':is(.side.mine, .mpiles) .zpile.z-graveyard', biblioteca: ':is(.side.mine, .mpiles) .zpile.z-library' })) {
    const el = document.querySelector('#app ' + sel);
    if (!el) { hits[k] = 'no está'; continue; }
    const b = el.getBoundingClientRect();
    const h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    hits[k] = el.contains(h) ? 'ok' : (h ? (h.closest('.hand') ? 'la mano' : h.closest('.hud, .hud-r, .g-top, .g-bar, .mebar') ? 'una barra' : h.className.toString().slice(0, 40)) : 'nada');
  }
  return { ar: !!document.querySelector('#app .game.ar2'), r: [r.left, r.top, r.right, r.bottom], vw: innerWidth, vh: innerHeight, page: [se.scrollHeight, se.clientHeight, se.scrollTop], scrollers, hits,
    tops: [...document.querySelectorAll('#app *')].filter((e) => e.scrollTop || e.scrollLeft).length };
}"""


def check(p, tag):
    """Comprueba el tapete de p en su tamaño actual y saca la captura."""
    p.wait_for_function("!document.getAnimations().some((a) => a instanceof CSSTransition)", timeout=5000)
    time.sleep(0.5)
    m = p.evaluate(MAT_JS)
    l, t, r, b = m['r']
    if m['ar']:
        # Disposición «Arena»: el plano llena la pantalla de arriba abajo y, como la perspectiva estrecha su borde de
        # arriba, es algo más ancho que ella (sus lados de abajo quedan fuera, sin nada que tocar)
        assert t >= -1.5 and b <= m['vh'] + 1.5 and abs(b - m['vh']) < 2 and abs(t) < 2 and l <= 0.5 and r >= m['vw'] - 0.5, (tag, 'el tapete no llena la pantalla', m['r'], m['vw'], m['vh'])
    else:
        assert l >= -0.5 and t >= -0.5 and r <= m['vw'] + 0.5 and b <= m['vh'] + 0.5, (tag, 'el tapete se sale de la pantalla', m['r'], m['vw'], m['vh'])
    assert m['page'][0] <= m['page'][1] and m['page'][2] == 0, (tag, 'la página se desplaza', m['page'])
    assert not m['scrollers'], (tag, 'hay elementos con scroll', m['scrollers'])
    assert all(v == 'ok' for v in m['hits'].values()), (tag, 'algo tapa la vida, el mando o las pilas', m['hits'])
    # Deslizar sobre el tapete no lo mueve
    before = m['r']
    cx, cy = (l + r) / 2, t + (b - t) * 0.45
    if getattr(p, 'mobile', False):
        cdp = p.context.new_cdp_session(p)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': cx, 'y': cy}]})
        for k in range(1, 9):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': cx + k * 4, 'y': cy - k * 18}]})
            time.sleep(0.02)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        cdp.detach()
    else:
        p.mouse.move(cx, cy)
        p.mouse.wheel(0, 600)
    time.sleep(0.5)
    close_sheets(p)
    after = p.evaluate(MAT_JS)
    assert all(abs(a - c) < 1 for a, c in zip(before, after['r'])), (tag, 'el tapete se ha movido', before, after['r'])
    assert after['tops'] == 0 and after['page'][2] == 0, (tag, 'algo se ha desplazado', after)
    # Punto 17: un hueco de la barra de arriba y uno al lado de la mano llegan al campo
    gaps = p.evaluate(r"""() => {
      const out = [];
      const field = (h) => !!h && !h.closest('.hud, .hud-r, .hand, .g-top, .g-bar, .mebar, .pbar') ;
      const hand = document.querySelector('#app .hand');
      const slots = [...hand.querySelectorAll('.hslot')].map((s) => s.getBoundingClientRect());
      const hb = hand.getBoundingClientRect();
      const left = Math.min(...slots.map((s) => s.left));
      // (en el PC la mano asoma desde el borde: parte de su caja queda fuera de la pantalla)
      out.push(field(document.elementFromPoint(Math.max(2, left - 20), Math.min(hb.bottom, innerHeight) - 30)));
      // El hueco más ancho entre los botones de la barra de arriba (en el centro de su altura)
      const hud = document.querySelector('#app :is(.hud, .g-top)').getBoundingClientRect();
      const rs = [...document.querySelectorAll('#app :is(.hud, .hud-r) > *, #app .g-top > :not(.g-title), #music, #app .otabs, #app .ophud > .por, #app .ophud .ohand')]
        .map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height && r.top < hud.top + 30).sort((a, b) => a.left - b.left);
      let best = null;
      for (let i = 1; i < rs.length; i++) {
        const l = Math.max(...rs.slice(0, i).map((r) => r.right));
        const w = rs[i].left - l;
        if (w > 8 && (!best || w > best.w)) best = { w, x: l + w / 2 };
      }
      out.push(!!best && field(document.elementFromPoint(best.x, hud.top + 6)));
      return out;
    }""")
    assert all(gaps), (tag, 'un hueco de la mano o de la barra no llega al campo', gaps)
    shot(p, f'tapete-{tag}')
    print(f'  {tag}: tapete {[round(x) for x in m["r"]]} en {m["vw"]} × {m["vh"]}', flush=True)


def run_mat(browser):
    step('Tapete entero y sin desplazarse: 640 × 360, 844 × 390 y 360 × 740 (Luis) y 1920 × 1080 (Ana)')
    ana = page_for(browser, 'Ana', 1920, 1080, False)
    luis = page_for(browser, 'Luis', 640, 360, True)
    PS[:] = [ana, luis]
    for p in PS:
        import_deck(p, DECK_UI, 'Interfaz')
    code = create_room(ana, 'Interfaz (60)', rules=False)
    join(luis, code, 'Interfaz (60)')
    start(ana, PS)
    # Varias filas: criaturas, otros permanentes y tierras; y una carta en la zona de mando de cada uno
    for who in ('Luis', 'Ana'):
        for n in ('Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Grizzly Bears', 'Treasure Cruise', 'Forest', 'Forest', 'Mountain', 'Mountain'):
            put(ana, who, n, 'battlefield')
        put(ana, who, 'Serra Angel', 'command')
        put(ana, who, 'Lightning Bolt', 'graveyard')
    for p in PS:
        close_sheets(p)
    for w, h in ((640, 360), (844, 390), (360, 740)):
        luis.set_viewport_size({'width': w, 'height': h})
        luis.wait_for_selector('#app .game.tall' if h > w else '#app .game.arena')
        time.sleep(0.8)
        check(luis, f'movil-{w}x{h}')
    check(ana, 'pc-1920x1080')
    # Al girar el móvil otra vez (y volver), sigue entero
    luis.set_viewport_size({'width': 844, 'height': 390})
    luis.wait_for_selector('#app .game.arena')
    time.sleep(0.8)
    check(luis, 'movil-844x390-girado')
    for p in PS:
        p.context.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        bad = run_mat(browser)
        browser.close()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
