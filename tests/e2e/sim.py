# Simulacro de partidas reales a dos (anfitriona Ana e invitado Luis) centrado en lo último que se ha añadido:
# deshacer (un hechizo en la pila, un «pasar», el turno del otro, un dado), combate visual con flechas
# (atacar, deshacer el ataque, bloquear), el modo aprendiz junto a todo ello (consejos, brillos, guía de
# bloqueo, turno rival sin revelar cartas ocultas, a 360 px) y que los dos móviles vean siempre lo mismo.
# Usa las ayudas de rules.py (mismos mazos, Scryfall simulado y servidor PeerJS local).
# Uso: python3 tests/e2e/sim.py  (con los servidores de prueba en marcha, como rules.py)
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.chdir(HERE)
# Las definiciones de rules.py (sin ejecutar sus partidas)
exec(open(os.path.join(HERE, 'rules.py'), encoding='utf-8').read().split('\nwith sync_playwright() as pw:')[0])


def undo_btn(p):
    return p.locator('.g-top [data-a=gUndo]')


def do_undo(p):
    close_sheets(p)
    undo_btn(p).click()
    p.wait_for_selector('#dialog.open', timeout=3000)
    txt = p.inner_text('#dialog')
    dialog(p, True)
    time.sleep(0.5)
    return txt


def toasts(p):
    return p.evaluate('window.__toasts || []')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
    a = ctx_page(browser, 'Ana')
    b = ctx_page(browser, 'Luis')
    import_deck(a, DECK_RU, 'Rojo-azul')
    import_deck(b, DECK_GWB, 'Verde-blanco-negro')
    both = [a, b]
    code = create_room(a, 'Rojo-azul (60)')
    join(b, code, 'Verde-blanco-negro (60)')
    start(a, both)
    # Los dos con el combate visual
    for q in both:
        q.evaluate("() => { const k = 'mtgprox.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.fx = true; localStorage.setItem(k, JSON.stringify(s)); }")
    check_views(a, both)

    step('Deshacer un hechizo en la pila: vuelve a la mano y la tierra se endereza')
    make_active(a, 'Ana', both)
    fetch(a, [('Mountain', 'Al campo')] * 2 + [('Lightning Bolt', 'A la mano')])
    settle(a, both)
    hand0 = player(a, 'Ana')['hand']
    cast_at(a, 'Lightning Bolt', 'Luis')
    until(lambda: G(a)['stack'] == 1, 5, 'el rayo en la pila')
    until(lambda: undo_btn(a).count() == 1, 4, 'botón deshacer de Ana')
    assert undo_btn(b).count() == 0, 'Luis no debe poder deshacer lo de Ana'
    txt = do_undo(a)
    assert 'Lightning Bolt' in txt or 'Rayo' in txt, txt
    until(lambda: G(a)['stack'] == 0, 5, 'la pila vacía tras deshacer')
    st = G(a)
    assert player(a, 'Ana')['hand'] == hand0, (player(a, 'Ana')['hand'], hand0)
    assert not any(c['tapped'] for c in cards(a, 'Mountain', z='battlefield')), 'las montañas siguen giradas'
    assert player(a, 'Luis')['life'] == 20
    assert 'Ana deshace' in logs(a), logs(a)[-300:]
    check_views(a, both)

    step('Luis deshace su «pasar» y lo vuelve a hacer; Ana ya no puede deshacer su rayo')
    cast_at(a, 'Lightning Bolt', 'Luis')
    until(lambda: G(a)['stack'] == 1, 5, 'el rayo en la pila')
    b.locator('.g-bar [data-a=passPrio]').click()
    until(lambda: player(a, 'Luis')['life'] == 17, 6, 'el rayo se resuelve')
    until(lambda: undo_btn(b).count() == 1, 4, 'botón deshacer de Luis')
    assert undo_btn(a).count() == 0
    # Aunque Ana lo pida a mano, el anfitrión se niega y explica por qué
    a.evaluate("() => window.__mesa.S.room.do({ type: 'undo' })")
    time.sleep(0.4)
    assert any('la última es de Luis' in t for t in toasts(a)), toasts(a)[-3:]
    do_undo(b)
    until(lambda: G(a)['stack'] == 1 and player(a, 'Luis')['life'] == 20, 6, 'el rayo vuelve a la pila')
    check_views(a, both)
    b.locator('.g-bar [data-a=passPrio]').click()
    until(lambda: player(a, 'Luis')['life'] == 17, 6, 'el rayo se resuelve otra vez')

    step('Un dado no se puede deshacer y corta lo anterior')
    fetch(a, [('Mountain', 'Al campo')])
    until(lambda: undo_btn(a).count() == 1, 4, 'deshacer tras buscar')
    close_sheets(a)
    btn(a, 'Menú')
    sheet_btn(a, 'Dado de 6')
    time.sleep(0.5)
    close_sheets(a)
    assert undo_btn(a).count() == 0, 'tras tirar un dado no debe poder deshacerse'

    step('Combate visual: atacar, deshacer el ataque, atacar otra vez y bloquear tocando las cartas')
    fetch(b, [('Grizzly Bears', 'Al campo')])
    settle(a, both)
    fetch(a, [('Goblin Guide', 'Al campo')])  # tiene prisa: puede atacar ya
    settle(a, both)
    goto_phase(a, 'Declarar atacantes')
    settle(a, both)
    gg = a.locator('.board .cd:has(img[alt="Goblin Guide"])').first
    assert 'can-att' in gg.get_attribute('class'), gg.get_attribute('class')
    gg.click()
    until(lambda: any(c['att'] for c in cards(a, 'Goblin Guide', z='battlefield')), 5, 'Goblin Guide ataca')
    until(lambda: a.locator('#fxArrows path.arr.att').count() == 1, 4, 'flecha de ataque')
    shot(a, 'sim-01-ataque')
    do_undo(a)
    until(lambda: not any(c['att'] for c in cards(a, 'Goblin Guide', z='battlefield')), 5, 'el ataque se deshace')
    until(lambda: a.locator('#fxArrows path.arr').count() == 0, 4, 'la flecha desaparece')
    a.locator('.board .cd:has(img[alt="Goblin Guide"])').first.click()
    until(lambda: any(c['att'] for c in cards(a, 'Goblin Guide', z='battlefield')), 5, 'Goblin Guide ataca otra vez')
    btn(a, 'Ir a bloqueos ›')
    b.wait_for_selector('.incoming .cd.att', timeout=8000)
    bear = b.locator('.board .brow:not(.incoming .brow) .cd.can-blk:has(img[alt="Grizzly Bears"])')
    bear.first.click()
    until(lambda: b.locator('#fxArrows path.arr.plan').count() == 1, 4, 'flecha de bloqueo a trazos')
    shot(b, 'sim-02-bloqueo')
    b.get_by_role('button', name='Confirmar bloqueos (1)').click()
    until(lambda: G(a)['turn']['phase'] >= 7, 8, 'daño de combate')
    settle(a, both)
    st = G(a)
    gone = [c for c in st['cards'] if c['name'] in ('Goblin Guide', 'Grizzly Bears') and c['z'] == 'graveyard']
    assert len(gone) == 2, [(c['name'], c['z']) for c in st['cards'] if c['name'] in ('Goblin Guide', 'Grizzly Bears')]
    assert player(a, 'Luis')['life'] == 17
    check_views(a, both)

    step('Turno de Luis: deshace jugar una tierra y la juega otra vez')
    end_turn(a, a)
    make_active(a, 'Luis', both)
    fetch(b, [('Forest', 'A la mano')])
    close_sheets(b)
    bf0 = player(a, 'Luis')['bf']
    hand_card(b, 'Forest')
    sheet_btn(b, 'Jugar tierra')
    until(lambda: player(a, 'Luis')['bf'] == bf0 + 1, 5, 'el bosque en el campo')
    do_undo(b)
    until(lambda: player(a, 'Luis')['bf'] == bf0, 5, 'el bosque vuelve a la mano')
    hand_card(b, 'Forest')
    sheet_btn(b, 'Jugar tierra')
    until(lambda: player(a, 'Luis')['bf'] == bf0 + 1, 5, 'el bosque otra vez en el campo')
    check_views(a, both)
    shot(b, 'sim-03-final')

    leave(a, [b])

    # ------------------------------------------------------------------ Partida de aprendiz
    step('Partida de aprendiz: Ana con el modo aprendiz, Luis sin él')
    code = create_room(a, 'Rojo-azul (60)')
    join(b, code, 'Verde-blanco-negro (60)')
    start(a, both)
    # La prueba vuelve a poner sus ajustes al cargar cada página: se activa otra vez el combate visual
    for q in both:
        q.evaluate("() => { const k = 'mtgprox.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.fx = true; localStorage.setItem(k, JSON.stringify(s)); }")
    def guide(p):
        return p.inner_text('.guide') if p.locator('.guide').count() else ''
    a.locator('.g-top [data-a=learnToggle]').click()
    a.wait_for_selector('.guide', timeout=4000)
    assert not b.locator('.guide').count(), 'el modo aprendiz es de cada jugador'
    make_active(a, 'Ana', both)
    fetch(a, [('Mountain', 'A la mano')])
    settle(a, both)
    until(lambda: 'Juega una tierra' in guide(a), 5, 'consejo de jugar tierra')
    assert a.locator('.hand .hcard.can').count() >= 1, 'deben brillar las tierras'
    bf0 = player(a, 'Ana')['bf']
    hand_card(a, 'Mountain')
    sheet_btn(a, 'Jugar tierra')
    until(lambda: player(a, 'Ana')['bf'] == bf0 + 1, 5, 'tierra jugada')
    until(lambda: 'Juega una tierra' not in guide(a), 5, 'el consejo cambia tras jugar la tierra')

    step('Aprendiz y deshacer: al deshacer la tierra vuelve el consejo y el brillo')
    do_undo(a)
    until(lambda: 'Juega una tierra' in guide(a), 5, 'vuelve el consejo de jugar tierra')
    assert a.locator('.hand .hcard.can').count() >= 1
    hand_card(a, 'Mountain')
    sheet_btn(a, 'Jugar tierra')
    until(lambda: player(a, 'Ana')['bf'] == bf0 + 1, 5, 'tierra jugada otra vez')

    step('Aprendiz y combate visual: la guía dice que se toca la criatura (sin botón «Atacar»)')
    fetch(b, [('Grizzly Bears', 'Al campo')])  # para que Luis tenga con qué bloquear
    settle(a, both)
    fetch(a, [('Goblin Guide', 'Al campo')])
    settle(a, both)
    until(lambda: 'Goblin Guide' in guide(a), 5, 'la guía nombra a la criatura que puede atacar')
    goto_phase(a, 'Declarar atacantes')
    settle(a, both)
    try:
        until(lambda: 'brillan en naranja' in guide(a), 5, 'consejo de atacar tocando')
    except AssertionError:
        print('GUIA:', guide(a), '| FASE:', a.inner_text('.phase'), '| fx:', a.evaluate("JSON.parse(localStorage.getItem('mtgprox.settings')).fx"))
        shot(a, 'FAIL-guia-ataque')
        raise
    assert '«Atacar»' not in guide(a), guide(a)
    # Todo cabe a 360 px con la guía, el deshacer y el botón del aprendiz
    assert a.evaluate('document.documentElement.scrollWidth') <= 360
    assert a.locator('.g-top .phase').bounding_box()['width'] >= 60, a.locator('.g-top .phase').bounding_box()
    trig0 = sum('Goblin Guide' in t and 'hazlo a mano' in t for t in toasts(a))
    a.locator('.board .cd:has(img[alt="Goblin Guide"])').first.click()
    until(lambda: 'Atacan una criatura' in guide(a), 5, 'la guía cuenta el atacante')
    time.sleep(1)
    # El disparo de Goblin Guide se avisa una sola vez (antes salía también como aviso del registro)
    trig1 = sum('Goblin Guide' in t and 'hazlo a mano' in t for t in toasts(a))
    assert trig1 - trig0 == 1, (trig0, trig1, toasts(a)[-4:])
    shot(a, 'sim-04-aprendiz-ataque')
    btn(a, 'Ir a bloqueos ›')

    step('A Luis le atacan: activa el aprendiz y la guía le explica cómo bloquear')
    b.wait_for_selector('.incoming .cd.att', timeout=8000)
    close_sheets(b)
    b.locator('.g-top [data-a=learnToggle]').click()
    try:
        until(lambda: '¡Te atacan!' in guide(b), 5, 'guía de bloqueo')
    except AssertionError:
        print('GUIA-B:', repr(guide(b)), '| bar:', b.inner_text('.g-bar'), '| learn:', b.evaluate("JSON.parse(localStorage.getItem('mtgprox.settings')).learn"))
        shot(b, 'FAIL-guia-bloqueo')
        raise
    assert 'luego al atacante' in guide(b), guide(b)
    shot(b, 'sim-05-aprendiz-bloqueo')
    b.locator('.g-bar [data-a=fxBlkGo]').click()
    until(lambda: G(a)['turn']['phase'] >= 7, 8, 'daño de combate')
    settle(a, both)
    assert player(a, 'Luis')['life'] == 18

    step('Turno de Luis: la guía de Ana habla del turno rival y nunca de su mano')
    end_turn(a, a)
    make_active(a, 'Luis', both)
    until(lambda: 'Turno de Luis' in guide(a), 6, 'guía del turno rival')
    lid = pid_of(a, 'Luis')
    secret = {c['name'] for c in G(a)['cards'] if c['owner'] == lid and c['z'] in ('hand', 'library')} - {c['name'] for c in G(a)['cards'] if c['z'] not in ('hand', 'library')}
    leak = [n for n in secret if n in guide(a)]
    assert not leak, f'la guía de Ana menciona cartas ocultas de Luis: {leak}'
    # Explicación de una carta en la mesa: Goblin Guide tiene prisa
    close_sheets(a)
    a.locator('.board .cd:has(img[alt="Goblin Guide"])').first.click()
    a.wait_for_selector('#sheet .learn-box', timeout=4000)
    assert 'Prisa' in a.inner_text('#sheet .learn-box'), a.inner_text('#sheet .learn-box')
    close_sheets(a)
    check_views(a, both)

    leave(a, [b])
    browser.close()

print('Sin errores de consola' if not errors else '\n'.join(errors))
assert not errors
print('OK')
