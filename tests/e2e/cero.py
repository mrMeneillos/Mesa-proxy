"""Criaturas 0/0: al lanzarlas se pregunta si al resolverse van al campo de batalla o al cementerio (hay criaturas 0/0
que se juegan igualmente). Partida a dos: Ana en el PC (anfitriona) y Luis en el móvil en vertical (360 × 740).
· Endless One con X = 0: sale la pregunta; «Al campo de batalla» la deja en el campo aunque sea 0/0.
· Otra con X = 0: «Al cementerio» la manda al cementerio.
· Con X = 2 entra con dos contadores +1/+1: no pregunta.
· «Cancelar» no la lanza (sigue en la mano).
· El diálogo cabe en 360 px y sus botones miden 44 px.
Uso: python3 tests/e2e/cero.py (con los servidores de prueba en marcha). run.py también la lanza.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(os.path.join(HERE, 'interfaz.py'), encoding='utf-8').read().split("\nif __name__ == '__main__':")[0])
from ui import VISIBLE_JS, mouse_off  # noqa: E402

SHOTS = '/tmp/shots-cero'
os.makedirs(SHOTS, exist_ok=True)
DECK_CERO = """Deck
6 Endless One
34 Mountain
"""


def cast_x(p, x):
    """Lanza Endless One desde la mano con ese X (menú de la carta › Lanzar › valor de X)."""
    close_sheets(p)
    # En el abanico de la mano, una carta puede tapar a otra: se toca en su punto visible (clic derecho = su menú)
    mouse_off(p)
    # (en vertical la mano se desliza de lado: primero, la carta a la vista)
    p.locator('.hand .hcard:has(img[alt="Endless One"])').first.scroll_into_view_if_needed(timeout=3000)
    pt = p.locator('.hand .hcard:has(img[alt="Endless One"])').first.evaluate(VISIBLE_JS)
    p.mouse.click(pt['x'], pt['y'], button='right')
    try:
        p.wait_for_selector('#sheet.open .card-detail', timeout=3000)
    except Exception:
        shot(p, 'FALLO-menu')
        print('    [menú]', p.viewport_size, pt, 'bajo el ratón:', p.evaluate("([x, y]) => { const e = document.elementFromPoint(x, y); return e && [e.tagName, String(e.className.baseVal ?? e.className), e.closest('[data-i]')?.dataset.i, e.closest('.hslot')?.className]; }", [pt['x'], pt['y']]), 'hoja:', p.evaluate("window.__mesa.S.sheets.map((s) => s.type)"), 'zoom:', p.locator('.zoomv').count(), flush=True)
        raise
    sheet_btn(p, 'Lanzar')
    p.wait_for_selector('#dialog.open input[name=x]', timeout=5000)
    p.fill('#dialog input[name=x]', str(x))
    dialog(p, True)
    time.sleep(0.3)


def resolve_all(host):
    """Pasan la prioridad quienes la tengan hasta que se vacía la pila."""
    for _ in range(6):
        g = GF(host)
        if not g['stack']:
            return
        who = next(p['name'] for p in g['players'] if p['id'] == g['turn']['prio'])
        do(pages[who], {'type': 'pass'})
    assert not GF(host)['stack'], 'la pila no se vacía'


def run_cero(browser):
    step('Criaturas 0/0: al lanzarlas, ¿al campo o al cementerio?')
    ana = page_for(browser, 'Ana', 1280, 800, False)
    luis = page_for(browser, 'Luis', 360, 740, True)
    PS[:] = [ana, luis]
    for p in PS:
        import_deck(p, DECK_CERO, 'Cero')
    code = create_room(ana, 'Cero (40)', rules=False)
    join(luis, code, 'Cero (40)')
    start(ana, PS)
    for p in PS:
        close_sheets(p)
    act_name = active_name(ana)
    act = pages[act_name]
    other = luis if act is ana else ana
    do(act, {'type': 'phase', 'to': 3})  # fase principal 1
    assert G(ana)['turn']['phase'] == 3
    for _ in range(4):
        put(ana, act_name, 'Endless One', 'hand')
    def on_field():
        return len(cards(ana, 'Endless One', 'battlefield'))
    def in_grave():
        return len(cards(ana, 'Endless One', 'graveyard'))

    # X = 0: pregunta; «Al campo de batalla»
    cast_x(act, 0)
    txt = dialog_text(act)
    assert 'Endless One es una criatura 0/0' in txt and '¿Adónde va al resolverse?' in txt, txt
    shot(act, 'pregunta')
    info = act.evaluate("""() => { const d = document.querySelector('#dialog .dialog').getBoundingClientRect();
      return { right: d.right, vw: innerWidth, sw: document.documentElement.scrollWidth,
        btns: [...document.querySelectorAll('#dialog .btn')].map((b) => Math.round(b.getBoundingClientRect().height)) }; }""")
    assert info['right'] <= info['vw'] and info['sw'] <= info['vw'], info
    assert len(info['btns']) == 3 and all(h >= 44 for h in info['btns']), info
    dialog(act, True)  # «Al campo de batalla»
    resolve_all(ana)
    until(lambda: on_field() == 1, 6, 'la 0/0 se queda en el campo')
    assert in_grave() == 0
    assert '0/0: se queda en el campo, como ha elegido' in logs(ana), logs(ana)[-400:]
    # Los demás la ven en el campo
    until(lambda: other.locator('.board .cd:has(img[alt="Endless One"])').count() >= 1 or other.locator('.pchip').count() >= 1, 6, 'el rival lo ve')

    # X = 0 otra vez: «Al cementerio»
    cast_x(act, 0)
    dialog_text(act)
    dialog(act, False)  # «Al cementerio» (el primer botón de opción)
    resolve_all(ana)
    until(lambda: in_grave() == 1, 6, 'va al cementerio')
    assert on_field() == 1

    # X = 2: entra con dos contadores, no pregunta
    for _ in range(2):
        put(ana, act_name, 'Mountain', 'battlefield')
    cast_x(act, 2)
    time.sleep(0.4)
    assert not act.locator('#dialog.open').count(), 'con X = 2 no tiene que preguntar'
    resolve_all(ana)
    until(lambda: on_field() == 2, 6, 'entra con contadores')

    # Cancelar: no se lanza
    hand_before = len(cards(ana, 'Endless One', 'hand'))
    cast_x(act, 0)
    dialog_text(act)
    act.locator('#dialog [data-x=""]').click()
    time.sleep(0.4)
    assert not GF(ana)['stack'] and len(cards(ana, 'Endless One', 'hand')) == hand_before, 'Cancelar no la lanza'
    for p in PS:
        p.context.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        bad = run_cero(browser)
        browser.close()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
