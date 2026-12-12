"""Cambiar la imagen de una carta del mazo por otra de sus impresiones en Scryfall (simulado).
· En la ficha de una carta del mazo sale «Cambiar imagen», con todas sus impresiones.
· Al elegir otra, el mazo la usa (mismo número de copias) y la ficha pasa a enseñarla.
Uso: python3 tests/e2e/imagenes.py (con los servidores de prueba en marcha, como run.py).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(os.path.join(HERE, 'interfaz.py'), encoding='utf-8').read().split("\nif __name__ == '__main__':")[0])


def deck_of(p):
    return p.evaluate("() => JSON.parse(localStorage.getItem('mtgprox.decks'))[0]")


def run_imgs(browser):
    step('Cambiar la imagen de Lightning Bolt por otra impresión')
    p = page_for(browser, 'Ana', 412, 915, True)
    import_deck(p, DECK_UI, 'Imágenes')
    d0 = deck_of(p)
    btn(p, 'Mis mazos', exact=False)
    p.locator('[data-a=openDeck]').first.click()
    p.locator('.cname', has_text='Lightning Bolt').first.click()
    p.wait_for_selector('#sheet [data-a=printsOpen]')
    old = p.locator('#sheet [data-a=printsOpen]').get_attribute('data-id')
    n_old = next(e['n'] for e in d0['main'] if e['id'] == old)
    p.locator('#sheet [data-a=printsOpen]').click()
    p.wait_for_selector('#sheet .prints-grid .pcard', timeout=10000)
    cards = p.locator('#sheet .prints-grid .pcard')
    assert cards.count() >= 2, f'debería haber varias impresiones ({cards.count()})'
    assert p.locator('#sheet .pcard.on').count() == 1, 'la impresión actual debería verse marcada'
    p.locator('#sheet .pcard:not(.on)').first.click()
    until(lambda: not p.locator('#sheet .prints-grid').count(), 5, 'la lista de impresiones no se cierra')
    d1 = deck_of(p)
    ids = [e['id'] for e in d1['main']]
    assert old not in ids, 'el mazo sigue con la impresión antigua'
    new = p.locator('#sheet [data-a=printsOpen]').get_attribute('data-id')
    assert new != old and new in ids, ('la ficha no pasa a la impresión elegida', old, new)
    assert next(e['n'] for e in d1['main'] if e['id'] == new) == n_old, 'cambia el número de copias'
    assert sum(e['n'] for e in d1['main']) == sum(e['n'] for e in d0['main'])
    shot(p, 'imagenes')
    p.context.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        bad = run_imgs(browser)
        browser.close()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
