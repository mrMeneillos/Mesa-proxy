"""Prueba de extremo a extremo: importar mazos, solitario y partida a dos móviles por WebRTC."""
import json, os, re, sys, time
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(__file__))
from mock_scryfall import handle
from mock_youtube import mock_youtube

BASE = 'http://localhost:8080/'
SHOTS = '/tmp/shots'
os.makedirs(SHOTS, exist_ok=True)
NET = {'name': '', 'peerHost': '127.0.0.1', 'peerPort': '9000', 'peerPath': '/myapp', 'peerSecure': False, 'prioTimer': False, 'anim': False}

DECK_A = """Deck
4 Lightning Bolt (M10) 146
4 Goblin Guide
4 Grizzly Bears
2 Serra Angel
2 Llanowar Elves
1 Jace Beleren
2 Delver of Secrets
2 Raise the Alarm
2 Counterspell
17 Mountain
18 Island
1 Elvish Visionary
1 Flametongue Kavu

Sideboard
2 Rayo
1 Tarjeta Inexistente
"""
DECK_CMD = """Commander
1 Krenko, Mob Boss

Deck
1 Sol Ring
98 Mountain
"""

errors = []



def lives(p):
    """Todas las vidas de la mesa (la tuya va en el tapete, junto a tu zona de mando; las de los rivales, en sus fichas)."""
    return ' '.join(p.locator('#app .life').all_inner_texts())

def ctx_page(browser, name):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='es-ES')
    ctx.add_init_script(f"localStorage.setItem('mtgprox.settings', JSON.stringify({json.dumps(dict(NET, name=name))}))")
    ctx.route(lambda u: '.scryfall.' in u or 'mymemory' in u or 'fonts.g' in u or 'images.unsplash.com' in u, handle)
    mock_youtube(ctx)
    ctx.add_init_script("""window.addEventListener('DOMContentLoaded', () => { window.__toasts = []; if (!document.getElementById('toasts')) return; new MutationObserver(() => { document.querySelectorAll('#toasts .toast').forEach((t) => { if (!t.dataset.seen) { t.dataset.seen = 1; window.__toasts.push(t.textContent); } }); }).observe(document.getElementById('toasts'), { childList: true }); });""")
    p = ctx.new_page()
    p.on('console', lambda m: m.type in ('error',) and errors.append(f'[{name}] {m.text}'))
    p.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR {e}'))
    p.goto(BASE)
    return p


def shot(p, n):
    p.wait_for_timeout(350)
    p.screenshot(path=f'{SHOTS}/{n}.png')


def tap(p, text, exact=False, nth=0):
    loc = p.get_by_role('button', name=text, exact=exact)
    loc.nth(nth).click()


def import_deck(p, text, tag):
    if not p.get_by_role('button', name='Nuevo mazo').count():
        tap(p, 'Mis mazos')
    tap(p, 'Nuevo mazo')
    p.fill('#importText', text)
    tap(p, 'Importar (sustituir)')
    p.wait_for_selector('.check', timeout=15000)
    p.wait_for_function("!document.querySelector('[data-a=doImport]')?.disabled", timeout=20000)
    time.sleep(0.4)
    shot(p, f'{tag}-deck')


def sheet_btn(p, text, exact=True):
    p.locator('#sheet').get_by_role('button', name=text, exact=exact).first.click()


def to_main_if_asked(p):
    """Al lanzar una criatura o un conjuro al principio del turno se ofrece pasar a la fase principal."""
    time.sleep(0.3)
    if p.locator('#dialog.open').count() and 'fase principal' in p.inner_text('#dialog'):
        assert 'Ir y lanzarla' in p.inner_text('#dialog'), p.inner_text('#dialog')
        p.locator('#dialog [data-x="1"]').click()
        p.wait_for_function("document.querySelector('.phase em')?.textContent === 'Principal 1'", timeout=5000)
        return True
    return False


def cast_something(p, is_ana):
    """Lanza un hechizo (Ana: su comandante; Luis: una carta de la mano)."""
    if is_ana:
        p.get_by_role('button', name='Mando').click()
        p.locator('#sheet .gcard').first.click()
        sheet_btn(p, 'Lanzar')
        to_main_if_asked(p)
        pay_or_skip(p)
        return
    p.locator('.hcard img:not([alt="Mountain"]):not([alt="Island"]):not([alt="Flametongue Kavu"]):not([alt="Elvish Visionary"])').first.click(button="right")
    sheet_btn(p, 'Lanzar')
    to_main_if_asked(p)
    pay_or_skip(p)


def discard_if_asked(p, tag=None):
    """Limpieza: con más de 7 cartas se abre sola la hoja para descartarse; se descarta de las primeras."""
    time.sleep(0.4)
    btn = p.locator('#sheet [data-a=chooseDiscard]')
    if not btn.count():
        return False
    n = int(re.search(r'/(\d+)\)', btn.inner_text()).group(1))
    assert btn.is_disabled()
    for i in range(n):
        p.locator('#sheet [data-a=chooseSel]').nth(i).click()
    if tag:
        shot(p, tag)
    sheet_btn(p, f'Descartar ({n}/{n})')
    time.sleep(0.3)
    return True


def pay_or_skip(p):
    """Tras pulsar «Lanzar»: si no hay maná, se lanza igualmente; si hay efectos, se lanza sin ellos (no cambia las vidas)."""
    time.sleep(0.3)
    if p.locator('#sheet .nomana').count():
        sheet_btn(p, 'Lanzar igualmente (se avisa a todos)')
        time.sleep(0.3)
    if p.locator('#sheet .fxl').count():
        sheet_btn(p, 'Lanzar sin efectos automáticos')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])

    # ---------- 1. Mazos ----------
    a = ctx_page(browser, 'Ana')
    shot(a, '01-home')
    # El engranaje de Ajustes se puede tocar (antes lo tapaban las cartas decorativas de la portada)
    a.locator('[data-to=settings]').click(timeout=5000)
    a.wait_for_selector('form[data-submit=saveSettings]')
    # Ajustes trae la música («Aleatoria» por defecto, al 20 %), los efectos de sonido y el tapete
    assert a.input_value('select[name=musicTrack]') == 'random' and a.input_value('input[name=musicVol]') == '20'
    opts = a.locator('select[name=musicTrack] option').all_inner_texts()
    assert opts[0] == 'Aleatoria' and opts[-1] == 'Sin música' and len(opts) == 9 and 'Nu metal de los 2000' in opts, opts
    assert a.locator('input[name=sfxVol]').count() == 1 and a.locator('.mat-set .mat-opt').count() >= 6
    assert a.evaluate('document.documentElement.scrollWidth') <= 390
    # Guardar no borra los ajustes que no están en el formulario (antes se perdían el combate visual y el aprendiz)
    a.evaluate("""() => { const s = JSON.parse(localStorage.getItem('mtgprox.settings')); s.learn = true; s.fx = false; localStorage.setItem('mtgprox.settings', JSON.stringify(s)); }""")
    tap(a, 'Guardar')
    a.wait_for_function("window.__toasts.some((t) => t.includes('Ajustes guardados'))")
    st = a.evaluate("JSON.parse(localStorage.getItem('mtgprox.settings'))")
    assert st.get('learn') is True and st.get('fx') is False and st['musicVol'] == 20 and st['musicTrack'] == 'random', st
    a.evaluate("""() => { const s = JSON.parse(localStorage.getItem('mtgprox.settings')); delete s.learn; s.fx = true; localStorage.setItem('mtgprox.settings', JSON.stringify(s)); }""")
    to_home0 = a.locator('main.home')
    if not to_home0.count():
        a.get_by_role('button', name='Volver').first.click()
    a.wait_for_selector('main.home')
    # Ayuda: botón «?» de la portada
    a.get_by_role('button', name='Ayuda').click()
    a.wait_for_selector('#sheet.open .helpbox details[open]')
    assert 'Crear sala' in a.inner_text('#sheet') and a.locator('#sheet .helpbox details').count() >= 5
    shot(a, '01b-ayuda')
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    # Interruptor de la portada «Cartas en castellano»: activado por defecto, se puede quitar y volver a poner
    sw = a.locator('.home-lang input.switch')
    assert sw.is_checked()
    sw.click()
    a.wait_for_function("JSON.parse(localStorage.getItem('mtgprox.settings')).cardLang === 'en'", timeout=3000)
    sw.click()
    a.wait_for_function("JSON.parse(localStorage.getItem('mtgprox.settings')).cardLang === 'es'", timeout=3000)
    a.mouse.wheel(0, 600)
    time.sleep(0.3)
    shot(a, '01c-interruptor')
    a.mouse.wheel(0, -600)
    import_deck(a, DECK_A, '02a')
    body = a.inner_text('main')
    assert 'No se encontraron 1' in body, body[:600]
    assert 'Tarjeta Inexistente' in body
    assert 'Banquillo' in body
    # Cartas en castellano (opción por defecto): Lightning Bolt (M10) 146 pasa a «Rayo»; las que no tienen versión, en inglés
    assert 'Rayo' in body and 'Lightning Bolt' not in body, body[:600]
    assert 'Goblin Guide' in body
    a.get_by_role('button', name='Rayo').first.click()
    a.wait_for_selector('#sheet.open')
    assert 'Instantáneo' in a.inner_text('#sheet') and 'Rayo hace 3 puntos de daño' in a.inner_text('#sheet')
    a.locator('#sheet summary', has_text='Texto oficial en inglés').click()
    assert 'Lightning Bolt deals 3 damage' in a.inner_text('#sheet details.oracle')
    shot(a, '02a2-cardinfo-es')
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    # Formato Modern: las copias se cuentan juntas aunque estén en dos idiomas -> 4 + 2 en el banquillo
    a.select_option('[data-ch=deckFormat]', 'modern')
    time.sleep(0.3)
    assert 'Rayo: 6 copias (máximo 4)' in a.inner_text('main'), a.inner_text('main')[:400]
    a.select_option('[data-ch=deckFormat]', 'standard')
    time.sleep(0.3)
    assert 'Rayo no es legal en Estándar' in a.inner_text('main')
    a.select_option('[data-ch=deckFormat]', 'casual')
    # ficha de carta
    a.get_by_role('button', name='Serra Angel').first.click()
    a.wait_for_selector('#sheet.open')
    shot(a, '02b-cardinfo')
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    a.get_by_role('button', name='Volver').click()
    import_deck(a, DECK_CMD, '02c')
    assert 'Válido para Commander' in a.inner_text('main'), a.inner_text('main')[:500]
    a.get_by_role('button', name='Volver').click()
    shot(a, '02d-decklist')
    # Borrar un mazo desde la lista (con confirmación) y «Borrar todos» cancelado
    before = a.locator('.deck-li').count()
    tap(a, 'Nuevo mazo')
    a.get_by_role('button', name='Volver').click()
    a.wait_for_function(f"document.querySelectorAll('.deck-li').length === {before + 1}", timeout=4000)
    a.locator('.deck-li').first.locator('[data-a=delDeckRow]').click()
    a.wait_for_selector('#dialog.open', timeout=3000)
    a.locator('#dialog [data-x="1"]').click()
    a.wait_for_function(f"document.querySelectorAll('.deck-li').length === {before}", timeout=4000)
    a.locator('[data-a=delAllDecks]').click()
    a.wait_for_selector('#dialog.open', timeout=3000)
    assert 'Borrar' in a.inner_text('#dialog')
    a.locator('#dialog [data-x="0"]').click()
    time.sleep(0.3)
    assert a.locator('.deck-li').count() == before
    a.get_by_role('button', name='Volver').click()

    # Mazos precon
    tap(a, 'Mis mazos')
    tap(a, 'Mazos precon')
    a.wait_for_selector('.precon .art img', timeout=15000)
    shot(a, '02e-precons')
    a.locator('.chip', has_text='Doctor Who').click()
    assert a.locator('.precon').count() == 4
    a.locator('.precon', has_text='Timey-Wimey').click()
    sheet_btn(a, 'Añadir a mis mazos')
    a.wait_for_selector('.deck-ed', timeout=30000)
    time.sleep(0.3)
    assert 'Válido para Commander' in a.inner_text('main'), a.inner_text('.check')
    assert a.locator('.cname[data-sec=commander]').count() == 2  # el Doctor y su acompañante
    shot(a, '02e2-who-deck')
    a.get_by_role('button', name='Volver').click()
    tap(a, 'Mazos precon')
    a.locator('.chip', has_text='Todos').click()
    a.locator('.precon').first.click()
    sheet_btn(a, 'Añadir a mis mazos')
    a.wait_for_selector('.deck-ed', timeout=30000)
    time.sleep(0.3)
    txt = a.inner_text('main')
    assert 'Válido para Commander' in txt and '100 cartas' in txt, a.inner_text('.check')
    shot(a, '02f-precon-deck')
    a.get_by_role('button', name='Volver').click()
    a.get_by_role('button', name='Volver').click()

    # Ajustes: sin «cartas en castellano», los mazos guardados pasan al inglés; y vuelta al castellano
    def to_home():
        for _ in range(4):
            if a.locator('main.home').count():
                return
            a.get_by_role('button', name='Volver').first.click()
            time.sleep(0.2)
        assert a.locator('main.home').count()

    def set_lang(es):
        to_home()
        a.locator('[data-to=settings]').click()  # el engranaje (antes lo tapaban las cartas decorativas)
        a.wait_for_selector('input[name=cardLang]')
        a.set_checked('input[name=cardLang]', es)
        shot(a, '02g1-ajustes-' + ('es' if es else 'en'))
        tap(a, 'Guardar')
        a.wait_for_selector('#dialog.open')
        assert ('a castellano' if es else 'al inglés') in a.inner_text('#dialog')
        a.locator('#dialog [data-x="1"]').click()
        # Hecho cuando los mazos guardados tienen (o ya no tienen) el Rayo en castellano
        has_es = "JSON.parse(localStorage.getItem('mtgprox.decks')).some((d) => [...d.main, ...d.side].some((e) => e.id === 'bolt-es'))"
        a.wait_for_function(has_es if es else f'!({has_es})', timeout=15000)
        time.sleep(0.3)
        to_home()
        tap(a, 'Mis mazos')
        a.locator('[data-a=openDeck]', has_text='Mazo nuevo').first.click()
        a.wait_for_selector('.deck-ed')
        return a.inner_text('main')
    txt = set_lang(False)
    assert 'Lightning Bolt' in txt and 'Rayo' not in txt, txt[:500]
    txt = set_lang(True)
    assert 'Rayo' in txt and 'Lightning Bolt' not in txt, txt[:500]
    shot(a, '02g-deck-es')
    to_home()

    # Sellado: abrir 6 sobres y construir un mazo de 40
    tap(a, 'Abrir sobres')
    a.wait_for_selector('select[name=set]:not([disabled])', timeout=15000)
    sets_txt = a.inner_text('select[name=set]')
    assert 'Final Fantasy (2025 · Play Booster)' in sets_txt and 'Core Set 2019 (2018)' in sets_txt, sets_txt
    for nope in ("Assassin's Creed", 'Commander', 'Jumpstart', 'Alchemy'):  # sin sobres de draft/Play Booster o digitales
        assert nope not in sets_txt, nope
    a.select_option('select[name=set]', 'fin')
    a.locator('form button.primary').click()
    a.wait_for_selector('.grid.pack', timeout=20000)
    assert a.locator('.grid.pack .gcard').count() == 14
    assert a.locator('.grid.pack .gcard.foil').count() == 1
    shot(a, '03a-pack')
    tap(a, 'Abrir el siguiente ›')
    assert 'Sobre 2 de 6' in a.inner_text('main')
    tap(a, 'Abrir todos')
    a.wait_for_selector('.build-bar')
    assert a.locator('.grid .gcard').count() == 84
    for _ in range(23):
        a.locator('.grid .gcard:not(.sel)').first.click()
    tap(a, 'Sugerir tierras hasta 40')
    time.sleep(0.2)
    assert a.inner_text('.build-bar b').strip() == '40', a.inner_text('.build-bar')
    shot(a, '03b-build')
    a.locator('.chip', has_text='En el mazo').click()
    assert a.locator('.grid .gcard').count() == 23
    a.reload()  # el sellado se guarda en el móvil: se puede continuar después
    tap(a, 'Abrir sobres')
    tap(a, 'Continuar')
    a.wait_for_selector('.build-bar')
    assert a.inner_text('.build-bar b').strip() == '40'
    tap(a, 'Guardar mazo')
    a.wait_for_selector('.deck-ed', timeout=10000)
    txt = a.inner_text('main')
    assert 'Válido para Limitado' in txt and '40 cartas' in txt and 'Banquillo' in txt, a.inner_text('.check')
    shot(a, '03c-sealed-deck')
    a.get_by_role('button', name='Volver').click()
    a.get_by_role('button', name='Volver').click()

    # Buscador
    tap(a, 'Buscar cartas')
    a.fill('input[name=q]', 'goblin')
    a.press('input[name=q]', 'Enter')
    a.wait_for_selector('.gcard')
    shot(a, '03-search')
    a.get_by_role('button', name='Volver').click()

    # ---------- 2. Solitario ----------
    tap(a, 'Solitario')
    a.select_option('select[name=deck]', label='Mazo nuevo (60)')
    tap(a, 'Empezar')
    a.wait_for_selector('.game', timeout=10000)
    shot(a, '04-solo-start')
    tap(a, 'Mulligan')
    time.sleep(0.2)
    tap(a, 'Quedarme')
    a.wait_for_selector('#sheet.open')
    a.locator('#sheet .gcard').first.click()
    sheet_btn(a, 'Quedarme (1/1)')
    time.sleep(0.3)
    assert a.locator('.hand .hcard').count() == 6
    # Poner cartas concretas: buscar en la biblioteca
    a.locator('.zone.lib').click()
    sheet_btn(a, 'Buscar una carta')
    a.wait_for_selector('#libGrid')
    for nm in ['Mountain', 'Llanowar Elves', 'Jace Beleren', 'Raise the Alarm', 'Krenko', 'Rayo']:
        loc = a.locator('#libGrid .gcard', has_text=nm)
        if loc.count():
            loc.first.click()
            sheet_btn(a, 'A la mano')
            time.sleep(0.15)
    shot(a, '05-search-lib')
    sheet_btn(a, 'Barajar y cerrar')
    # jugar tierra: en el mantenimiento se ofrece pasar a la fase principal y jugarla
    a.locator('.hcard img[alt="Mountain"]').first.click(button='right')
    sheet_btn(a, 'Jugar tierra')
    a.wait_for_selector('#dialog.open')
    assert 'fase principal' in a.inner_text('#dialog')
    a.locator('#dialog [data-x="1"]').click()
    a.wait_for_function("document.querySelector('.phase em')?.textContent === 'Principal 1'", timeout=5000)
    time.sleep(0.2)
    # Deshacer: la tierra vuelve a la mano (con confirmación) y el registro lo dice; luego se juega otra vez
    hand_n = a.locator('.hand .hcard').count()
    a.wait_for_selector('.g-top [data-a=gUndo]', timeout=4000)
    a.locator('.g-top [data-a=gUndo]').click()
    a.wait_for_selector('#dialog.open', timeout=3000)
    assert 'Mountain' in a.inner_text('#dialog'), a.inner_text('#dialog')
    shot(a, '05-undo-dialog')
    a.locator('#dialog [data-x="1"]').click()
    a.wait_for_function(f"document.querySelectorAll('.hand .hcard').length === {hand_n + 1}", timeout=5000)
    assert a.locator('.board img[alt="Mountain"]').count() == 0
    assert a.locator('.g-top [data-a=gUndo]').count() == 0 or 'Principal' in a.inner_text('.phase')
    a.get_by_role('button', name='Registro').click()
    assert 'deshace' in a.inner_text('#sheet .log'), a.inner_text('#sheet .log')[-400:]
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    a.locator('.hcard img[alt="Mountain"]').first.click(button='right')
    sheet_btn(a, 'Jugar tierra')
    a.wait_for_selector('.board img[alt="Mountain"]', timeout=4000)
    time.sleep(0.2)
    # maná: con una Montaña se puede lanzar Rayo (la app la gira para pagar), pero no los elfos ({G})
    assert 'cant' in a.locator('.hcard:has(img[alt="Llanowar Elves"])').first.get_attribute('class')
    assert 'cant' not in a.locator('.hcard:has(img[alt="Rayo"])').first.get_attribute('class')
    assert '1 más sin girar' in a.inner_text('.manabar'), a.inner_text('.manabar')
    a.locator('.hcard img[alt="Rayo"]').first.click(button='right')
    sheet_btn(a, 'Lanzar')
    a.wait_for_selector('#sheet .fxl')
    assert 'girando Mountain' in a.inner_text('#sheet'), a.inner_text('#sheet')
    a.locator('#sheet .tgc', has_text='Tú').click()
    sheet_btn(a, 'Lanzar')
    time.sleep(0.4)
    assert a.locator('.board .slot.tapped img[alt="Mountain"]').count() == 1
    assert '17' in lives(a), lives(a)
    # lanzar elfos sin maná: lo explica y deja lanzar igualmente (en solitario se resuelve al momento)
    a.locator('.hcard img[alt="Llanowar Elves"]').first.click(button='right')
    sheet_btn(a, 'Lanzar')
    a.wait_for_selector('#sheet .nomana')
    assert 'Te falta' in a.inner_text('#sheet .nomana')
    shot(a, '05a-nomana')
    sheet_btn(a, 'Lanzar igualmente (se avisa a todos)')
    time.sleep(0.3)
    assert a.locator('.board img[alt="Llanowar Elves"]').count() == 1
    # planeswalker con lealtad
    a.locator('.hcard img[alt="Jace Beleren"]').first.click(button='right')
    sheet_btn(a, 'Lanzar')
    pay_or_skip(a)
    time.sleep(0.2)
    assert a.locator('.board .ctr.loy').inner_text() == '3'
    # habilidades de la carta: los elfos añaden maná (se giran) y Jace +2 hace robar a todos
    a.locator('.board img[alt="Llanowar Elves"]').first.click(button='right')
    a.wait_for_selector('#sheet h4.grp:has-text("Habilidades")')
    shot(a, '05c-abilities')
    a.locator('#sheet .btn', has_text='Añade').first.click()
    # Acaban de entrar: tienen mareo de invocación y se pregunta antes de girarlos
    a.wait_for_selector('#dialog.open', timeout=4000)
    assert 'mareo de invocación' in a.inner_text('#dialog'), a.inner_text('#dialog')
    shot(a, '05d-elfos-mareo')
    a.locator('#dialog [data-x="1"]').click()
    time.sleep(0.4)
    assert a.locator('.board .slot.tapped img[alt="Llanowar Elves"]').count() == 1
    assert 'Reserva:' in a.inner_text('.manabar')  # el {G} de los elfos
    shot(a, '05e-manabar')
    # Ayuda desde el menú de la partida: se abre por «Tu turno»
    a.get_by_role('button', name='Menú').click()
    sheet_btn(a, 'Ayuda')
    a.wait_for_selector('#sheet.open .helpbox')
    assert 'Una por turno' in a.inner_text('#sheet .helpbox details[open]') or 'una por turno' in a.inner_text('#sheet .helpbox details[open]')
    shot(a, '05f-ayuda-partida')
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    time.sleep(0.3)
    n_hand = a.locator('.hand .hcard').count()
    a.locator('.board img[alt="Jace Beleren"]').first.click(button='right')
    a.locator('#sheet .btn', has_text='Cada jugador roba').first.click()
    time.sleep(0.4)
    assert a.locator('.board .ctr.loy').inner_text() == '5'
    assert a.locator('.hand .hcard').count() == n_hand + 1
    # fichas de Raise the Alarm: la app lee el efecto y las crea al resolverse
    a.locator('.hcard img[alt="Raise the Alarm"]').first.click(button='right')
    sheet_btn(a, 'Lanzar')
    a.wait_for_selector('#sheet .nomana')  # cuesta {1}{W} y no hay llanuras
    sheet_btn(a, 'Lanzar igualmente (se avisa a todos)')
    a.wait_for_selector('#sheet .fxl')
    assert 'Crea 2 fichas de Soldier' in a.inner_text('#sheet .fxl'), a.inner_text('#sheet')
    shot(a, '05d-cast-fx')
    sheet_btn(a, 'Lanzar')
    time.sleep(0.4)
    assert a.locator('.board .flag.tok').count() == 2
    # Las fichas son las de la misma colección que la carta (Raise the Alarm es de «tst»: fichas de «ttst»)
    toks = "Object.values(window.__mesa.S.room.game.cards).filter((c) => c.tok && c.z === 'battlefield').map((c) => c.def)"
    a.wait_for_function(f"(() => {{ const t = {toks}; return t.length === 2 && t.every((d) => d === 'tsold-tst'); }})()", timeout=6000)
    assert a.locator('.board .cd:has(img[alt="Soldier"])').count() >= 1
    # y también a mano, desde la propia carta en el cementerio
    a.get_by_role('button', name='Cementerio').click()
    a.locator('#sheet .gcard').first.click()
    shot(a, '06-grave-card')
    sheet_btn(a, 'Crear sus fichas (1)')
    sheet_btn(a, 'Soldier Token Creature — Soldier')
    a.wait_for_selector('#dialog.open')
    a.fill('#dialog input', '2')
    a.locator('#dialog button', has_text='Aceptar').click()
    time.sleep(0.3)
    assert a.locator('.board .flag.tok').count() == 4
    a.wait_for_function(f"(() => {{ const t = {toks}; return t.length === 4 && t.every((d) => d === 'tsold-tst'); }})()", timeout=6000)
    # mirar las 3 primeras y mandar una al fondo
    a.locator('.zone.lib').click()
    sheet_btn(a, 'Mirar las primeras…')
    a.wait_for_selector('#dialog.open')
    a.locator('#dialog button', has_text='Aceptar').click()
    a.wait_for_selector('#sheet .look')
    a.locator('#sheet .look li').first.get_by_role('button', name='Fondo').click()
    shot(a, '06b-look')
    sheet_btn(a, 'Confirmar')
    time.sleep(0.2)
    # menú -> crear ficha -> buscar soldier
    a.get_by_role('button', name='Menú').click()
    sheet_btn(a, 'Crear ficha')
    a.fill('#sheet input[name=q]', 'soldier')
    a.press('#sheet input[name=q]', 'Enter')
    a.wait_for_selector('#sheet .grid .gcard')
    a.locator('#sheet .grid .gcard').first.click()
    a.wait_for_selector('#dialog.open')
    a.fill('#dialog input', '2')
    a.locator('#dialog button', has_text='Aceptar').click()
    time.sleep(0.3)
    assert a.locator('.board .flag.tok').count() == 6, a.locator('.board .flag.tok').count()
    # contadores en los elfos
    a.locator('.board img[alt="Llanowar Elves"]').click(button='right')
    sheet_btn(a, 'Contadores')
    a.locator('#sheet [data-a=ctrD][data-k="+1/+1"][data-d="1"]').click()
    a.locator('#sheet [data-a=ctrD][data-k="+1/+1"][data-d="1"]').click()
    # También están +1/+0, +0/+1, -1/-0 y -0/-1
    for k in ('+1/+0', '+0/+1', '-1/-0', '-0/-1'):
        assert a.locator(f'#sheet [data-a=ctrD][data-k="{k}"][data-d="1"]').count() == 1, k
    a.locator('#sheet [data-a=ctrD][data-k="+1/+0"][data-d="1"]').click()
    a.wait_for_function("document.querySelector('#sheet [data-a=ctrD][data-k=\"+1/+0\"][data-d=\"1\"]')?.previousElementSibling?.textContent === '1'", timeout=3000)
    assert a.evaluate('document.documentElement.scrollWidth') <= 390
    shot(a, '07b-contadores')
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    assert a.locator('.board .pt').first.inner_text() == '4/3'
    # la tierra: está girada (pagó el Rayo) y se endereza; después se gira y da su maná
    # (ahora con su menú: un toque la enseña en grande)
    a.locator('.brow.lands .cd').first.click(button='right')
    sheet_btn(a, 'Enderezar')
    time.sleep(0.2)
    assert a.locator('.brow.lands .slot.tapped').count() == 0
    a.locator('.brow.lands .cd').first.click(button='right')
    sheet_btn(a, 'Girar y añadir su maná')
    time.sleep(0.2)
    assert a.locator('.brow.lands .slot.tapped').count() == 1
    assert 'Reserva:' in a.inner_text('.manabar')
    shot(a, '07-solo-board')
    # disparos: Elvish Visionary roba al entrar (sin preguntar); Flametongue Kavu pide objetivo
    a.locator('.zone.lib').click()
    sheet_btn(a, 'Buscar una carta')
    a.wait_for_selector('#libGrid')
    for nm in ['Elvish Visionary', 'Flametongue Kavu']:
        loc = a.locator('#libGrid .gcard', has_text=nm)
        if loc.count():  # puede que ya esté en la mano
            loc.first.click()
            sheet_btn(a, 'A la mano')
            time.sleep(0.15)
    sheet_btn(a, 'Barajar y cerrar')
    time.sleep(0.2)
    n_hand = a.locator('.hand .hcard').count()
    a.locator('.hcard img[alt="Elvish Visionary"]').first.click(button='right')
    sheet_btn(a, 'Lanzar')
    pay_or_skip(a)
    time.sleep(0.4)
    assert a.locator('.hand .hcard').count() == n_hand, (a.locator('.hand .hcard').count(), n_hand)  # jugó una y robó otra
    n_tok = a.locator('.board .flag.tok').count()
    a.locator('.hcard img[alt="Flametongue Kavu"]').first.click(button='right')
    sheet_btn(a, 'Lanzar')
    time.sleep(0.3)
    if a.locator('#sheet .nomana').count():
        sheet_btn(a, 'Lanzar igualmente (se avisa a todos)')
    a.wait_for_selector('#sheet .fxl', timeout=8000)  # el disparo pide objetivo: la hoja se abre sola
    assert 'Disparo de Flametongue Kavu' in a.inner_text('#sheet'), a.inner_text('#sheet')
    shot(a, '07b-trigger')
    a.locator('#sheet .tgc', has_text='Soldier').first.click()
    sheet_btn(a, 'Poner en la pila')
    time.sleep(0.4)
    assert a.locator('.board .flag.tok').count() == n_tok - 1
    # fases y turno (en la limpieza hay que descartarse hasta 7)
    tap(a, 'Pasar turno')
    discard_if_asked(a, '07c-discard')
    assert a.locator('.hand .hcard').count() <= 7
    time.sleep(0.2)
    assert a.locator('.brow.lands .slot.tapped').count() == 0
    tap(a, 'Ir a robar ›')
    time.sleep(0.2)
    shot(a, '08-solo-turn2')
    # Tapete: una de las imágenes de img/mesa/ en tu lado de la mesa, y que de verdad carga; alrededor, el universo
    src = a.locator('.side.mine .mat img').get_attribute('src')
    assert '/img/mesa/' in src and src.endswith('.webp'), src
    assert a.evaluate("(u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth > 0); i.onerror = () => ok(false); i.src = u; })", src), src
    assert a.locator('#universe:not([hidden]) canvas').count() == 2
    # Música de fondo: suena al entrar en la partida, al 20 %, una de las pistas («Aleatoria»), en un reproductor visible
    a.wait_for_function('window.__yt && window.__yt.vol === 20 && window.__yt.played > 0', timeout=6000)
    track = a.evaluate("JSON.parse(localStorage.getItem('mtgprox.lastTrack'))")
    assert track and track in a.evaluate('window.__yt.src'), (track, a.evaluate('window.__yt.src'))
    # Plegada es una nota de 44 px justo encima de su hueco en la cabecera: no tapa la mesa
    mb = a.locator('#music').bounding_box()
    sb = a.locator('#app .music-slot').bounding_box()
    assert mb and sb and abs(mb['x'] - sb['x']) < 2 and abs(mb['y'] - sb['y']) < 2 and mb['width'] >= 44, (mb, sb)
    assert a.evaluate('document.documentElement.scrollWidth') <= 390
    # La nota abre el panel (volumen, enlace propio y apagar) y entonces se ve el vídeo arriba
    a.locator('#music .music-tap').click()
    a.wait_for_selector('#sheet.open .music-sheet')
    a.wait_for_function("(() => { const r = document.getElementById('music').getBoundingClientRect(); return r.width >= 200 && r.top < 60; })()", timeout=3000)
    a.evaluate("""() => { const r = document.querySelector('#sheet input[type=range]'); r.value = 55; r.dispatchEvent(new Event('input', { bubbles: true })); }""")
    a.wait_for_function('window.__yt.vol === 55')
    assert '55%' in a.inner_text('#sheet .music-vol')
    assert a.evaluate("JSON.parse(localStorage.getItem('mtgprox.settings')).musicVol") == 55
    # Una pista concreta; «Sin música» la para; «Aleatoria» vuelve a poner una (al azar)
    a.select_option('#sheet select[data-ch=musicPick]', 'h_8jNDjVG8E')
    a.wait_for_function("window.__yt.loads.includes('h_8jNDjVG8E')")
    assert a.evaluate("JSON.parse(localStorage.getItem('mtgprox.settings')).musicTrack") == 'h_8jNDjVG8E'
    a.select_option('#sheet select[data-ch=musicPick]', 'off')
    a.wait_for_function("!document.getElementById('music') && window.__yt.destroyed > 0")
    a.select_option('#sheet select[data-ch=musicPick]', 'random')
    a.wait_for_selector('#music')
    a.wait_for_function("window.__yt.vol === 55")
    assert a.evaluate('document.documentElement.scrollWidth') <= 390
    shot(a, '08b-musica')
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    a.wait_for_selector('#music:not(.big)')
    # El volumen vuelve al 20 % para el resto de la prueba
    a.evaluate("""() => { const s = JSON.parse(localStorage.getItem('mtgprox.settings')); s.musicVol = 20; localStorage.setItem('mtgprox.settings', JSON.stringify(s)); }""")
    # pantalla completa: el botón de arriba la pone y la quita
    a.get_by_role('button', name='Pantalla completa', exact=True).click()
    a.wait_for_function('!!document.fullscreenElement', timeout=4000)
    a.get_by_role('button', name='Salir de pantalla completa').click()
    a.wait_for_function('!document.fullscreenElement', timeout=4000)
    a.get_by_role('button', name='Menú').click()
    assert a.inner_text('#sheet .bg-credit').startswith('Tapetes: ')
    # «Créditos» abre la Ayuda en la lista de autores de los fondos
    a.locator('#sheet .bg-credit [data-open=credits]').click()
    a.wait_for_function("document.querySelector('#sheet.open .helpbox details[open] summary')?.textContent === 'Créditos de los fondos'", timeout=4000)
    assert 'Sandara' in a.inner_text('#sheet .helpbox details[open]')
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    a.get_by_role('button', name='Menú').click()
    shot(a, '09-menu')
    sheet_btn(a, 'Salir')
    a.locator('#dialog button', has_text='Sí').click()
    a.wait_for_selector('.home')
    # Fuera de la partida no hay música
    a.wait_for_function("!document.getElementById('music')")

    # ---------- 3. Partida a dos ----------
    b = ctx_page(browser, 'Luis')
    import_deck(b, DECK_A, '10b')
    b.get_by_role('button', name='Volver').click()
    b.get_by_role('button', name='Volver').click()

    tap(a, 'Crear sala')
    a.select_option('select[name=deck]', label='Krenko (100)')
    a.select_option('select[name=format]', 'commander')
    tap(a, 'Crear sala')
    a.wait_for_selector('.code-big')
    a.wait_for_function("!document.querySelector('[data-a=startGame]')?.disabled", timeout=15000)
    code = a.inner_text('.code-big').strip()
    print('Sala', code)
    shot(a, '11-lobby-host')

    tap(b, 'Unirse')
    b.fill('input[name=code]', code)
    tap(b, 'Unirse')
    try:
        b.wait_for_selector('.seats li:nth-child(2)', timeout=20000)
    except Exception:
        shot(b, 'FAIL-join'); print('TOASTS B', b.evaluate('window.__toasts')); print(errors); raise
    a.wait_for_selector('.seats li:nth-child(2)', timeout=20000)
    time.sleep(0.5)
    shot(b, '12-lobby-guest')
    shot(a, '12-lobby-host2')
    assert 'Luis' in a.inner_text('.seats')
    assert 'aviso' in a.inner_text('.seats')  # el mazo de Luis no es de Commander
    # Sorteo de quién empieza: solo lo lanza el anfitrión y los dos ven la misma animación y el mismo resultado
    assert not b.locator('[data-a=drawFirst]').count()
    assert 'El anfitrión puede sortearlo' in b.inner_text('.draw')
    tap(a, 'Sortear quién empieza')
    b.wait_for_selector('.draw-n.on', timeout=5000)
    shot(b, '12a-draw-anim')
    a.wait_for_function("document.querySelector('.draw-res')?.textContent.startsWith('Empieza')", timeout=8000)
    b.wait_for_function("document.querySelector('.draw-res')?.textContent.startsWith('Empieza')", timeout=8000)
    assert a.inner_text('.draw-res b') == b.inner_text('.draw-res b') in ('Ana', 'Luis')
    assert a.locator('.draw-n.win').count() == 1 and b.locator('.draw-n.win').count() == 1
    shot(b, '12a2-draw-guest')
    assert 'Volver a sortear' in a.inner_text('.draw')
    # Marta entra por el enlace de invitación sin tener mazos y elige un precon en el selector
    m = ctx_page(browser, 'Marta')
    m.goto(BASE + '?sala=' + code)
    m.wait_for_selector('input[name=code]')
    assert m.input_value('input[name=code]') == code
    m.wait_for_selector('select[name=deck] option[value^="precon:"]', state='attached', timeout=10000)
    m.select_option('select[name=deck]', index=1)
    m.wait_for_function("document.querySelector('.deck-status')?.textContent.includes('guardado en tus mazos')", timeout=30000)
    assert m.input_value('input[name=code]') == code  # el código no se pierde
    shot(m, '12b-join-precon')
    m.get_by_role('button', name='Unirse').click()
    a.wait_for_selector('.seats li:nth-child(3)', timeout=20000)
    assert 'Marta' in a.inner_text('.seats')
    # Ha entrado alguien: el sorteo ya no vale
    a.wait_for_function("!document.querySelector('.draw-res')", timeout=5000)
    assert 'Sortear quién empieza' in a.inner_text('.draw')
    m.wait_for_selector('.seats li:nth-child(3)', timeout=20000)
    m.get_by_role('button', name='Salir').click()
    m.locator('#dialog button', has_text='Sí').click()
    a.wait_for_selector('.seats li:nth-child(3)', state='detached', timeout=20000)
    m.context.close()
    a.wait_for_function("!document.querySelector('.draw-res')", timeout=5000)
    tap(a, 'Sortear quién empieza')
    a.wait_for_function("document.querySelector('.draw-res')?.textContent.startsWith('Empieza')", timeout=8000)
    b.wait_for_function("document.querySelector('.draw-res')?.textContent.startsWith('Empieza')", timeout=8000)
    first = a.inner_text('.draw-res b')
    assert b.inner_text('.draw-res b') == first
    shot(a, '12c-draw-host')
    tap(a, 'Empezar partida')
    a.wait_for_selector('.game', timeout=10000)
    b.wait_for_selector('.game', timeout=10000)
    time.sleep(0.5)
    # Empieza quien salió en el sorteo
    g_first = a.evaluate("(() => { const g = window.__mesa.S.room.game; return g.players.find((p) => p.id === g.turn.active).name; })()")
    assert g_first == first, (g_first, first)
    assert f'Empieza {first} (por sorteo)' in a.evaluate("window.__mesa.S.room.game.log.map((e) => e.m).join(' | ')")
    assert 'Tu turno' in (a if first == 'Ana' else b).inner_text('.phase')
    # información oculta: Luis ve 7 cartas suyas y no ve la mano de Ana
    assert b.locator('.hand .hcard').count() == 7
    assert a.locator('.hand .hcard').count() == 7
    # Ana tiene 40 vidas (Commander)
    assert '40' in lives(a)
    # ambos se quedan la mano
    tap(a, 'Quedarme')
    tap(b, 'Quedarme')
    time.sleep(0.4)
    # el invitado tiene su mazo entero (60 - 7) y puede buscar en su biblioteca: el anfitrión le
    # envía la biblioteca completa en un mensaje grande, que debe llegar troceado
    assert b.locator('.zone.lib b').first.inner_text() == '53'
    b.locator('.zone.lib').click()
    sheet_btn(b, 'Buscar una carta')
    try:
        b.wait_for_selector('#libGrid', timeout=8000)
    except Exception:
        shot(b, 'FAIL-guest-search'); print('ERR', errors); print('TOASTS B', b.evaluate('window.__toasts')); raise
    assert b.locator('#libGrid .gcard').count() == 53
    shot(b, '13b-guest-search')
    sheet_btn(b, 'Barajar y cerrar')
    time.sleep(0.3)
    assert 'desconectado' not in a.inner_text('body')
    shot(a, '13-mp-host')
    shot(b, '13-mp-guest')
    active_is_a = 'Tu turno' in a.inner_text('.phase')
    act, other = (a, b) if active_is_a else (b, a)
    # el activo lanza un hechizo: va a la pila y el otro recibe la prioridad
    cast_something(act, active_is_a)
    try:
        other.wait_for_selector('.stackp.mine', timeout=8000)
    except Exception:
        shot(a, 'FAIL-a'); shot(b, 'FAIL-b'); print('ERR', errors); print('TOASTS A', a.evaluate('window.__toasts')); print('TOASTS B', b.evaluate('window.__toasts')); raise
    shot(other, '14-priority')
    shot(act, '14-waiting')
    # sin la prioridad no se pone nada en la pila: se pregunta si hacerlo igualmente (y se cancela)
    act.get_by_role('button', name='Menú').first.click()
    sheet_btn(act, 'Efecto a la pila')
    act.fill('#sheet textarea[name=t]', 'Prueba')
    sheet_btn(act, 'Poner en la pila')
    act.wait_for_selector('#dialog.open', timeout=5000)
    assert 'No tienes la prioridad' in act.inner_text('#dialog'), act.inner_text('#dialog')
    shot(act, '14c-no-priority')
    act.locator('#dialog [data-x="0"]').click()
    act.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    time.sleep(0.2)
    assert act.locator('.stackp li').count() == 1
    # el otro abre «Responder», ve a qué responde y decide no responder
    tap(other, 'Responder')
    other.wait_for_selector('#sheet .resp-top')
    assert 'Respondes a' in other.inner_text('#sheet')
    shot(other, '14b-respond')
    sheet_btn(other, 'No respondo: pasar prioridad')
    other.wait_for_selector('.stackp', state='detached', timeout=8000)
    act.wait_for_selector('.stackp', state='detached', timeout=8000)
    time.sleep(0.3)
    shot(a, '15-resolved-host')
    shot(b, '15-resolved-guest')
    # el activo pasa el turno y ahora lanza el otro jugador (se prueban los dos sentidos)
    tap(act, 'Pasar turno')
    other.wait_for_selector('.phase:has-text("Tu turno")', timeout=8000)
    cast_something(other, not active_is_a)
    act.wait_for_selector('.stackp.mine', timeout=8000)
    tap(act, 'Pasar prioridad')
    act.wait_for_selector('.stackp', state='detached', timeout=8000)
    other.wait_for_selector('.stackp', state='detached', timeout=8000)
    assert a.locator('.pchip').count() == 2
    # Deshacer en multijugador: solo quien hizo la última acción ve el botón
    time.sleep(0.4)
    last_actor_has = a.locator('.g-top [data-a=gUndo]').count() + b.locator('.g-top [data-a=gUndo]').count()
    assert last_actor_has <= 1, 'los dos pueden deshacer a la vez'
    # daño de comandante desde el móvil de Luis
    b.locator('.pchip:not(.viewed) .life').first.click()
    shot(b, '16-pstats')
    b.locator('#sheet [data-a=pAdj][data-k=life][data-d="-5"]').click()
    time.sleep(0.4)
    b.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    a.wait_for_timeout(500)
    assert '35' in lives(a) or '15' in lives(a), lives(a)
    # El invitado deshace su última acción (pasa por el anfitrión) y vuelve a hacerla
    before_txt = lives(a)
    b.wait_for_selector('.g-top [data-a=gUndo]', timeout=4000)
    assert a.locator('.g-top [data-a=gUndo]').count() == 0
    b.locator('.g-top [data-a=gUndo]').click()
    b.wait_for_selector('#dialog.open', timeout=3000)
    b.locator('#dialog [data-x="1"]').click()
    a.wait_for_function(f"[...document.querySelectorAll('#app .life')].map((x) => x.innerText).join(' ') !== {json.dumps(before_txt)}", timeout=5000)
    assert '35' not in lives(a) and '15' not in lives(a), lives(a)
    a.get_by_role('button', name='Registro').click()
    assert 'Luis deshace' in a.inner_text('#sheet .log'), a.inner_text('#sheet .log')[-300:]
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    b.locator('.pchip:not(.viewed) .life').first.click()
    b.locator('#sheet [data-a=pAdj][data-k=life][data-d="-5"]').click()
    time.sleep(0.4)
    b.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    a.wait_for_timeout(500)
    assert '35' in lives(a) or '15' in lives(a), lives(a)
    # combate: Luis pone un oso en el campo; quien tiene el turno ataca y el otro decide si bloquea
    b.locator('.zone.lib').click()
    sheet_btn(b, 'Buscar una carta')
    b.wait_for_selector('#libGrid')
    b.locator('#libGrid .gcard', has_text='Grizzly Bears').first.click()
    sheet_btn(b, 'Al campo')
    time.sleep(0.2)
    sheet_btn(b, 'Barajar y cerrar')
    time.sleep(0.3)
    a.wait_for_selector('.board img[alt="Krenko, Mob Boss"]')
    att, dfn = (a, b) if 'Tu turno' in a.inner_text('.phase') else (b, a)
    att_card, dfn_card = ('Krenko, Mob Boss', 'Grizzly Bears') if att is a else ('Grizzly Bears', 'Krenko, Mob Boss')
    att.locator('.phase').click()
    sheet_btn(att, 'Declarar atacantes', exact=False)
    time.sleep(0.3)
    # Combate visual (como en MTG Arena): tocar la criatura ataca directamente
    att.locator(f'.board img[alt="{att_card}"]').first.click()
    # Acaba de llegar al campo: no brilla, tiene mareo de invocación y se pregunta (se puede hacer igualmente)
    att.wait_for_selector('#dialog.open', timeout=4000)
    assert 'mareo de invocación' in att.inner_text('#dialog'), att.inner_text('#dialog')
    shot(att, '15b-attack-sick')
    att.locator('#dialog [data-x="1"]').click()
    # La atacante se eleva y una flecha naranja señala al rival
    att.wait_for_selector('.board .cd.att.lev', timeout=5000)
    att.wait_for_selector('#fxArrows path.arr.att', state='attached', timeout=5000)
    shot(att, '15c-attack-arrow')
    try:
        att.get_by_role('button', name='Ir a bloqueos ›').click(timeout=8000)
    except Exception:
        shot(att, 'FAIL-bloqueos'); print('BAR', att.inner_text('.g-bar'), 'DIALOG', att.locator('#dialog.open').count()); raise
    # El defensor no recibe la hoja: ve arriba «Te atacan» y su criatura brilla en azul
    dfn.wait_for_selector('.incoming .cd.att', timeout=8000)
    assert att_card in dfn.inner_html('.incoming')
    assert dfn.locator('#sheet.open').count() == 0
    att.wait_for_function("document.querySelector('.g-bar')?.innerText.includes('Esperando los bloqueos')", timeout=5000)
    mine = dfn.locator(f'.board .brow:not(.incoming .brow) .cd.can-blk:has(img[alt="{dfn_card}"])')
    mine.first.wait_for(timeout=5000)
    shot(dfn, '16b-blocks')
    # Solo hay un atacante: al tocar la suya bloquea a ese, con una flecha azul a trazos hasta confirmar
    mine.first.click()
    dfn.wait_for_selector('.cd.blkp', timeout=4000)
    # Vista previa del daño: Krenko (3/3) y el oso (2/2): el oso muere y Krenko sobrevive
    dfn.wait_for_selector('.incoming .blk-prev', timeout=4000)
    pv = dfn.inner_text('.incoming .blk-prev')
    assert 'Si bloqueas así' in pv and 'Grizzly Bears' in pv and 'Krenko, Mob Boss' in pv and 'muere' in pv and 'sobrevive' in pv, pv
    dfn.wait_for_selector('#fxArrows path.arr.plan', state='attached', timeout=4000)
    shot(dfn, '16b2-block-arrow')
    dfn.get_by_role('button', name='Confirmar bloqueos (1)').click()
    att.wait_for_function("document.querySelector('.phase em')?.textContent.includes('Daño')", timeout=8000)
    time.sleep(0.4)
    att.get_by_role('button', name='Registro').click()
    log_txt = att.inner_text('#sheet .log')
    assert 'Daño de combate' in log_txt and 'Grizzly Bears muere' in log_txt, log_txt[:600]
    att.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    shot(att, '16c-after-combat')
    # ver el campo del rival
    a.locator('.pchip.otok').first.click()
    time.sleep(0.2)
    shot(a, '17-view-opponent')
    # registro
    a.get_by_role('button', name='Registro').click()
    shot(a, '18-log')
    print('LOG', a.inner_text('#sheet .log')[:900])
    a.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()

    # ---------- en horizontal ----------
    # móvil girado: tres columnas, el campo en el centro, botones a la derecha y las hojas salen por la derecha
    a.set_viewport_size({'width': 844, 'height': 390})
    a.wait_for_selector('.game.wide .g-side .pchip', timeout=5000)
    assert a.evaluate('document.documentElement.scrollWidth') <= 844
    assert a.locator('.g-main .mesa3d').first.bounding_box()['height'] > 200
    assert a.locator('.g-act .g-bar').inner_text().strip()
    a.locator('.pchip').first.click()
    a.locator('.board img[alt="Krenko, Mob Boss"]').first.click(button='right')
    sb = a.locator('#sheet .sheet').bounding_box()
    assert sb['x'] > 250 and sb['height'] > 380, sb
    shot(a, '18b-landscape-sheet')
    a.keyboard.press('Escape')
    # PC: tu campo y el del rival a la vez, vista ampliada al pasar el ratón, clic derecho y barra espaciadora
    a.set_viewport_size({'width': 1280, 'height': 800})
    a.wait_for_selector('.game.split .half.opp', timeout=5000)
    assert 'Luis' in a.inner_text('.half.opp .bhead')
    assert a.evaluate('document.documentElement.scrollWidth') <= 1280
    krenko = a.locator('.half.mine img[alt="Krenko, Mob Boss"]').first
    krenko.hover()
    a.wait_for_selector('#inspect img[alt="Krenko, Mob Boss"]', timeout=3000)
    krenko.click(button='right')
    a.wait_for_selector('#sheet.open')
    assert 'Krenko' in a.inner_text('#sheet .sheet-h')
    shot(a, '18c-desktop-sheet')
    a.keyboard.press('Escape')
    shot(a, '18d-desktop')
    before = att.inner_text('.phase em')
    att.keyboard.press('Space')
    att.wait_for_function(f"document.querySelector('.phase em')?.textContent !== {json.dumps(before)}", timeout=5000)
    a.set_viewport_size({'width': 390, 'height': 844})
    a.wait_for_selector('.game:not(.wide):not(.split) .players')

    # reconexión: Luis recarga la página y vuelve a la misma partida
    b.reload()
    tap(b, 'Unirse')
    b.fill('input[name=code]', code)
    b.select_option('select[name=deck]', index=0)
    tap(b, 'Unirse')
    b.wait_for_selector('.game', timeout=20000)
    time.sleep(0.5)
    assert b.locator('.hand .hcard').count() >= 6
    shot(b, '19-reconnected')

    # el anfitrión recarga la app: recupera la partida y el invitado se reconecta solo
    a.on('dialog', lambda d: d.accept())
    hand_a = int(b.locator('.pchip.otok').first.locator('.mini').first.inner_text().split()[0])
    a.reload()
    a.wait_for_selector('.home')
    tap(a, 'Recuperar partida')
    a.wait_for_selector('.game', timeout=30000)
    b.wait_for_selector('.netwarn', state='detached', timeout=40000)
    time.sleep(1)
    tap(a, 'Robar', exact=True)
    if a.locator('#dialog.open').count() or (time.sleep(0.4) or a.locator('#dialog.open').count()):
        assert 'No te toca robar' in a.inner_text('#dialog')
        a.locator('#dialog [data-x="1"]').click()
    try:
        b.wait_for_function(f"document.querySelector('.pchip.otok').querySelector('.mini').innerText.trim().startsWith('{hand_a + 1}')", timeout=10000)
    except Exception:
        shot(a, 'FAIL-restore-a'); shot(b, 'FAIL-restore-b')
        print('ERR', errors); print('TOASTS A', a.evaluate('window.__toasts')[-8:]); print('MINI', hand_a, b.locator('.pchip.otok').first.inner_text())
        raise
    shot(a, '20-host-restored')
    browser.close()

print('ERRORES DE CONSOLA:', *errors, sep='\n') if errors else print('Sin errores de consola')
print('OK')
