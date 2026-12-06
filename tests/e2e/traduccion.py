# Traducción del texto de las cartas durante la partida, en el PC (1920 × 1080, con ratón) y en el móvil en horizontal
# (640 × 360, táctil). Comprueba las tres fuentes: la impresión oficial en castellano (Lightning Bolt → Rayo), la
# traducción automática (Serra Angel, simulada: «[ES] …») y el glosario sin conexión (Llanowar Elves, con Scryfall y
# el traductor cortados). Antes, en el PC el clic abría una vista que no traducía nada.
# Uso: python3 tests/e2e/traduccion.py  (con los servidores de prueba en marcha, como rules.py)
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
_cwd = os.getcwd()
os.chdir(HERE)
exec(open(os.path.join(HERE, 'rules.py'), encoding='utf-8').read().split('\nwith sync_playwright() as pw:')[0])
os.chdir(_cwd)
from ui import hand_click, hand_point, touch_hold  # noqa: E402

SHOTS = '/tmp/shots-tr'
os.makedirs(SHOTS, exist_ok=True)
DECK_TR = """Deck
4 Lightning Bolt
4 Serra Angel
4 Llanowar Elves
24 Mountain
24 Plains
"""


def page_for(browser, name, w, h, mobile):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1 if not mobile else 2, is_mobile=mobile, has_touch=mobile, locale='es-ES')
    # Las pruebas juegan con «Aplicar las reglas» y «Automatizaciones» (en la app salen desactivadas por defecto)
    ctx.add_init_script("for (const k of ['reglasOn', 'autoOn']) if (localStorage.getItem('mtgprox.' + k) === null) localStorage.setItem('mtgprox.' + k, 'true')")
    ctx.add_init_script(f"localStorage.setItem('mtgprox.settings', JSON.stringify({json.dumps(dict(NET, name=name))}))")
    ctx.route(lambda u: '.scryfall.' in u or 'mymemory' in u or 'fonts.g' in u or 'images.unsplash.com' in u, handle)
    mock_youtube(ctx)
    p = ctx.new_page()
    p.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(f'[{name}] {m.text}'))
    p.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR {e}'))
    p.goto(BASE)
    p.name = name
    return p


def solo_game(p):
    import_deck(p, DECK_TR, 'Traducir')
    # Las cartas del mazo en inglés (para que haya que traducirlas) y la traducción automática al verlas (sin recargar:
    # al cargar la página, la prueba vuelve a poner sus ajustes)
    p.wait_for_selector('.home')
    p.evaluate("() => { const k = 'mtgprox.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.cardLang = 'es'; localStorage.setItem(k, JSON.stringify(s)); }")
    btn(p, 'Solitario', exact=False)
    p.select_option('select[name=deck]', label='Traducir (60)')
    btn(p, 'Empezar')
    p.wait_for_selector('.game', timeout=20000)
    if p.locator('.mull [data-a=keep]').count():
        p.locator('.mull [data-a=keep]').click()
    time.sleep(0.4)
    fetch(p, [('Lightning Bolt', 'A la mano'), ('Serra Angel', 'A la mano'), ('Llanowar Elves', 'A la mano')])


def open_info(p, name, mobile):
    """Abre la información de una carta de la mano: en el PC, con un clic; en el móvil, manteniéndola pulsada."""
    close_info(p)
    time.sleep(0.2)
    if mobile:
        x, y = hand_point(p, name)
        touch_hold(p, x, y, 700)
    else:
        hand_click(p, name)
    until(lambda: p.locator('.cinfo').count() > 0, 5, f'la información de {name}')


def close_info(p):
    p.keyboard.press('Escape')
    time.sleep(0.15)
    close_sheets(p)


def info_text(p):
    return ' '.join(p.locator('.cinfo').all_inner_texts())


def check(browser, w, h, mobile, tag):
    step(f'Traducción en partida a {w} × {h} ({"móvil" if mobile else "PC"})')
    p = page_for(browser, f'Ana-{tag}', w, h, mobile)
    solo_game(p)
    # 1) Impresión oficial en castellano
    open_info(p, 'Lightning Bolt', mobile)
    until(lambda: 'Rayo' in info_text(p) and 'texto oficial' in info_text(p), 8, 'el texto oficial del Rayo')
    assert '3 puntos de daño' in info_text(p), info_text(p)
    shot(p, f'tr-{tag}-oficial')
    # 2) Traducción automática
    open_info(p, 'Serra Angel', mobile)
    until(lambda: 'traducción automática' in info_text(p), 8, 'la traducción automática del ángel')
    assert '[ES] Flying, vigilance' in info_text(p), info_text(p)
    assert 'Criatura — Ángel' in info_text(p), info_text(p)
    shot(p, f'tr-{tag}-auto')
    # 3) Sin conexión: el glosario
    p.route(lambda u: 'mymemory' in u or ('cards/search' in u and 'lang%3Aes' in u), lambda r: r.abort())
    open_info(p, 'Llanowar Elves', mobile)
    until(lambda: 'glosario' in info_text(p), 8, 'el glosario de los elfos')
    assert '{T}: Agrega {G}.' in info_text(p) or 'Agrega' in info_text(p), info_text(p)
    shot(p, f'tr-{tag}-glosario')
    close_info(p)
    p.context.close()


def step(msg):
    print('·', msg, flush=True)


def run(browser):
    """Lo lanza run.py (o este archivo solo). Devuelve los errores de consola."""
    check(browser, 1920, 1080, False, 'pc')
    check(browser, 640, 360, True, 'movil')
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
