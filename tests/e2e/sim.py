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


# Tercera partida (Commander): Ana con Krenko y rayos; Luis con tierras de dolor, City of Brass y criaturas verdes
DECK_CMD_BOLT = """Commander
1 Krenko, Mob Boss

Deck
1 Sol Ring
1 Command Tower
4 Lightning Bolt
1 Duplicant
1 Oblivion Ring
91 Mountain
"""
DECK_PAIN = """Deck
2 City of Brass
2 Karplusan Forest
4 Leatherback Baloth
4 Grizzly Bears
2 Smuggler's Copter
24 Forest
22 Mountain
"""



from ui import VISIBLE_JS, hand_click  # noqa: E402


def hand_point(p, alt, timeout=4):
    """Un punto de una carta de la mano que se ve (la mano va en abanico solapado y las cartas van giradas), cuando
    ya está quieta y es ella la que queda bajo el puntero."""
    loc = p.locator(f'.hand .hcard:has(img[alt="{alt}"])').first
    loc.scroll_into_view_if_needed()
    end = time.time() + timeout
    last = None
    while time.time() < end:
        pt = loc.evaluate(VISIBLE_JS)
        x, y = pt['x'], pt['y']
        hit = p.evaluate("([x, y, alt]) => { const el = document.elementFromPoint(x, y)?.closest('.hand .hcard'); return !!el && el.querySelector('img')?.alt === alt && !document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.closest?.('.hand, .fly')); }", [x, y, alt])
        if hit and last and abs(last[0] - x) < 1 and abs(last[1] - y) < 1:
            return x, y
        last = (x, y)
        time.sleep(0.15)
    raise AssertionError(f'la carta {alt} no queda quieta bajo el puntero')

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
    # En el móvil, el primer toque en la carta de la mano solo la selecciona (se eleva: se puede pagar); la lupa la
    # enseña en grande, sola; el botón de debajo la traduce
    close_sheets(a)
    a.touchscreen.tap(*hand_point(a, 'Lightning Bolt'))
    a.wait_for_selector('.hand .hslot.sel .hcard.lift', timeout=3000)
    assert not sheet_open(a), 'un toque no abre las acciones'
    a.locator('.hand .hslot.sel .hzoom').tap()
    a.wait_for_selector('.zoomv .zv-card', timeout=3000)
    assert not sheet_open(a), 'la lupa no abre las acciones'
    # Se puede pagar: se ilumina la montaña que se giraría y se dice debajo de la carta
    assert a.locator('#app .board .cd.pay-hi').count() == 1, a.locator('#app .board .cd.pay-hi').count()
    assert 'Se pagaría con Mountain' in a.inner_text('.zoomv .zv-pay'), a.inner_text('.zoomv')
    shot(a, 'sim-00-zoom')
    a.locator('.zoomv [data-z=tr]').click()
    until(lambda: 'Rayo' in a.inner_text('.zoomv'), 6, 'texto oficial del Rayo')
    assert 'texto oficial' in a.inner_text('.zoomv .zv-tr') and '3 puntos de daño' in a.inner_text('.zoomv .zv-tr'), a.inner_text('.zoomv .zv-tr')
    shot(a, 'sim-00-zoom-rayo')
    # Tocar la carta no la cierra; tocar fuera, sí
    a.locator('.zoomv .zv-card').click()
    assert a.locator('.zoomv').count() == 1
    a.mouse.click(10, 10)
    until(lambda: a.locator('.zoomv').count() == 0, 3, 'el zoom se cierra al tocar fuera')
    assert a.locator('.pay-hi').count() == 0, 'al cerrar se apaga'
    # Con el ratón (ordenador): el clic enseña la carta en grande y se ilumina lo que la pagaría; otro clic la oculta; el
    # clic derecho abre sus acciones
    a.set_viewport_size({'width': 1280, 'height': 800})
    a.wait_for_selector('.game.split .half.mine', timeout=5000)
    # Al pasar el ratón por la carta ya se ilumina lo que la pagaría; al salir, se apaga
    a.mouse.move(*hand_point(a, 'Lightning Bolt'))
    until(lambda: a.locator('#app .board .cd.pay-hi').count() == 1, 3, 'pasar el ratón ilumina la montaña')
    shot(a, 'sim-00-pc-hover')
    mb = a.locator('#app .half.mine .board').first.bounding_box()
    a.mouse.move(mb['x'] + mb['width'] - 20, mb['y'] + mb['height'] - 20)
    until(lambda: a.locator('.pay-hi').count() == 0, 3, 'al quitar el ratón se apaga')
    hand_click(a, 'Lightning Bolt')
    a.wait_for_selector('.zoomv.pcv.info .zv-card', timeout=3000)
    a.wait_for_selector('#sheet.open.pin [data-a=gCast]', timeout=3000)  # el clic abre su información y sus acciones
    assert a.locator('#app .board .cd.pay-hi').count() == 1
    shot(a, 'sim-00-pc-paga')
    hand_click(a, 'Lightning Bolt')
    a.wait_for_selector('.zoomv', state='detached', timeout=3000)
    hand_click(a, 'Lightning Bolt', button='right')
    a.wait_for_selector('#sheet.open .card-detail', timeout=3000)
    assert a.locator('#app .board .cd.pay-hi').count() == 1
    close_sheets(a)
    a.mouse.move(5, 400)
    until(lambda: a.locator('.pay-hi').count() == 0, 3, 'al cerrar el menú se apaga')
    # Arrastrar con el ratón desde la mano hasta tu campo (abajo, con el del rival encima) lanza la carta
    x0, y0 = hand_point(a, 'Lightning Bolt')
    mb = a.locator('#app .half.mine .board').first.bounding_box()
    a.mouse.move(x0, y0)
    a.mouse.down()
    a.mouse.move(x0 + 20, y0 - 20, steps=4)
    a.mouse.move(mb['x'] + mb['width'] / 2, mb['y'] + mb['height'] / 2, steps=10)
    if not (a.locator('.drag-ghost.ok').count() == 1 and a.locator('#app .drop-hot').count() == 1):
        print('DIAG3', a.evaluate("() => { const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; }; return { body: document.body.className, ghost: document.querySelector('.drag-ghost')?.className, half: r('#app .game .half.mine'), board: r('#app .half.mine .board'), hand: r('#app .hand'), hot: [...document.querySelectorAll('.drop-hot')].map((e) => e.className), sheet: !!document.querySelector('#sheet.open'), zoom: !!document.querySelector('.zoomv') }; }"), (x0, y0), mb)
        shot(a, 'diag-arrastre')
    assert a.locator('.drag-ghost.ok').count() == 1 and a.locator('#app .drop-hot').count() == 1, 'tu campo se marca al pasar la carta'
    assert a.locator('#app .board .cd.pay-hi').count() == 1, 'al arrastrar también se ilumina lo que pagaría'
    shot(a, 'sim-00-pc-arrastrar')
    a.mouse.up()
    a.wait_for_selector('#sheet.open .fxl', timeout=5000)  # «Lanzar»: pide el objetivo
    assert a.locator('.drag-ghost').count() == 0
    close_sheets(a)
    a.set_viewport_size({'width': 360, 'height': 780})
    a.wait_for_selector('.game:not(.wide):not(.split)', timeout=5000)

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
    btn(a, 'Ir a bloqueos')
    b.wait_for_selector('.incoming .cd.att', timeout=8000)
    bear = b.locator('.board.me .brow:not(.incoming .brow) .cd.can-blk:has(img[alt="Grizzly Bears"])')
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
    assert a.locator('.pbar .phase').bounding_box()['width'] >= 60, a.locator('.pbar .phase').bounding_box()  # la fase va en la barra entre los rivales y tu mesa
    trig0 = sum('Goblin Guide' in t and 'hazlo a mano' in t for t in toasts(a))
    a.locator('.board .cd:has(img[alt="Goblin Guide"])').first.click()
    until(lambda: 'Atacan una criatura' in guide(a), 5, 'la guía cuenta el atacante')
    time.sleep(1)
    # El disparo de Goblin Guide se avisa una sola vez (antes salía también como aviso del registro)
    trig1 = sum('Goblin Guide' in t and 'hazlo a mano' in t for t in toasts(a))
    assert trig1 - trig0 == 1, (trig0, trig1, toasts(a)[-4:])
    shot(a, 'sim-04-aprendiz-ataque')
    btn(a, 'Ir a bloqueos')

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
    a.locator('.board .cd:has(img[alt="Goblin Guide"])').first.click(button='right')
    a.wait_for_selector('#sheet .learn-box', timeout=4000)
    assert 'Prisa' in a.inner_text('#sheet .learn-box'), a.inner_text('#sheet .learn-box')
    close_sheets(a)
    check_views(a, both)

    leave(a, [b])

    # ------------------------------------------------------------------ Arreglos de la última revisión
    step('Commander: Ana (Krenko) contra Luis (invitado, tierras de dolor y City of Brass)')
    import_deck(a, DECK_CMD_BOLT, 'Krenko y rayos')
    import_deck(b, DECK_PAIN, 'Dolor')
    code = create_room(a, 'Krenko y rayos (100)', fmt='commander')
    join(b, code, 'Dolor (60)')
    # Sin «start»: quien empieza no decide el mulligan (se prueba abajo que cambiar de fase cuenta como quedársela)
    a.wait_for_selector('.seats li:nth-child(2)', timeout=30000)
    a.wait_for_function("!document.querySelector('[data-a=startGame]')?.disabled", timeout=30000)
    btn(a, 'Empezar partida')
    for q in both:
        q.wait_for_selector('.game', timeout=20000)
    time.sleep(0.5)
    starter = active_name(a)
    # Apunta las animaciones que van saliendo (vuelos, muertes, vidas que flotan)
    for q in both:
        q.evaluate("""() => { window.__anim = { fly: 0, dying: 0, fade: 0, portal: 0, striker: 0, floats: [] }; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { if (!n.classList) continue; const k = n.classList; if (k.contains('fly')) window.__anim.fly++; for (const x of ['dying', 'fade', 'portal', 'striker']) if (k.contains(x)) window.__anim[x]++; if (k.contains('life-float')) window.__anim.floats.push(n.textContent); } }).observe(document.body, { childList: true }); }""")
    for q in both:
        if q.name != starter and q.locator('.mull [data-a=keep]').count():
            q.locator('.mull [data-a=keep]').click()
    time.sleep(0.4)
    for q in both:
        q.evaluate("() => { const k = 'mtgprox.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.fx = true; s.anim = true; localStorage.setItem(k, JSON.stringify(s)); }")
    a.evaluate("() => window.__mesa.render()")
    b.evaluate("() => window.__mesa.render()")

    step('Quien empieza cambia de fase sin decidir el mulligan: se queda la mano; y no roba en su primer turno (se le avisa)')
    first = active_name(a)
    fp = pages[first]
    close_sheets(fp)
    assert fp.locator('.mull [data-a=keep]').count() == 1, 'sigue pendiente el mulligan'
    hand0 = player(a, first)['hand']
    assert hand0 == 7
    goto_phase(fp, 'Principal 1')
    until(lambda: a.evaluate(f"window.__mesa.S.room.game.players.find((p) => p.name === '{first}').kept"), 5, 'se queda la mano al cambiar de fase')
    until(lambda: fp.locator('.mull').count() == 0, 5, 'desaparece la pregunta del mulligan')
    assert 'cambia de fase sin decidir el mulligan' in logs(a)
    until(lambda: phase_name(fp) == 'Principal 1', 5, 'fase principal')
    assert player(a, first)['hand'] == hand0
    until(lambda: any('quien empieza no roba' in t for t in toasts(fp)), 4, f'aviso de «no robas» a {first}')
    # El otro sí roba al pasar por su paso de robar (sea anfitrión o invitado)
    other = 'Luis' if first == 'Ana' else 'Ana'
    end_turn(a, fp)
    op = pages[other]
    hand1 = player(a, other)['hand']
    close_sheets(op)
    op.locator('.g-bar [data-a=nextPhase]').click()  # «Ir a robar»
    until(lambda: player(a, other)['hand'] == hand1 + 1, 5, f'{other} roba con «Ir a robar»')
    until(lambda: op.locator('.hand .hcard').count() == hand1 + 1, 5, f'{other} ve su carta nueva')

    step('El comandante brilla cuando te llega el maná para lanzarlo')
    make_active(a, 'Ana', both)
    fetch(a, [('Mountain', 'Al campo')] * 3)
    time.sleep(0.4)
    assert a.locator('.zone.cmd-ready').count() == 0, 'con 3 montañas no llega para Krenko ({2}{R}{R})'
    fetch(a, [('Mountain', 'Al campo')])
    until(lambda: a.locator('.zone.cmd-ready').count() == 1, 5, 'la zona de mando de Ana brilla')
    zb = a.locator('.zone.cmd-ready').bounding_box()
    assert zb['x'] >= 0 and zb['x'] + zb['width'] <= 360, f'la zona de mando que brilla se ve entera a 360 px: {zb}'
    assert b.locator('.zone.cmd-ready').count() == 0, 'Luis no ve brillar el mando de Ana'

    step('Command Tower solo da colores de tu comandante: con Krenko (rojo) añade {R} sin preguntar')
    fetch(a, [('Command Tower', 'Al campo')])
    close_sheets(a)
    a.locator('.board .cd:has(img[alt="Command Tower"])').first.click(button='right')
    sheet_btn(a, 'Girar y añadir su maná')
    until(lambda: a.evaluate("window.__mesa.S.room.game.players.find((p) => p.name === 'Ana').pool.R") == 1, 5, 'Command Tower añade {R}')
    assert not sheet_open(a), 'no pregunta el color: Krenko solo es rojo'
    shot(a, 'sim-06-mando-brilla')
    # Tocar la tierra girada pregunta si recuperar el maná: se endereza y el {R} sale de la reserva
    a.locator('.board .cd:has(img[alt="Command Tower"])').first.tap()
    assert '¿Recuperar el maná?' in dialog_text(a) and '{R}' in a.inner_text('#dialog'), a.inner_text('#dialog')
    shot(a, 'sim-06b-recuperar-mana')
    dialog(a, True)
    until(lambda: a.evaluate("window.__mesa.S.room.game.players.find((p) => p.name === 'Ana').pool.R") == 0, 5, 'el {R} sale de la reserva')
    assert not cards(a, 'Command Tower', z='battlefield')[0]['tapped']
    assert 'quita {R} de su reserva' in logs(a)

    step('Luis (invitado): la tierra de dolor cuenta para pagar y resta la vida; las tierras iguales se juntan')
    end_turn(a, a)
    make_active(a, 'Luis', both)
    fetch(b, [('Forest', 'Al campo'), ('Karplusan Forest', 'Al campo'), ('Forest', 'Al campo'), ('Leatherback Baloth', 'A la mano')])
    until(lambda: 'cant' not in (b.locator('.hcard:has(img[alt="Leatherback Baloth"])').first.get_attribute('class') or ''), 5, 'Baloth ({G}{G}{G}) se puede pagar con 2 bosques y la tierra de dolor')
    # Los dos bosques forman una sola pila aunque se jugaran con la tierra de dolor en medio
    assert b.locator('.board.me .brow.lands .cd:has(img[alt="Forest"])').count() == 1
    assert '×2' in b.inner_text('.board.me .brow.lands .cd:has(img[alt="Forest"])')
    life0 = player(a, 'Luis')['life']
    close_sheets(b)
    hand_card(b, 'Leatherback Baloth')
    sheet_btn(b, 'Lanzar')
    time.sleep(0.4)
    if sheet_open(b):
        assert 'te hace 1 de daño' in b.inner_text('#sheet'), b.inner_text('#sheet')
        sheet_btn(b, 'Lanzar')
    settle(a, both)
    until(lambda: cards(a, 'Leatherback Baloth', z='battlefield'), 5, 'Baloth en el campo')
    assert player(a, 'Luis')['life'] == life0 - 1, (player(a, 'Luis')['life'], life0)
    # Al lanzarla vuela: en el móvil de Luis desde su mano; en el de Ana, desde el recuadro de Luis
    for q in both:
        until(lambda: q.evaluate('window.__anim.fly') >= 1, 4, f'{q.name} ve volar la carta lanzada')
    # La vida de Luis baja (tierra de dolor) en rojo con «−1» flotando
    until(lambda: '−1' in b.evaluate('window.__anim.floats'), 4, 'Luis ve su vida bajar')

    step('El mareo de invocación se ve en el centro de la carta')
    sick = b.locator('.board.me .cd:has(img[alt="Leatherback Baloth"]) .st-sick')
    cb = b.locator('.board.me .cd:has(img[alt="Leatherback Baloth"])').bounding_box()
    sb = sick.bounding_box()
    assert abs((sb['x'] + sb['width'] / 2) - (cb['x'] + cb['width'] / 2)) < 3 and cb['y'] + cb['height'] * 0.2 < sb['y'] + sb['height'] / 2 < cb['y'] + cb['height'] * 0.6, (sb, cb)

    step('City of Brass hace 1 de daño al girarla para sacar maná')
    fetch(b, [('City of Brass', 'Al campo')])
    life0 = player(a, 'Luis')['life']
    close_sheets(b)
    b.locator('.board.me .cd:has(img[alt="City of Brass"])').first.click(button='right')
    sheet_btn(b, 'Girar y añadir su maná')
    time.sleep(0.4)
    if sheet_open(b):  # elige el color
        b.locator('#sheet .btn').first.click()
    settle(a, both)
    until(lambda: player(a, 'Luis')['life'] == life0 - 1, 6, 'City of Brass hace daño a Luis')
    assert 'City of Brass' in logs(a)

    step('Tierra de dolor desde su menú: elige entre {C} y su color (que avisa del daño)')
    fetch(b, [('Karplusan Forest', 'Al campo')])
    life0 = player(a, 'Luis')['life']
    close_sheets(b)
    b.locator('.board.me .slot:not(.tapped) .cd:has(img[alt="Karplusan Forest"])').first.click(button='right')
    sheet_btn(b, 'Girar y añadir su maná')
    b.wait_for_selector('#sheet .manapick')
    opts = b.locator('#sheet .manapick .btn')
    assert opts.count() == 3, b.inner_text('#sheet')
    assert '1 de daño' in opts.nth(2).inner_text() and 'daño' not in opts.nth(0).inner_text()
    shot(b, 'sim-08a-tierra-dolor')
    opts.nth(2).click()  # {G}
    until(lambda: a.evaluate("window.__mesa.S.room.game.players.find((p) => p.name === 'Luis').pool.G") == 1, 5, 'añade {G}')
    until(lambda: player(a, 'Luis')['life'] == life0 - 1, 5, 'la tierra de dolor hace 1 de daño')

    step('Vehículos: Luis tripula Smuggler\'s Copter con un oso y el vehículo se coloca junto a él')
    fetch(b, [("Smuggler's Copter", 'Al campo'), ('Grizzly Bears', 'Al campo')])
    cop = '.board.me .cd:has(img[alt="Smuggler\'s Copter"])'
    # Antes de tripularlo es un artefacto: va con los demás permanentes, después de las criaturas (en vertical, con
    # los dos lados, delante y tras el hueco que separa las criaturas del resto)
    pos = b.evaluate("""() => { const row = document.querySelector('.board.me .brow.front') || document.querySelector('.board.me .brow.oth');
      const kids = [...row.children]; const cop = kids.findIndex((k) => [...k.querySelectorAll('img')].some((x) => x.alt.startsWith('Smuggler')));
      const gap = kids.findIndex((k) => k.classList.contains('rgap')); return { cop, gap, oth: row.classList.contains('oth') }; }""")
    assert pos['cop'] >= 0 and (pos['oth'] or pos['gap'] < pos['cop']), pos
    close_sheets(b)
    b.locator(cop).first.click(button='right')
    sheet_btn(b, 'Tripular (fuerza 1)')
    b.wait_for_selector('#sheet .tgc.on')
    # Propone el oso (recién llegado y con la fuerza justa) en vez de Baloth
    assert 'Grizzly Bears' in b.inner_text('#sheet .tgc.on'), b.inner_text('#sheet .tgs')
    assert 'Fuerza elegida: 2 de 1' in b.inner_text('#sheet')
    shot(b, 'sim-08-tripular')
    sheet_btn(b, 'Tripular')
    settle(a, both)
    copter_iid = cards(a, "Smuggler's Copter", z='battlefield')[0]['iid']
    until(lambda: a.evaluate(f"!!window.__mesa.S.room.game.cards['{copter_iid}'].crew"), 6, 'el vehículo queda tripulado')
    assert cards(a, 'Grizzly Bears', z='battlefield')[0]['tapped'], 'el oso se gira al tripular'
    until(lambda: b.locator(cop + ' .flag.crew').count() == 1, 5, 'Luis ve «Tripulado»')
    row = b.locator('.board.me .brow').first.locator('.cd img').evaluate_all('(xs) => xs.map((x) => x.alt)')
    assert "Smuggler's Copter" in row and row.index("Smuggler's Copter") == row.index('Grizzly Bears') + 1, row
    shot(b, 'sim-09-tripulado')
    check_views(a, both)

    step('Fuerza y resistencia al día tras recibir daño (Rayo a Baloth 4/5: queda 4/2)')
    end_turn(a, b)
    make_active(a, 'Ana', both)
    fetch(a, [('Lightning Bolt', 'A la mano')])
    cast_at(a, 'Lightning Bolt', 'Leatherback Baloth')
    settle(a, both)
    until(lambda: b.locator('.board.me .cd:has(img[alt="Leatherback Baloth"]) .pt.hurt').count() == 1, 5, 'Luis ve el daño en Baloth')
    # La resistencia baja poco a poco (animación) hasta 4/2
    until(lambda: b.inner_text('.board.me .cd:has(img[alt="Leatherback Baloth"]) .pt.hurt').strip() == '4/2', 3, 'Baloth queda 4/2')
    # Ana (que en vertical ve su campo) recibe el mismo daño y lo ve al mirar el campo de Luis
    baloth = cards(a, 'Leatherback Baloth', z='battlefield')[0]['iid']
    until(lambda: a.evaluate(f"window.__mesa.S.room.view.cards['{baloth}'].dmg") == 3, 5, 'Ana recibe el daño de Baloth')
    shot(b, 'sim-07-dano-visible')
    # Al final del turno se cura: vuelve a 4/5 sin marca
    end_turn(a, a)
    until(lambda: b.locator('.board.me .cd:has(img[alt="Leatherback Baloth"]) .pt.hurt').count() == 0, 5, 'el daño se cura al final del turno')
    until(lambda: not a.evaluate(f"!!window.__mesa.S.room.game.cards['{copter_iid}'].crew"), 5, 'el vehículo deja de estar tripulado al final del turno')

    step('Duplicant exilia una criatura de Luis enlazada a él y copia su fuerza y resistencia')
    end_turn(a, b)
    make_active(a, 'Ana', both)
    fetch(a, [('Duplicant', 'Al campo')])
    # Luis ve el disparo arriba con el texto de Duplicant, sin botones de acción; Ana, su aviso corto
    until(lambda: b.locator('#trigFeed .tn').count() >= 1, 6, 'Luis ve el disparo de Duplicant')
    tn = b.inner_text('#trigFeed')
    assert 'Duplicant' in tn and 'When Duplicant enters, you may exile target nontoken creature' in tn and 'Ana' in tn, tn
    assert b.locator('#trigFeed button, #trigFeed .btn').count() == 0
    assert a.locator('#trigFeed').count() == 0
    shot(b, 'sim-10a-disparo-rival')
    settle(a, both)
    dup = cards(a, 'Duplicant', z='battlefield')[0]['iid']
    gone = lambda: [c for c in G(a)['cards'] if c['z'] == 'exile' and a.evaluate(f"window.__mesa.S.room.game.cards['{c['iid']}'].exBy") == dup]
    until(lambda: gone(), 6, 'Duplicant exilia algo')
    victim = gone()[0]
    until(lambda: b.evaluate('window.__anim.portal') >= 1, 4, 'Luis ve el portal del exilio')
    vdef = a.evaluate(f"(() => {{ const r = window.__mesa.S.room; const c = r.game.cards['{victim['iid']}']; const d = r.getDef(c.def); return [d.power, d.toughness]; }})()")
    close_sheets(a)
    a.locator('.board .cd:has(img[alt="Duplicant"])').first.click(button='right')
    a.wait_for_selector('#sheet .card-detail')
    det = a.inner_text('#sheet .card-detail')
    assert f"{vdef[0]}/{vdef[1]}" in det and 'Ha exiliado' in det and victim['name'] in det, det
    assert a.locator('.board .cd:has(img[alt="Duplicant"]) .flag.exw').count() == 1
    shot(a, 'sim-10-duplicant')
    close_sheets(a)

    step('Exiliar a mano con Oblivion Ring y devolverlo al campo de Luis cuando el anillo se va')
    fetch(a, [('Oblivion Ring', 'Al campo')])
    settle(a, both)
    close_sheets(a)
    a.locator('.board .cd:has(img[alt="Oblivion Ring"])').first.click(button='right')
    sheet_btn(a, 'Exiliar una carta con Oblivion Ring')
    a.wait_for_selector('#sheet h4.grp')
    assert 'Campo de Luis' in a.inner_text('#sheet')
    a.locator('#sheet .tgc', has_text="Smuggler's Copter").first.click()
    until(lambda: cards(a, "Smuggler's Copter", z='exile'), 5, 'el vehículo de Luis exiliado')
    cop_ex = cards(a, "Smuggler's Copter", z='exile')[0]['iid']
    ring = cards(a, 'Oblivion Ring', z='battlefield')[0]['iid']
    assert a.evaluate(f"window.__mesa.S.room.game.cards['{cop_ex}'].exBy") == ring
    assert 'exilia Smuggler\'s Copter con Oblivion Ring' in logs(a)
    # El anillo se va al cementerio: se avisa y Ana lo devuelve desde el exilio de Luis
    close_sheets(a)
    a.locator('.board .cd:has(img[alt="Oblivion Ring"])').first.click(button='right')
    sheet_btn(a, 'Al cementerio')
    until(lambda: cards(a, 'Oblivion Ring', z='graveyard'), 5, 'el anillo al cementerio')
    until(lambda: a.evaluate('window.__anim.fade') >= 1, 4, 'el anillo se desvanece (sin contar puntos) al ir al cementerio')
    assert a.evaluate('window.__anim.dying') == 0, 'un encantamiento no hace la cuenta atrás de criatura'
    assert 'tenía exiliada Smuggler\'s Copter' in logs(a)
    close_sheets(a)
    a.evaluate(f"() => window.__mesa.A.cardMenu({{ i: '{cop_ex}' }})") if a.evaluate("!!window.__mesa.A") else a.evaluate(f"() => {{ const S = window.__mesa.S; S.sheets.push({{ type: 'gcard', iid: '{cop_ex}' }}); window.__mesa.render(); }}")
    sheet_btn(a, 'Devolver al campo de Luis')
    until(lambda: cards(a, "Smuggler's Copter", z='battlefield'), 5, 'el vehículo vuelve al campo')
    assert cards(a, "Smuggler's Copter", z='battlefield')[0]['ctrl'] == pid_of(a, 'Luis')
    check_views(a, both)

    step('Animaciones: girar, «Hacer daño» (cálculo, daño que baja y muerte con viaje al cementerio) y vidas en verde')
    close_sheets(a)
    a.locator('.board .brow.lands .slot:not(.tapped) .cd:has(img[alt="Mountain"])').first.click(button='right')
    sheet_btn(a, 'Girar y añadir su maná')
    a.wait_for_selector('.board .cd.anim-tap', timeout=2000)
    time.sleep(0.7)
    a.evaluate("() => window.__mesa.S.room.do({ type: 'tap', iid: Object.values(window.__mesa.S.room.view.cards).find((c) => c.z === 'battlefield' && c.tapped && c.ctrl === window.__mesa.S.room.view.me).iid })")
    a.wait_for_selector('.board .cd.anim-untap', timeout=2000)
    # Hacer daño a Duplicant: primero 1 (sobrevive y tiembla) y luego letal (muere y va al cementerio)
    dupc = '.board .cd:has(img[alt="Duplicant"])'
    close_sheets(a)
    a.locator(dupc).first.click(button='right')
    sheet_btn(a, 'Hacer daño')
    a.wait_for_selector('#sheet .hurt-calc')
    calc = a.inner_text('#sheet .hurt-calc')
    assert 'resistencia' in calc and '− 1 =' in calc and 'sobrevive' in calc, calc
    shot(a, 'sim-11a-hacer-dano')
    sheet_btn(a, 'Hacer 1 de daño')
    a.wait_for_selector(dupc + '.anim-hit', timeout=3000)
    until(lambda: a.locator(dupc + ' .pt.hurt').count() == 1, 4, 'Duplicant con el daño a la vista')
    time.sleep(1)
    close_sheets(a)
    a.locator(dupc).first.click(button='right')
    sheet_btn(a, 'Hacer daño')
    a.fill('#sheet .hurt-row input', '9')
    until(lambda: 'muere y va al cementerio' in a.inner_text('#sheet .hurt-calc'), 3, 'el cálculo dice que muere')
    assert '− 1 que ya tiene' in a.inner_text('#sheet .hurt-calc')
    sheet_btn(a, 'Hacer 9 de daño')
    until(lambda: a.evaluate('window.__anim.dying') >= 1, 3, 'animación de muerte')
    a.wait_for_timeout(500)
    shot(a, 'sim-11b-muerte')
    until(lambda: cards(a, 'Duplicant', z='graveyard'), 5, 'Duplicant al cementerio')
    assert 'Ana hace 9 de daño a Duplicant' in logs(a)
    # Luis gana 2 vidas: en el móvil de Ana suben en verde con «+2»
    close_sheets(b)
    b.locator(f'.life[data-id="{pid_of(a, "Luis")}"]').first.click()
    b.locator('#sheet [data-a=pAdj][data-k=life][data-d="1"]').click()
    b.locator('#sheet [data-a=pAdj][data-k=life][data-d="1"]').click()
    close_sheets(b)
    until(lambda: any(f in ('+1', '+2') for f in a.evaluate('window.__anim.floats')), 5, 'Ana ve subir la vida de Luis en verde')

    step('Temporizador de la prioridad: Luis no pasa, sale la cuenta atrás y pasa solo')
    for q in both:  # se activa (las pruebas lo quitan) y con tiempos cortos: 2,5 s de espera y 3 s de cuenta
        q.evaluate("() => { const k = 'mtgprox.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.prioTimer = true; localStorage.setItem(k, JSON.stringify(s)); window.__prioTimes = [2500, 3000]; }")
    fetch(a, [('Lightning Bolt', 'A la mano')])
    close_sheets(b)
    life0 = player(a, 'Luis')['life']
    cast_at(a, 'Lightning Bolt', 'Luis')
    until(lambda: G(a)['stack'] == 1 and G(a)['turn']['prio'] == pid_of(a, 'Luis'), 5, 'Luis tiene la prioridad')
    time.sleep(1.2)
    assert b.locator('#prioTimer').count() == 0, 'antes de la espera no hay cuenta atrás'
    until(lambda: b.locator('#prioTimer.mine').count() == 1, 5, 'Luis ve su cuenta atrás')
    assert 'Pasas la prioridad en' in b.inner_text('#prioTimer'), b.inner_text('#prioTimer')
    until(lambda: 'Luis pasa la prioridad en' in (a.inner_text('#prioTimer') if a.locator('#prioTimer').count() else ''), 4, 'Ana ve cuánto le queda a Luis')
    shot(b, 'sim-11-temporizador')
    until(lambda: player(a, 'Luis')['life'] == life0 - 3 and G(a)['stack'] == 0, 8, 'pasa solo y el rayo se resuelve')
    assert any('se acabó el tiempo' in t for t in toasts(b)), toasts(b)[-3:]
    until(lambda: b.locator('#prioTimer').count() == 0, 3, 'la cuenta atrás desaparece')
    for q in both:
        q.evaluate("() => { const k = 'mtgprox.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.prioTimer = false; localStorage.setItem(k, JSON.stringify(s)); delete window.__prioTimes; }")

    step('Combate animado: el oso de Luis va hasta Ana y le da dos golpes (uno por punto de fuerza)')
    end_turn(a, a)
    make_active(a, 'Luis', both)
    goto_phase(b, 'Declarar atacantes')
    settle(a, both)
    life_a = player(a, 'Ana')['life']
    s0 = [q.evaluate('window.__anim.striker') for q in both]
    f0 = len(a.evaluate('window.__anim.floats'))
    close_sheets(b)
    b.locator('.board.me .cd:has(img[alt="Grizzly Bears"])').first.click()
    until(lambda: any(c['att'] for c in cards(a, 'Grizzly Bears', z='battlefield')), 5, 'el oso ataca')
    btn(b, 'Ir a bloqueos')
    until(lambda: player(a, 'Ana')['life'] == life_a - 2, 8, 'Ana recibe 2')
    for q, k in zip(both, s0):
        until(lambda: q.evaluate('window.__anim.striker') > k, 4, f'{q.name} ve el golpe')
    until(lambda: a.evaluate('window.__anim.floats')[f0:].count('−1') >= 2, 5, 'dos golpes de 1 en el móvil de Ana')
    shot(a, 'sim-11c-combate')
    time.sleep(1.5)
    until(lambda: a.inner_text(f'.life[data-id="{pid_of(a, "Ana")}"]').strip() == str(life_a - 2), 4, 'las vidas de Ana quedan bien')
    # Repetir su daño (lo que la app no aplica sola, como duplicarlo): el oso vuelve a golpear a Ana
    s1 = a.evaluate('window.__anim.striker')
    close_sheets(b)
    b.locator('.board.me .cd.att:has(img[alt="Grizzly Bears"])').first.click(button='right')
    sheet_btn(b, 'Repetir su daño (volver a atacar)')
    assert '2 a Ana' in dialog_text(b), b.inner_text('#dialog')
    dialog(b, True)
    until(lambda: player(a, 'Ana')['life'] == life_a - 4, 6, 'Ana recibe otra vez 2')
    until(lambda: a.evaluate('window.__anim.striker') > s1, 4, 'se ve el golpe otra vez')
    assert 'Luis repite el daño de Grizzly Bears: 2 a Ana' in logs(a)
    # Duplicar su daño (antes de atacar): se marca ×2 en la carta
    close_sheets(b)
    b.locator('.board.me .cd.att:has(img[alt="Grizzly Bears"])').first.click(button='right')
    sheet_btn(b, 'Duplicar su daño')
    until(lambda: b.locator('.board.me .cd:has(img[alt="Grizzly Bears"]) .flag.dbl').count() == 1, 4, 'la marca ×2')
    shot(b, 'sim-11c2-duplicar')
    close_sheets(b)
    b.locator('.board.me .cd:has(.flag.dbl)').first.click(button='right')
    sheet_btn(b, 'Dejar de duplicar su daño')
    until(lambda: b.locator('.flag.dbl').count() == 0, 4, 'sin la marca')
    close_sheets(b)

    step('Gestos de la mano: doble toque y arrastrar al campo lanzan; «Sacrificar» quema la carta')
    goto_phase(b, 'Principal 2')
    settle(a, both)
    fetch(b, [('Grizzly Bears', 'A la mano'), ('Grizzly Bears', 'A la mano')])
    nbf = lambda: len(cards(a, 'Grizzly Bears', z='battlefield'))

    def finish_cast(n_want, what):
        # Si sale algo que confirmar (pago, «lanzar igualmente»), se acepta
        for _ in range(3):
            time.sleep(0.5)
            if nbf() >= n_want:
                break
            if sheet_open(b):
                assert b.locator('#sheet .card-detail').count() == 0, f'{what}: no debe abrir el menú de la carta'
                b.locator('#sheet .btn.primary, #sheet [data-a=nmGo]').first.click()
        settle(a, both)
        until(lambda: nbf() >= n_want, 6, what)

    n0 = nbf()
    close_sheets(b)
    hand_click(b, 'Grizzly Bears', click_count=2)
    finish_cast(n0 + 1, 'doble toque: el oso se lanza')
    # Arrastrar la otra hacia arriba hasta el campo
    close_sheets(b)
    b.locator('.hand .hcard:has(img[alt="Grizzly Bears"])').first.scroll_into_view_if_needed()
    x0, y0 = hand_point(b, 'Grizzly Bears')
    bb = b.locator('#app .board.me').first.bounding_box()
    b.mouse.move(x0, y0)
    b.mouse.down()
    b.mouse.move(x0, y0 - 30, steps=4)
    b.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2, steps=10)
    assert b.locator('.drag-ghost.ok').count() == 1 and b.locator('#app :is(.board, .half.mine).drop-hot').count() == 1, 'se ve la carta arrastrada sobre el campo (se resalta tu lado del tapete)'
    shot(b, 'sim-11d-arrastrar')
    b.mouse.up()
    finish_cast(n0 + 2, 'arrastrar: el oso se lanza')
    assert b.locator('.drag-ghost').count() == 0
    assert b.locator('body.pay-short').count() == 0 and b.locator('#payMsg').count() == 0
    # Arrastrar una carta que no se puede pagar: las tierras se oscurecen y se avisa; al soltarla fuera, nada
    fetch(b, [('Leatherback Baloth', 'A la mano')])
    close_sheets(b)
    bal = b.locator('.hand .hcard:has(img[alt="Leatherback Baloth"])').first
    bal.scroll_into_view_if_needed()
    if 'cant' in (bal.get_attribute('class') or ''):
        x0, y0 = hand_point(b, 'Leatherback Baloth')
        b.mouse.move(x0, y0)
        b.mouse.down()
        b.mouse.move(x0, y0 - 30, steps=4)
        b.mouse.move(x0, y0 - 120, steps=6)
        try:
            until(lambda: b.locator('body.pay-short').count() == 1 and b.locator('#payMsg').count() == 1, 3, 'aviso de maná insuficiente')
        except AssertionError:
            print('DIAG', b.evaluate("() => [document.body.className, !!document.querySelector('.drag-ghost'), document.querySelector('.hand .hcard:has(img[alt=\"Leatherback Baloth\"])')?.className, window.__mesa.S.handSel]"))
            raise
        assert 'Puede que no tengas maná suficiente' in b.inner_text('#payMsg'), 'texto del aviso de maná'
        assert b.locator('.board.me .cd.pay-hi').count() == 0
        shot(b, 'sim-11d2-sin-mana')
        b.mouse.move(x0, y0, steps=6)
        b.mouse.up()
        until(lambda: b.locator('body.pay-short').count() == 0 and b.locator('#payMsg').count() == 0, 3, 'el aviso se quita al soltar')
        assert cards(a, 'Leatherback Baloth', z='hand'), 'soltada en la mano: no se lanza'
    else:
        print('    (el Baloth se puede pagar: no se prueba el aviso)')
    # Arrastrar una que sí se puede pagar ilumina lo que la pagaría (lo comprueba la partida en el ordenador)
    # En el móvil un toque solo selecciona la carta (una tierra no se eleva: no se paga) y la lupa la enseña; el menú
    # sale con clic derecho (o pulsación larga)
    fetch(b, [('Forest', 'A la mano')])
    close_sheets(b)
    b.touchscreen.tap(*hand_point(b, 'Forest'))
    b.wait_for_selector('.hand .hslot.sel', timeout=3000)
    assert b.locator('.hand .hcard.lift').count() == 0, 'una tierra no se eleva'
    b.locator('.hand .hslot.sel .hzoom').tap()
    b.wait_for_selector('.zoomv .zv-card', timeout=3000)
    assert not sheet_open(b), 'un toque no abre las acciones'
    assert b.locator('.pay-hi').count() == 0 and b.locator('.zoomv .zv-pay').count() == 0, 'una tierra no se paga'
    b.mouse.click(10, 10)
    until(lambda: b.locator('.zoomv').count() == 0, 3, 'se cierra al tocar fuera')
    hand_click(b, 'Forest', button='right')
    b.wait_for_selector('#sheet .card-detail', timeout=3000)
    close_sheets(b)
    # En el campo igual: un toque en una carta en inglés la amplía y el botón la traduce
    b.locator('.board.me .cd:has(img[alt="Smuggler\'s Copter"])').first.tap()
    b.locator('.zoomv [data-z=tr]').click()
    until(lambda: '[ES]' in b.inner_text('.zoomv'), 6, 'traducción automática del vehículo')
    assert 'automática' in b.inner_text('.zoomv .zv-tr'), b.inner_text('.zoomv .zv-tr')
    shot(b, 'sim-11e-zoom-traduccion')
    b.mouse.click(10, 10)
    until(lambda: b.locator('.zoomv').count() == 0, 3, 'se cierra al tocar fuera')
    # Sacrificar uno de los osos: cuenta atrás y fundido en el móvil de Luis
    burn0 = b.evaluate('window.__anim.fade')
    oso = [c for c in cards(a, 'Grizzly Bears', z='battlefield') if not c['att']][-1]['iid']
    b.evaluate(f"() => {{ const S = window.__mesa.S; S.sheets.push({{ type: 'gcard', iid: '{oso}' }}); window.__mesa.render(); }}")
    sheet_btn(b, 'Sacrificar')
    dialog(b, True)
    until(lambda: a.evaluate(f"window.__mesa.S.room.game.cards['{oso}'].z") == 'graveyard', 5, 'el oso sacrificado al cementerio')
    until(lambda: b.evaluate('window.__anim.fade') > burn0, 4, 'Luis ve desvanecerse el oso')
    assert 'Luis sacrifica Grizzly Bears' in logs(a)

    step('Estadísticas: durante la partida desde el menú y, al rendirse Luis, se abren solas en los dos móviles')
    close_sheets(a)
    btn(a, 'Menú')
    sheet_btn(a, 'Estadísticas')
    a.wait_for_selector('#sheet .sc-ps')
    assert 'Partida en curso' in a.inner_text('#sheet .sc-head')
    close_sheets(a)
    st = a.evaluate("window.__mesa.S.room.game.stats")
    aid, lid = pid_of(a, 'Ana'), pid_of(a, 'Luis')
    assert st['p'][aid]['dmg'] >= 3 and st['p'][aid]['to'][lid] >= 3, st['p'][aid]
    assert st['p'][lid]['self'] >= 3, 'tierras de dolor y City of Brass: daño a sí mismo'
    assert st['p'][lid]['spells'] >= 1 and st['p'][aid]['spells'] >= 2
    close_sheets(b)
    btn(b, 'Menú')
    sheet_btn(b, 'Rendirse')
    dialog(b, True)
    for q in both:
        q.wait_for_selector('#sheet .sc-ps', timeout=8000)
        txt = q.inner_text('#sheet')
        assert '🏆 Gana Ana' in txt and 'se rindió' in txt and 'Vidas por turno' in txt, txt[:400]
        assert q.locator('#sheet .sc-chart path').count() == 2
        assert q.locator('#sheet .sc-p').count() == 2
        assert q.evaluate('document.documentElement.scrollWidth') <= 360
    # Las cifras de la tarjeta de Ana son las del motor
    card = a.locator('#sheet .sc-p', has_text='Ana (tú)')
    assert f"Daño hecho{st['p'][aid]['dmg']}" in card.inner_text().replace('\n', ''), card.inner_text()
    # Tocar la gráfica enseña las vidas de ese turno
    a.locator('#sheet .sc-chart rect[data-a=statsPoint]').nth(1).click()
    a.wait_for_selector('#sheet .sc-at')
    assert 'Al empezar el turno' in a.inner_text('#sheet .sc-at')
    shot(a, 'sim-12-estadisticas')
    a.locator('#sheet .sheet-b').evaluate('(e) => e.scrollTop = e.scrollHeight')
    shot(a, 'sim-13-estadisticas-jugadores')
    close_sheets(a)
    assert a.locator('.g-bar [data-a=statsOpen]').count() == 1, 'la barra de abajo deja volver a abrirlas'
    check_views(a, both)

    leave(a, [b])
    browser.close()

print('Sin errores de consola' if not errors else '\n'.join(errors))
assert not errors
print('OK')
