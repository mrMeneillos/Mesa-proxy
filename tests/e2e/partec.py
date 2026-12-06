"""Parte C: reverso con el color de cada jugador, música elegible, sonido del comandante, revelar cartas de la mano,
tapetes y universo. Partida de Commander a 4 (Ana es la anfitriona). Scryfall y YouTube, simulados; el audio no
suena de verdad (se apunta lo que se habría reproducido).

Comprueba:
· que todos ven el mismo color de reverso para el mismo jugador, y que el reverso no dice nada de la carta;
· que el aviso del comandante llega a los cuatro (y suena con el archivo de assets/audio/), también al volver a entrar;
· que al revelar a todos, los otros tres reciben esa carta y ninguna más de la mano; que al revelar a uno solo, solo
  ese la recibe (los demás, ni el nombre); que al ocultarla o al salir de la mano vuelven a ver un dorso;
· que todos ven el mismo tapete incluido para el mismo jugador y que una imagen subida nunca viaja por la red;
· que en la portada no suena nada y en la partida suena una pista de la lista (sin repetir la anterior);
· revisión visual a 360 px y en horizontal con el tapete más claro.
Se lanza como run.py (servidor PeerJS local y python3 -m http.server 8080).
"""
import io, os, struct, sys, time, zlib
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
import mesa3d as M

SHOTS = '/tmp/shots-partec'
os.makedirs(SHOTS, exist_ok=True)
BASE = M.BASE
TRACKS = ['B_OB2ExizMM', 'h_8jNDjVG8E', '5zEvSLrOV7U', 'svVZr3GD9O0', 'ufFxEDjDnEc', 'FMxj-zHfZbw', '7_-ePcoRgHs']
LIGHT_MAT = 'cascada'  # el tapete más claro (el que menos se oscurece de serie)

DECK_ANA = """Commander
1 Krenko, Mob Boss

Deck
4 Serra Angel
4 Llanowar Elves
4 Lightning Bolt
87 Mountain
"""
DECK_OTHER = """Commander
1 Krenko, Mob Boss

Deck
4 Lightning Bolt
95 Mountain
"""
# El audio no suena de verdad: se apunta qué se habría reproducido
AUDIO = "window.__sfx = []; HTMLMediaElement.prototype.play = function () { window.__sfx.push(this.src); return Promise.resolve(); };"


def png(w=900, h=600):
    """Una imagen PNG de prueba (degradado), hecha aquí mismo."""
    raw = b''.join(b'\x00' + bytes(v for x in range(w) for v in (x * 255 // w, y * 255 // h, 160)) for y in range(h))
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b'')


def step(m):
    print(f'· {m}', flush=True)


def shot(p, n):
    p.wait_for_timeout(400)
    p.screenshot(path=f'{SHOTS}/{n}.png')


def import_deck(p, text):
    p.goto(BASE)
    M.btn(p, 'Mis mazos', exact=False)
    M.btn(p, 'Nuevo mazo', exact=False)
    p.fill('#importText', text)
    M.btn(p, 'Importar (sustituir)')
    p.wait_for_selector('.check', timeout=15000)
    p.wait_for_function("!document.querySelector('[data-a=doImport]')?.disabled", timeout=20000)
    time.sleep(0.4)
    p.goto(BASE)


def set_settings(p, **kw):
    p.evaluate("(o) => { const s = JSON.parse(localStorage.getItem('mtgprox.settings') || '{}'); Object.assign(s, o); localStorage.setItem('mtgprox.settings', JSON.stringify(s)); }", kw)


def rx_all(p):
    return p.evaluate(M.RX_JS)


# Lo recibido, sin el estado de la sala de espera (sus avisos de mazos, que ya existían, nombran cartas del mazo:
# eso no es la mano ni lo revelado): solo la vista de la partida, los datos de cartas y lo demás
RX_GAME_JS = M.RX_JS.replace("return out.join('\\n'); }", "return out.map((x) => { try { const m = JSON.parse(x); if (m && m.t === 'state') return JSON.stringify(m.view); } catch {} return x; }).join('\\n'); }")


def rx_game(p):
    return p.evaluate(RX_GAME_JS)


def view(p):
    return p.evaluate('JSON.parse(JSON.stringify(window.__mesa.S.room.view))')


def hand_card(p, iid):
    return p.locator(f'.hand .hcard[data-i="{iid}"]').first


def card_menu(p, iid):
    hand_card(p, iid).click(button='right')
    p.wait_for_selector('#sheet.open')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
    names = ['Ana', 'Luis', 'Marta', 'Pablo']
    ps = []
    for nm in names:
        p = M.ctx_page(browser, nm)
        p.context.add_init_script(AUDIO)
        ps.append(p)
    a, b, c, d = ps
    for p, deck in zip(ps, [DECK_ANA, DECK_OTHER, DECK_OTHER, DECK_OTHER]):
        import_deck(p, deck)

    # ---------- portada: no suena nada ----------
    step('En la portada no suena música')
    time.sleep(1)
    for p in ps:
        assert not p.locator('#music').count() and p.evaluate('window.__yt?.players || 0') == 0

    # ---------- tapetes: Ana elige el más claro; Luis sube su propia imagen ----------
    step('Tapetes: elegir uno incluido y subir una imagen propia')
    set_settings(a, mat=LIGHT_MAT, musicTrack='h_8jNDjVG8E')
    set_settings(c, musicTrack='off')
    b.goto(BASE)
    b.locator('[data-to=settings]').click()
    # El tapete está en Ajustes por secciones (el engranaje) > Mesa
    b.locator('[data-a=openSettings]').click()
    b.locator('#sheet .set-tab[data-tab=mesa]').click()
    b.wait_for_selector('#sheet .mat-set')
    b.locator('.mat-set input[data-ch=matFile]').set_input_files(files=[{'name': 'mi-tapete.png', 'mimeType': 'image/png', 'buffer': png()}])
    b.wait_for_selector('.mat-preview img')
    shot(b, '01-vista-previa-tapete')
    b.get_by_role('button', name='Usar esta imagen').click()
    b.wait_for_function("JSON.parse(localStorage.getItem('mtgprox.settings')).mat === 'upload'")
    assert b.locator('.mat-opt.on small').inner_text() == 'Tu imagen'
    # Un archivo que no es una imagen no se acepta
    b.locator('.mat-set input[data-ch=matFile]').set_input_files(files=[{'name': 'nota.txt', 'mimeType': 'text/plain', 'buffer': b'hola'}])
    time.sleep(0.5)
    assert not b.locator('.mat-preview').count()
    assert b.evaluate('document.documentElement.scrollWidth') <= 360
    shot(b, '02-ajustes-tapete')
    # Luis recuerda la pista anterior: con «Aleatoria» no se repite
    set_settings(b, musicTrack='random')
    b.evaluate("localStorage.setItem('mtgprox.lastTrack', JSON.stringify('B_OB2ExizMM'))")

    # ---------- sala de Commander a 4 ----------
    step('Partida de Commander a 4')
    a.goto(BASE)
    a.wait_for_selector('.home')
    M.btn(a, 'Crear sala', exact=False)
    a.select_option('select[name=deck]', index=0)
    a.select_option('select[name=format]', 'commander')
    a.locator('input[name=rules]').set_checked(False)
    M.btn(a, 'Crear sala', exact=False)
    a.wait_for_selector('.code-big')
    code = a.inner_text('.code-big').strip()
    for p in ps[1:]:
        M.join(p, code)
    M.start(a, ps)
    ids = {p.name: M.pid_of(a, p.name) for p in ps}
    aid = ids['Ana']

    # ---------- música ----------
    step('Música: la elegida, al azar sin repetir, o ninguna')
    a.wait_for_function("window.__yt && window.__yt.played > 0", timeout=8000)
    assert 'h_8jNDjVG8E' in a.evaluate('window.__yt.src')
    b.wait_for_function("window.__yt && window.__yt.played > 0", timeout=8000)
    tb = b.evaluate("JSON.parse(localStorage.getItem('mtgprox.lastTrack'))")
    assert tb in TRACKS and tb != 'B_OB2ExizMM' and tb in b.evaluate('window.__yt.src'), tb
    time.sleep(1)
    # Sin música no hay reproductor, pero el circulito sigue ahí (siempre visible, para abrir sus opciones)
    assert c.locator('#music.silent').count() == 1 and not c.locator('#music iframe').count() and (c.evaluate('window.__yt?.players || 0') == 0), 'Marta eligió «Sin música»'
    # La música es local: no viaja por la red
    for p in ps:
        assert 'youtube' not in rx_all(p).lower() and 'musicTrack' not in rx_all(p)

    # ---------- colores de los reversos ----------
    step('El mismo color de reverso para el mismo jugador en todos los móviles')
    cols = [{pl['id']: pl['color'] for pl in view(p)['players']} for p in ps]
    assert all(x == cols[0] for x in cols), cols
    assert sorted(cols[0].values()) == [0, 1, 2, 3], cols[0]
    for p in ps:
        # La ficha de cada rival lleva su color en el borde; el reverso de su biblioteca, su clase de color
        for pid, k in cols[0].items():
            if pid == M.pid_of(a, p.name):
                continue
            chip = p.locator(f'.players.opps .otok[data-id="{pid}"]')
            assert ['#4d94ff', '#ff5a52', '#35d07a', '#ffc23d'][k] in chip.get_attribute('style'), chip.get_attribute('style')
        mine = M.pid_of(a, p.name)
        back = p.locator(f'.zone[data-z=library][data-id="{mine}"] .back').first
        assert f'p{cols[0][mine]}' in back.get_attribute('class'), back.get_attribute('class')
    # Ana mira el campo de Luis: su biblioteca y su mano, con el reverso de Luis
    a.locator(f'.players.opps .otok[data-id="{ids["Luis"]}"]').click()
    a.wait_for_selector('.rival')
    backs = a.locator(f'.rival .ohand .back, .side.opp .zone[data-z=library] .back')
    assert backs.count() >= 2
    for i in range(backs.count()):
        el = backs.nth(i)
        assert f'p{cols[0][ids["Luis"]]}' in el.get_attribute('class')
        # El reverso no revela nada de la carta: ni imagen, ni texto, ni nombre
        assert el.inner_html().strip() == '' and not el.get_attribute('title') and not el.get_attribute('data-i')
    shot(a, '03-reversos-luis')
    pass  # siempre hay un rival enfrente (sin ✕)

    # ---------- tapetes ----------
    step('El mismo tapete para el mismo jugador; tu imagen solo la ves tú')
    mats = [{pl['id']: pl['mat'] for pl in view(p)['players']} for p in ps]
    assert all(x == mats[0] for x in mats), mats
    assert mats[0][aid] == LIGHT_MAT
    for p in ps:
        src = p.locator('.side.mine .mat img').get_attribute('src')
        if p is b:
            assert src.startswith('blob:'), src  # Luis ve su imagen
        else:
            assert f"/img/mesa/{mats[0][M.pid_of(a, p.name)]}.webp" in src, src
    # Los demás ven en el lado de Luis un tapete incluido (el mismo para todos)
    for p in (a, c):
        p.locator(f'.players.opps .otok[data-id="{ids["Luis"]}"]').click()
        p.wait_for_selector(f'.side.opp[data-id="{ids["Luis"]}"] .mat img')
        src = p.locator(f'.side.opp[data-id="{ids["Luis"]}"] .mat img').get_attribute('src')
        assert src.endswith(f"/img/mesa/{mats[0][ids['Luis']]}.webp"), src
        pass  # siempre hay un rival enfrente (sin ✕)
    # La imagen subida no viaja por la red: ningún mensaje con datos de imagen (ni hacia el anfitrión ni desde él)
    for p in ps:
        rx = rx_all(p)
        assert 'data:image' not in rx and 'blob:' not in rx and 'RIFF' not in rx and 'WEBP' not in rx, p.name
        assert max((len(x) for x in p.evaluate('window.__rx')), default=0) < 300_000, p.name
    # La ficha de rival lleva su tapete como franja de fondo
    assert '/img/mesa/' in a.locator(f'.players.opps .otok[data-id="{ids["Marta"]}"]').get_attribute('style')
    # Alrededor, el universo (dos capas de estrellas), quieto con las animaciones quitadas
    assert a.locator('#universe:not([hidden]) canvas').count() == 2 and a.locator('#universe.still').count() == 1

    # ---------- sonido del comandante ----------
    step('El aviso del comandante llega a los cuatro')
    kid = M.G(a)['zones'][aid]['command'][0]
    M.do(a, {'type': 'move', 'iid': kid, 'to': 'battlefield'})
    for p in ps:
        M.until(lambda: len(p.evaluate('window.__sfx')) == 1, 5, f'suena en el móvil de {p.name}')
        assert p.evaluate('window.__sfx[0]').endswith('/assets/audio/Sonido_comandante.mp3')
    # Vuelve a entrar más tarde: suena otra vez
    M.do(a, {'type': 'move', 'iid': kid, 'to': 'command'})
    time.sleep(0.4)
    M.do(a, {'type': 'move', 'iid': kid, 'to': 'battlefield'})
    for p in ps:
        M.until(lambda: len(p.evaluate('window.__sfx')) == 2, 5, f'suena otra vez en el móvil de {p.name}')
    # Con los efectos a 0 % no suena
    set_settings(d, sfxVol=0)
    M.do(a, {'type': 'move', 'iid': kid, 'to': 'command'})
    time.sleep(0.3)
    M.do(a, {'type': 'move', 'iid': kid, 'to': 'battlefield'})
    M.until(lambda: len(c.evaluate('window.__sfx')) == 3, 5, 'Marta lo oye')
    time.sleep(0.4)
    assert len(d.evaluate('window.__sfx')) == 2, 'Pablo tiene los efectos en silencio'

    # ---------- revelar cartas de la mano ----------
    step('Revelar a todos: los otros tres reciben esa carta y ninguna más')
    angel = M.find(a, aid, 'library', 'Serra Angel')
    M.do(a, {'type': 'move', 'iid': angel, 'to': 'hand'})
    time.sleep(0.4)
    for p in ps[1:]:
        p.evaluate('window.__rx.length = 0')
    card_menu(a, angel)
    M.sheet_btn(a, 'Revelar')
    a.wait_for_selector('#sheet form.reveal-opts')
    shot(a, '04-revelar-opciones')
    M.sheet_btn(a, 'Revelar esta carta')
    time.sleep(0.6)
    hand = M.G(a)['zones'][aid]['hand']
    for p in ps[1:]:
        M.until(lambda: len(view(p)['zones'][aid].get('shown') or []) == 1, 5, f'{p.name} recibe la carta revelada')
        # Su sitio en la mano es el mismo que en el anfitrión (cuando le llega el último estado)
        try:
            M.until(lambda: view(p)['zones'][aid]['shown'][0]['pos'] == M.G(a)['zones'][aid]['hand'].index(angel), 5, f'{p.name}: sitio de la carta revelada')
        except AssertionError:
            print('DIAG', view(p)['zones'][aid]['shown'], view(p)['zones'][aid].get('hand'), M.G(a)['zones'][aid]['hand'], angel, M.G(a).get('shown'))
            raise
        sh = view(p)['zones'][aid]['shown']
        assert p.evaluate("(id) => window.__mesa.S.room.getDef(id)?.name", sh[0]['def']) == 'Serra Angel'
        rx = rx_all(p)
        leaked = [i for i in hand if f'"{i}"' in rx]
        assert not leaked, f'{p.name} ha recibido cartas de la mano de Ana: {leaked}'
        # Mirando a Ana (con su pestaña), la carta boca arriba en su mano
        p.locator(f'.otabs .tab[data-id="{aid}"]').click()
        M.until(lambda: p.locator(f'.rival[data-id="{aid}"] .ohand .rvc').count() == 1, 4, f'{p.name} ve la carta revelada en la mano de Ana')
        assert any('Ana revela Serra Angel' in e['m'] for e in view(p)['log'])
    # El dueño ve el ojo en su carta (y a quién)
    assert hand_card(a, angel).locator('.eye').inner_text().strip() == 'Todos'
    shot(a, '05-ojo-revelada')
    # Luis la ve en el abanico de la mano de Ana (boca arriba, con la marca) y, al tocarla, en grande
    b.locator(f'.players.opps .otok[data-id="{aid}"]').click()
    b.wait_for_selector(f'.rival[data-id="{aid}"] .ohand .rvc')
    assert b.locator('.rival .ohand .rvc .rvtag').inner_text() == 'Revelada'
    assert b.locator('.rival .ohand .rvc img[alt="Serra Angel"]').count() == 1
    shot(b, '06-revelada-rival')
    b.locator('.rival .ohand .rvc').click()
    b.wait_for_selector('#sheet.open .card-img[alt="Serra Angel"]')
    shot(b, '07-revelada-grande')
    M.close_sheets(b)

    step('Ocultarla: vuelven a ver un dorso')
    card_menu(a, angel)
    M.sheet_btn(a, 'Ocultar')
    for p in ps[1:]:
        M.until(lambda: not (view(p)['zones'][aid].get('shown') or []), 6, f'{p.name} vuelve a ver un dorso')
        assert p.locator(f'.otok[data-id="{aid}"] .rvmini').count() == 0
    M.until(lambda: b.locator('.rival .ohand .rvc:not(.flip-out)').count() == 0, 3, 'Luis vuelve a ver dorsos')
    # El móvil de Luis olvida la carta (solo la conocía por el revelado)
    assert not b.evaluate("(id) => !!window.__mesa.S.room.defs?.get?.(id)", M.G(a)['cards'][angel]['def'])
    pass  # siempre hay un rival enfrente (sin ✕)

    step('Revelar a un solo jugador: solo ese la recibe (los demás, ni el nombre)')
    # Una carta que solo tiene Ana y que nadie ha visto todavía
    elves = M.find(a, aid, 'library', 'Llanowar Elves')
    M.do(a, {'type': 'move', 'iid': elves, 'to': 'hand'})
    time.sleep(0.4)
    for p in ps[1:]:
        p.evaluate('window.__rx.length = 0')
    card_menu(a, elves)
    M.sheet_btn(a, 'Revelar')
    a.locator(f'#sheet form.reveal-opts input[name=to][value="{ids["Marta"]}"]').check()
    a.locator('#sheet form.reveal-opts input[name=until][value=hand]').check()
    M.sheet_btn(a, 'Revelar esta carta')
    M.until(lambda: len(view(c)['zones'][aid].get('shown') or []) == 1, 5, 'Marta recibe la carta')
    assert c.evaluate("(id) => window.__mesa.S.room.getDef(id)?.name", view(c)['zones'][aid]['shown'][0]['def']) == 'Llanowar Elves'
    assert any(e.get('k') == 'show' and 'Llanowar' in e['m'] for e in view(c)['log'])
    time.sleep(0.6)
    for p in (b, d):
        assert not (view(p)['zones'][aid].get('shown') or [])
        rx = rx_game(p)
        assert 'Llanowar' not in rx and '"elves"' not in rx, f'{p.name} no debe saber qué carta es'
        bad = [e['m'] for e in view(p)['log'] if 'Llanowar' in e['m'] or e.get('k') == 'show' and 'Marta' in e['m']]
        assert not bad, f'{p.name} ve en el registro: {bad}'
        assert p.locator(f'.otok[data-id="{aid}"] .rvmini').count() == 0
        assert not p.evaluate("() => [...(window.__mesa.S.room.defs?.values?.() || [])].some((x) => x.name === 'Llanowar Elves')")
    assert 'Marta' in hand_card(a, elves).locator('.eye').inner_text()

    step('Al salir de la mano, se acaba (y se ve normal en el cementerio)')
    M.do(a, {'type': 'move', 'iid': elves, 'to': 'graveyard'})
    try:
        M.until(lambda: not (view(c)['zones'][aid].get('shown') or []), 6, 'se acaba al salir de la mano')
    except AssertionError:
        print('DIAG2', M.G(a)['cards'][elves], M.G(a).get('shown'), view(c)['zones'][aid].get('shown'), M.G(a)['log'][-4:], view(c)['log'][-3:])
        raise
    M.until(lambda: (view(c)['cards'].get(elves) or {}).get('def'), 6, 'en el cementerio se ve normal')
    M.do(a, {'type': 'move', 'iid': elves, 'to': 'hand'})
    M.until(lambda: elves not in view(c)['zones'][aid]['graveyard'], 6, 'vuelve a la mano')
    assert not (view(c)['zones'][aid].get('shown') or []), 'al volver a la mano no se revela sola'

    step('Revelar toda la mano')
    a.get_by_role('button', name='Menú').click()
    M.sheet_btn(a, 'Revelar mi mano')
    a.wait_for_selector('#sheet form.reveal-opts')
    M.sheet_btn(a, 'Revelar toda la mano')
    n = len(M.G(a)['zones'][aid]['hand'])
    for p in ps[1:]:
        M.until(lambda: len(view(p)['zones'][aid].get('shown') or []) == n, 6, f'{p.name} ve toda la mano')
        assert any('Ana revela su mano' in e['m'] for e in view(p)['log'])
    shot(c, '08-mano-revelada-ficha')

    # ---------- revisión visual ----------
    step('Revisión visual: 360 px y horizontal, con el tapete más claro')
    for (w, h, tag) in ((360, 780, 'vertical'), (844, 390, 'horizontal'), (1280, 800, 'pc')):
        a.set_viewport_size({'width': w, 'height': h})
        time.sleep(0.5)
        M.no_overflow(a, f'C {tag}')
        shot(a, f'09-{tag}-tapete-claro')
    a.set_viewport_size({'width': 360, 'height': 780})
    browser.close()

if M.errors:
    print('ERRORES DE CONSOLA:', *M.errors, sep='\n')
    sys.exit(1)
print('Sin errores de consola')
print('OK')
