"""Prueba del modo aprendiz en Chrome: activarlo, consejos según el paso, cartas que brillan,
explicación de una carta, guía completa y que no desborde a 360 px ni en horizontal."""
import json, os, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from mock_scryfall import handle
from mock_youtube import mock_youtube

BASE = os.environ.get('MESA_BASE', 'http://localhost:8080/')
SHOTS = '/tmp/shots'
os.makedirs(SHOTS, exist_ok=True)
DECK = """Deck
4 Grizzly Bears
4 Serra Angel
4 Lightning Bolt (M10) 146
24 Mountain
24 Forest
"""
errors = []


def shot(p, n):
    p.wait_for_timeout(300)
    p.screenshot(path=f'{SHOTS}/{n}.png')


def tap(p, text, exact=False):
    p.get_by_role('button', name=text, exact=exact).first.click()


def sheet_btn(p, text):
    """Pulsa un botón de la hoja abierta. Si está tras «Más acciones» (menú de una carta), lo abre antes: plegado no
    está en el árbol de accesibilidad y get_by_role no lo encuentra."""
    b = p.locator('#sheet').get_by_role('button', name=text, exact=True).first
    try:
        b.wait_for(state='visible', timeout=1500)
    except Exception:
        more = p.locator('#sheet details.amore:not([open]) > summary')
        if more.count():
            more.first.click()
    b.click()


def no_overflow(p, tag):
    w = p.evaluate('document.documentElement.scrollWidth')
    vw = p.evaluate('innerWidth')
    assert w <= vw, f'{tag}: la página desborda ({w} > {vw})'


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = browser.new_context(viewport={'width': 360, 'height': 760}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='es-ES')
    # Las pruebas juegan con «Aplicar las reglas» y «Automatizaciones» (en la app salen desactivadas por defecto)
    ctx.add_init_script("for (const k of ['reglasOn', 'autoOn']) if (localStorage.getItem('mtgprox.' + k) === null) localStorage.setItem('mtgprox.' + k, 'true')")
    ctx.add_init_script(f"localStorage.setItem('mtgprox.settings', JSON.stringify({json.dumps({'name': 'Ana'})}))")
    ctx.route(lambda u: '.scryfall.' in u or 'mymemory' in u or 'fonts.g' in u, handle)
    mock_youtube(ctx)
    p = ctx.new_page()
    p.on('pageerror', lambda e: errors.append(f'PAGEERROR {e}'))
    p.goto(BASE)

    tap(p, 'Mis mazos')
    tap(p, 'Nuevo mazo')
    p.fill('#importText', DECK)
    tap(p, 'Importar (sustituir)')
    p.wait_for_function("!document.querySelector('[data-a=doImport]')?.disabled", timeout=20000)
    time.sleep(0.4)
    p.get_by_role('button', name='Volver').click()
    p.get_by_role('button', name='Volver').click()

    tap(p, 'Solitario')
    tap(p, 'Empezar')
    p.wait_for_selector('.game', timeout=10000)

    # Apagado por defecto
    assert not p.locator('.guide').count()
    btn = p.locator('.g-top [data-a=learnToggle]')
    assert btn.get_attribute('aria-pressed') == 'false'
    btn.click()
    p.wait_for_selector('.guide')
    assert p.locator('.g-top [data-a=learnToggle]').get_attribute('aria-pressed') == 'true'
    assert 'mano inicial' in p.inner_text('.guide').lower(), p.inner_text('.guide')
    shot(p, 'learn-01-mull')
    tap(p, 'Quedarme')
    time.sleep(0.3)

    # Turno 1, al principio: avanzar hasta la fase principal
    g = p.inner_text('.guide')
    assert 'Tu turno' in g, g
    for _ in range(5):
        if p.inner_text('.phase em') == 'Principal 1':
            break
        p.locator('.g-bar .btn.primary').click()
        time.sleep(0.25)
    assert p.inner_text('.phase em') == 'Principal 1'
    g = p.inner_text('.guide')
    assert 'Fase principal' in g and 'Juega una tierra' in g, g
    # Brillan las tierras de la mano (con 48 tierras en 60 cartas siempre hay alguna)
    assert p.locator('.hand .hcard.can').count() >= 1
    shot(p, 'learn-02-main')
    no_overflow(p, 'vertical 360')

    # Explicación de una carta: Serra Angel o un oso si están en la mano; si no, una tierra
    card = p.locator('.hand .hcard img[alt="Serra Angel"], .hand .hcard img[alt="Grizzly Bears"]')
    # (si no, una tierra básica: la primera carta de la mano podría ser un instantáneo)
    land = p.locator(', '.join(f'.hand .hcard:has(img[alt="{n}"])' for n in ('Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Llanura', 'Isla', 'Pantano', 'Montaña', 'Bosque')))
    (card if card.count() else land if land.count() else p.locator('.hand .hcard')).first.click(button='right')
    p.wait_for_selector('#sheet .learn-box')
    box = p.inner_text('#sheet .learn-box')
    assert 'Para aprender' in box, box
    if card.count():
        assert 'Criatura' in box and 'Por qué no puedes jugarla ahora' in box and 'maná' in box, box
    elif land.count():
        assert 'Tierra' in box, box
    shot(p, 'learn-03-card')
    p.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    time.sleep(0.2)

    # Jugar una tierra: ya no brillan las tierras y el consejo cambia
    p.locator('.hand .hcard.can').first.click(button='right')
    sheet_btn(p, 'Jugar tierra')
    time.sleep(0.4)
    g = p.inner_text('.guide')
    assert 'Juega una tierra' not in g, g
    land_can = p.evaluate("""[...document.querySelectorAll('.hand .hcard.can img')].filter(i => ['Mountain','Forest','Montaña','Bosque'].includes(i.alt)).length""")
    assert land_can == 0

    # Minimizar y volver a abrir
    p.locator('.guide [data-a=guideMin]').click()
    p.wait_for_selector('.guide.min')
    assert not p.locator('.guide ul').count()
    p.locator('.guide [data-a=guideMin]').click()
    p.wait_for_selector('.guide:not(.min) ul')

    # Guía completa
    p.locator('.guide [data-a=guideSheet]').click()
    p.wait_for_selector('#sheet .guide-sheet')
    txt = p.inner_text('#sheet .guide-sheet')
    assert 'El turno, paso a paso' in txt and 'Declarar bloqueadores' in txt
    assert p.locator('#sheet .phases-help li.cur').inner_text().startswith('Principal 1')
    p.locator('#sheet summary', has_text='Palabras clave').click()
    assert 'Arrollar' in p.inner_text('#sheet .guide-sheet')
    shot(p, 'learn-04-sheet')
    no_overflow(p, 'guía a 360')
    p.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
    time.sleep(0.2)

    # Combate: sin criaturas que puedan atacar
    p.locator('.g-bar .btn.primary').click()
    time.sleep(0.3)
    p.locator('.g-bar .btn.primary').click()
    time.sleep(0.3)
    g = p.inner_text('.guide')
    assert 'Ninguna criatura' in g, g

    # En horizontal: el recuadro y el botón «Aprendiz» caben
    p.set_viewport_size({'width': 760, 'height': 360})
    time.sleep(0.6)
    assert p.locator('.game.wide .guide').count()
    no_overflow(p, 'horizontal')
    shot(p, 'learn-05-wide')

    # Se quita con el birrete del panel derecho (ampliado) y se recuerda
    p.locator('#app .hud-r .rp-tog').click()
    p.wait_for_selector('#app .game.rp-max')
    time.sleep(0.4)
    p.locator('#app .rp-ex [data-a=learnToggle]').click()
    time.sleep(0.3)
    assert not p.locator('.guide').count()
    assert p.locator('.g-act [data-a=learnToggle]').count()
    assert json.loads(p.evaluate("localStorage.getItem('mtgprox.settings')")).get('learn') is False
    assert not p.locator('.hand .hcard.can').count()
    browser.close()

if errors:
    print('\n'.join(errors))
    sys.exit(1)
print('OK')
