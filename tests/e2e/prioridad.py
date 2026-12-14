"""Sala sin prioridad (lo normal en la app): Ana en el PC (anfitriona) y Luis en el móvil girado.
· Luis lanza Lightning Bolt: se resuelve al momento (la pila queda vacía, nadie tiene la prioridad).
· Ana ve la carta en grande con «Luis lanza Lightning Bolt» y su texto, hasta cerrarla (botón, clic fuera o Esc).
· Luis también la ve, porque es un instantáneo, con «Acciones»: 2 de daño a Ana que cuentan en las estadísticas.
· Con las Acciones también da habilidades y escudo a una criatura, y se ve sobre la carta.
· Si lanza una criatura, solo la ven los demás.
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
    assert ana.locator('.castbig .cb-txt').inner_text().strip(), 'debería verse el texto de la carta'
    # Un instantáneo: quien lo lanza también lo ve (va directo al cementerio)
    luis.wait_for_selector('.castbig', timeout=5000)
    assert 'Has lanzado' in luis.locator('.castbig .cb-who').inner_text()
    time.sleep(1.5)
    assert ana.locator('.castbig').count(), 'debe quedarse hasta cerrarla'
    # Un clic dentro del cuadro no la cierra; el botón sí
    ana.locator('.castbig .cb-who').click()
    assert ana.locator('.castbig').count(), 'un clic dentro no debe cerrarla'
    shot(ana, 'prioridad-carta')
    ana.locator('.castbig [data-cb=close]').click()
    until(lambda: not ana.locator('.castbig').count(), 4, 'el botón no la cierra')
    # «Acciones» (solo para quien la lanzó): 2 de daño más a Ana, que cuentan para las estadísticas
    assert not ana.locator('.castbig [data-cb=acts]').count(), 'los demás no tienen «Acciones»'
    ana_id = pid_of(ana, 'Ana')
    life0 = player(ana, 'Ana')['life']
    dmg0 = (GF(ana)['stats']['p'][pid_of(ana, 'Luis')]['to'] or {}).get(ana_id, 0)
    luis.locator('.castbig [data-cb=acts]').click()
    luis.wait_for_selector('#sheet [data-a=sfxKind]')
    assert not luis.locator('.castbig').count()
    # Dos a la vez: 2 de daño a Ana y una ficha para Ana
    luis.locator('#sheet [data-a=sfxKind][data-k=dmgP]').click()
    luis.locator('#sheet [data-a=sfxKind][data-k=token]').click()
    assert luis.locator('#sheet .sfx-b').count() == 2, 'deberían verse las dos acciones marcadas'
    assert luis.locator('#sheet [data-a=sfxGo][disabled]').count(), 'sin objetivo no se puede aplicar'
    luis.locator(f'#sheet .sfx-b >> nth=0 >> [data-a=sfxTg][data-p="{ana_id}"]').click()
    luis.locator('#sheet .sfx-b >> nth=0 >> [data-a=sfxN][data-d="1"]').click()
    luis.locator(f'#sheet .sfx-b >> nth=1 >> [data-a=sfxTg][data-p="{ana_id}"]').click()
    toks0 = len(GF(ana)['zones'][ana_id]['battlefield'])
    luis.locator('#sheet [data-a=sfxGo]').click()
    until(lambda: player(ana, 'Ana')['life'] == life0 - 2, 6, 'las Acciones no hacen daño')
    until(lambda: GF(ana)['stats']['p'][pid_of(ana, 'Luis')]['to'].get(ana_id, 0) == dmg0 + 2, 6, 'el daño de las Acciones no cuenta en las estadísticas')
    # Se abre la hoja de fichas (para Ana): una personalizada
    luis.wait_for_selector('#sheet .tk-cu', timeout=5000)
    assert 'Ana' in luis.locator('#sheet .sheet-h h2').first.inner_text()
    luis.locator('#sheet .tk-cu summary').click()
    luis.fill('#sheet .tk-cu [name=n]', 'Soldado')
    luis.fill('#sheet .tk-cu [name=pt]', '1/1')
    luis.locator('#sheet .tk-cu button.btn').click()
    luis.locator('#sheet [data-a=tkGo]').click()
    until(lambda: len(GF(ana)['zones'][ana_id]['battlefield']) == toks0 + 1, 6, 'no se crea la ficha para Ana')
    # Se vuelve a las Acciones
    luis.wait_for_selector('#sheet .sfx-done li')
    # Dar habilidades y escudo a una criatura de Luis: se ve sobre la carta
    bear = put(ana, 'Luis', 'Grizzly Bears', 'battlefield')
    luis.wait_for_selector(f'#sheet [data-a=sfxKind][data-k=grant]')
    luis.locator('#sheet [data-a=sfxKind][data-k=grant]').click()
    luis.locator('#sheet [data-a=sfxKind][data-k=shield]').click()
    luis.locator('#sheet [data-a=sfxKw][data-k=indestructible]').click()
    luis.locator('#sheet [data-a=sfxKw][data-k=unblockable]').click()
    luis.locator(f'#sheet .sfx-b >> nth=0 >> [data-a=sfxTg][data-c="{bear}"]').click()
    luis.locator(f'#sheet .sfx-b >> nth=1 >> [data-a=sfxTg][data-c="{bear}"]').click()
    luis.locator('#sheet [data-a=sfxGo]').click()
    until(lambda: set(GF(ana)['cards'][bear].get('gain') or []) == {'indestructible', 'unblockable'}, 6, 'no gana las habilidades')
    ana.wait_for_selector(f'#app .cd[data-i="{bear}"] .flag.gain', timeout=5000)
    assert 'Indestr.' in ana.locator(f'#app .cd[data-i="{bear}"] .flag.gain').first.inner_text()
    ana.wait_for_selector(f'#app .cd[data-i="{bear}"] .flag.shield', timeout=5000)
    luis.locator('#sheet [data-a=sfxEnd]').click()
    until(lambda: not luis.locator('#sheet [data-a=sfxKind]').count(), 4, '«Hecho» no cierra')
    # Un permanente: lo ven los demás, pero quien lo lanza no
    bear = put(ana, 'Luis', 'Grizzly Bears', 'hand')
    close_sheets(luis)
    do(luis, {'type': 'cast', 'iid': bear, 'force': True, 'free': True})
    until(lambda: GF(ana)['cards'][bear]['z'] == 'battlefield', 8, 'la criatura no ha entrado')
    ana.wait_for_selector('.castbig', timeout=5000)
    assert 'Grizzly Bears' in ana.locator('.castbig .cb-who').inner_text()
    time.sleep(0.8)
    assert not luis.locator('.castbig').count(), 'quien lanza un permanente no lo ve en grande'
    ana.mouse.click(5, 5)
    until(lambda: not ana.locator('.castbig').count(), 4, 'un clic fuera no la cierra')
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
