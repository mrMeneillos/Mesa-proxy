"""Vidas a mano con «¿Quién lo hace?» y el gráfico «Quién dañó a quién» de las estadísticas.
· Luis (móvil) se quita 5 vidas diciendo que se las quita Ana: cuenta como daño de Ana a Luis.
· La elección se queda mientras la hoja está abierta; «Yo mismo» cuenta como daño a sí mismo.
· En las estadísticas, el diagrama de Sankey une a Ana con Luis (5) y a Luis consigo mismo (1).
Uso: python3 tests/e2e/vidas.py (con los servidores de prueba en marcha, como run.py).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(os.path.join(HERE, 'interfaz.py'), encoding='utf-8').read().split("\nif __name__ == '__main__':")[0])


def run_vidas(browser):
    step('Vidas a mano diciendo quién lo hace, y el gráfico «Quién dañó a quién»')
    ana = page_for(browser, 'Ana', 1920, 1080, False)
    luis = page_for(browser, 'Luis', 412, 915, True)
    PS[:] = [ana, luis]
    for p in PS:
        import_deck(p, DECK_UI, 'Interfaz')
    code = create_room(ana, 'Interfaz (60)', rules=False)
    join(luis, code, 'Interfaz (60)')
    start(ana, PS)
    ana_id, luis_id = pid_of(ana, 'Ana'), pid_of(ana, 'Luis')
    # Luis abre sus vidas, dice que se lo hace Ana y se quita 5
    luis.evaluate(f"import('./js/ui/core.js').then((m) => m.A.pStats({{ id: '{luis_id}' }}))")
    luis.wait_for_selector('#sheet .life-src')
    luis.locator(f'#sheet .life-src [data-id="{ana_id}"]').click()
    luis.wait_for_selector(f'#sheet .life-src [data-id="{ana_id}"].on')
    luis.locator('#sheet [data-a=pAdj][data-k=life][data-d="-5"]').click()
    until(lambda: (GF(ana)['stats']['p'][ana_id]['to'] or {}).get(luis_id) == 5, 6, 'no cuenta el daño de Ana a Luis')
    # Sigue elegido: ahora «Yo mismo», -1
    luis.locator(f'#sheet .life-src [data-id="{luis_id}"]').click()
    luis.locator('#sheet [data-a=pAdj][data-k=life][data-d="-1"]').click()
    until(lambda: GF(ana)['stats']['p'][luis_id]['self'] == 1, 6, 'no cuenta el daño a sí mismo')
    close_sheets(luis)
    # El gráfico en las estadísticas
    ana.evaluate("import('./js/ui/core.js').then((m) => m.A.statsOpen())")
    ana.wait_for_selector('#sheet .sc-sankey svg', timeout=5000)
    assert ana.locator('#sheet .sc-sankey .sk-band').count() == 2, 'debería haber 2 bandas (Ana → Luis y Luis a sí mismo)'
    assert ana.locator('#sheet .sc-sankey .sk-band.self').count() == 1
    t = ana.locator('#sheet .sc-sankey svg').get_attribute('aria-label')
    assert 'Ana a Luis 5' in t and 'Luis a sí mismo 1' in t, t
    w = ana.evaluate("document.querySelector('#sheet .sc-sankey svg').getBoundingClientRect().width")
    assert w > 200, w
    shot(ana, 'vidas-quien')
    for p in PS:
        p.context.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        bad = run_vidas(browser)
        browser.close()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
