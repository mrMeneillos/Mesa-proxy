"""Punto 19: chat de voz (WebRTC con PeerJS, en malla), chat de texto y Discord del grupo. Partida a tres en Chrome con
micrófono simulado (--use-fake-device-for-media-stream y --use-fake-ui-for-media-stream) y el servidor PeerJS local:
Ana en el PC (1280 × 800, anfitriona), Luis en el móvil girado (640 × 360) y Marta en el móvil en vertical (360 × 740).

Comprueba:
· no se pide el micrófono al cargar, al entrar en la sala ni al empezar: solo al pulsar «Unirse al chat de voz»;
· al unirse los tres, cada uno recibe 2 pistas de audio activas (una por cada uno de los otros dos);
· el aro de «hablando» se enciende con el audio simulado;
· al silenciarse, su pista tiene enabled = false y los demás ven el micrófono tachado en su ficha;
· volumen y «silenciar solo para mí» en Menú › Voz;
· un mensaje de texto llega a los otros dos, se muestra como texto aunque lleve <b>etiquetas</b>, el contador de no
  leídos sube y se vacía al abrir el chat, y el panel no tapa la mano ni deja una barrera invisible al cerrarse;
· el enlace del Discord del anfitrión llega a los demás y su botón lo abre;
· al salir de la voz, las pistas del micrófono quedan paradas (readyState «ended»);
· los botones nuevos miden 44 px y la barra de arriba no se desborda ni se solapa en 1280 × 800, 640 × 360 y 360 × 740.
Uso: python3 tests/e2e/charla.py (con los servidores de prueba en marcha, como run.py). run.py también la lanza.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(os.path.join(HERE, 'interfaz.py'), encoding='utf-8').read().split("\nif __name__ == '__main__':")[0])

from ui import game_menu  # noqa: E402

SHOTS = '/tmp/shots-charla'
os.makedirs(SHOTS, exist_ok=True)
FAKE_MEDIA = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']

# Cuenta las veces que se pide el micrófono y guarda sus pistas (para ver que se paran al salir)
GUM = """(() => {
  window.__gum = 0; window.__micTracks = [];
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) return;
  const orig = md.getUserMedia.bind(md);
  md.getUserMedia = async (c) => { window.__gum++; const s = await orig(c); window.__micTracks.push(...s.getTracks()); return s; };
})();"""


def page_voz(browser, name, w, h, mobile):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile, locale='es-ES')
    # Las pruebas juegan con «Aplicar las reglas» y «Automatizaciones» (en la app salen desactivadas por defecto)
    ctx.add_init_script("for (const k of ['reglasOn', 'autoOn']) if (localStorage.getItem('mtgprox.' + k) === null) localStorage.setItem('mtgprox.' + k, 'true')")
    ctx.add_init_script(f"if (!localStorage.getItem('mtgprox.settings')) localStorage.setItem('mtgprox.settings', JSON.stringify({json.dumps(dict(NET, name=name))}))")
    ctx.add_init_script(GUM)
    ctx.add_init_script(TOASTS)
    ctx.route(lambda u: '.scryfall.' in u or 'mymemory' in u or 'fonts.g' in u or 'images.unsplash.com' in u, handle)
    mock_youtube(ctx)
    p = ctx.new_page()
    p.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(f'[{name}] {m.text}'))
    p.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR {e}'))
    p.goto(BASE)
    p.name = name
    p.mobile = mobile
    pages[name] = p
    return p


def dbg(p):
    return p.evaluate('window.__voz.debug()')


def com(p, a):
    return p.locator(f'#app .com-btns [data-a={a}]')


def voz_menu(p):
    """Abre Menú › Voz (el menú ☰ en horizontal y en el PC; la hoja «Menú» en vertical)."""
    if arena(p):
        open_drawer(p)
        return p.locator('#app .drawer [data-voz-menu]')
    game_menu(p)
    return p.locator('#sheet [data-voz-menu]')


def close_menu(p):
    if arena(p):
        close_drawer(p)
    else:
        close_sheets(p)


def check_bar(p, tag):
    """Botones de 44 px, sin desbordes ni solapes en la barra de arriba."""
    info = p.evaluate("""() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth,
      sizes: [...document.querySelectorAll('#app .com-btns .ib')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }),
      right: Math.max(...[...document.querySelectorAll('#app :is(.hud, .g-top) > *')].map((e) => e.getBoundingClientRect().right)) })""")
    assert info['sw'] <= info['vw'], (tag, 'la página se desborda', info)
    assert info['right'] <= info['vw'] + 0.5, (tag, 'la barra de arriba se sale', info)
    assert info['sizes'] and all(w >= 44 and h >= 44 for w, h in info['sizes']), (tag, 'botones de menos de 44 px', info['sizes'])
    if arena(p):
        no_overlap(p, ['#app .hud > :not(.music-slot)', '#app .hud-r > *', '#music', '#app .g-act .g-bar > *', '#app .ask'], f'barra {tag}')
    else:
        no_overlap(p, ['#app .g-top > :not(.music-slot):not(.g-title)', '#music'], f'barra {tag}')


def run_voz(pw):
    step('Chat de voz, chat de texto y Discord con 3 jugadores (micrófono simulado)')
    browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox', '--autoplay-policy=no-user-gesture-required', *FAKE_MEDIA])
    ana = page_voz(browser, 'Ana', 1280, 800, False)
    luis = page_voz(browser, 'Luis', 640, 360, True)
    marta = page_voz(browser, 'Marta', 360, 740, True)
    PS[:] = [ana, luis, marta]
    for p in PS:
        import_deck(p, DECK_UI, 'Interfaz')
    code = create_room(ana, 'Interfaz (60)', rules=False)
    join(luis, code, 'Interfaz (60)')
    join(marta, code, 'Interfaz (60)')
    ana.wait_for_selector('.seats li:nth-child(3)', timeout=30000)
    # En la sala de espera ya están el chat y la voz, pero nadie ha pedido el micrófono
    for p in PS:
        p.wait_for_selector('#app .com-row [data-a=vozToggle]')
        assert p.locator('#app .com-row [data-a=chatOpen]').count() == 1
    shot(marta, 'sala-espera')
    start(ana, PS)
    for p in PS:
        close_sheets(p)
        assert p.evaluate('window.__gum') == 0, f'{p.name}: se ha pedido el micrófono sin pulsar «Unirse»'
    ids = {p.name: p.evaluate('window.__mesa.S.room.me') for p in PS}

    step('Barra de arriba: auriculares y chat junto a la música (44 px, sin desbordes)')
    for p in PS:
        com(p, 'vozToggle').wait_for(state='visible')
        assert com(p, 'vozToggle').get_attribute('aria-label') == 'Unirse al chat de voz'
        check_bar(p, f'{p.name}-antes')

    step('Unirse: se pide el micrófono (una vez) y cada uno recibe 2 pistas de audio activas')
    for p in PS:
        com(p, 'vozToggle').click()
        until(lambda p=p: p.evaluate('window.__gum') == 1 and dbg(p)['on'], 8, f'{p.name}: unirse')
    def two_live(p):
        d = dbg(p)
        live = [t for c in d['calls'] if c['estado'] == 'ok' for t in c['tracks'] if t['state'] == 'live' and t['enabled']]
        return len(d['calls']) == 2 and len(live) == 2
    for p in PS:
        until(lambda p=p: two_live(p), 25, f'{p.name}: 2 pistas de audio activas')
        assert p.evaluate('window.__gum') == 1
        # Cada pareja con una sola llamada: quien llama es el de identificador menor
        assert sum(c['yo'] for c in dbg(p)['calls']) + sum(not c['yo'] for c in dbg(p)['calls']) == 2
    calls = sum(sum(c['yo'] for c in dbg(p)['calls']) for p in PS)
    assert calls == 3, f'3 llamadas para 3 parejas, no {calls}'
    # Las fichas muestran quién está en la voz; el micrófono empieza abierto
    for p in PS:
        assert com(p, 'vozMic').count() == 1 and 'muted' not in com(p, 'vozMic').get_attribute('class')
        assert dbg(p)['mic'] == [{'enabled': True, 'state': 'live'}], dbg(p)['mic']
        until(lambda p=p: p.locator('#app .vz .vzi').count() >= 2, 5, f'{p.name}: auriculares en las fichas')
        check_bar(p, f'{p.name}-en-la-voz')

    step('El aro de «hablando» se enciende con el audio simulado')
    sel = lambda pid: f'#app :is(.pchip[data-id="{pid}"], .side[data-id="{pid}"] .avatar).habla'
    until(lambda: ana.locator(sel(ids['Luis'])).count() > 0, 15, 'Ana ve hablar a Luis')
    until(lambda: luis.locator(sel(ids['Marta'])).count() > 0, 15, 'Luis ve hablar a Marta')
    until(lambda: marta.locator(sel(ids['Ana'])).count() > 0, 15, 'Marta ve hablar a Ana')
    shot(ana, 'pc-hablando')
    shot(luis, 'girado-hablando')
    shot(marta, 'vertical-hablando')

    step('Silenciarse: su pista con enabled = false y los demás ven el micrófono tachado')
    com(luis, 'vozMic').click()
    until(lambda: dbg(luis)['mic'] == [{'enabled': False, 'state': 'live'}], 5, 'pista de Luis apagada')
    assert 'muted' in com(luis, 'vozMic').get_attribute('class')
    assert com(luis, 'vozMic').get_attribute('aria-label') == 'Activar el micrófono'
    for p in (ana, marta):
        until(lambda p=p: p.locator(f'#app .vz[data-vz="{ids["Luis"]}"] .vzi.off').count() > 0, 5, f'{p.name} ve el micrófono tachado de Luis')
    # Con el micrófono cerrado, el aro de Luis se apaga
    until(lambda: ana.locator(sel(ids['Luis'])).count() == 0, 6, 'el aro de Luis se apaga')
    shot(ana, 'pc-luis-silenciado')
    # Se recuerda: la próxima vez empieza silenciado
    assert luis.evaluate("localStorage.getItem('mtgprox.vozMute')") == 'true'
    com(luis, 'vozMic').click()
    until(lambda: dbg(luis)['mic'][0]['enabled'] is True, 5, 'Luis vuelve a hablar')
    until(lambda: ana.locator(f'#app .vz[data-vz="{ids["Luis"]}"] .vzi.off').count() == 0, 5, 'ya no sale tachado')

    step('Menú › Voz: volumen de 0 a 100 % y silenciar solo para mí')
    box = voz_menu(ana)
    row = box.locator(f'.vm-row[data-pid="{ids["Marta"]}"]')
    row.wait_for(state='visible')
    row.locator('[data-a=vozVol][data-d="-1"]').click()
    row.locator('[data-a=vozVol][data-d="-1"]').click()
    assert row.locator('output').inner_text().strip() == '98 %'
    assert ana.evaluate("JSON.parse(localStorage.getItem('mtgprox.vozVol')).Marta") == 98
    row.locator('[data-a=vozOff]').click()
    until(lambda: ana.evaluate("[...document.querySelectorAll('#vozAudio audio')].some((a) => a.muted)"), 3, 'Marta silenciada para Ana')
    assert ana.evaluate("JSON.parse(localStorage.getItem('mtgprox.vozOff'))") == ['Marta']
    shot(ana, 'pc-menu-voz')
    box.locator(f'.vm-row[data-pid="{ids["Marta"]}"] [data-a=vozOff]').click()
    until(lambda: not ana.evaluate("[...document.querySelectorAll('#vozAudio audio')].some((a) => a.muted)"), 3, 'Marta vuelve a oírse')
    close_menu(ana)
    # A los demás no les cambia nada
    assert two_live(marta) and dbg(marta)['mic'][0]['enabled']

    step('Chat de texto: llega a los otros dos como texto, con el contador de no leídos')
    com(marta, 'chatOpen').click()
    marta.wait_for_selector('#chatPanel:not([hidden])')
    # En el móvil, el panel no tapa la mano
    geo = marta.evaluate("""() => { const p = document.getElementById('chatPanel').getBoundingClientRect();
      const tops = [...document.querySelectorAll('#app .hand .hslot')].map((s) => s.getBoundingClientRect().top);
      return { bottom: p.bottom, top: p.top, hand: Math.min(...tops), vh: innerHeight }; }""")
    assert geo['bottom'] <= geo['hand'] + 1, ('el chat tapa la mano', geo)
    msg = '<b>etiquetas</b> y https://example.com'
    marta.fill('#chatPanel input[name=t]', msg)
    marta.press('#chatPanel input[name=t]', 'Enter')
    until(lambda: marta.locator('#chatPanel .cp-m').count() == 1, 5, 'Marta ve su mensaje')
    assert marta.inner_text('#chatPanel .cp-m b') == 'Tú'
    # Un segundo mensaje en menos de 1 s no sale
    marta.fill('#chatPanel input[name=t]', 'muy seguido')
    marta.press('#chatPanel input[name=t]', 'Enter')
    for p in (ana, luis):
        until(lambda p=p: p.evaluate('window.__voz.chat().unread') == 1, 6, f'{p.name}: 1 sin leer')
        assert com(p, 'chatOpen').locator('.bd').inner_text().strip() == '1'
        note = p.locator('#chatNote')
        assert note.count() == 1 and 'Marta' in note.inner_text() and '<b>etiquetas</b>' in note.inner_text(), note.inner_text()
    shot(luis, 'girado-aviso-chat')
    time.sleep(1.2)
    assert ana.evaluate('window.__voz.chat().n') == 1, 'el mensaje demasiado seguido se ha descartado'
    for p in (ana, luis):
        com(p, 'chatOpen').click()
        p.wait_for_selector('#chatPanel:not([hidden]) .cp-m')
        t = p.locator('#chatPanel .cp-m .cp-t')
        assert t.inner_text() == msg, t.inner_text()
        assert t.evaluate('(e) => e.children.length') == 0, 'nada de HTML dentro del mensaje'
        assert p.locator('#chatPanel a').count() == 0, 'los enlaces no se pueden tocar'
        assert p.evaluate('window.__voz.chat().unread') == 0 and com(p, 'chatOpen').locator('.bd').count() == 0
    shot(ana, 'pc-chat')
    shot(luis, 'girado-chat')
    shot(marta, 'vertical-chat')
    # Ana contesta: le llega a Marta con el panel abierto (sin contador)
    ana.fill('#chatPanel input[name=t]', 'Recibido')
    ana.press('#chatPanel input[name=t]', 'Enter')
    until(lambda: marta.locator('#chatPanel .cp-m').count() == 2, 6, 'Marta recibe la respuesta')
    # Al cerrarlo no queda ninguna barrera invisible
    for p in PS:
        rect = p.evaluate("(() => { const r = document.getElementById('chatPanel').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
        p.keyboard.press('Escape') if not p.mobile else p.locator('#chatPanel [data-a=chatClose]').click()
        p.wait_for_selector('#chatPanel[hidden]', state='attached')
        hit = p.evaluate('([x, y]) => !!document.elementFromPoint(x, y)?.closest("#chatPanel")', rect)
        assert not hit, f'{p.name}: el chat cerrado sigue tapando'

    step('Discord del grupo: el enlace del anfitrión llega a los demás')
    open_settings(ana, 'partida')
    ana.fill('#sheet .dc-form input[name=url]', 'https://evil.example.com/discord.gg/x')
    ana.locator('#sheet .dc-form button').click()
    ana.wait_for_selector('#sheet #dcErr')
    ana.fill('#sheet .dc-form input[name=url]', 'discord.gg/MesaProxy')
    ana.locator('#sheet .dc-form button').click()
    until(lambda: ana.evaluate("JSON.parse(localStorage.getItem('mtgprox.settings')).discord") == 'https://discord.gg/MesaProxy', 3, 'guardado')
    close_sheets(ana)
    until(lambda: luis.evaluate('window.__mesa.S.room.lobbyView.discord') == 'https://discord.gg/MesaProxy', 6, 'llega a Luis')
    luis.evaluate("window.open = (u, t, f) => { window.__opened = [u, f]; return null; }")
    box = voz_menu(luis)
    box.locator('[data-a=discordOpen]').click()
    assert luis.evaluate('window.__opened') == ['https://discord.gg/MesaProxy', 'noopener,noreferrer']
    close_menu(luis)

    step('Salir de la voz: las pistas del micrófono quedan paradas')
    for p in PS:
        if arena(p):
            com(p, 'vozToggle').click()
        else:
            # En vertical, al unirse el micrófono ocupa el sitio de los auriculares: se sale desde Menú › Voz
            assert com(p, 'vozToggle').count() == 0
            voz_menu(p).locator('[data-a=vozToggle]').click()
            close_sheets(p)
        until(lambda p=p: not dbg(p)['on'], 5, f'{p.name}: fuera de la voz')
        states = p.evaluate('window.__micTracks.map((t) => t.readyState)')
        assert states and all(s == 'ended' for s in states), (p.name, states)
        assert p.evaluate("document.querySelectorAll('#vozAudio audio').length") == 0
    for p in PS:
        until(lambda p=p: p.locator('#app .vz .vzi').count() == 0, 6, f'{p.name}: ya nadie sale en la voz')
        assert com(p, 'vozToggle').get_attribute('aria-label') == 'Unirse al chat de voz'
        check_bar(p, f'{p.name}-despues')
    for p in PS:
        p.context.close()
    browser.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        bad = run_voz(pw)
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
