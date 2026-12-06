"""Pantalla de partida rediseñada (docs/planos/planos-interfaz.html) con tres jugadores: Ana en el PC (1920 × 1080, con
ratón; es la anfitriona) y Luis y Marta en el móvil en horizontal (640 × 360, táctil).

Comprueba:
· el menú ☰ (empieza oculto, se abre con ☰ y se cierra con Esc, tocando fuera y con ✕), su contenido, y que rendirse y
  salir piden confirmación y hacen lo esperado (salir: se puede volver a entrar con el mismo código);
· el circulito de la música siempre visible (con el menú cerrado y abierto y con el panel derecho minimizado), que
  despliega y pliega sus opciones;
· el panel derecho minimizado (Robar y la acción principal siguen visibles y funcionan) y ampliado;
· el botón de la acción principal: el icono de la SIGUIENTE fase con «›» y su nombre en aria-label; tooltip en el PC
  y nombre con pulsación larga en el móvil (sin activarlo);
· la pregunta del mulligan en una pastilla (centrada en el PC; en el móvil, a la derecha junto al botón del panel);
· en el PC: pasar el ratón por una carta pagable la eleva e ilumina sus fuentes; con una no pagable no pasa nada; un
  clic la enseña en grande, otro clic la oculta; el doble clic la lanza;
· en el móvil: el primer toque la eleva, el segundo la lanza y mantenerla pulsada la enseña en grande; ninguna carta
  de la mano queda en los 20 px de abajo;
· el botón de ayuda de la fase, junto al del panel: enseña la fase, su texto y se actualiza al cambiar de fase;
· avisos de acciones fuera de fase con 3 jugadores (tierra en el turno de otro, conjuro con la pila llena, robar fuera
  del paso de robar, un instantáneo que no avisa) y que no se bloquea nada;
· efectos globales: todos ven el resultado y la notificación, un solo «Deshacer» lo revierte y ningún mensaje lleva
  cartas de manos o bibliotecas;
· reversos personalizados: una imagen subida llega a los demás y todas las cartas boca abajo de ese jugador la usan;
  con «Ver reversos personalizados: No», el color del jugador; el mensaje no lleva datos de ninguna carta;
· Esc cierra, por orden: la carta ampliada, los ajustes, la ayuda, la música y el menú;
· capturas en 640 × 360 y 1920 × 1080 sin solapes entre los botones de las esquinas, la fase, la música y la mano.
Uso: python3 tests/e2e/interfaz.py (con los servidores de prueba en marcha, como run.py). run.py también la lanza.
"""
import base64
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
_cwd = os.getcwd()
os.chdir(HERE)
exec(open(os.path.join(HERE, 'rules.py'), encoding='utf-8').read().split('\nwith sync_playwright() as pw:')[0])
os.chdir(_cwd)
from ui import VISIBLE_JS, hand_loc, hand_click, hand_point, touch_hold, arena, open_drawer, close_drawer, open_settings, no_overlap, undo_btn  # noqa: E402

SHOTS = '/tmp/shots-interfaz'
os.makedirs(SHOTS, exist_ok=True)
DECK_UI = """Deck
4 Lightning Bolt
4 Serra Angel
4 Grizzly Bears
4 Treasure Cruise
4 Llanowar Elves
4 Fog
18 Mountain
18 Forest
"""
# Espía: guarda en window.__rx todo lo que llega por el canal de datos (como en mesa3d.py)
SPY = """(() => {
  window.__rx = [];
  const dec = new TextDecoder();
  const rec = (e) => { try { const d = e.data; if (typeof d === 'string') window.__rx.push(d); else if (d instanceof ArrayBuffer || ArrayBuffer.isView(d)) window.__rx.push(dec.decode(d)); } catch {} };
  const d = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage');
  Object.defineProperty(RTCDataChannel.prototype, 'onmessage', { configurable: true, get() { return d.get.call(this); },
    set(fn) { d.set.call(this, fn ? function (e) { rec(e); return fn.call(this, e); } : fn); } });
  const add = RTCDataChannel.prototype.addEventListener;
  RTCDataChannel.prototype.addEventListener = function (t, fn, o) {
    if (t === 'message' && typeof fn === 'function') { const f = fn; fn = function (e) { rec(e); return f.call(this, e); }; }
    return add.call(this, t, fn, o);
  };
})();"""
RX_JS = """() => { const parts = {}; const out = [];
  for (const raw of window.__rx) { let m; try { m = JSON.parse(raw); } catch { out.push(raw); continue; }
    if (m && m.t === 'part') { (parts[m.id] ||= [])[m.i] = m.d; if (parts[m.id].filter((x) => x != null).length === m.n) out.push(parts[m.id].join('')); }
    else out.push(raw); }
  return out; }"""
TOASTS = """window.addEventListener('DOMContentLoaded', () => { window.__toasts = []; if (!document.getElementById('toasts')) return; new MutationObserver(() => { document.querySelectorAll('#toasts .toast').forEach((t) => { if (!t.dataset.seen) { t.dataset.seen = 1; window.__toasts.push(t.textContent); } }); }).observe(document.getElementById('toasts'), { childList: true }); });"""
PS = []
_until = until


def until(fn, timeout=10, msg=''):  # noqa: F811
    """Como el de rules.py, pero si falla guarda capturas y lo último de cada móvil (avisos y registro)."""
    try:
        return _until(fn, timeout, msg)
    except AssertionError:
        for p in PS:
            try:
                shot(p, f'FALLO-{p.name}')
                print(f'  [{p.name}] avisos:', p.evaluate('(window.__toasts || []).slice(-6)'), flush=True)
            except Exception:
                pass
        try:
            print('  registro:', PS[0].evaluate("window.__mesa.S.room.game.log.slice(-8).map((e) => e.m + (e.ow ? ' [ow]' : ''))"), flush=True)
        except Exception:
            pass
        raise


def step(msg):
    print('·', msg, flush=True)


def page_for(browser, name, w, h, mobile):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile, locale='es-ES')
    # Las pruebas juegan con «Aplicar las reglas» y «Automatizaciones» (en la app salen desactivadas por defecto)
    ctx.add_init_script("for (const k of ['reglasOn', 'autoOn']) if (localStorage.getItem('mtgprox.' + k) === null) localStorage.setItem('mtgprox.' + k, 'true')")
    ctx.add_init_script(f"if (!localStorage.getItem('mtgprox.settings')) localStorage.setItem('mtgprox.settings', JSON.stringify({json.dumps(dict(NET, name=name))}))")
    ctx.add_init_script(SPY)
    ctx.add_init_script(TOASTS)
    ctx.route(lambda u: '.scryfall.' in u or 'mymemory' in u or 'fonts.g' in u or 'images.unsplash.com' in u, handle)
    mock_youtube(ctx)
    p = ctx.new_page()
    p.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(f'[{name}] {m.text}'))
    p.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR {e}'))
    p.goto(BASE)
    p.name = name
    p.mobile = mobile
    pages[name] = p
    return p


def GF(host):
    """La partida entera en el anfitrión (con las manos y las bibliotecas)."""
    return host.evaluate('() => JSON.parse(JSON.stringify(window.__mesa.S.room.game))')


def do(p, action):
    """Una acción de la partida desde ese móvil (la misma vía que usan los botones), para preparar la mesa."""
    p.evaluate('(a) => window.__mesa.S.room.do(a)', action)
    time.sleep(0.3)


def find(host, pid, zone, name, skip=()):
    g = GF(host)
    for iid in g['zones'][pid][zone]:
        if iid in skip:
            continue
        nm = host.evaluate('(id) => window.__mesa.S.room.getDef(id)?.name', g['cards'][iid]['def'])
        if nm == name:
            return iid
    return None


def put(host, who, name, to):
    """Mueve una carta de la biblioteca (o de la mano) de un jugador a otra zona, desde su móvil."""
    pid = pid_of(host, who)
    iid = find(host, pid, 'library', name) or (find(host, pid, 'hand', name) if to != 'hand' else None)
    assert iid, f'{who} no tiene {name}'
    do(pages[who], {'type': 'move', 'iid': iid, 'to': to})
    return iid


def toasts(p):
    return p.evaluate('window.__toasts || []')


def reset_toasts(*ps):
    for p in ps:
        p.evaluate('window.__toasts = []')


def box(p, sel):
    return p.locator(sel).first.bounding_box()


def phase_k(host):
    return host.evaluate('() => { const g = window.__mesa.S.room.game; return g.turn.phase; }')


def pass_turn(host):
    """Pasa el turno de quien juega ahora (con las acciones de siempre) y resuelve lo que se pregunte (descartarse)."""
    st = G(host)
    n = st['turn']['n']
    act = pages[active_name(host)]
    do(act, {'type': 'endTurn'})

    def done():
        for p in PS:
            handle_pending(p)
        return G(host)['turn']['n'] > n
    until(done, 15, 'el turno no pasa')
    time.sleep(0.3)


def turn_of(host, who):
    for _ in range(6):
        if active_name(host) == who:
            return
        pass_turn(host)
    assert active_name(host) == who


def to_main1(host, p):
    """Lleva al jugador activo a su fase principal 1 (con las acciones de siempre)."""
    for _ in range(4):
        if phase_k(host) >= 3:
            break
        do(p, {'type': 'next'})
    until(lambda: phase_k(host) == 3, 5, 'fase principal 1')
    time.sleep(0.4)


def view_rival(p, host, name):
    """Enseña el lado de ese rival enfrente (con su pestaña, si hay varios rivales)."""
    rid = pid_of(host, name)
    tab = p.locator(f'#app .otabs .tab[data-id="{rid}"]')
    if tab.count() and p.locator(f'#app :is(.ophud, .rival)[data-id="{rid}"]').count() == 0:
        tab.click()
    p.wait_for_selector(f'#app :is(.ophud, .rival)[data-id="{rid}"]', timeout=4000)


def visible_on_top(p, sel):
    """El elemento se ve y nada lo tapa en su centro."""
    return p.evaluate(
        """(s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return false; const st = getComputedStyle(e);
          if (st.visibility === 'hidden' || +st.opacity === 0) return false;
          const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); }""",
        sel,
    )


def png_bytes(w=63, h=88, rgb=(200, 40, 160)):
    """Una imagen PNG lisa (para subirla como reverso)."""
    raw = b''.join(b'\x00' + bytes(rgb) * w for _ in range(h))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


def finish_cast(p, done, msg):
    """Tras «Lanzar»: acepta las preguntas, «Seguir» en el pago, «Lanzar igualmente» sin maná y los efectos."""
    t0 = time.time()
    while time.time() - t0 < 10:
        if done():
            return
        if p.locator('#dialog.open').count():
            dialog(p, True)
        elif p.locator('#sheet [data-a=payGo]').count():
            sheet_btn(p, 'Seguir')
        elif p.locator('#sheet .nomana').count():
            sheet_btn(p, 'Lanzar igualmente (se avisa a todos)')
        elif p.locator('#sheet .fxl').count():
            handle_fx(p)
        elif p.locator('#sheet.open').count() and p.locator('#sheet').get_by_role('button', name='Lanzar', exact=True).count():
            sheet_btn(p, 'Lanzar')
        time.sleep(0.3)
    until(done, 1, msg)


def card_menu(p, name):
    """Abre el menú de una carta de la mano (clic derecho) y comprueba que es el de esa carta."""
    p.evaluate("window.__evlog = []; for (const t of ['pointerover','pointerdown','pointerup','contextmenu','click']) document.addEventListener(t, (e) => window.__evlog.push(t + ':' + (e.target.closest?.('[data-i]')?.dataset.i || e.target.className) + ':' + e.clientX + ',' + e.clientY), true)")
    for _ in range(3):
        close_sheets(p)
        time.sleep(0.3)  # la mano se recoloca al salir una carta
        hand_click(p, name, button='right')
        try:
            p.wait_for_selector('#sheet.open .card-detail', timeout=4000)
            if name in p.inner_text('#sheet .sheet-h'):
                return
        except Exception:
            pass
    shot(p, 'FALLO-menu')
    print('DEBUG', p.evaluate('window.__evlog'), hand_loc(p, name).get_attribute('data-i'), flush=True)
    raise AssertionError(f'no se abre el menú de {name}: {p.inner_text("#sheet .sheet-h") if p.locator("#sheet.open").count() else "-"}')


def tap_center(p, loc):
    b = loc.bounding_box()
    p.touchscreen.tap(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)


def hidden_iids_of_others(host, pid):
    g = GF(host)
    out = []
    for other in g['players']:
        if other['id'] != pid:
            out += g['zones'][other['id']]['hand'] + g['zones'][other['id']]['library']
    return out


# ---------------------------------------------------------------------------------------------------------------
def setup(browser):
    step('Preparar: Ana en el PC (anfitriona), Luis y Marta en el móvil girado')
    ana = page_for(browser, 'Ana', 1920, 1080, False)
    luis = page_for(browser, 'Luis', 640, 360, True)
    marta = page_for(browser, 'Marta', 640, 360, True)
    PS[:] = [ana, luis, marta]
    for p in PS:
        import_deck(p, DECK_UI, 'Interfaz')
    code = create_room(ana, 'Interfaz (60)', rules=False)
    join(luis, code, 'Interfaz (60)')
    join(marta, code, 'Interfaz (60)')
    ana.wait_for_selector('.seats li:nth-child(3)', timeout=30000)
    ana.wait_for_function("!document.querySelector('[data-a=startGame]')?.disabled", timeout=30000)
    btn(ana, 'Empezar partida')
    for p in PS:
        p.wait_for_selector('.game.arena', timeout=20000)
    time.sleep(0.6)
    # La pregunta del mulligan va en una pastilla arriba: centrada en el PC; en el móvil, a la derecha, junto al
    # botón del panel (y no a todo el ancho)
    for p in PS:
        p.wait_for_selector('#app .ask .mull [data-a=keep]')
    a = box(ana, '#app .ask')
    assert abs((a['x'] + a['width'] / 2) - 960) < 40 and a['width'] < 1000 and a['y'] < 60, a
    m = box(luis, '#app .ask')
    tog = box(luis, '#app .hud-r')
    assert m['x'] + m['width'] <= tog['x'] + 1 and tog['x'] - (m['x'] + m['width']) < 30 and m['width'] < 600, (m, tog)
    assert m['y'] < 60, m
    shot(ana, 'pc-00-mulligan')
    shot(luis, 'movil-00-mulligan')
    for p in PS:
        p.locator('#app .ask .mull [data-a=keep]').click()
    time.sleep(0.6)
    for p in PS:
        p.evaluate('window.__rx.length = 0')
    return ana, luis, marta, code


def check_drawer(p, pc):
    step(f'Menú ☰ ({p.name}, {"PC" if pc else "móvil"}): empieza oculto, se abre y se cierra con Esc, tocando fuera y con ✕')
    d = p.locator('#app .drawer')
    assert 'on' not in d.get_attribute('class') and d.get_attribute('inert') is not None, 'empieza oculto'
    b = d.bounding_box()
    assert b['x'] + b['width'] <= 1, f'oculto fuera de la pantalla: {b}'
    for how in ('esc', 'fuera', 'x'):
        p.locator('#app .hud [data-a=gDrawer]').click()
        p.wait_for_selector('#app .drawer.on')
        # Se desliza en 250 ms (en Chrome sin pantalla, los fotogramas pueden tardar algo más en llegar)
        until(lambda: d.bounding_box()['x'] >= -1, 3, 'el menú se desliza')
        b = d.bounding_box()
        assert 200 <= b['width'] <= 260, b
        assert p.locator('#app .drawer-scrim.on').count() == 1, 'capa oscura detrás'
        assert p.locator('#app .hud [data-a=gDrawer]').get_attribute('aria-expanded') == 'true'
        # La música sigue visible con el menú abierto
        assert visible_on_top(p, '#music'), 'el circulito de la música no se ve con el menú abierto'
        if how == 'esc':
            # Contenido, de arriba abajo: deshacer · historial · pantalla completa (solo PC) · ajustes; tu ficha; rendirse y salir
            names = p.locator('#app .drawer .drow button').evaluate_all('(bs) => bs.map((b) => b.getAttribute("aria-label"))')
            assert names[0].startswith('Deshacer') and names[1] == 'Historial' and 'Ajustes' in names, names
            assert ('Pantalla completa' in names) == pc, names
            card = p.inner_text('#app .drawer .dcard')
            assert 'Mano' in card and 'Biblioteca' in card and 'vida' in card and 'T' in card, card
            assert 'danger' in p.locator('#app .drawer [data-a=concede]').get_attribute('class')
            assert p.locator('#app .drawer [data-a=gLeave]').count() == 1
            shot(p, f'{"pc" if pc else "movil"}-01-menu')
            p.keyboard.press('Escape')
        elif how == 'fuera':
            vw = p.viewport_size['width']
            p.mouse.click(vw - 120, 200) if pc else p.touchscreen.tap(vw - 160, 200)
        else:
            p.locator('#app .drawer header [data-a=gDrawer]').click()
        p.wait_for_selector('#app .drawer:not(.on)', state='attached')
        assert p.locator('#app .drawer-scrim.on').count() == 0
    assert visible_on_top(p, '#music'), 'el circulito de la música no se ve con el menú cerrado'


def check_music(p, pc):
    step(f'Música ({p.name}): el circulito despliega y pliega sus opciones; con el panel minimizado sigue visible')
    assert 'rp-max' not in p.get_attribute('#app .game', 'class'), 'el panel derecho empieza minimizado'
    mb = box(p, '#music')
    hb = box(p, '#app .hud [data-a=gDrawer]')
    assert mb['width'] >= 44 and abs(mb['y'] - hb['y']) < 6 and 0 < mb['x'] - (hb['x'] + hb['width']) < 16, (mb, hb)
    assert visible_on_top(p, '#music')
    p.locator('#music .music-tap').click()
    p.wait_for_selector('#musicPop')
    pb = box(p, '#musicPop')
    assert pb['y'] >= mb['y'] + mb['height'] and abs(pb['x'] - mb['x']) < 80, (pb, mb)
    assert 'open' in p.get_attribute('#music', 'class'), 'el circulito queda resaltado'
    assert p.locator('#musicPop [data-a=musicManage]').inner_text().strip() == 'Gestionar lista de música'
    shot(p, f'{"pc" if pc else "movil"}-02-musica')
    p.locator('#music .music-tap').click()
    p.wait_for_selector('#musicPop', state='detached')


def check_main_button(host, p):
    """El botón principal: el icono de la SIGUIENTE fase con «›», su nombre en aria-label, y es el más grande."""
    step(f'Acción principal ({p.name}): el icono de la siguiente fase y su nombre')
    names = {3: 'Ir a combate', 4: 'Ir a declarar atacantes', 9: 'Ir a fase final'}
    main = p.locator('#app .g-bar [data-a=nextPhase]')
    assert main.count() == 1 and 'primary' in main.get_attribute('class')
    ph = phase_k(host)
    if ph in names:
        assert main.get_attribute('aria-label') == names[ph], main.get_attribute('aria-label')
    assert main.locator('.ch').count() == 1 and main.locator('.ch').inner_text() == '›', main.inner_html()
    mb = main.bounding_box()
    for b in p.locator('#app .g-act button').all():
        bb = b.bounding_box()
        if bb and b.is_visible():
            assert bb['width'] * bb['height'] <= mb['width'] * mb['height'] + 1, (b.get_attribute('aria-label'), bb, mb)
    svg = main.locator('svg').first.inner_html()
    label = main.get_attribute('aria-label')
    main.click()
    until(lambda: phase_k(host) == ph + 1, 5, 'avanza la fase')
    time.sleep(0.3)
    # Ahora la fase actual (arriba) tiene el icono que enseñaba el botón
    assert p.locator('#app .hud-phase .pi svg').first.inner_html() == svg, (label, p.locator('#app .hud-phase').inner_html()[:300])
    return label


def run_ui(browser):
    ana, luis, marta, code = setup(browser)
    host = ana
    check_drawer(ana, True)
    check_drawer(luis, False)
    check_music(ana, True)
    check_music(luis, False)

    # ---------- turno de Ana: el panel derecho minimizado, la acción principal, el maná y la ayuda ----------
    turn_of(host, 'Ana')
    aid, lid, mid = pid_of(host, 'Ana'), pid_of(host, 'Luis'), pid_of(host, 'Marta')
    to_main1(host, ana)
    for name, to in (('Mountain', 'battlefield'), ('Lightning Bolt', 'hand'), ('Serra Angel', 'hand'), ('Treasure Cruise', 'hand'), ('Grizzly Bears', 'battlefield')):
        put(host, 'Ana', name, to)
    for name, to in (('Forest', 'battlefield'), ('Fog', 'hand'), ('Serra Angel', 'hand'), ('Forest', 'hand'), ('Llanowar Elves', 'battlefield')):
        put(host, 'Luis', name, to)
    put(host, 'Marta', 'Grizzly Bears', 'battlefield')
    time.sleep(0.6)

    step('Botones de abajo a la derecha: Robar carta, Pasar turno y la acción principal; el panel ampliado añade Aprendiz, maná y efecto global')
    for p in (ana, luis):
        assert 'rp-max' not in p.get_attribute('#app .game', 'class')
        assert p.locator('#app .rp-ex').get_attribute('inert') is not None
        for lbl in ('Modo Aprendiz', 'Maná disponible'):
            assert not p.get_by_role('button', name=lbl, exact=True).is_visible() or not visible_on_top(p, f'#app .rp-ex [aria-label="{lbl}"]'), lbl
        assert visible_on_top(p, '#app .g-bar [data-a=gDraw]'), 'Robar carta se ve'
        assert p.locator('#app .g-bar [data-a=gDraw]').get_attribute('aria-label') == 'Robar carta'
    assert visible_on_top(ana, '#app .g-bar [data-a=nextPhase]')
    # En tu turno, «Pasar turno» siempre a la vista (con texto); en el PC todos los botones llevan su texto
    assert visible_on_top(ana, '#app .g-bar [data-a=endTurn]') and ana.inner_text('#app .g-bar [data-a=endTurn]').strip() == 'Pasar turno'
    for sel in ('[data-a=gDraw]', '[data-a=nextPhase]'):
        assert ana.evaluate(f"getComputedStyle(document.querySelector('#app .g-bar {sel} .nm')).display") != 'none', f'texto en {sel}'
    assert 'Robar carta' in ana.inner_text('#app .g-bar [data-a=gDraw]')
    # Uno encima de otro: Robar carta, Pasar turno y, abajo, la acción principal
    ys = [box(ana, f'#app .g-bar {s}')['y'] for s in ('[data-a=gDraw]', '[data-a=endTurn]', '[data-a=nextPhase]')]
    assert ys == sorted(ys), ys
    # En el móvil, solo iconos (salvo «Pasar turno»)
    assert luis.evaluate("getComputedStyle(document.querySelector('#app .g-bar [data-a=gDraw] .nm')).display") == 'none'
    # Robar funciona con el panel minimizado (en la fase principal pregunta, porque no es el paso de robar)
    n = G(host)['players'][0]['hand'] if G(host)['players'][0]['name'] == 'Ana' else player(host, 'Ana')['hand']
    ana.locator('#app .g-bar [data-a=gDraw]').click()
    time.sleep(0.4)
    if ana.locator('#dialog.open').count():
        dialog(ana, True)
    until(lambda: player(host, 'Ana')['hand'] == n + 1, 5, 'Robar carta con el panel minimizado')
    # Ampliar y minimizar sin repintar (250 ms), y se recuerda
    ana.locator('#app .hud-r .rp-tog').click()
    ana.wait_for_selector('#app .game.rp-max')
    time.sleep(0.35)
    ana.wait_for_function("!document.getAnimations().some((a) => a instanceof CSSTransition)", timeout=5000)
    for lbl in ('Modo Aprendiz', 'Maná disponible', 'Efecto global'):
        assert visible_on_top(ana, f'#app .rp-ex [aria-label="{lbl}"]'), lbl
    assert ana.locator('#app .rp-mana .bd').inner_text().strip() == '1', ana.inner_html('#app .rp-mana')
    assert ana.evaluate("JSON.parse(localStorage.getItem('mtgprox.settings')).rpMax") is True
    shot(ana, 'pc-03-panel-ampliado')
    ana.locator('#app .hud-r .rp-tog').click()
    ana.wait_for_selector('#app .game:not(.rp-max)')
    time.sleep(0.35)

    step('Tooltip en el PC y nombre con pulsación larga en el móvil (sin activar el botón)')
    ana.locator('#app .g-bar [data-a=gDraw]').hover()
    time.sleep(0.3)
    tip = ana.evaluate("getComputedStyle(document.querySelector('#app .g-bar [data-a=gDraw]'), '::after').content")
    assert 'Robar carta' in tip, tip
    ana.mouse.move(900, 500)
    before = player(host, 'Luis')['hand']
    luis.evaluate("window.__evlog = []; for (const t of ['pointerdown','pointerup','click','contextmenu','touchstart','touchend']) document.addEventListener(t, (e) => window.__evlog.push(t + ':' + Math.round(performance.now())), true)")
    luis.evaluate("window.__tips = []; new MutationObserver((ms) => ms.forEach((m) => m.target.classList?.contains('tipon') && window.__tips.push(m.target.getAttribute('aria-label')))).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] })")
    db = box(luis, '#app .g-bar [data-a=gDraw]')
    touch_hold(luis, db['x'] + db['width'] / 2, db['y'] + db['height'] / 2, 900)
    assert 'Robar carta' in luis.evaluate('window.__tips'), 'sale el nombre'
    time.sleep(0.5)
    assert player(host, 'Luis')['hand'] == before and not luis.locator('#dialog.open').count(), ('mantener pulsado no lo activa', before, player(host, 'Luis')['hand'], luis.locator('#dialog.open').count(), luis.evaluate('window.__evlog'))

    step('Ayuda de la fase: junto al botón del panel; enseña la fase y su texto y se actualiza al cambiar')
    for p in (ana, luis):
        hb, tb = box(p, '#app .hud-r .ph-help'), box(p, '#app .hud-r .rp-tog')
        mb, sb = box(p, '#app .hud [data-a=gDrawer]'), box(p, '#music')
        assert hb['x'] + hb['width'] <= tb['x'] and abs(hb['y'] - tb['y']) < 2 and abs(hb['width'] - tb['width']) < 2, (hb, tb)
        gap_r, gap_l = tb['x'] - (hb['x'] + hb['width']), sb['x'] - (mb['x'] + mb['width'])
        assert abs(gap_r - gap_l) <= 3, (gap_r, gap_l)
        assert p.locator('#app .hud-r .ph-help').get_attribute('aria-label') == 'Ayuda de la fase'
    ana.locator('#app .hud-r .ph-help').click()
    ana.wait_for_selector('#phaseHelp')
    txt = ana.inner_text('#phaseHelp')
    assert 'Fase principal 1' in txt and 'Tu turno' in txt and 'solo una por turno' in txt and 'Ir a combate' in txt, txt
    assert ana.locator('#phaseHelp header svg').count() >= 1, 'con el icono de la fase'
    hb = box(ana, '#phaseHelp')
    assert hb['y'] >= box(ana, '#app .hud-r .ph-help')['y'] + 44, hb
    luis.locator('#app .hud-r .ph-help').click()
    luis.wait_for_selector('#phaseHelp')
    ltxt = luis.inner_text('#phaseHelp')
    assert 'Turno de Ana' in ltxt and 'instantáneos' in ltxt, ltxt
    shot(ana, 'pc-04-ayuda')
    shot(luis, 'movil-04-ayuda')
    # La acción principal (que no cierra la ayuda) cambia la fase: el texto se actualiza solo, en los dos
    label = check_main_button(host, ana)
    assert label == 'Ir a combate', label
    until(lambda: 'Inicio del combate' in ana.inner_text('#phaseHelp'), 4, 'la ayuda se actualiza (Ana)')
    until(lambda: 'Inicio del combate' in luis.inner_text('#phaseHelp'), 4, 'la ayuda se actualiza (Luis)')
    ana.keyboard.press('Escape')
    ana.wait_for_selector('#phaseHelp', state='detached')
    luis.evaluate('window.__evlog = []')
    hb, rb = box(luis, '#app .hud'), box(luis, '#app .hud-r')
    luis.touchscreen.tap((hb['x'] + hb['width'] + rb['x']) / 2, 28)  # fuera: entre la fase y la ayuda (nada encima)
    try:
        luis.wait_for_selector('#phaseHelp', state='detached', timeout=4000)
    except Exception:
        shot(luis, 'FALLO-ayuda')
        print('EVLOG', luis.evaluate('window.__evlog'), luis.evaluate('(() => { const e = document.elementFromPoint(300, 200); return e && (e.id + " " + e.className); })()'))
        raise
    ana.locator('#app .hud-r .ph-help').click()
    ana.locator('#app .hud-r .ph-help').click()
    ana.wait_for_selector('#phaseHelp', state='detached')
    return ana, luis, marta, code


def run_layers(ana, luis, marta):
    """Punto 17: el campo ocupa toda la pantalla y las barras, el panel y la mano son capas transparentes."""
    step('Capas: el tapete se ve entero, los huecos de la barra y de la mano son campo, y una carta del campo junto a la mano se toca')
    for p in (ana, luis):
        vw, vh = p.viewport_size['width'], p.viewport_size['height']
        g = box(p, '#app .g-main')
        assert g['x'] <= 1 and g['y'] <= 1 and g['width'] >= vw - 2 and g['height'] >= vh - 2, f'el campo ocupa toda la pantalla: {g}'
        # Tus filas, enteras en la pantalla; el tapete (el plano) cubre la pantalla de lado a lado y de arriba abajo
        pl = box(p, '#app .mesa3d .side.mine .board')
        assert pl['x'] >= 0 and pl['y'] >= 0 and pl['x'] + pl['width'] <= vw + 1 and pl['y'] + pl['height'] <= vh + 1, f'tus filas enteras: {pl}'
        mp = box(p, '#app .mesa3d > .plane')
        assert mp['x'] <= 1 and mp['x'] + mp['width'] >= vw - 1 and abs(mp['y']) <= 1.5 and abs(mp['y'] + mp['height'] - vh) <= 1.5, f'el tapete llena la pantalla: {mp}'
        bgs = p.evaluate("[...document.querySelectorAll('#app .game > :is(.hud, .hud-r, .rp, .hand, .ask)')].map((e) => [e.className, getComputedStyle(e).backgroundColor, getComputedStyle(e).backgroundImage, getComputedStyle(e).pointerEvents])")
        for cls, bc, bi, pe in bgs:
            assert bc in ('rgba(0, 0, 0, 0)', 'transparent') and bi == 'none' and pe == 'none', (cls, bc, bi, pe)
        # Un hueco entre los botones de arriba y otro junto a la mano: llegan al campo
        hb, rb = box(p, '#app .hud'), box(p, '#app .hud-r')
        # El hueco más ancho de la fila de arriba (entre la barra, las pestañas, el retrato del rival y los botones)
        tops = p.evaluate("""() => [...document.querySelectorAll('#app :is(.hud, .hud-r) > *, #app .otabs > *, #app .ophud > .por, #app .ophud .ohand')]
          .map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.top < 50).map((r) => [r.left, r.right]).sort((a, b) => a[0] - b[0])""")
        best, edge = None, 0
        for l, r in tops:
            if l - edge > 16 and (not best or l - edge > best[1] - best[0]):
                best = (edge, l)
            edge = max(edge, r)
        gaps = [((best[0] + best[1]) / 2, hb['y'] + hb['height'] / 2), (rb['x'] + 46, rb['y'] + 22)]
        hc = box(p, '#app .hand')
        cards = p.evaluate("[...document.querySelectorAll('#app .hand .hcard')].map((e) => e.getBoundingClientRect().toJSON())")
        left = min(c['x'] for c in cards)
        # (en el PC la mano asoma desde el borde: parte de su caja queda fuera de la pantalla)
        gaps.append((left - 14, min(hc['y'] + hc['height'], vh) - 30))
        for x, y in gaps:
            hit = p.evaluate("([x, y]) => { const e = document.elementFromPoint(x, y); return [e?.closest('#app .g-main') ? 'campo' : (e?.getAttribute('class') || e?.tagName), (e?.getAttribute('class') || '').slice(0, 30)]; }", [x, y])
            assert hit[0] == 'campo', f'{p.name}: el punto {x:.0f},{y:.0f} no llega al campo: {hit}'
    # En el PC, con rivales a los lados, sus campos llegan hasta abajo: una carta de Luis junto a la mano se toca
    hc = box(ana, '#app .hand')
    under = ana.evaluate("""(hc) => { const cards = [...document.querySelectorAll('#app .hand .hcard')].map((e) => e.getBoundingClientRect());
      for (const el of document.querySelectorAll('#app .seat-b .board .cd')) { const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (y >= hc.y && !cards.some((c) => x >= c.left && x <= c.right && y >= c.top && y <= c.bottom) && document.elementFromPoint(x, y)?.closest('.cd') === el) return { x, y, i: el.dataset.i }; }
      return null; }""", hc)
    if under:
        ana.mouse.click(under['x'], under['y'])
        ana.wait_for_selector(f'.zoomv.pcv[data-i="{under["i"]}"]', timeout=4000)
        ana.keyboard.press('Escape')
        ana.wait_for_selector('.zoomv', state='detached')
    else:
        # En el móvil girado los rivales son fichas: la de tu campo más baja se toca en un hueco de la mano
        print('    (ninguna carta de un rival queda a la altura de la mano en el PC)', flush=True)
    for p, tag in ((luis, '640x360'), (ana, '1920x1080')):
        shot(p, f'capas-{tag}')


def run_hand(ana, luis, marta):
    host = ana
    step('PC: la carta bajo el ratón sube, se endereza y queda por encima de todas; si se puede pagar, ilumina sus fuentes')
    # Ana tiene una Montaña sin girar: puede pagar el Rayo, no el Ángel
    until(lambda: ana.locator('#app .board .slot:not(.tapped) img[alt="Mountain"]').count() >= 1, 5, 'la Montaña sin girar')
    ana.mouse.move(900, 400)
    # El punto de una vecina del Rayo, medido antes de elevar nada (para ver que la elevada no le roba el ratón)
    slots = ana.evaluate("[...document.querySelectorAll('#app .hand .hslot')].map((s) => s.querySelector('img')?.alt)")
    kb = slots.index('Lightning Bolt')
    kn = kb - 1 if kb > 0 else kb + 1
    npt = ana.locator('#app .hand .hcard').nth(kn).evaluate(VISIBLE_JS)
    x, y = hand_point(ana, 'Lightning Bolt')
    ana.mouse.move(x, y)
    until(lambda: ana.locator('#app .hand .hslot.hov img[alt="Lightning Bolt"]').count() == 1, 3, 'el Rayo se eleva')
    assert ana.locator('#app .hand .hcard.lift img').get_attribute('alt') == 'Lightning Bolt', 'se puede pagar'
    assert ana.locator('#app .board .cd.pay-hi img[alt="Mountain"]').count() == 1, 'se ilumina la Montaña'
    st = ana.evaluate("""(() => { const zs = [...document.querySelectorAll('#app .hand .hslot')].map((s) => +getComputedStyle(s).zIndex || 0);
      const h = document.querySelector('#app .hand .hslot.hov'); const img = h.querySelector('.hcard > img');
      return { z: +getComputedStyle(h).zIndex, max: Math.max(...zs), tr: getComputedStyle(img).translate, sc: getComputedStyle(img).scale }; })()""")
    assert st['z'] == st['max'] and st['z'] > 0, f'queda por encima de todas: {st}'
    # En el PC la mano asoma desde el borde: la carta sube entera (lo que asoma más 30 px) y crece
    ty = float(st['tr'].split()[-1].replace('px', '')) if st['tr'] not in ('none', '') else 0
    assert ty <= -30 and st['sc'].startswith('1.15'), f'sube y se amplía: {st}'
    hv = ana.evaluate("document.querySelector('#app .hand .hslot.hov .hcard > img').getBoundingClientRect().toJSON()")
    assert hv['y'] >= 0 and hv['y'] + hv['height'] <= ana.viewport_size['height'] + 1, f'la carta elevada se ve entera: {hv}'
    shot(ana, 'pc-05-raton-pagable')
    # Al pasar a la vecina (aunque la elevada la tape en parte), se eleva la vecina
    ana.mouse.move(npt['x'], npt['y'], steps=4)
    until(lambda: ana.locator('#app .hand .hslot.hov').count() == 1 and ana.locator('#app .hand .hslot.hov .hcard').get_attribute('data-i') == ana.locator('#app .hand .hcard').nth(kn).get_attribute('data-i'), 3, 'la vecina se eleva (la elevada no le roba el ratón)')
    # Al quitar el ratón, todo vuelve a su sitio
    ana.mouse.move(900, 400)
    until(lambda: ana.locator('#app .hand .hslot.hov').count() == 0 and ana.locator('#app .hand .hcard.lift').count() == 0, 3, 'al salir, baja')
    # Una que no se puede pagar sube igual (para leerla), algo apagada y sin iluminar nada
    x, y = hand_point(ana, 'Serra Angel')
    ana.mouse.move(x, y)
    until(lambda: ana.locator('#app .hand .hslot.hov img[alt="Serra Angel"]').count() == 1, 3, 'el Ángel sube')
    time.sleep(0.3)
    assert ana.locator('#app .hand .hcard.lift').count() == 0 and ana.locator('#app .board .cd.pay-hi').count() == 0, 'sin iluminar nada'
    assert 'np' in hand_loc(ana, 'Serra Angel').get_attribute('class'), 'se ve un poco apagada'
    ana.mouse.move(900, 400)

    step('PC: hover = solo la imagen ampliada a la izquierda, sin botones ni texto y sin recibir el ratón')
    x, y = hand_point(ana, 'Lightning Bolt')
    ana.mouse.move(x, y)
    bolt = hand_loc(ana, 'Lightning Bolt').get_attribute('data-i')
    until(lambda: ana.locator('#handPv.on').count() == 1 and ana.locator('#handPv').get_attribute('data-i') == bolt, 3, 'sale la imagen del Rayo')
    pv = ana.evaluate("""(() => { const e = document.getElementById('handPv'); const r = e.getBoundingClientRect(); const img = e.querySelector('img');
      const tops = [...document.querySelectorAll('#app .hud > *')].map((x) => x.getBoundingClientRect()).filter((b) => b.height);
      return { x: r.left, y: r.top, w: r.width, h: r.height, pe: getComputedStyle(e).pointerEvents, btns: e.querySelectorAll('button, .cinfo, .zv-tr').length,
        src: img?.getAttribute('src') || '', fit: img ? getComputedStyle(img).objectFit : '', hud: Math.max(...tops.map((b) => b.bottom)),
        hand: Math.min(...[...document.querySelectorAll('#app .hand .hslot')].map((s) => s.getBoundingClientRect().top)) }; })()""")
    assert pv['pe'] == 'none' and pv['btns'] == 0, f'solo la imagen y sin recibir el ratón: {pv}'
    assert 'normal' in pv['src'] and pv['fit'] == 'contain', f'la imagen entera de Scryfall: {pv}'
    assert pv['x'] < 400 and pv['y'] >= pv['hud'] and pv['y'] + pv['h'] <= pv['hand'], f'a la izquierda, entre la barra de arriba y la mano: {pv}'
    assert abs(pv['h'] / pv['w'] - 680 / 488) < 0.02 and pv['h'] > 250, f'del tamaño de la carta ampliada: {pv}'
    # No bloquea el ratón: el punto de la mesa que hay debajo sigue recibiendo los clics
    hit = ana.evaluate("([x, y]) => !!document.elementFromPoint(x, y)?.closest('#handPv')", [pv['x'] + pv['w'] / 2, pv['y'] + pv['h'] / 2])
    assert not hit, 'la imagen no recibe el ratón'
    shot(ana, 'pc-06a-hover-imagen')
    # Al pasar a otra carta de la mano cambia al instante, sin volver a esperar
    ana.mouse.move(npt['x'], npt['y'], steps=2)
    nb = ana.locator('#app .hand .hcard').nth(kn).get_attribute('data-i')
    until(lambda: ana.locator('#handPv').get_attribute('data-i') == nb, 0.1, 'cambia al instante')
    # Al sacar el ratón de la mano, desaparece
    ana.mouse.move(900, 400)
    until(lambda: ana.locator('#handPv.on').count() == 0, 1, 'desaparece al salir de la mano')
    # Mientras carga la imagen, un marcador del tamaño de la carta (nunca un hueco)
    ana.evaluate("""(() => { const e = document.getElementById('handPv'); e.classList.remove('ok'); })()""")
    ph = ana.evaluate("(() => { const r = document.querySelector('#handPv .hpv-ph').getBoundingClientRect(); const e = document.getElementById('handPv').getBoundingClientRect(); return [r.width, r.height, e.width, e.height]; })()")
    assert ph[0] == ph[2] and ph[1] == ph[3], f'el marcador ocupa la carta: {ph}'

    step('PC: clic = información a la izquierda y acciones; el hover por otras no la cambia; otro clic la cierra')
    hand_click(ana, 'Lightning Bolt')
    ana.wait_for_selector('.zoomv.pcv.info img.zv-card[alt="Lightning Bolt"]', timeout=3000)
    ana.wait_for_selector('#sheet.open.pin [data-a=gCast]', timeout=3000)
    assert ana.locator('#handPv.on').count() == 0, 'la imagen del hover deja sitio a la información'
    assert ana.locator('.zoomv.info .cinfo, .zoomv.info .zv-tr').count() >= 1, 'la información lleva el texto'
    assert ana.locator('.zoomv [data-a=zoomCast]').count() == 0, 'las acciones van en su ventana'
    zb = box(ana, '.zoomv.pcv')
    assert zb['x'] < 400 and zb['y'] < 120, zb
    sh = ana.evaluate("getComputedStyle(document.querySelector('.zoomv .zv-shadow')).boxShadow + getComputedStyle(document.querySelector('.zoomv .zv-shadow')).filter")
    assert sh and sh != 'nonenone', sh
    assert ana.locator('#sheet.pin [data-a=gCast]').inner_text().strip() == 'Lanzar', 'en tu mano: «Lanzar»'
    assert ana.locator('#sheet.pin .scrim').evaluate('(e) => getComputedStyle(e).display') == 'none', 'sin capa oscura sobre la mesa'
    until(lambda: ana.locator('#app .hand .hslot.pin img[alt="Lightning Bolt"]').count() == 1, 2, 'la carta elegida queda elevada')
    assert ana.locator('#app .board .cd.pay-hi img[alt="Mountain"]').count() == 1, 'y su maná iluminado'
    # Las ventanas no tapan el panel derecho, la barra de arriba ni la mano
    sb = box(ana, '#sheet.pin .sheet')
    for sel in ('#app .rp .g-bar', '#app .hud-r'):
        assert not overlaps(sb, box(ana, sel)) and not overlaps(zb, box(ana, sel)), f'no tapa {sel}'
    shot(ana, 'pc-06-info-acciones')
    # Pasar el ratón por otra carta la eleva un poco, pero la información sigue con la elegida
    ana.mouse.move(npt['x'], npt['y'], steps=3)
    time.sleep(0.3)
    assert ana.locator('.zoomv.info').get_attribute('data-i') == bolt and ana.locator('#handPv.on').count() == 0, 'la información no cambia'
    assert ana.locator('#app .board .cd.pay-hi img[alt="Mountain"]').count() == 1, 'el maná sigue con la elegida'
    # Clic en otra carta de la mano (una lejos del Rayo, que elevado tapa a sus vecinas): las ventanas pasan a esa
    names = ana.evaluate("[...document.querySelectorAll('#app .hand .hslot')].map((s) => s.querySelector('img')?.alt)")
    kb = names.index('Lightning Bolt')
    other = max((n for n in names if n and n != 'Lightning Bolt' and names.count(n) == 1), key=lambda n: abs(names.index(n) - kb))
    hand_click(ana, other)
    until(lambda: ana.locator(f'.zoomv.info img.zv-card[alt="{other}"]').count() == 1 and other in ana.inner_text('#sheet.pin .sheet-h'), 3, f'cambian a {other}')
    # Otra vez en la misma: se cierran y la carta vuelve a su sitio
    hand_click(ana, other)
    until(lambda: ana.locator('.zoomv').count() == 0 and ana.locator('#sheet.open').count() == 0 and ana.locator('#app .hand .hslot.pin').count() == 0, 3, 'se cierran')

    step('PC: un clic fuera solo cierra (no hace lo de debajo); los botones de siempre cierran y actúan; Esc cierra')
    hand_click(ana, 'Lightning Bolt')
    ana.wait_for_selector('#sheet.open.pin', timeout=3000)
    # Una carta del campo que no tapen las ventanas
    pt = ana.evaluate("""(() => { for (const el of document.querySelectorAll('#app .board .cd[data-a=cardZoom]')) { const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2; if (r.width && document.elementFromPoint(x, y)?.closest('.cd') === el) return { x, y }; } return null; })()""")
    assert pt, 'una carta del campo a la vista'
    ana.mouse.click(pt['x'], pt['y'])
    until(lambda: ana.locator('#sheet.open').count() == 0 and ana.locator('#app .hand .hslot.pin').count() == 0, 2, 'el clic fuera cierra')
    time.sleep(0.4)
    assert ana.locator('.zoomv').count() == 0, 'y no selecciona la carta del campo'
    assert ana.locator('#app .board .cd.pay-hi').count() == 0, 'se apaga el maná'
    # Clic dentro de la ventana de acciones: no se cierra
    hand_click(ana, 'Lightning Bolt')
    ana.wait_for_selector('#sheet.open.pin .amore summary', timeout=3000)
    ana.locator('#sheet.pin .amore summary').click()
    time.sleep(0.2)
    assert ana.locator('#sheet.open.pin').count() == 1 and ana.locator('.zoomv.info').count() == 1, 'un clic dentro no las cierra'
    # El menú ☰ (siempre visible): cierra las ventanas y abre el menú con un solo clic
    ana.locator('#app .hud [data-a=gDrawer]').click()
    until(lambda: ana.locator('#sheet.open').count() == 0 and ana.locator('#app .drawer.on').count() == 1, 2, '☰ cierra y abre el menú')
    close_drawer(ana)
    # Esc
    hand_click(ana, 'Lightning Bolt')
    ana.wait_for_selector('#sheet.open.pin', timeout=3000)
    ana.keyboard.press('Escape')
    until(lambda: ana.locator('#sheet.open').count() == 0 and ana.locator('.zoomv').count() == 0, 2, 'Esc cierra las dos')
    # En 1280 × 720 tampoco tapan el panel derecho ni los botones de la barra de arriba
    ana.set_viewport_size({'width': 1280, 'height': 720})
    time.sleep(0.8)
    fixed = ['#app .rp .g-bar > *', '#app .hud-r > *', '#app .hud > :not(.music-slot)', '#music']
    def clear_of(sel_box, tag):
        for f in fixed:
            for k in range(ana.locator(f).count()):
                fb = ana.locator(f).nth(k).bounding_box()
                if fb and fb['width']:
                    assert not overlaps(sel_box, fb), f'1280 × 720: {tag} tapa {f}: {sel_box} {fb}'
    ana.mouse.move(*hand_point(ana, 'Lightning Bolt'))
    until(lambda: ana.locator('#handPv.on').count() == 1, 3, 'la imagen del hover en 1280 × 720')
    clear_of(box(ana, '#handPv'), 'la imagen del hover')
    shot(ana, 'pc-06b-hover-1280')
    hand_click(ana, 'Lightning Bolt')
    ana.wait_for_selector('#sheet.open.pin', timeout=3000)
    clear_of(box(ana, '.zoomv.info'), 'la información')
    clear_of(box(ana, '#sheet.pin .sheet'), 'las acciones')
    shot(ana, 'pc-06c-info-1280')
    ana.keyboard.press('Escape')
    ana.set_viewport_size({'width': 1920, 'height': 1080})
    time.sleep(0.8)
    reset_toasts(ana, luis, marta)
    hand_click(ana, 'Lightning Bolt', click_count=2)
    ana.wait_for_selector('#sheet.open', timeout=5000)
    assert 'Lanzar Lightning Bolt' in ana.inner_text('#sheet .sheet-h'), ana.inner_text('#sheet .sheet-h')
    chip(ana, 'Luis').click()
    sheet_btn(ana, 'Lanzar')
    finish_cast(ana, lambda: G(host)['stack'] == 1, 'el Rayo en la pila')

    step('Avisos con 3 jugadores: un conjuro con la pila llena avisa a los otros 2 y queda en el historial')
    card_menu(ana, 'Treasure Cruise')
    sheet_btn(ana, 'Lanzar')
    finish_cast(ana, lambda: G(host)['stack'] == 2, 'el conjuro se lanza (no se bloquea)')
    for p in (luis, marta):
        until(lambda: any('⚠ Ana ha lanzado Treasure Cruise' in t and 'pila no vacía' in t for t in toasts(p)), 5, f'aviso en {p.name}')
    until(lambda: any('Se ha avisado al resto de jugadores' in t for t in toasts(ana)), 4, 'Ana ve «Se ha avisado…»')
    assert not any('⚠' in t for t in toasts(ana)), 'quien lo hace no recibe el aviso'
    log = host.evaluate("window.__mesa.S.room.game.log.filter((e) => e.k === 'warn' && e.ow).map((e) => e.m)")
    assert any('Treasure Cruise' in m and 'pila' in m for m in log), log
    shot(luis, 'movil-07-aviso')
    # En el historial se ve marcado como aviso
    open_drawer(luis)
    luis.locator('#app .drawer [data-a=logSheet]').click()
    luis.wait_for_selector('#sheet.open .log')
    assert luis.locator('#sheet .log .warn, #sheet .log [class*=warn]').filter(has_text='Treasure Cruise').count() >= 1, luis.inner_html('#sheet .log')[-800:]
    close_sheets(luis)
    # El menú sigue abierto debajo del historial (se vuelve a él al cerrarlo): se cierra
    assert luis.locator('#app .drawer.on').count() == 1
    luis.locator('#app .drawer header [data-a=gDrawer]').click()
    luis.wait_for_selector('#app .drawer:not(.on)', state='attached')
    assert not luis.locator('#dialog.open').count(), luis.inner_text('#dialog')

    step('Móvil: el primer toque eleva la carta y enseña su información (en castellano) sin tapar la carta; el segundo la lanza')
    # Luis tiene prioridad tras pasar Ana: Niebla ({G}) con su Bosque
    reset_toasts(ana, luis, marta)
    do(ana, {'type': 'pass'})
    until(lambda: G(host)['turn']['prio'] == pid_of(host, 'Luis'), 5, 'Luis tiene la prioridad')
    time.sleep(0.4)
    x, y = hand_point(luis, 'Fog')
    luis.touchscreen.tap(x, y)
    until(lambda: luis.locator('#app .hand .hslot.sel .hcard.lift').count() == 1, 3, 'primer toque: se eleva')
    assert luis.locator('#app .hand .hslot.sel .hcard.lift img').get_attribute('alt') == 'Fog'
    assert luis.locator('#app .board .cd.pay-hi img[alt="Forest"]').count() == 1, 'se ilumina el Bosque'
    # Su información, en un panel que no tapa la carta elevada ni la mano
    luis.wait_for_selector('.zoomv.peek .cinfo', timeout=4000)
    assert 'Toca otra vez o arrastra para lanzarla' in luis.inner_text('.zoomv.peek .pk-h')
    assert luis.locator('.zoomv.peek [data-a=zoomCast]').inner_text() == 'Lanzar', 'se puede pagar: «Lanzar»'
    time.sleep(0.4)  # la carta termina de subir
    pk = box(luis, '.zoomv.peek .pk')
    lb = box(luis, '#app .hand .hslot.sel .hcard > img')
    others = luis.evaluate("[...document.querySelectorAll('#app .hand .hslot:not(.sel) .hcard')].map((e) => e.getBoundingClientRect().toJSON())")
    for r in [lb] + [{'x': o['x'], 'y': o['y'], 'width': o['width'], 'height': o['height']} for o in others]:
        assert not (r['x'] < pk['x'] + pk['width'] - 1 and pk['x'] < r['x'] + r['width'] - 1 and r['y'] < pk['y'] + pk['height'] - 1 and pk['y'] < r['y'] + r['height'] - 1), f'el panel tapa una carta: {pk} {r}'
    assert pk['x'] >= 0 and pk['x'] + pk['width'] <= 640 and pk['y'] >= 0, pk
    sc = luis.evaluate("getComputedStyle(document.querySelector('#app .hand .hslot.sel .hcard > img')).scale")
    assert sc.startswith('1.3'), sc
    shot(luis, 'movil-08-primer-toque')
    assert not luis.locator('#sheet.open').count(), 'el primer toque no lanza'
    tap_center(luis, luis.locator('#app .hand .hslot.sel .hcard > img'))
    finish_cast(luis, lambda: G(host)['stack'] == 3, 'segundo toque: la Niebla se lanza')
    luis.wait_for_selector('.zoomv.peek', state='detached', timeout=3000)
    time.sleep(0.8)
    for p in (ana, marta):
        assert not any('⚠' in t and 'Fog' in t for t in toasts(p)), (p.name, toasts(p))

    step('Móvil: una carta que no se puede pagar también sube y enseña su información, sin iluminar nada; tocar fuera lo cierra')
    close_sheets(luis)
    x, y = hand_point(luis, 'Serra Angel')
    luis.touchscreen.tap(x, y)
    luis.wait_for_selector('.zoomv.peek', timeout=3000)
    until(lambda: luis.locator('#app .hand .hslot.sel img[alt="Serra Angel"]').count() == 1, 3, 'el Ángel sube')
    assert luis.locator('#app .hand .hcard.lift').count() == 0 and luis.locator('#app .board .cd.pay-hi').count() == 0
    assert 'Puede que no tengas maná suficiente' in luis.inner_text('.zoomv.peek .pk-h')
    assert luis.locator('.zoomv.peek [data-a=zoomCast]').count() == 0
    shot(luis, 'movil-09-sin-mana')
    # Tocar otra carta cambia la selección (se mide cuando el Ángel ha terminado de subir: si no, al crecer la tapa)
    time.sleep(0.5)
    x2, y2 = hand_point(luis, 'Forest')
    luis.touchscreen.tap(x2, y2)
    until(lambda: luis.locator('#app .hand .hslot.sel img[alt="Forest"]').count() == 1 and 'Forest' in luis.inner_text('.zoomv.peek'), 3, 'cambia a la otra carta')
    # Tocar el campo lo cierra todo
    hb, rb = box(luis, '#app .hud'), box(luis, '#app .hud-r')
    luis.touchscreen.tap((hb['x'] + hb['width'] + rb['x']) / 2, 28)
    luis.wait_for_selector('.zoomv.peek', state='detached', timeout=3000)
    until(lambda: luis.locator('#app .hand .hslot.sel').count() == 0, 3, 'la carta vuelve a su sitio')

    step('Ninguna carta de la mano queda en los 20 px de abajo (640 × 360)')
    for p in (luis, marta):
        bottoms = p.evaluate("[...document.querySelectorAll('#app .hand .hcard')].map((e) => e.getBoundingClientRect().bottom)")
        assert bottoms and max(bottoms) <= 340, (p.name, bottoms)

    # Se resuelve la pila (todos pasan)
    settle(host, [ana, luis, marta])

    step('Avisos: una tierra en el turno de otro y robar fuera del paso de robar (sin nombrar las cartas)')
    reset_toasts(ana, luis, marta)
    close_sheets(luis)
    before_bf = len([c for c in cards(host, 'Forest', 'battlefield') if c['owner'] == pid_of(host, 'Luis')])
    x, y = hand_point(luis, 'Forest')
    luis.touchscreen.tap(x, y)
    # Las tierras no llevan maná: se eligen (y se elevan) sin iluminar nada, y el segundo toque la juega
    until(lambda: luis.locator('#app .hand .hslot.sel .hcard.ok img[alt="Forest"]').count() == 1, 3, 'la tierra se eleva')
    tap_center(luis, luis.locator('#app .hand .hslot.sel .hcard'))
    finish_cast(luis, lambda: len([c for c in cards(host, 'Forest', 'battlefield') if c['owner'] == pid_of(host, 'Luis')]) == before_bf + 1, 'la tierra se juega')
    until(lambda: len([c for c in cards(host, 'Forest', 'battlefield') if c['owner'] == pid_of(host, 'Luis')]) == before_bf + 1, 5, 'la tierra se juega (no se bloquea)')
    for p in (ana, marta):
        until(lambda: any('⚠ Luis' in t and 'Forest' in t for t in toasts(p)), 5, f'aviso de la tierra en {p.name}')
    until(lambda: any('Se ha avisado al resto de jugadores' in t for t in toasts(luis)), 4, 'Luis ve «Se ha avisado…»')
    reset_toasts(ana, luis, marta)
    names = set(host.evaluate("Object.values(window.__mesa.S.room.game.cards).map((c) => window.__mesa.S.room.getDef(c.def)?.name).filter(Boolean)"))
    n = player(host, 'Marta')['hand']
    marta.locator('#app .g-bar [data-a=gDraw]').click()
    time.sleep(0.4)
    if marta.locator('#dialog.open').count():
        dialog(marta, True)
    until(lambda: player(host, 'Marta')['hand'] == n + 1, 5, 'Marta roba (no se bloquea)')
    for p in (ana, luis):
        until(lambda: any('⚠ Marta ha robado 1 carta fuera de la fase de robo' in t for t in toasts(p)), 5, f'aviso de robo en {p.name}')
        for t in [t for t in toasts(p) if 'robado' in t]:
            assert not any(nm in t for nm in names), f'el aviso de robo nombra una carta: {t}'
    log = host.evaluate("window.__mesa.S.room.game.log.filter((e) => e.k === 'warn').slice(-3).map((e) => e.m + ' ' + (e.ow || ''))")
    assert not any(nm in m for m in log if 'roba' in m for nm in names), log
    return


def run_global(ana, luis, marta):
    host = ana
    step('Efecto global: «Destruir todas las criaturas» como una sola acción; todos lo ven; un solo «Deshacer» lo revierte')
    for p in PS:
        p.evaluate('window.__rx.length = 0')
    reset_toasts(ana, luis, marta)
    before = [c for c in cards(host, z='battlefield') if 'Creature' in c['type']]
    assert len(before) >= 3, before
    open_drawer(ana)
    ana.locator('#app .drawer [data-a=gGlobal]').click()
    ana.wait_for_selector('#sheet.open .gfx-quick')
    ana.locator('#sheet .gfx-quick button', has_text='Destruir todas las criaturas').click()
    ana.wait_for_selector('#sheet .gfx-list')
    assert ana.locator('#sheet .gfx-list li').count() == len(before)
    assert ana.locator('#sheet .gfx-list img').count() >= 1, 'con miniaturas'
    assert 'Afecta a permanentes de otros jugadores' in ana.inner_text('#sheet')
    shot(ana, 'pc-10-efecto-global')
    ana.locator('#sheet [data-a=gfxGo]').click()
    until(lambda: not [c for c in cards(host, z='battlefield') if 'Creature' in c['type']], 6, 'las criaturas van al cementerio')
    for p in (luis, marta):
        until(lambda: any('destruir todas las criaturas' in t for t in toasts(p)), 5, f'notificación en {p.name}')
        until(lambda: p.locator('#app .board .cd:has(img[alt="Grizzly Bears"]), #app .board .cd:has(img[alt="Llanowar Elves"])').count() == 0, 5, f'{p.name} ve el resultado')
    assert any(f'Ana: destruir todas las criaturas ({len(before)})' in m for m in G(host)['log']), G(host)['log'][-5:]
    # Ningún mensaje lleva cartas de manos o bibliotecas ajenas
    for p in (luis, marta):
        pid = pid_of(host, p.name)
        rx = '\n'.join(p.evaluate(RX_JS))
        assert len(rx) > 200, f'el espía no ha recogido nada en {p.name}'
        leaked = [i for i in hidden_iids_of_others(host, pid) if f'"{i}"' in rx]
        assert not leaked, f'{p.name} ha recibido cartas ocultas: {leaked[:5]}'
    # Un solo «Deshacer» lo revierte todo
    open_drawer(ana)
    ana.locator('#app .drawer [data-a=gUndo]').click()
    ana.wait_for_selector('#dialog.open')
    dialog(ana, True)
    until(lambda: len([c for c in cards(host, z='battlefield') if 'Creature' in c['type']]) == len(before), 6, 'un solo «Deshacer» devuelve todas')
    close_drawer(ana)
    # En el móvil, la ventana del efecto global es una hoja que sube desde abajo (también se abre desde el panel ampliado)
    open_drawer(luis)
    luis.locator('#app .drawer [data-a=gGlobal]').click()
    luis.wait_for_selector('#sheet.open .gfx-quick')
    # (sube en 200 ms; en Chrome sin pantalla los fotogramas pueden tardar algo más)
    until(lambda: abs(box(luis, '#sheet .sheet')['y'] + box(luis, '#sheet .sheet')['height'] - 360) <= 1, 3, f'hoja desde abajo: {box(luis, "#sheet .sheet")}')
    assert box(luis, '#sheet .sheet')['width'] >= 600
    assert box(luis, '#sheet .sheet')['y'] >= box(luis, '#music')['y'] + box(luis, '#music')['height'], 'la hoja no se mete debajo del circulito de la música'
    assert luis.evaluate('document.documentElement.scrollWidth') <= 640
    shot(luis, 'movil-10-efecto-global')
    close_sheets(luis)
    close_drawer(luis)
    luis.locator('#app .hud-r .rp-tog').click()
    luis.wait_for_selector('#app .game.rp-max')
    assert luis.locator('#app .rp-ex [data-a=gGlobal]').count() == 1
    luis.locator('#app .hud-r .rp-tog').click()
    luis.wait_for_selector('#app .game:not(.rp-max)')


def run_symbols(ana, luis, marta):
    """Punto 15: contadores con su símbolo, estados con icono y menú de una carta con iconos."""
    host = ana
    step('Símbolos: contadores con icono; toque +1, pulsación larga o clic derecho −1; +1/+1 y −1/−1 se anulan')
    for p in (ana, luis):
        close_sheets(p)
    iid = put(host, 'Luis', 'Grizzly Bears', 'battlefield')
    cd = f'#app .board .cd[data-i="{iid}"]'
    luis.wait_for_selector(cd)
    do(luis, {'type': 'counter', 'iid': iid, 'k': '+1/+1', 'd': 1})
    badge = f'{cd} .cb.mas'
    until(lambda: luis.locator(badge).count() == 1, 5, 'marca verde de +1/+1')
    assert luis.locator(f'{badge} b').inner_text() == '1' and luis.locator(f'{badge} svg').count() == 1
    assert 'up' in luis.locator(f'{cd} .pt').get_attribute('class'), 'la F/R sube en verde'
    tap_center(luis, luis.locator(badge))
    until(lambda: GF(host)['cards'][iid]['ctr'].get('+1/+1') == 2, 5, 'tocar la marca suma 1')
    b = luis.locator(badge).bounding_box()
    touch_hold(luis, b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)
    until(lambda: GF(host)['cards'][iid]['ctr'].get('+1/+1') == 1, 5, 'la pulsación larga quita 1')
    time.sleep(0.4)
    assert not luis.locator('#sheet.open').count(), 'la pulsación larga en la marca no abre el menú de la carta'
    do(luis, {'type': 'counter', 'iid': iid, 'k': '-1/-1', 'd': 2})
    until(lambda: GF(host)['cards'][iid]['ctr'] == {'-1/-1': 1}, 5, '+1/+1 y −1/−1 se anulan')
    until(lambda: luis.locator(f'{cd} .cb.menos').count() == 1 and luis.locator(f'{cd} .cb.mas').count() == 0, 5, 'queda la marca roja')
    assert 'down' in luis.locator(f'{cd} .pt').get_attribute('class'), 'la F/R baja en rojo'
    # Los demás la ven, pero no la pueden tocar
    view_rival(ana, host, 'Luis')
    until(lambda: ana.locator(f'#app .cd[data-i="{iid}"] .cb.menos').count() >= 1, 5, 'Ana ve la marca de Luis')
    assert ana.locator(f'#app .cd[data-i="{iid}"] .cb[data-a]').count() == 0
    # Con cuatro tipos: dos marcas y «+2»
    for k in ('carga', 'tiempo', 'ingenio'):
        do(luis, {'type': 'counter', 'iid': iid, 'k': k, 'd': 1})
    until(lambda: luis.locator(f'{cd} .cb.more').inner_text() == '+2' if luis.locator(f'{cd} .cb.more').count() else False, 5, 'agrupa como «+2»')
    assert luis.locator(f'{cd} .cb').count() == 3
    shot(luis, 'movil-15-contadores')
    # En el PC: clic derecho en la marca quita uno
    mine = put(host, 'Ana', 'Grizzly Bears', 'battlefield')
    do(ana, {'type': 'counter', 'iid': mine, 'k': 'carga', 'd': 2})
    ab = f'#app .board .cd[data-i="{mine}"] .cb.carga'
    ana.wait_for_selector(ab)
    assert ana.locator(f'{ab} svg').count() == 1, 'la carga lleva su dibujo (batería)'
    ana.locator(ab).click(button='right')
    until(lambda: GF(host)['cards'][mine]['ctr'].get('carga') == 1, 5, 'clic derecho quita 1')
    ana.locator(ab).click()
    until(lambda: GF(host)['cards'][mine]['ctr'].get('carga') == 2, 5, 'clic suma 1')
    assert not ana.locator('#sheet.open').count() and not ana.locator('.zoomv').count(), 'la marca no abre la carta'
    # Estados con icono: mareo de invocación «zZ»
    assert luis.locator(f'{cd} .st-sick').inner_text() == 'zZ'

    step('Menú de una carta con iconos: cabe en 640 × 360, «Más acciones» y tocar «Girar»')
    cb = luis.locator(cd).bounding_box()
    touch_hold(luis, cb['x'] + cb['width'] * 0.75, cb['y'] + cb['height'] * 0.85)  # lejos de las marcas de contadores
    luis.wait_for_selector('#sheet.open .ibar')
    # (la hoja entra deslizándose: se mide cuando ha terminado)
    luis.wait_for_function("!document.querySelector('#sheet .sheet')?.getAnimations().length", timeout=5000)
    sh = box(luis, '#sheet .sheet')
    tiles = luis.locator('#sheet .ibar .ia:visible')
    assert tiles.count() >= 4, tiles.count()
    for i in range(tiles.count()):
        t = tiles.nth(i).bounding_box()
        assert t['width'] >= 44 and t['height'] >= 44, t
        assert t['x'] >= sh['x'] - 1 and t['x'] + t['width'] <= sh['x'] + sh['width'] + 1, (t, sh)
    assert luis.locator('#sheet .ibar .ia[data-a=gTap] svg').count() == 1
    assert luis.locator('#sheet details.amore:not([open])').count() == 1, '«Más acciones» empieza plegado'
    assert luis.evaluate('document.documentElement.scrollWidth') <= 640
    shot(luis, 'movil-15-menu-iconos')
    more = luis.locator('#sheet details.amore > summary')
    more.scroll_into_view_if_needed()
    tap_center(luis, more)
    until(lambda: luis.locator('#sheet details.amore[open] .ia').count() >= 3, 3, 'se abre «Más acciones»')
    assert luis.locator('#sheet details.amore .ia[data-a=gMove][data-to=graveyard]').count() == 1
    shot(luis, 'movil-15-menu-mas')
    t = luis.locator('#sheet .ibar .ia[data-a=gTap]')
    t.scroll_into_view_if_needed()
    tap_center(luis, t)
    until(lambda: GF(host)['cards'][iid]['tapped'], 5, 'el icono «Girar» gira la carta')
    until(lambda: luis.locator(f'{cd} .st-tapped svg').count() == 1, 5, 'icono de girada en la esquina')
    close_sheets(luis)

    step('Historial y avisos con símbolos; leyenda en la ayuda')
    open_drawer(ana)
    ana.locator('#app .drawer [data-a=logSheet]').click()
    ana.wait_for_selector('#sheet.open .log')
    assert ana.locator('#sheet .log .li-ic svg').count() >= 5
    assert ana.locator('#sheet .log .li-arrowDown, #sheet .log .li-arrowUp').count() >= 1, 'los contadores con su símbolo'
    shot(ana, 'pc-15-historial')
    close_sheets(ana)
    close_drawer(ana)
    # Desde el «?» de arriba: «Qué significa cada símbolo» abre la ayuda en la leyenda
    ana.locator('#app .hud-r .ph-help').click()
    ana.locator('#phaseHelp [data-a=symHelp]').click()
    ana.wait_for_selector('#sheet.open .helpbox details[open]')
    assert 'Símbolos de la mesa' in ana.inner_text('#sheet .helpbox details[open] summary')
    assert ana.locator('#sheet .helpbox details[open] .lg-ic svg').count() >= 12
    shot(ana, 'pc-15-leyenda')
    close_sheets(ana)
    for i in (iid, mine):
        do(luis if i == iid else ana, {'type': 'move', 'iid': i, 'to': 'graveyard'})


def fits(p, sel, tag):
    """La caja de sel está dentro de la pantalla y no hay desbordamiento horizontal."""
    vw, vh = p.viewport_size['width'], p.viewport_size['height']
    # (si acaba de abrirse, espera a que termine de subir: en Chrome sin pantalla los fotogramas van lentos)
    inside = lambda b: b['x'] >= -1 and b['y'] >= -1 and b['x'] + b['width'] <= vw + 1 and b['y'] + b['height'] <= vh + 1
    t0 = time.time()
    while not inside(box(p, sel)) and time.time() - t0 < 2.5:
        time.sleep(0.1)
    b = box(p, sel)
    assert b['x'] >= -1 and b['y'] >= -1 and b['x'] + b['width'] <= vw + 1 and b['y'] + b['height'] <= vh + 1, (tag, b)
    assert p.evaluate('document.documentElement.scrollWidth') <= vw, tag
    return b


def overlaps(a, b):
    return not (a['x'] + a['width'] <= b['x'] or b['x'] + b['width'] <= a['x'] or a['y'] + a['height'] <= b['y'] or b['y'] + b['height'] <= a['y'])


def quick(p, a):
    """Pulsa un botón rápido (qToken, qCtr): en el menú ☰ (horizontal y PC) o en el menú de la partida (vertical)."""
    if arena(p):
        open_drawer(p)
        p.locator(f'#app .drawer [data-a={a}]').click()
    else:
        p.locator('#app .g-top [data-a=gMenu]').click()
        p.wait_for_selector('#sheet.open .qrow')
        b = p.locator(f'#sheet .qrow [data-a={a}]')
        assert b.inner_text().strip() == '' and b.locator('svg').count() == 1
        b.click()


def run_quick(ana, luis, marta):
    """Punto 18: botones rápidos del menú ☰ para añadir contadores y crear fichas."""
    host = ana
    step('Botones rápidos: «Crear ficha» y «Añadir contadores» en el menú ☰, solo con su símbolo')
    for p in (ana, luis, marta):
        close_sheets(p)
    for p in (ana, luis):
        open_drawer(p)
        for a, label in (('qToken', 'Crear ficha'), ('qCtr', 'Añadir contadores')):
            b = p.locator(f'#app .drawer .drow [data-a={a}]')
            assert b.count() == 1 and b.get_attribute('aria-label') == label, (p.name, a)
            assert b.locator('svg').count() == 1 and b.inner_text().strip() == '', 'sin texto, solo el símbolo'
            bb = b.bounding_box()
            assert bb['width'] >= 44 and bb['height'] >= 44, bb
        close_drawer(p)

    step('Añadir contadores: elegir una criatura, +3 en +1/+1 (insignia y F/R), un solo «Deshacer»; veneno a un jugador')
    iid = put(host, 'Luis', 'Grizzly Bears', 'battlefield')
    cd = f'#app .board .cd[data-i="{iid}"]'
    luis.wait_for_selector(cd)
    open_drawer(luis)
    luis.locator('#app .drawer [data-a=qCtr]').click()
    luis.wait_for_selector('#pickBar')
    assert 'Elige una carta o un jugador' in luis.inner_text('#pickBar')
    assert not luis.locator('#app .drawer.on').count(), 'el menú se cierra solo'
    assert luis.locator('body.picking').count() == 1
    pb = fits(luis, '#pickBar', 'pastilla 640x360')
    assert pb['height'] >= 44
    shot(luis, 'movil-18-elegir')
    nlog = GF(host)['log'][-1]['i']
    tap_center(luis, luis.locator(cd))
    luis.wait_for_selector('#sheet.open .qrows')
    time.sleep(0.4)
    first = luis.locator('#sheet .qrows li').first
    assert first.locator('.qv').get_attribute('data-k') == '+1/+1', 'en una criatura, +1/+1 arriba'
    plus = luis.locator('#sheet .qrows [data-a=qCtrD][data-k="+1/+1"][data-d="1"]')
    for n in (1, 2, 3):
        tap_center(luis, plus)
        until(lambda: GF(host)['cards'][iid]['ctr'].get('+1/+1') == n, 4, f'+1/+1 = {n}')
    until(lambda: luis.locator(f'{cd} .cb.mas b').inner_text() == '3' if luis.locator(f'{cd} .cb.mas').count() else False, 4, 'la insignia dice 3')
    assert luis.locator(f'{cd} .pt').inner_text() == '5/5'
    sb = fits(luis, '#sheet .sheet', 'panel de contadores 640x360')
    assert not overlaps(sb, box(luis, cd)), ('el panel no tapa la carta', sb, box(luis, cd))
    for b in luis.locator('#sheet .qrows .qty').all()[:4]:
        bb = b.bounding_box()
        assert bb['width'] >= 44 and bb['height'] >= 44, bb
    shot(luis, 'movil-18-contadores')
    logs_n = [e['m'] for e in GF(host)['log'] if e['i'] > nlog and 'contadores +1/+1' in e['m']]
    assert len(logs_n) == 1, logs_n
    luis.locator('#sheet [data-a=qCtrDone]').click()
    until(lambda: not luis.locator('#pickBar').count() and not luis.locator('#sheet.open').count(), 3, '«Listo» cierra')
    undo_btn(luis).click()
    luis.wait_for_selector('#dialog.open')
    dialog(luis, True)
    until(lambda: GF(host)['cards'][iid]['ctr'] == {}, 5, 'un solo «Deshacer» quita los tres')
    close_drawer(luis)
    # Veneno a un jugador: se toca su ficha
    mid = pid_of(host, 'Marta')
    open_drawer(luis)
    luis.locator('#app .drawer [data-a=qCtr]').click()
    luis.wait_for_selector('#pickBar')
    chip = luis.locator(f'#app .pchip[data-id="{mid}"]').first
    tap_center(luis, chip)
    luis.wait_for_selector('#sheet.open .qrows')
    assert 'Marta' in luis.inner_text('#sheet .sheet-h')
    assert luis.locator('#sheet .qrows li').first.locator('.qv').get_attribute('data-k') == 'poison', 'en un jugador, veneno arriba'
    tap_center(luis, luis.locator('#sheet [data-a=qStat][data-k=poison][data-d="1"]'))
    until(lambda: player(host, 'Marta')['poison'] == 1, 4, 'Marta tiene 1 de veneno')
    until(lambda: marta.locator('#app .cb.ven').count() >= 1, 5, 'Marta ve su veneno con su símbolo')
    luis.locator('#sheet [data-a=qCtrDone]').click()
    do(luis, {'type': 'stat', 'to': mid, 'k': 'poison', 'd': -1})
    # Esc (y el ✕) cancelan
    open_drawer(ana)
    ana.locator('#app .drawer [data-a=qCtr]').click()
    ana.wait_for_selector('#pickBar')
    ana.keyboard.press('Escape')
    ana.wait_for_selector('#pickBar', state='detached', timeout=3000)
    assert not ana.locator('body.picking').count()
    open_drawer(luis)
    luis.locator('#app .drawer [data-a=qCtr]').click()
    luis.locator('#pickBar [data-a=pickCancel]').click()
    luis.wait_for_selector('#pickBar', state='detached', timeout=3000)

    step('Crear fichas: 3 Soldado 1/1 en el campo de quien las crea, en el historial y para todos; recientes')
    aid = pid_of(host, 'Ana')
    before = len([c for c in GF(host)['cards'].values() if c.get('tok') and c['z'] == 'battlefield' and c['ctrl'] == aid])
    open_drawer(ana)
    ana.locator('#app .drawer [data-a=qToken]').click()
    ana.wait_for_selector('#sheet.open .tk-body')
    assert not ana.locator('#app .drawer.on').count()
    assert ana.locator('#sheet .tkg .tk[data-src=freq]').count() == 11 and ana.locator('#sheet .tk[data-src=copy]').count() == 1
    ana.locator('#sheet .tk[data-src=freq][data-k=soldier]').click()
    for _ in range(2):
        ana.locator('#sheet [data-a=tkN][data-d="1"]').click()
    assert ana.inner_text('#sheet .tk-n b') == '3'
    assert 'Soldado 1/1' in ana.inner_text('#sheet .tk-sel')
    shot(ana, 'pc-18-fichas')
    ana.locator('#sheet [data-a=tkGo]').click()
    until(lambda: len([c for c in GF(host)['cards'].values() if c.get('tok') and c['z'] == 'battlefield' and c['ctrl'] == aid]) == before + 3, 6, '3 fichas nuevas de Ana')
    assert any('Ana crea 3 fichas de Soldier 1/1' in m for m in G(host)['log']), G(host)['log'][-3:]
    for p in (luis, marta):
        until(lambda: p.evaluate(f"Object.values(window.__mesa.S.room.view.cards).filter((c) => c.tok && c.z === 'battlefield' && c.ctrl === '{aid}').length") == before + 3, 5, f'{p.name} ve las fichas')
    until(lambda: ana.locator('#app .board .cd:has(img[alt="Soldier"]) .st-tok').count() >= 3, 5, 'con su marca de ficha')
    toks = [i for i, c in GF(host)['cards'].items() if c.get('tok') and c['z'] == 'battlefield' and c['ctrl'] == aid]
    # Una ficha destruida desaparece: no va al cementerio
    grave = len(GF(host)['zones'][aid]['graveyard'])
    do(ana, {'type': 'move', 'iid': toks[0], 'to': 'graveyard'})
    until(lambda: toks[0] not in GF(host)['cards'], 4, 'la ficha deja de existir')
    assert len(GF(host)['zones'][aid]['graveyard']) == grave
    # Recientes: la última ficha, la primera del panel
    open_drawer(ana)
    ana.locator('#app .drawer [data-a=qToken]').click()
    ana.wait_for_selector('#sheet.open .tk-body')
    assert ana.locator('#sheet .tk[data-src=rec]').count() >= 1 and 'Soldier' in ana.inner_text('#sheet .tk[data-src=rec] >> nth=0')
    # Ficha personalizada (diseño propio con su color)
    ana.locator('#sheet .tk-cu > summary').click()
    ana.fill('#sheet .tk-cu input[name=n]', 'Golem')
    ana.fill('#sheet .tk-cu input[name=pt]', '3/3')
    ana.locator('#sheet .tk-cu [data-a=tkCol][data-c=G]').click()
    ana.locator('#sheet .tk-cu button', has_text='Elegir esta ficha').click()
    ana.wait_for_function("document.querySelector('#sheet .tk-sel')?.textContent.includes('Golem 3/3')")
    ana.locator('#sheet [data-a=tkGo]').click()
    until(lambda: ana.locator('#app .board .txtcard.tok.tc-G').count() == 1, 5, 'la personalizada, con su diseño')
    close_sheets(ana)

    step('Los paneles caben en 640 × 360 y en 360 px de ancho')
    for p, tag in ((luis, '640x360'), (marta, '360x740')):
        if tag == '360x740':
            p.set_viewport_size({'width': 360, 'height': 740})
            p.wait_for_selector('#app .game.tall')
            time.sleep(0.6)
        close_sheets(p)
        quick(p, 'qToken')
        p.wait_for_selector('#sheet.open .tk-body')
        time.sleep(0.4)
        fits(p, '#sheet .sheet', f'fichas {tag}')
        fits(p, '#sheet .tk-foot', f'pie del panel de fichas {tag}')
        for b in p.locator('#sheet .tk-foot :is(.qty, .tk-go)').all():
            bb = b.bounding_box()
            assert bb['height'] >= 44, (tag, bb)
        shot(p, f'movil-18-fichas-{tag}')
        close_sheets(p)
        if tag == '360x740':
            mine = put(host, 'Marta', 'Grizzly Bears', 'battlefield')
            mcd = f'#app .cd[data-i="{mine}"]'
            p.wait_for_selector(mcd)
            quick(p, 'qCtr')
            p.wait_for_selector('#pickBar')
            fits(p, '#pickBar', 'pastilla 360')
            tap_center(p, p.locator(mcd))
            p.wait_for_selector('#sheet.open .qrows')
            time.sleep(0.4)
            sb = fits(p, '#sheet .sheet', 'contadores 360x740')
            assert not overlaps(sb, box(p, mcd)), ('el panel no tapa la carta', sb, box(p, mcd))
            shot(p, 'movil-18-contadores-360')
            p.locator('#sheet [data-a=qCtrDone]').click()
            do(p, {'type': 'move', 'iid': mine, 'to': 'graveyard'})
            p.set_viewport_size({'width': 640, 'height': 360})
            p.wait_for_selector('#app .game.arena')
            time.sleep(0.6)
    do(luis, {'type': 'move', 'iid': iid, 'to': 'graveyard'})


def split_round(host, att, dfn, watchers, tag):
    """Punto 16: la atacante de att, bloqueada por dos criaturas de dfn: se abre «Repartir daño» en su móvil, los demás
    ven «está repartiendo…», se confirma, se deshace con un solo «Deshacer» y el anfitrión lo reparte por él."""
    an, dn = att.name, dfn.name
    for p in (att, dfn, *watchers):
        close_sheets(p)
    turn_of(host, an)
    to_main1(host, att)
    angel = put(host, an, 'Serra Angel', 'battlefield')
    b1 = put(host, dn, 'Grizzly Bears', 'battlefield')
    b2 = put(host, dn, 'Grizzly Bears', 'battlefield')
    host.evaluate("(i) => { window.__mesa.S.room.game.cards[i].sick = false; }", angel)
    attack_i = host.evaluate("async () => (await import('./js/engine.js')).phaseIndex('attack')")
    do(att, {'type': 'phase', 'to': attack_i})
    do(att, {'type': 'attack', 'iid': angel, 'to': {'p': pid_of(host, dn)}})
    do(att, {'type': 'next'})
    until(lambda: GF(host).get('combat') is not None, 5, 'paso de bloqueos')
    for p in (att, dfn, *watchers):
        close_sheets(p)
    do(dfn, {'type': 'blocks', 'assign': {b1: angel, b2: angel}})
    until(lambda: GF(host).get('dmgSplit'), 5, 'la partida espera el reparto')
    # El panel se abre solo en el móvil de quien ataca
    att.wait_for_selector('#sheet.open .sp-rows', timeout=6000)
    time.sleep(0.4)
    sb = fits(att, '#sheet .sheet', f'repartir daño {tag}')
    acd = att.locator(f'#app .cd[data-i="{angel}"]')
    if acd.count() and acd.first.is_visible():
        assert not overlaps(sb, acd.first.bounding_box()), ('el panel no tapa la atacante', sb, acd.first.bounding_box())
    assert att.locator('#sheet .sp-rows li').count() == 2
    assert 'Daño por repartir: 4' in att.inner_text('#sheet .sp-head')
    for b in att.locator('#sheet .sp-rows .qty').all():
        bb = b.bounding_box()
        assert bb['width'] >= 44 and bb['height'] >= 44, bb
    for p in (dfn, *watchers):
        until(lambda: p.locator('#splitBar').count() and f'{an} está repartiendo el daño' in p.inner_text('#splitBar'), 5, f'{p.name} ve quién reparte')
    shot(att, f'reparto-{tag}')
    shot(watchers[0] if watchers else dfn, f'reparto-espera-{tag}')
    # Mantener pulsado «+» avanza solo
    plus1 = att.locator('#sheet .sp-q[data-d="1"]').first
    b = plus1.bounding_box()
    if getattr(att, 'mobile', False):
        touch_hold(att, b['x'] + b['width'] / 2, b['y'] + b['height'] / 2, 1100)
    else:
        att.mouse.move(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)
        att.mouse.down()
        time.sleep(1.1)
        att.mouse.up()
    until(lambda: int(att.locator('#sheet .sp-v').first.inner_text()) >= 3, 3, 'mantener pulsado suma deprisa')
    # Avisos (no bloquean) y «Repartir automático»: 2 y 2, letal a los dos
    assert 'Sobran' in att.inner_text('#sheet .sp-warn') or 'Faltan' in att.inner_text('#sheet .sp-warn')
    att.locator('#sheet [data-a=splitAuto]').click()
    until(lambda: [att.locator('#sheet .sp-v').nth(i).inner_text() for i in range(2)] == ['2', '2'], 3, 'reparto automático 2 y 2')
    assert att.locator('#sheet .sp-rows li.lethal').count() == 2 and not att.locator('#sheet .sp-warn').count()
    att.locator('#sheet [data-a=splitGo]').click()
    until(lambda: GF(host)['cards'].get(b1, {}).get('z') == 'graveyard' and GF(host)['cards'].get(b2, {}).get('z') == 'graveyard', 5, 'los dos osos mueren')
    assert any(f'{an} reparte 4 de daño de Serra Angel: 2 a Grizzly Bears, 2 a Grizzly Bears.' in m for m in G(host)['log']), G(host)['log'][-4:]
    assert GF(host)['cards'][angel]['z'] == 'graveyard', 'el ángel recibe 2 + 2'
    for p in (dfn, *watchers):
        until(lambda: any(f'{an} reparte 4 de daño' in t for t in toasts(p)), 5, f'notificación en {p.name}')
        until(lambda: not p.locator('#splitBar').count(), 3, 'se quita el aviso')
    # Un solo «Deshacer» lo revierte (y se vuelve a pedir el reparto)
    undo_btn(att).click()
    att.wait_for_selector('#dialog.open')
    dialog(att, True)
    until(lambda: GF(host).get('dmgSplit') and GF(host)['cards'][b1]['z'] == 'battlefield', 5, 'deshacer: los osos vuelven y se espera el reparto')
    att.wait_for_selector('#sheet.open .sp-rows', timeout=6000)
    close_sheets(att)
    until(lambda: att.locator('#splitBar [data-a=splitOpen]').count() == 1, 3, 'cerrado, se puede volver a abrir desde el aviso')
    # Si no responde en un minuto, el anfitrión lo reparte por él
    if host is not att:
        assert not host.locator('#splitBar [data-a=splitAutoHost]').count(), 'antes del minuto no hay botón'
        host.evaluate("() => { window.__mesa.S.room.game.dmgSplit.t -= 61000; }")
        until(lambda: host.locator('#splitBar [data-a=splitAutoHost]').count() == 1, 4, 'botón del anfitrión')
        host.locator('#splitBar [data-a=splitAutoHost]').click()
        until(lambda: not GF(host).get('dmgSplit'), 5, 'reparto automático del anfitrión')
        assert any('(automático)' in m and f'(por {an})' in m for m in G(host)['log']), G(host)['log'][-3:]
    else:
        att.locator('#splitBar [data-a=splitOpen]').click()
        att.wait_for_selector('#sheet.open .sp-rows')
        att.locator('#sheet [data-a=splitAuto]').click()
        att.locator('#sheet [data-a=splitGo]').click()
        until(lambda: not GF(host).get('dmgSplit'), 5, 'reparto confirmado')
    do(att, {'type': 'next'})
    for p in (att, dfn, *watchers):
        until(lambda: not p.locator('#splitBar').count(), 3, 'sin avisos')
        close_sheets(p)


def run_split(ana, luis, marta):
    step('Repartir daño con 3 jugadores: Luis (640 × 360) ataca a Ana con un 4/4 y Ana bloquea con dos 2/2')
    split_round(ana, luis, ana, [marta], 'movil-640x360')


def run_backs(ana, luis, marta):
    host = ana
    step('Reversos: Luis sube una imagen; los demás la ven en todas sus cartas boca abajo; con «No», su color')
    for p in PS:
        p.evaluate('window.__rx.length = 0')
    lid = pid_of(host, 'Luis')
    open_settings(luis, 'mesa')
    luis.locator('#sheet input[data-ch=backFile]').set_input_files({'name': 'reverso.png', 'mimeType': 'image/png', 'buffer': png_bytes()})
    luis.wait_for_selector('#backCrop canvas')
    luis.locator('#backCrop [data-x="1"]').click()
    until(lambda: any('Reverso guardado' in t for t in toasts(luis)), 6, 'reverso guardado')
    close_sheets(luis)
    color = host.evaluate(f"window.__mesa.S.room.game.players.find((p) => p.id === '{lid}').color")
    # Ana (PC, con las manos de los rivales boca abajo) y Marta (tocando la ficha de Luis: su lado de la mesa, con su
    # biblioteca boca abajo)
    marta.locator(f'#app .otabs .tab[data-id="{lid}"]').click()
    marta.wait_for_selector(f'#app .ophud[data-id="{lid}"]', timeout=4000)
    for p in (ana, marta):
        def all_use():
            r = p.evaluate(f"""(() => {{ const bs = [...document.querySelectorAll('#app .back')].filter((b) => b.classList.contains('bk-p-{lid}') || [...b.classList].some((c) => /^p\\d+$/.test(c) && c === 'p' + (window.__mesa.S.room.view.players.find((x) => x.id === '{lid}')?.color ?? -1)));
              return {{ n: bs.length, img: bs.filter((b) => b.classList.contains('bk-img') && b.classList.contains('bk-p-{lid}')).length, css: (document.getElementById('backsCss')?.textContent || '').includes('bk-p-{lid}') }}; }})()""")
            return r['n'] >= 1 and r['img'] == r['n'] and r['css'] and r
        until(all_use, 8, f'{p.name} ve el reverso de Luis en todas sus cartas boca abajo')
    shot(ana, 'pc-11-reverso')
    # El mensaje del reverso es uno por jugador (no por carta) y no lleva datos de ninguna carta
    for p in (ana, marta):
        msgs = [m for m in (json.loads(x) for x in p.evaluate(RX_JS) if x.startswith('{')) if m.get('t') in ('back', 'backs')]
        assert msgs, f'{p.name} no ha recibido el reverso'
        for m in msgs:
            b = m.get('back') or next(iter((m.get('backs') or {}).values()), None)
            assert b and set(b.keys()) == {'k', 'data'} and b['data'].startswith('data:image/'), {k: (v if k != 'data' else '…') for k, v in (b or {}).items()}
            raw = json.dumps(m)
            assert '"iid"' not in raw and '"def"' not in raw and not any(f'"{c}"' in raw for c in GF(host)['cards']), 'el reverso lleva datos de una carta'
        assert len(msgs) <= 2, f'un mensaje por jugador, no por carta: {len(msgs)}'
    # Marta no quiere ver reversos personalizados: ve el de Luis con su color
    open_settings(marta, 'mesa')
    sw = marta.locator('#sheet input[data-k=seeBacks]')
    assert sw.is_checked()
    sw.click()
    close_sheets(marta)
    until(lambda: marta.locator(f'#app .back.bk-p-{lid}').count() == 0 and marta.locator('#app .back').count() >= 1, 5, 'con «No», el color de Luis')


def run_esc(ana):
    step('Esc cierra por orden: la carta ampliada, los ajustes, la ayuda, la música y el menú')
    js = lambda s: ana.evaluate(f"document.querySelector('{s}').click()")  # noqa: E731
    js('#app .drawer [data-a=gSettings]')
    ana.wait_for_selector('#sheet.open .set-tabs')
    js('#app .hud [data-a=gDrawer]')
    js('#music .music-tap')
    js('#app .hud-r .ph-help')
    # (Ana ya ha usado el ratón: la carta ampliada sale como en el PC)
    js('#app .hud [data-a=gDrawer]') if not ana.locator('#app .drawer.on').count() else None
    js('#music .music-tap') if not ana.locator('#musicPop').count() else None
    js('#app .hud-r .ph-help') if not ana.locator('#phaseHelp').count() else None
    js('#app .board .cd[data-a=cardZoom]')
    ana.wait_for_selector('.zoomv')
    for what, sel in (('carta ampliada', '.zoomv'), ('ajustes', '#sheet.open'), ('ayuda', '#phaseHelp'), ('música', '#musicPop'), ('menú', '#app .drawer.on')):
        assert ana.locator(sel).count() == 1, f'{what} debería estar abierto'
        ana.keyboard.press('Escape')
        ana.wait_for_selector(sel, state='detached', timeout=3000)
        print(f'    Esc cierra: {what}', flush=True)


def run_leave(ana, luis, marta, code):
    host = ana
    step('Rendirse y salir: piden confirmación y hacen lo esperado')
    # Marta: cancelar no hace nada; aceptar, se rinde y los demás siguen jugando
    open_drawer(marta)
    marta.locator('#app .drawer [data-a=concede]').click()
    assert 'Pierdes la partida. Los demás jugadores seguirán jugando.' in dialog_text(marta)
    dialog(marta, False)
    assert not player(host, 'Marta')['out']
    open_drawer(marta)
    marta.locator('#app .drawer [data-a=concede]').click()
    dialog_text(marta)
    dialog(marta, True)
    until(lambda: player(host, 'Marta')['out'], 5, 'Marta se rinde')
    assert not G(host)['over'], 'la partida sigue para los demás'
    # Luis: salir de la sala y volver a entrar con el mismo código
    open_drawer(luis)
    luis.locator('#app .drawer [data-a=gLeave]').click()
    assert 'Saldrás de la sala. Podrás volver a entrar con el mismo código mientras la partida siga.' in dialog_text(luis)
    dialog(luis, False)
    assert luis.locator('#app .game').count() == 1
    open_drawer(luis)
    luis.locator('#app .drawer [data-a=gLeave]').click()
    dialog_text(luis)
    dialog(luis, True)
    luis.wait_for_selector('.home', timeout=10000)
    btn(luis, 'Unirse', exact=False)
    luis.fill('input[name=code]', code)
    luis.select_option('select[name=deck]', index=0)
    btn(luis, 'Unirse', exact=False)
    luis.wait_for_selector('.game.arena', timeout=20000)
    until(lambda: luis.evaluate('window.__mesa.S.room.view?.zones') is not None, 10, 'Luis vuelve a la partida')
    assert player(host, 'Luis')['hand'] >= 1


def run_shots(ana, luis):
    step('Capturas en 640 × 360 y 1920 × 1080: sin solapes entre las esquinas, la fase, la música y la mano')
    sels = ['#app .hud > :not(.music-slot)', '#app .hud-r > *', '#music', '#app .g-act .g-bar > *', '#app .hand .hcard', '#app .ask', '#app .otabs', '#app .ophud > .por', '#app .mhud', '#app .arp']
    for p, tag in ((luis, '640x360'), (ana, '1920x1080')):
        close_sheets(p)
        p.mouse.move(5, 5) if not p.mobile else None
        time.sleep(0.4)
        no_overlap(p, sels, tag)
        assert p.evaluate('document.documentElement.scrollWidth') <= p.viewport_size['width'], tag
        p.screenshot(path=f'{SHOTS}/captura-{tag}.png')
        p.locator('#app .hud-r .rp-tog').click()
        p.wait_for_selector('#app .game.rp-max')
        time.sleep(0.35)
        # (con la máquina cargada la transición del panel tarda más: se mide cuando ha acabado)
        p.wait_for_function("!document.getAnimations().some((a) => a instanceof CSSTransition)", timeout=5000)
        no_overlap(p, sels + ['#app .rp-ex > *'], tag + ' panel ampliado')
        p.screenshot(path=f'{SHOTS}/captura-{tag}-panel.png')
        p.locator('#app .hud-r .rp-tog').click()
        time.sleep(0.35)
    # Y en PC desde 1280 × 720
    ana.set_viewport_size({'width': 1280, 'height': 720})
    time.sleep(0.6)
    no_overlap(ana, sels, '1280x720')
    assert ana.evaluate('document.documentElement.scrollWidth') <= 1280
    ana.screenshot(path=f'{SHOTS}/captura-1280x720.png')
    ana.set_viewport_size({'width': 1920, 'height': 1080})


def run(browser):
    """Lo lanza run.py (o este archivo solo). Devuelve los errores de consola."""
    ana, luis, marta, code = run_ui(browser)
    run_layers(ana, luis, marta)
    run_hand(ana, luis, marta)
    run_global(ana, luis, marta)
    run_symbols(ana, luis, marta)
    run_quick(ana, luis, marta)
    run_split(ana, luis, marta)
    run_backs(ana, luis, marta)
    run_esc(ana)
    run_shots(ana, luis)
    run_leave(ana, luis, marta, code)
    for p in PS:
        p.context.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        bad = run(browser)
        browser.close()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
