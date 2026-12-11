"""Mesa en 3D y multijugador: partidas de 2, 4 y 6 jugadores en vertical (360 px), en el móvil girado y en el PC.

Comprueba:
· que barajar no envía el orden de la biblioteca a nadie (se espían los mensajes que llegan a cada invitado) y que
  los demás ven la animación de barajar;
· que en una partida de 4 jugadores nadie recibe cartas ocultas de otro (manos y bibliotecas);
· que los contadores de las pilas (biblioteca, cementerio, exilio) son correctos en todos los móviles tras mover cartas;
· que al pasar el ratón por una carta pagable se elevan la carta y sus fuentes de maná, y con una no pagable no pasa
  nada; en el móvil, el primer toque la selecciona y el segundo la lanza (con el aviso si puede que no llegue el maná);
· las fichas de los rivales, el rival ampliado (cerrar y deslizar) y que nada desborde a 360 px ni en horizontal;
  botones de 44 px como mínimo.
Se lanza como run.py (servidor PeerJS local y python3 -m http.server 8080). MESA3D_ONLY=2,4,6 elige las partidas.
"""
import json, os, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from mock_scryfall import handle
from mock_youtube import mock_youtube
from ui import hand_point, hand_click

BASE = os.environ.get('MESA_BASE', 'http://localhost:8080/')
SHOTS = '/tmp/shots-mesa3d'
os.makedirs(SHOTS, exist_ok=True)
NET = {'prio': True, 'peerHost': '127.0.0.1', 'peerPort': '9000', 'peerPath': '/myapp', 'peerSecure': False, 'cardLang': 'en', 'prioTimer': False, 'anim': False, 'music': {'on': False}}
ONLY = os.environ.get('MESA3D_ONLY', '2,4,6')
NAMES = ['Ana', 'Luis', 'Marta', 'Pablo', 'Iker', 'Sara']

DECK = """Deck
16 Mountain
16 Forest
4 Lightning Bolt
4 Grizzly Bears
4 Llanowar Elves
4 Goblin Guide
4 Serra Angel
4 Island
4 Counterspell
"""

# Espía: guarda en window.__rx todo lo que llega por el canal de datos (texto JSON de PeerJS)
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
# Junta los trozos (wire.js) y devuelve todo lo recibido como un solo texto
RX_JS = """() => { const parts = {}; const out = [];
  for (const raw of window.__rx) { let m; try { m = JSON.parse(raw); } catch { out.push(raw); continue; }
    if (m && m.t === 'part') { (parts[m.id] ||= [])[m.i] = m.d; if (parts[m.id].filter((x) => x != null).length === m.n) out.push(parts[m.id].join('')); }
    else out.push(raw); }
  return out.join('\\n'); }"""

errors = []
pages = {}


def ctx_page(browser, name, anim=False):
    ctx = browser.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='es-ES')
    # Las pruebas juegan con «Aplicar las reglas» y «Automatizaciones» (en la app salen desactivadas por defecto)
    ctx.add_init_script("for (const k of ['reglasOn', 'autoOn']) if (localStorage.getItem('mtgprox.' + k) === null) localStorage.setItem('mtgprox.' + k, 'true')")
    # Los ajustes de prueba se ponen la primera vez; después se respetan los cambios (p. ej. el tapete elegido)
    ctx.add_init_script(f"if (!localStorage.getItem('mtgprox.settings')) localStorage.setItem('mtgprox.settings', JSON.stringify({json.dumps(dict(NET, name=name, anim=anim))}))")
    ctx.add_init_script(SPY)
    ctx.route(lambda u: '.scryfall.' in u or 'mymemory' in u or 'fonts.g' in u or 'images.unsplash.com' in u, handle)
    mock_youtube(ctx)
    p = ctx.new_page()
    p.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(f'[{name}] {m.text}'))
    p.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR {e}'))
    p.on('dialog', lambda d: d.accept())
    p.goto(BASE)
    p.name = name
    pages[name] = p
    return p


def step(msg):
    print(f'· {msg}', flush=True)


def shot(p, n):
    p.wait_for_timeout(350)
    p.screenshot(path=f'{SHOTS}/{n}.png')


def until(fn, timeout=10, msg=''):
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout:
        try:
            v = fn()
            if v:
                return v
        except Exception as e:  # noqa: BLE001
            last = e
        time.sleep(0.15)
    raise AssertionError(f'Tiempo agotado: {msg} {last or ""}')


def btn(p, text, exact=True):
    p.get_by_role('button', name=text, exact=exact).first.click()


def sheet_btn(p, text, exact=True):
    """Pulsa un botón de la hoja abierta. Si está tras «Más acciones» (menú de una carta), lo abre antes: plegado no
    está en el árbol de accesibilidad y get_by_role no lo encuentra."""
    b = p.locator('#sheet').get_by_role('button', name=text, exact=exact).first
    try:
        b.wait_for(state='visible', timeout=1500)
    except Exception:
        more = p.locator('#sheet details.amore:not([open]) > summary')
        if more.count():
            more.first.click()
    b.click()


def close_sheets(p):
    for _ in range(6):
        if p.locator('#dialog.open').count():
            p.locator('#dialog [data-x="0"]').click()
            time.sleep(0.15)
        if not p.locator('#sheet.open').count():
            return
        p.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
        time.sleep(0.15)


def import_deck(p):
    p.goto(BASE)
    btn(p, 'Mis mazos', exact=False)
    btn(p, 'Nuevo mazo', exact=False)
    p.fill('#importText', DECK)
    btn(p, 'Importar (sustituir)')
    p.wait_for_selector('.check', timeout=15000)
    p.wait_for_function("!document.querySelector('[data-a=doImport]')?.disabled", timeout=20000)
    time.sleep(0.4)
    p.goto(BASE)


def G(host):
    return host.evaluate("() => JSON.parse(JSON.stringify(window.__mesa.S.room.game))")


def pid_of(host, name):
    return next(p['id'] for p in G(host)['players'] if p['name'] == name)


def do(p, action):
    """Acción de la partida desde ese móvil (la misma vía que usan los botones)."""
    p.evaluate("(a) => window.__mesa.S.room.do(a)", action)
    time.sleep(0.25)


def find(host, pid, zone, name):
    g = G(host)
    for iid in g['zones'][pid][zone]:
        d = host.evaluate("(id) => window.__mesa.S.room.getDef(id)?.name", g['cards'][iid]['def'])
        if d == name:
            return iid
    return None


def no_overflow(p, tag):
    w = p.evaluate('document.documentElement.scrollWidth')
    vw = p.evaluate('innerWidth')
    assert w <= vw, f'{tag}: desborda ({w} > {vw})'
    # Nada se sale por la derecha de la pantalla (las filas con scroll propio no cuentan)
    bad = p.evaluate("""(vw) => [...document.querySelectorAll('#app .game > *, #app .g-main > *, #app .myarea, #app .mebar, #app .pbar, #app .g-bar')]
        .filter((el) => !el.closest('[inert]'))  // el menú ☰ cerrado espera fuera de la pantalla (y está inerte)
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width && (r.right > vw + 1 || r.left < -1); }).map((el) => el.className)""", vw)
    assert not bad, f'{tag}: se sale de la pantalla: {bad}'


def min_44(p, tag):
    """Botones de la mesa de 44 px como mínimo (los de la mano y las cartas del campo son cartas: no cuentan)."""
    small = p.evaluate("""() => [...document.querySelectorAll('#app .game button, #app .game [role=button]')]
        .filter((el) => !el.closest('.hand, .board, .stackp li') && el.offsetParent)
        .map((el) => { const r = el.getBoundingClientRect(); return { c: el.className, t: (el.getAttribute('aria-label') || el.textContent).trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter((x) => x.w && (x.w < 43.5 || x.h < 43.5))""")
    assert not small, f'{tag}: botones de menos de 44 px: {small[:6]}'


def create_room(a):
    a.goto(BASE)
    a.wait_for_selector('.home')
    btn(a, 'Crear sala', exact=False)
    a.select_option('select[name=deck]', index=0)
    a.locator('input[name=rules]').set_checked(False)
    btn(a, 'Crear sala', exact=False)
    a.wait_for_selector('.code-big')
    return a.inner_text('.code-big').strip()


def join(p, code):
    p.goto(BASE)
    p.wait_for_selector('.home')
    btn(p, 'Unirse', exact=False)
    p.fill('input[name=code]', code)
    p.select_option('select[name=deck]', index=0)
    btn(p, 'Unirse', exact=False)
    p.wait_for_selector('.seats', timeout=20000)


def start(a, ps):
    a.wait_for_selector(f'.seats li:nth-child({len(ps)})', timeout=30000)
    a.wait_for_function("!document.querySelector('[data-a=startGame]')?.disabled", timeout=30000)
    btn(a, 'Empezar partida')
    for p in ps:
        p.wait_for_selector('.game', timeout=20000)
    time.sleep(0.5)
    for p in ps:
        if p.locator('.mull [data-a=keep]').count():
            p.locator('.mull [data-a=keep]').click()
    time.sleep(0.6)
    for p in ps:
        p.evaluate('window.__rx.length = 0')  # lo de antes (sala de espera) no cuenta


def leave(a, guests):
    close_sheets(a)
    a.set_viewport_size({'width': 360, 'height': 780})
    btn(a, 'Menú')
    sheet_btn(a, 'Salir')
    if a.locator('#dialog.open').count():
        a.locator('#dialog [data-x="1"]').click()
    a.wait_for_selector('.home', timeout=10000)
    for p in guests:
        p.goto(BASE)


def check_hidden(host, ps, tag):
    """Nadie recibe cartas ocultas de otro: ni de su mano ni de su biblioteca (en ningún mensaje desde que empezó)."""
    g = G(host)
    for p in ps[1:]:
        pid = pid_of(host, p.name)
        rx = p.evaluate(RX_JS)
        assert len(rx) > 1000, f'{tag}: el espía no ha recogido mensajes de {p.name}'
        for other in g['players']:
            if other['id'] == pid:
                continue
            hidden = g['zones'][other['id']]['hand'] + g['zones'][other['id']]['library']
            leaked = [i for i in hidden if f'"{i}"' in rx]
            assert not leaked, f'{tag}: {p.name} ha recibido cartas ocultas de {other["name"]}: {leaked[:5]}'
        # Y en lo que ve ahora: de los demás, solo cuántas cartas tienen
        v = p.evaluate('window.__mesa.S.room.view')
        for opid, z in v['zones'].items():
            if opid != pid:
                assert z['hand'] is None and 'library' not in z


def swipe(p, x1, x2, y):
    """Desliza el dedo de verdad (eventos táctiles), como en el móvil."""
    cdp = p.context.new_cdp_session(p)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x1, 'y': y}]})
    for k in range(1, 4):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x1 + (x2 - x1) * k / 3, 'y': y}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    cdp.detach()


def pile_counts(p, pid):
    def n(z):
        loc = p.locator(f'#app .zone[data-z="{z}"][data-id="{pid}"] .pcap b')
        return int(loc.first.inner_text()) if loc.count() else None
    return {z: n(z) for z in ('library', 'graveyard', 'exile')}


# ===================================================================================
def table_game(n, browser_pages):
    ps = browser_pages[:n]
    a = ps[0]
    tag = f'p{n}'
    step(f'Partida de {n} jugadores')
    for p in ps:
        p.set_viewport_size({'width': 360, 'height': 780})
    code = create_room(a)
    for p in ps[1:]:
        join(p, code)
    start(a, ps)
    aid = pid_of(a, 'Ana')
    b = ps[1]

    # ---------- vertical: un rival enfrente y, con varios, una pestaña por rival ----------
    tabs = n - 1 if n > 2 else 0
    for p in ps:
        assert p.locator('.otabs .tab').count() == tabs, f'{p.name}: pestañas {p.locator(".otabs .tab").count()}'
        assert p.locator('.pbar .phase em').count() == 1 and p.locator('.pbar .stk').count() == 1
        assert p.locator('.mesa3d .plane .side.mine .board.me').count() == 1
        assert p.locator('.mesa3d.both .plane > .side.opp + .midline + .side.mine').count() == 1, 'tu lado y, enfrente, el de un rival'
        assert p.locator('.rival .ohand').count() == 1 and p.locator('.rival .rclose').count() == 0, 'siempre hay un rival enfrente (sin ✕)'
        assert p.locator('.side.mine .piles .zone').count() == 4, 'pila, exilio, cementerio y biblioteca'
        assert p.locator('.side.mine .strip .pchip.me .life').count() == 1, 'tu vida, junto a tu zona de mando'
        no_overflow(p, f'{tag} vertical {p.name}')
        min_44(p, f'{tag} vertical {p.name}')
    if n >= 5:
        assert a.evaluate("getComputedStyle(document.querySelector('.otabs')).overflowX") in ('auto', 'scroll'), 'con muchos rivales, la fila se desliza'
    # El tablero se inclina y la mano no
    tr = a.evaluate("getComputedStyle(document.querySelector('.mesa3d .plane')).transform")
    assert tr.startswith('matrix3d'), f'el tablero va inclinado en 3D: {tr}'
    assert a.evaluate("getComputedStyle(document.querySelector('.hand')).transform") == 'none'
    order = [p['id'] for p in G(a)['players']]
    i = order.index(aid)
    act = G(a)['turn']['active']
    if tabs:
        # Orden de turno: la primera pestaña es el siguiente jugador; el que juega su turno lleva el punto naranja
        assert a.locator('.otabs .tab').first.get_attribute('data-id') == order[(i + 1) % n]
        for p in ps:
            if act != pid_of(a, p.name):
                assert p.locator(f'.otabs .tab.active[data-id="{act}"] .tdot').count() == 1
    # Se ve el rival que juega su turno (o, en tu turno, el siguiente en la mesa)
    for p in ps:
        me_id = pid_of(a, p.name)
        want = act if act != me_id else order[(order.index(me_id) + 1) % n]
        until(lambda: p.locator('.rival').get_attribute('data-id') == want, 4, f'{p.name} ve al rival que toca')
    shot(a, f'{tag}-01-vertical')
    no_overflow(a, f'{tag} rival enfrente')
    if n > 2:
        # Las pestañas cambian de rival; deslizar el dedo sobre su lado pasa al siguiente
        first = a.locator('.rival').get_attribute('data-id')
        other = [t for t in a.locator('.otabs .tab').evaluate_all('(ts) => ts.map((t) => t.dataset.id)') if t != first][0]
        a.locator(f'.otabs .tab[data-id="{other}"]').click()
        until(lambda: a.locator('.rival').get_attribute('data-id') == other, 3, 'la pestaña enseña a ese rival')
        assert a.locator(f'.otabs .tab.viewed[data-id="{other}"]').count() == 1
        box = a.locator('.mesa3d.both .side.opp').bounding_box()
        y = box['y'] + box['height'] / 2
        swipe(a, box['x'] + box['width'] * 0.8, box['x'] + box['width'] * 0.2, y)
        until(lambda: a.locator('.rival').get_attribute('data-id') != other, 3, 'deslizar pasa al siguiente rival')
    shot(a, f'{tag}-02-rival')

    # ---------- barajar: los demás lo ven, pero no reciben el orden ----------
    a.locator('.zone.lib').first.click()
    sheet_btn(a, 'Barajar')
    time.sleep(0.6)
    # Luis tiene las animaciones activadas: ve la mini animación sobre la ficha de Ana
    until(lambda: b.evaluate('window.__mesa.S.room.view.shuf')[aid] >= 2, 5, 'el aviso de barajar llega')
    if n == 4:
        check_hidden(a, ps, f'{tag} tras barajar')

    # ---------- contadores de las pilas tras mover cartas ----------
    g = G(a)
    lib = g['zones'][aid]['library']
    hand = g['zones'][aid]['hand']
    do(a, {'type': 'mill', 'n': 2})
    do(a, {'type': 'move', 'iid': hand[0], 'to': 'graveyard'})
    do(a, {'type': 'move', 'iid': hand[1], 'to': 'exile'})
    do(a, {'type': 'move', 'iid': lib[-1], 'to': 'exile'})
    time.sleep(0.6)
    g = G(a)
    want = {'library': len(g['zones'][aid]['library']), 'graveyard': len(g['zones'][aid]['graveyard']), 'exile': len(g['zones'][aid]['exile'])}
    assert want['graveyard'] == 3 and want['exile'] == 2, want
    assert pile_counts(a, aid) == want, (pile_counts(a, aid), want)
    for p in ps[1:]:
        # Su lado enfrente (con su pestaña, si hay varios rivales): sus pilas
        if n > 2:
            p.locator(f'.otabs .tab[data-id="{aid}"]').click()
        p.wait_for_selector(f'.rival[data-id="{aid}"]')
        until(lambda: pile_counts(p, aid) == want, 4, f'pilas de Ana en el móvil de {p.name}: {pile_counts(p, aid)} != {want}')
        if p is b:
            shot(p, f'{tag}-03-pilas-ana')
    # El cementerio se abre al tocarlo, con la lista completa
    a.locator(f'.zone[data-z=graveyard][data-id="{aid}"]').click()
    a.wait_for_selector('#sheet.open')
    assert a.locator('#sheet .gcard, #sheet [data-i]').count() >= 3, a.inner_text('#sheet')[:200]
    close_sheets(a)
    shot(a, f'{tag}-04-pilas')

    # ---------- horizontal (móvil girado) y PC: disposición «Arena», un rival enfrente ----------
    for (w, h, lay) in ((844, 390, 'wide'), (1280, 800, 'split')):
        for p in (a, ps[-1]):
            p.set_viewport_size({'width': w, 'height': h})
            p.wait_for_selector(f'.game.{lay}.ar2', timeout=5000)
            no_overflow(p, f'{tag} {lay} {p.name}')
            assert p.locator('.mesa3d.both .side.opp').count() == 1, 'un solo rival enfrente, en el mismo tapete'
            assert p.locator('.half.mine .board.me').count() == 1
            assert p.locator('.otabs .tab').count() == (n - 1 if n > 2 else 0)
            assert p.locator('.ophud .por .life').count() == 1 and p.locator('.mhud .por .life').count() == 1
            assert p.locator('.mpiles .z-library').count() == 1 and p.locator('.opiles .z-library').count() == 1
            # El rival que se ve es el de su retrato y sus pilas
            seen = p.locator('.ophud').get_attribute('data-id')
            assert p.locator(f'.opiles[data-id="{seen}"]').count() == 1 and p.locator(f'.mesa3d .side.opp[data-id="{seen}"]').count() == 1
            shot(p, f'{tag}-05-{lay}-{p.name}')
        if n > 2:
            other = [t for t in a.locator('.otabs .tab').evaluate_all('(ts) => ts.map((t) => t.dataset.id)') if t != a.locator('.ophud').get_attribute('data-id')][0]
            a.locator(f'.otabs .tab[data-id="{other}"]').click()
            a.wait_for_selector(f'.ophud[data-id="{other}"]')
            no_overflow(a, f'{tag} {lay} otro rival')
            shot(a, f'{tag}-06-{lay}-otro-rival')
    for p in (a, ps[-1]):
        p.set_viewport_size({'width': 360, 'height': 780})
    if n == 4:
        check_hidden(a, ps, f'{tag} al final')
    return ps


def hover_and_tap(a, b):
    """Elevar la carta pagable y sus fuentes (PC y móvil). Ana tiene una Montaña en el campo."""
    step('Elevar la carta que se puede pagar y sus fuentes de maná')
    aid = pid_of(a, 'Ana')
    # Prepara la mesa con las acciones de siempre: una Montaña al campo, un Rayo y un Ángel a la mano
    for name, to in (('Mountain', 'battlefield'), ('Lightning Bolt', 'hand'), ('Serra Angel', 'hand')):
        iid = find(a, aid, 'library', name)
        assert iid, name
        do(a, {'type': 'move', 'iid': iid, 'to': to})
    time.sleep(0.5)
    a.set_viewport_size({'width': 1280, 'height': 800})
    a.wait_for_selector('.game.split')
    bolt = a.locator('.hand .hcard:has(img[alt="Lightning Bolt"])').first
    angel = a.locator('.hand .hcard:has(img[alt="Serra Angel"])').first
    bolt.hover()
    until(lambda: a.locator('.hand .hcard.lift').count() == 1, 3, 'el Rayo se eleva')
    assert 'Lightning Bolt' in a.locator('.hand .hcard.lift img').get_attribute('alt')
    assert a.locator('#app .board .cd.pay-hi').count() == 1, 'se ilumina la Montaña'
    assert a.locator('#app .board .cd.pay-hi img[alt="Mountain"]').count() == 1
    assert a.evaluate("document.querySelector('#app .board .cd.pay-hi').style.getPropertyValue('--pc')") == '#ff6a4a', 'con el color rojo'
    lift = a.evaluate("getComputedStyle(document.querySelector('.hand .hcard.lift > img')).translate")
    assert lift and lift != 'none', lift
    shot(a, 'hover-01-pagable')
    # Al Ángel por un punto suyo que se vea (el Rayo elevado lo tapa en parte)
    a.mouse.move(640, 300)
    time.sleep(0.3)
    a.mouse.move(*hand_point(a, 'Serra Angel'))
    until(lambda: a.locator('.hand .hcard.lift').count() == 0, 3, 'el Ángel no se eleva')
    assert a.locator('#app .board .cd.pay-hi').count() == 0
    shot(a, 'hover-02-no-pagable')
    a.mouse.move(640, 300)
    assert a.locator('.hand .hcard.lift').count() == 0
    # Con las animaciones quitadas, la iluminación del maná sigue
    assert a.evaluate("document.body.classList.contains('no-anim')")
    bolt.hover()
    until(lambda: a.locator('#app .board .cd.pay-hi').count() == 1, 3, 'la iluminación sigue sin animaciones')
    a.mouse.move(640, 300)
    # Nadie más se entera de qué carta miras
    b.evaluate('window.__rx.length = 0')
    bolt.hover()
    time.sleep(0.5)
    assert 'pay' not in b.evaluate(RX_JS) or b.evaluate('window.__rx.length') == 0, 'no se envía nada al pasar el ratón'
    assert b.evaluate('window.__rx.length') == 0, 'pasar el ratón no envía nada'
    a.mouse.move(640, 300)

    # ---------- móvil: primer toque selecciona, segundo lanza ----------
    a.set_viewport_size({'width': 360, 'height': 780})
    a.wait_for_selector('.game.tall')
    bolt = a.locator('.hand .hcard:has(img[alt="Lightning Bolt"])').first
    bolt.scroll_into_view_if_needed()
    bolt.tap()
    until(lambda: a.locator('.hand .hslot.sel .hcard.lift').count() == 1, 3, 'primer toque: se selecciona y se eleva')
    assert a.locator('#app .board.me .cd.pay-hi').count() == 1
    assert not a.locator('#sheet.open').count(), 'el primer toque no lanza'
    assert a.locator('.hand .hslot.sel .hzoom').is_visible()
    shot(a, 'tap-01-seleccionada')
    # La lupa la enseña en grande
    a.locator('.hand .hslot.sel .hzoom').tap()
    a.wait_for_selector('.zoomv')
    a.locator('.zoomv').click(position={'x': 5, 'y': 5})
    a.wait_for_selector('.zoomv', state='detached')
    # Tocar fuera (el campo) la suelta
    sb = a.locator('#app .mesa-slot').bounding_box()
    a.touchscreen.tap(sb['x'] + 3, sb['y'] + sb['height'] / 2)
    until(lambda: a.locator('.hand .hslot.sel').count() == 0 and a.locator('.hand .hcard.lift').count() == 0, 3, 'tocar fuera la suelta')
    # Segundo toque: la lanza (se abre la hoja para elegir el objetivo)
    bolt.tap()
    time.sleep(0.3)
    bolt.tap()
    a.wait_for_selector('#sheet.open', timeout=5000)
    assert 'Lanzar Lightning Bolt' in a.inner_text('#sheet .sheet-h'), a.inner_text('#sheet .sheet-h')
    # Objetivos válidos: las fichas de los rivales se resaltan
    assert a.locator('.pchip.tgt-ok').count() >= 1, 'las fichas de los objetivos válidos se resaltan'
    shot(a, 'tap-02-lanzar')
    close_sheets(a)
    # Una que no se puede pagar: se eleva y enseña su información (que avisa «Puede que no tengas maná suficiente»),
    # sin iluminar nada; el segundo toque la lanza igualmente (se explica qué falta: las reglas se avisan)
    x, y = hand_point(a, 'Serra Angel')
    a.touchscreen.tap(x, y)
    a.wait_for_selector('.zoomv.peek', timeout=3000)
    until(lambda: a.locator('.hand .hslot.sel img[alt="Serra Angel"]').count() == 1, 3, 'el Ángel se elige')
    assert a.locator('.hand .hcard.lift').count() == 0 and a.locator('#app .board .cd.pay-hi').count() == 0
    assert 'Puede que no tengas maná suficiente' in a.inner_text('.zoomv.peek .pk-h')
    shot(a, 'tap-03-sin-mana')
    time.sleep(0.3)
    a.touchscreen.tap(*hand_point(a, 'Serra Angel'))
    a.wait_for_selector('#sheet.open .nomana', timeout=5000)
    close_sheets(a)


def touch_path(p, pts):
    """Arrastra el dedo de verdad (eventos táctiles) por esos puntos."""
    cdp = p.context.new_cdp_session(p)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': pts[0][0], 'y': pts[0][1]}]})
    for x, y in pts[1:]:
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    cdp.detach()


def touch_drag(a):
    """Con el dedo: arrastrar en diagonal una carta de la mano al campo la juega; deslizar de lado mueve la mano."""
    step('Arrastrar con el dedo en diagonal y deslizar la mano de lado')
    aid = pid_of(a, 'Ana')

    def land_to_hand():
        iid = find(a, aid, 'library', 'Mountain') or find(a, aid, 'library', 'Forest')
        assert iid, 'quedan tierras en la biblioteca'
        do(a, {'type': 'move', 'iid': iid, 'to': 'hand'})
        until(lambda: a.locator(f'#app .hand .hcard[data-i="{iid}"]').count() == 1, 4, 'la tierra llega a la mano')
        time.sleep(0.3)
        return iid

    for vp, cls in (((780, 360), 'wide'), ((360, 780), 'tall')):
        a.set_viewport_size({'width': vp[0], 'height': vp[1]})
        a.wait_for_selector(f'.game.{cls}')
        iid = land_to_hand()
        # La carta de más a la derecha, arrastrada hacia el centro del campo (en horizontal, una diagonal muy tumbada).
        # Eventos de puntero lanzados desde la página, seguidos: con eventos táctiles de verdad, este navegador de pruebas
        # tarda tanto con la mesa 3D (sin tarjeta gráfica) que el gesto se convierte en una pulsación larga
        # En vertical (la mano no cabe) empieza de lado, como si desplazara la mano, y luego sube: al salir de la mano
        # por arriba pasa a arrastrar la carta
        a.evaluate("""([iid, sideFirst]) => {
          const h = document.querySelector('#app .hand');
          h.scrollLeft = h.scrollWidth;
          const el = h.querySelector(`.hcard[data-i="${iid}"]`);
          el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          const r = el.getBoundingClientRect();
          // Hacia el centro de tus filas (en la disposición «Arena», tu lado del tapete llega por detrás de la mano)
          const z = document.querySelector('#app .game .half.mine .board.me').getBoundingClientRect();
          const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2, x1 = z.left + z.width / 2, y1 = z.top + z.height / 2;
          const at = (t, x, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, composed: true, pointerId: 78, pointerType: 'touch', isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
          const ev = (t, k) => at(t, x0 + ((x1 - x0) * k) / 12, y0 + ((y1 - y0) * k) / 12);
          ev('pointerdown', 0);
          if (sideFirst) for (let k = 1; k <= 3; k++) at('pointermove', x0 - 15 * k, y0);
          for (let k = 1; k <= 12; k++) ev('pointermove', k);
          window.__ghostSeen = !!document.querySelector('.drag-ghost.ok');
          ev('pointerup', 12);
        }""", [iid, cls == 'tall'])
        assert a.evaluate('window.__ghostSeen'), f'{vp}: la carta se arrastra y el campo la acepta'
        until(lambda: G(a)['cards'][iid]['z'] == 'battlefield', 5, f'{vp}: la tierra arrastrada en diagonal llega al campo')
        until(lambda: a.locator('.drag-ghost').count() == 0, 3, 'el fantasma se va')
        close_sheets(a)

    # Deslizar de lado sobre una carta (a 360 px la mano no cabe): se mueve la mano y no se selecciona ni se lanza
    for _ in range(3):
        land_to_hand()
    a.evaluate("() => { document.querySelector('#app .hand').scrollLeft = 0; }")
    time.sleep(0.3)
    room = a.evaluate("() => { const h = document.querySelector('#app .hand'); return h.scrollWidth - h.clientWidth; }")
    assert room > 40, f'la mano no cabe a 360 px ({room})'
    n0 = len(G(a)['zones'][aid]['hand'])
    # Con eventos de puntero lanzados desde la página, seguidos: el navegador de pruebas es tan lento con la mesa 3D
    # (sin tarjeta gráfica) que entre tocar y mover pasan más de 320 ms, y eso ya es «mantener pulsada y mover»
    a.evaluate("""() => {
      const h = document.querySelector('#app .hand');
      h.scrollLeft = 0;
      const el = h.querySelectorAll('.hcard')[2];
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const ev = (t, dx, dy) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, composed: true, pointerId: 77, pointerType: 'touch', isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x + dx, clientY: y + dy }));
      ev('pointerdown', 0, 0);
      for (let k = 1; k <= 8; k++) ev('pointermove', -12 * k, k % 2);
      ev('pointerup', -96, 0);
    }""")
    time.sleep(0.6)
    moved = a.evaluate("document.querySelector('#app .hand').scrollLeft")
    assert moved > 20, f'la mano se desplaza ({moved})'
    assert a.locator('.hand .hslot.sel').count() == 0, 'deslizar no selecciona la carta'
    assert a.locator('.drag-ghost').count() == 0 and len(G(a)['zones'][aid]['hand']) == n0, 'deslizar no lanza nada'
    shot(a, 'drag-dedo')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        ps = [ctx_page(browser, nm, anim=(nm == 'Luis')) for nm in NAMES]
        for p in ps:
            import_deck(p)
        for n in (2, 4, 6):
            if str(n) not in ONLY.split(','):
                continue
            table_game(n, ps)
            if n == 2:
                hover_and_tap(ps[0], ps[1])
                touch_drag(ps[0])
            leave(ps[0], ps[1:n])
        browser.close()

    if errors:
        print('ERRORES DE CONSOLA:', *errors, sep='\n')
        sys.exit(1)
    print('Sin errores de consola')
    print('OK')
