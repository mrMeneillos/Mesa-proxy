"""Sala sin prioridad (lo normal en la app): Ana en el PC (anfitriona) y Luis en el móvil girado.
· Luis lanza Lightning Bolt: se resuelve al momento (la pila queda vacía, nadie tiene la prioridad).
· Ana ve la carta en grande con «Luis lanza Lightning Bolt»; se queda hasta hacer clic. Luis no la ve.
Uso: python3 tests/e2e/prioridad.py (con los servidores de prueba en marcha, como run.py).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(os.path.join(HERE, 'interfaz.py'), encoding='utf-8').read().split("\nif __name__ == '__main__':")[0])


def run_prio(browser):
    step('Sin prioridad: se resuelve al momento y los demás ven la carta en grande hasta hacer clic')
    ana = page_for(browser, 'Ana', 1920, 1080, False)
    luis = page_for(browser, 'Luis', 640, 360, True)
    # La anfitriona, como en la app: sin prioridad
    ana.evaluate("() => { const s = JSON.parse(localStorage.getItem('mtgprox.settings')); s.prio = false; localStorage.setItem('mtgprox.settings', JSON.stringify(s)); }")
    PS[:] = [ana, luis]
    for p in PS:
        import_deck(p, DECK_UI, 'Interfaz')
    code = create_room(ana, 'Interfaz (60)', rules=False)
    join(luis, code, 'Interfaz (60)')
    start(ana, PS)
    assert GF(ana)['settings'].get('prio') is False, 'la sala debería empezar sin prioridad'
    bolt = put(ana, 'Luis', 'Lightning Bolt', 'hand')
    close_sheets(luis)
    do(luis, {'type': 'cast', 'iid': bolt, 'targets': [{'p': pid_of(ana, 'Ana')}], 'force': True, 'free': True})
    until(lambda: GF(ana)['cards'][bolt]['z'] == 'graveyard', 8, 'el hechizo no se ha resuelto al momento')
    g = GF(ana)
    assert not g['stack'] and not g['turn'].get('prio'), ('no debería quedar nada en la pila ni nadie con la prioridad', g['stack'], g['turn'].get('prio'))
    ana.wait_for_selector('.castbig', timeout=5000)
    txt = ana.locator('.castbig .cb-who').inner_text()
    assert 'Luis' in txt and 'Lightning Bolt' in txt, txt
    assert not luis.locator('.castbig').count(), 'quien la lanza no la ve en grande'
    time.sleep(1.5)
    assert ana.locator('.castbig').count(), 'debe quedarse hasta hacer clic'
    shot(ana, 'prioridad-carta')
    ana.locator('.castbig').click()
    until(lambda: not ana.locator('.castbig').count(), 4, 'el clic no la cierra')
    for p in PS:
        p.context.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        bad = run_prio(browser)
        browser.close()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
