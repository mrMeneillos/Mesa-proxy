"""Punto 22 (PC, 1920 × 1080): la pastilla del mulligan, la vista de cuadrícula de rivales y las cartas de los rivales
en grande. Ana juega en el PC (anfitriona); los rivales, en el móvil girado.
· Con 3 rivales, la pastilla «¿Te quedas esta mano?» se puede pulsar (lo que hay en el centro de «Quedarme» es el botón).
· El botón «Vista: Un rival / Cuadrícula» cambia la vista y se recuerda (localStorage).
· Clic en el hueco de un mini tapete lo amplía; Esc lo cierra.
· Pasar el ratón por una carta de un rival enseña su imagen; el clic, su información sin botones; un dorso, nada.
· Doble clic en una carta tuya del campo la gira, y otro doble clic la endereza.
· Con 4 rivales hay 4 mini tapetes y nada se desplaza.
Uso: python3 tests/e2e/rivales.py (con los servidores de prueba en marcha, como run.py).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(os.path.join(HERE, 'interfaz.py'), encoding='utf-8').read().split("\nif __name__ == '__main__':")[0])

RIVALS = ['Luis', 'Marta', 'Pablo', 'Sara']


def room(browser, n):
    """Partida con Ana (PC) y n rivales; Ana no decide el mulligan."""
    ana = page_for(browser, 'Ana', 1920, 1080, False)
    others = [page_for(browser, nm, 640, 360, True) for nm in RIVALS[:n]]
    PS[:] = [ana, *others]
    for p in PS:
        import_deck(p, DECK_UI, 'Interfaz')
    code = create_room(ana, 'Interfaz (60)', rules=False)
    for p in others:
        join(p, code, 'Interfaz (60)')
    ana.wait_for_selector(f'.seats li:nth-child({len(PS)})', timeout=30000)
    ana.wait_for_function("!document.querySelector('[data-a=startGame]')?.disabled", timeout=30000)
    btn(ana, 'Empezar partida')
    for p in PS:
        p.wait_for_selector('.game', timeout=20000)
    time.sleep(0.6)
    # (los rivales, en el móvil: aquí solo se prueba el PC)
    for p in others:
        p.evaluate("document.querySelector('.mull [data-a=keep]')?.click()")
    return ana, others


def hit_is(p, sel):
    """Lo que hay en el centro del elemento es ese elemento (nada lo tapa)."""
    return p.evaluate("""(sel) => { const el = document.querySelector(sel); if (!el) return 'no está';
      const b = el.getBoundingClientRect(); const h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return el.contains(h) ? 'ok' : (h?.className?.toString().slice(0, 50) || 'nada'); }""", sel)


def no_scroll(p):
    return p.evaluate("""() => [...document.querySelectorAll('#app .ogrid, #app .ogrid *')].filter((e) => {
      const cs = getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
    }).length + (document.scrollingElement.scrollHeight > innerHeight ? 1 : 0)""")


def run_rivals(browser):
    step('3 rivales: mulligan, vistas, ampliar, cartas de los rivales y doble clic')
    ana, others = room(browser, 3)
    ana.wait_for_selector('#app .game.ar2 .ask .mull')
    assert ana.locator('#app .ogrid > .omini').count() == 3, 'deberían verse 3 mini tapetes'
    assert hit_is(ana, '#app .ask .mull [data-a=keep]') == 'ok', ('la pastilla del mulligan está tapada', hit_is(ana, '#app .ask .mull [data-a=keep]'))
    assert hit_is(ana, '#app .ask .mull [data-a=mulligan]') == 'ok', 'el botón Mulligan está tapado'
    b = box(ana, '#app .ask .mull [data-a=keep]')
    ana.mouse.click(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)
    until(lambda: not ana.locator('#app .ask .mull').count(), 8, 'Quedarme no ha funcionado')

    # Cartas en el campo de Luis y de Ana; una boca abajo de Luis
    for n in ('Grizzly Bears', 'Serra Angel', 'Forest', 'Forest'):
        put(ana, 'Luis', n, 'battlefield')
    put(ana, 'Luis', 'Lightning Bolt', 'graveyard')
    mine = put(ana, 'Ana', 'Mountain', 'battlefield')
    close_sheets(ana)
    time.sleep(0.6)

    # Cambiar de vista y que se recuerde
    ana.locator('#app .vtog [data-v=tabs]').click()
    ana.wait_for_selector('#app .game.ar2 > .otabs')
    assert not ana.locator('#app .ogrid').count()
    # (la anfitriona no puede recargar sin cerrar la sala: se comprueba lo guardado y que un repintado lo respeta)
    assert 'tabs' in (ana.evaluate("localStorage.getItem('mtgprox.rivView')") or ''), 'no se guarda la vista «Un rival»'
    ana.evaluate('window.__mesa.render()')
    time.sleep(0.5)
    assert ana.locator('#app .otabs').count() and not ana.locator('#app .ogrid').count(), 'no se recuerda la vista «Un rival»'
    ana.locator('#app .vtog [data-v=grid]').click()
    ana.wait_for_selector('#app .ogrid > .omini')
    assert ana.evaluate("localStorage.getItem('mtgprox.rivView')").find('grid') >= 0, 'no se guarda la vista'

    # Ampliar un mini tapete con un clic en su hueco; Esc lo cierra
    luis = pid_of(ana, 'Luis')
    mini = f'#app .omini[data-id="{luis}"]'
    mb = box(ana, f'{mini} .om-h .nm')
    ana.mouse.click(mb['x'] + mb['width'] / 2, mb['y'] + mb['height'] / 2)
    ana.wait_for_selector(f'{mini}.zoomed')
    ana.keyboard.press('Escape')
    until(lambda: not ana.locator('#app .omini.zoomed').count(), 5, 'Esc no cierra el tapete ampliado')

    # Pasar el ratón por una carta de un rival: su imagen; clic: su información sin botones
    g = GF(ana)
    bears = find(ana, luis, 'battlefield', 'Grizzly Bears')
    card = f'{mini} .cd[data-i="{bears}"]'
    cb = box(ana, card)
    ana.mouse.move(cb['x'] + cb['width'] / 2, cb['y'] + cb['height'] / 2)
    ana.wait_for_selector(f'#handPv.on[data-i="{bears}"]', timeout=4000)
    ana.mouse.click(cb['x'] + cb['width'] / 2, cb['y'] + cb['height'] / 2)
    ana.wait_for_selector(f'.zoomv.rinfo[data-i="{bears}"]')
    assert not ana.locator('.zoomv.rinfo .zv-acts .btn:visible').count(), 'la carta de un rival no debe llevar botones'
    ana.keyboard.press('Escape')
    until(lambda: not ana.locator('.zoomv').count(), 5, 'Esc no cierra la carta')
    # Un dorso (la mano de un rival) no enseña nada
    ana.mouse.move(5, 540)
    time.sleep(0.3)
    ana.evaluate("document.getElementById('handPv')?.classList.remove('on')")
    back = ana.evaluate("""() => { const el = document.querySelector('#app .omini .zpile.z-library'); const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }""")
    ana.mouse.move(*back)
    time.sleep(0.5)
    assert not ana.locator('#handPv.on').count(), 'un dorso no debe enseñar nada'
    ana.mouse.click(*back)
    time.sleep(0.4)
    assert not ana.locator('.zoomv').count(), 'un dorso no debe abrir la vista ampliada'
    close_sheets(ana)
    assert g['cards'][bears]['z'] == 'battlefield'

    # Doble clic en una carta tuya del campo: se gira; otro doble clic: se endereza
    mc = box(ana, f'#app .board.me .cd[data-i="{mine}"]')
    ana.mouse.dblclick(mc['x'] + mc['width'] / 2, mc['y'] + mc['height'] / 2)
    until(lambda: GF(ana)['cards'][mine].get('tapped'), 5, 'el doble clic no gira la carta')
    close_sheets(ana)
    time.sleep(0.5)
    mc = box(ana, f'#app .board.me .cd[data-i="{mine}"]')
    ana.mouse.dblclick(mc['x'] + mc['width'] / 2, mc['y'] + mc['height'] / 2)
    time.sleep(0.4)
    if sheet_open(ana) or ana.locator('#dialog.open').count():
        dialog(ana, True) if ana.locator('#dialog.open').count() else None
    until(lambda: not GF(ana)['cards'][mine].get('tapped'), 5, 'el doble clic no endereza la carta')
    shot(ana, 'rivales-3')
    for p in PS:
        p.context.close()

    step('4 rivales: 4 mini tapetes y sin scroll')
    ana, others = room(browser, 4)
    for p in [ana]:
        if p.locator('.mull [data-a=keep]').count():
            p.locator('.mull [data-a=keep]').click()
    ana.wait_for_selector('#app .ogrid > .omini')
    time.sleep(0.8)
    assert ana.locator('#app .ogrid > .omini').count() == 4, 'deberían verse 4 mini tapetes'
    assert no_scroll(ana) == 0, 'hay scroll en la cuadrícula'
    rs = ana.evaluate("[...document.querySelectorAll('#app .ogrid > .omini')].map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })")
    assert all(r[2] <= 1920.5 and r[3] <= 1080.5 and r[0] >= -0.5 and r[1] >= -0.5 for r in rs), ('un mini tapete se sale', rs)
    shot(ana, 'rivales-4')
    for p in PS:
        p.context.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        bad = run_rivals(browser)
        browser.close()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
