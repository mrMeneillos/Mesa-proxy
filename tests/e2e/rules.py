"""Prueba completa de las reglas en Chrome: partidas reales entre móviles conectados por WebRTC.

1. A dos jugadores con «Aplicar las reglas»: prioridad, objetivos protegidos, guarda, responder con
   antimaleficio, estímulo, evocar, retrospectiva, convocar, excavar, afinidad, cartas que abaratan o
   encarecen, señores, equipar, auras, Pacifismo, bloqueos ilegales, niebla, regla de leyendas,
   Furnace of Rath, limpieza, fin de partida (vidas, veneno, biblioteca vacía) y devolver a la partida.
2. Commander: daño de comandante en combate y a mano.
3. Con «Aplicar las reglas» desactivado: todo se deja hacer y solo se avisa.
4. Seis jugadores con mazos distintos: varias rondas, combate entre varios, prioridad entre seis,
   un jugador eliminado; todas las vistas coherentes y sin errores.

Requiere el servidor PeerJS local y el servidor web (ver README). Uso: python3 tests/e2e/rules.py [1234]
"""
import json, os, re, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from mock_scryfall import handle

BASE = 'http://localhost:8080/'
SHOTS = '/tmp/shots-rules'
os.makedirs(SHOTS, exist_ok=True)
NET = {'peerHost': '127.0.0.1', 'peerPort': '9000', 'peerPath': '/myapp', 'peerSecure': False}
ONLY = sys.argv[1] if len(sys.argv) > 1 else '1234'

DECK_RU = """Deck
4 Lightning Bolt
3 Burst Lightning
2 Stoke the Flames
2 Think Twice
2 Treasure Cruise
2 Mulldrifter
2 Krenko, Mob Boss
1 Goblin King
2 Goblin Guide
2 Boggart Brute
1 Serra Angel
1 Bonesplitter
1 Frogmite
2 Ornithopter
1 Sol Ring
1 Goblin Electromancer
1 Furnace of Rath
1 Reliquary Tower
1 Pacifism
1 Rancor
13 Mountain
8 Island
3 Plains
3 Forest
"""
DECK_GWB = """Deck
4 Grizzly Bears
2 Gladecover Scout
2 Paladin en-Vec
1 Tolarian Terror
2 Giant Spider
2 Llanowar Elves
3 Blossoming Defense
2 Fog
1 Rancor
2 Pacifism
1 Glorious Anthem
2 Murder
2 Plague Stinger
1 Thalia, Guardian of Thraben
1 Leyline of Sanctity
2 Elvish Visionary
14 Forest
8 Plains
8 Swamp
"""
DECK_A = """Deck
4 Lightning Bolt
4 Goblin Guide
4 Grizzly Bears
2 Serra Angel
2 Llanowar Elves
1 Jace Beleren
2 Delver of Secrets
2 Raise the Alarm
2 Counterspell
17 Mountain
18 Island
1 Elvish Visionary
1 Flametongue Kavu
"""
DECK_BW = """Deck
4 Plague Stinger
4 Murder
4 Pacifism
4 Paladin en-Vec
2 Glorious Anthem
2 Leyline of Sanctity
2 Thalia, Guardian of Thraben
2 Ornithopter
18 Swamp
18 Plains
"""
DECK_ART = """Deck
4 Frogmite
4 Ornithopter
2 Sol Ring
4 Bonesplitter
4 Goblin Electromancer
4 Think Twice
4 Treasure Cruise
2 Mulldrifter
2 Tolarian Terror
15 Island
15 Mountain
"""
DECK_CMD = """Commander
1 Krenko, Mob Boss

Deck
1 Sol Ring
98 Mountain
"""

errors = []
pages = {}


# ---------- utilidades ----------

def ctx_page(browser, name):
    ctx = browser.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='es-ES')
    ctx.add_init_script(f"localStorage.setItem('mtgprox.settings', JSON.stringify({json.dumps(dict(NET, name=name))}))")
    ctx.route(lambda u: '.scryfall.' in u or 'fonts.g' in u or 'images.unsplash.com' in u, handle)
    p = ctx.new_page()
    p.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(f'[{name}] {m.text}'))
    p.on('pageerror', lambda e: errors.append(f'[{name}] PAGEERROR {e}'))
    p.on('dialog', lambda d: d.accept())
    p.goto(BASE)
    p.name = name
    pages[name] = p
    return p


def shot(p, n):
    p.wait_for_timeout(300)
    p.screenshot(path=f'{SHOTS}/{n}.png')


def until(fn, timeout=10, msg=''):
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout:
        try:
            v = fn()
            if v:
                return v
        except Exception as e:  # noqa: BLE001
            last = e
        time.sleep(0.15)
    raise AssertionError(f'Tiempo agotado: {msg} {last or ""}')


def btn(p, text, exact=True):
    p.get_by_role('button', name=text, exact=exact).first.click()


def sheet_btn(p, text, exact=True):
    p.locator('#sheet').get_by_role('button', name=text, exact=exact).first.click()


def sheet_open(p):
    return p.locator('#sheet.open').count() > 0


def close_sheets(p):
    for _ in range(6):
        if p.locator('#dialog.open').count():
            p.locator('#dialog [data-x="0"]').click()
            time.sleep(0.15)
        if not sheet_open(p):
            return
        p.locator('#sheet .sheet-h [data-a=sheetClose]').first.click()
        time.sleep(0.15)


def dialog_text(p, timeout=6):
    p.wait_for_selector('#dialog.open', timeout=timeout * 1000)
    return p.inner_text('#dialog')


def dialog(p, ok):
    p.locator('#dialog [data-x="1"]' if ok else '#dialog [data-x="0"]').click()
    time.sleep(0.2)


# Estado de la partida en el anfitrión (la fuente de verdad)
G_JS = """() => { const r = window.__mesa.S.room; const g = r?.game; if (!g) return null;
  const cards = Object.values(g.cards).map((c) => { const d = r.getDef(c.def); return { iid: c.iid, name: d?.name || '', type: d?.type_line || '', z: c.z, ctrl: c.ctrl, owner: c.owner, tapped: c.tapped, sick: c.sick, attach: c.attach || null, dmg: c.dmg || 0, att: c.att, blk: c.blk }; });
  return { v: g.v, players: g.players.map((p) => ({ id: p.id, name: p.name, life: p.life, poison: p.poison, out: p.out, lost: p.lost || null, hand: g.zones[p.id].hand.length, lib: g.zones[p.id].library.length, bf: g.zones[p.id].battlefield.length })),
    turn: g.turn, stack: g.stack.length, over: g.over, choices: g.pendingChoice || [], trigs: (g.pendingTrig || []).length, cards, log: g.log.slice(-80).map((e) => e.m) }; }"""
V_JS = """() => { const v = window.__mesa.S.room?.view; if (!v) return null;
  return { v: v.v, me: v.me, players: v.players.map((p) => ({ id: p.id, life: p.life, poison: p.poison, out: p.out })), zones: Object.fromEntries(Object.entries(v.zones).map(([k, z]) => [k, { handN: z.handN, hand: z.hand, lib: z.lib, bf: z.battlefield.length }])), turn: v.turn, stack: v.stack.length, over: v.over }; }"""


def G(host):
    return host.evaluate(G_JS)


def pid_of(host, name):
    return next(p['id'] for p in G(host)['players'] if p['name'] == name)


def player(host, name):
    return next(p for p in G(host)['players'] if p['name'] == name)


def cards(host, name=None, z=None, owner=None):
    return [c for c in G(host)['cards'] if (not name or c['name'] == name) and (not z or c['z'] == z) and (not owner or c['owner'] == owner)]


def logs(host):
    return '\n'.join(G(host)['log'])


def active_name(host):
    st = G(host)
    return next(p['name'] for p in st['players'] if p['id'] == st['turn']['active'])


def fetch(p, items):
    """Busca cartas en la biblioteca y las pone en la mano o en el campo. items: [(nombre, 'A la mano' | 'Al campo')]
    Si una carta no está en la biblioteca porque ya se robó, se toma de la mano."""
    close_sheets(p)
    p.locator('.zone.lib').first.click()
    sheet_btn(p, 'Buscar una carta')
    p.wait_for_selector('#libGrid')
    from_hand = []
    for nm, dest in items:
        loc = p.locator('#libGrid .gcard', has_text=nm)
        if not loc.count():
            from_hand.append((nm, dest))
            continue
        loc.first.click()
        sheet_btn(p, dest)
        time.sleep(0.12)
    sheet_btn(p, 'Cerrar')
    time.sleep(0.25)
    for nm, dest in from_hand:
        if p.locator(f'.hand .hcard:has(img[alt="{nm}"])').count():
            if dest == 'Al campo':
                hand_card(p, nm)
                sheet_btn(p, 'Al campo sin lanzar')
                time.sleep(0.25)
            continue
        # Se descartó: está en el cementerio
        p.locator('[data-a=zone][data-z=graveyard]').first.click()
        loc = p.locator(f'#sheet .gcard:has(img[alt="{nm}"])')
        assert loc.count(), f'{nm} no está en la biblioteca, la mano ni el cementerio de {p.name}'
        loc.first.click()
        sheet_btn(p, 'Al campo' if dest == 'Al campo' else 'A la mano')
        time.sleep(0.25)
        close_sheets(p)


def hand_card(p, name):
    p.locator(f'.hand .hcard:has(img[alt="{name}"])').first.click()


def board_card(p, name, nth=0):
    p.locator(f'.board .cd:has(img[alt="{name}"])').nth(nth).click()


def pt_badge(p, name, nth=0):
    loc = p.locator(f'.board .cd:has(img[alt="{name}"]) .pt')
    return loc.nth(nth).inner_text() if loc.count() > nth else ''


def chip(p, text, row=None):
    scope = p.locator(f'#sheet li:has(.att-h:has-text("{row}"))') if row else p.locator('#sheet')
    # El nombre va al principio del botón (debajo, «de Luis», «tocar para bloquear»...)
    return scope.locator('.tgc').filter(has_text=re.compile(r'^\s*' + re.escape(text))).first


def untap_all(p):
    close_sheets(p)
    btn(p, 'Menú')
    sheet_btn(p, 'Enderezar lo mío')
    time.sleep(0.25)


def goto_phase(p, label):
    close_sheets(p)
    p.locator('.phase').click()
    sheet_btn(p, label, exact=False)
    time.sleep(0.3)


def phase_name(p):
    return p.inner_text('.phase em')


def cast_at(p, card, target=None, zone='hand'):
    """Lanzar una carta eligiendo el objetivo (si lo pide) y pulsar «Lanzar»."""
    close_sheets(p)
    hand_card(p, card)
    sheet_btn(p, 'Lanzar')
    p.wait_for_selector('#sheet .fxl', timeout=6000)
    if target:
        chip(p, target).click()
    sheet_btn(p, 'Lanzar')
    time.sleep(0.35)


def handle_fx(p, primary_labels=('Lanzar', 'Activar', 'Poner en la pila')):
    """Hoja de efectos genérica: elige objetivos (mejor de un rival) y confirma."""
    lis = p.locator('#sheet .fxl > li')
    for i in range(lis.count()):
        li = lis.nth(i)
        if li.locator('.tgc').count() and not li.locator('.tgc.on').count():
            good = li.locator('.tgc:not(.dim)')
            pick = None
            for j in range(good.count()):
                t = good.nth(j).inner_text()
                if 'tuya' not in t and not t.startswith('Tú'):
                    pick = good.nth(j)
                    break
            pick = pick or (good.first if good.count() else li.locator('.tgc').first)
            pick.click()
            time.sleep(0.15)
    if p.locator('#sheet [data-in=fxX]').count():
        p.fill('#sheet [data-in=fxX]', '1')
    p.locator('#sheet [data-a=fxGo]:not([data-manual])').first.click()
    time.sleep(0.4)
    if p.locator('#dialog.open').count():
        dialog(p, True)
    if p.locator('#sheet .fxl').count():  # no se pudo: sin efectos automáticos
        p.locator('#sheet [data-a=fxGo][data-manual]').first.click()
        time.sleep(0.3)


def cast_any(p):
    """Lanza la primera carta de la mano que se pueda pagar (no tierras). Devuelve su nombre o None."""
    close_sheets(p)
    imgs = p.locator('.hand .hcard:not(.cant) img')
    names = [imgs.nth(i).get_attribute('alt') for i in range(imgs.count())]
    for nm in names:
        if nm in ('Mountain', 'Island', 'Forest', 'Plains', 'Swamp', 'Reliquary Tower') or nm.startswith('Gen '):
            continue
        hand_card(p, nm)
        if not p.locator('#sheet').get_by_role('button', name='Lanzar', exact=True).count():
            close_sheets(p)
            continue
        sheet_btn(p, 'Lanzar')
        for _ in range(6):
            time.sleep(0.35)
            if p.locator('#dialog.open').count():
                if p.locator('#dialog input[name=x]').count():
                    p.fill('#dialog input[name=x]', '1')
                dialog(p, True)
                continue
            if p.locator('#sheet [data-a=payGo]').count():
                sheet_btn(p, 'Seguir')
                continue
            if p.locator('#sheet .nomana').count():
                sheet_btn(p, 'Entendido')
                return None
            if p.locator('#sheet .fxl').count():
                handle_fx(p)
                continue
            break
        return nm
    return None


def handle_pending(p):
    """Disparos, elecciones (leyendas, descarte) y bloqueos que esperan a este jugador."""
    did = False
    for _ in range(4):
        bar = p.locator('.g-bar')
        if bar.locator('[data-a=openTrig]').count() or (sheet_open(p) and 'Disparo de' in p.inner_text('#sheet .sheet-h')):
            if not sheet_open(p):
                bar.locator('[data-a=openTrig]').click()
                time.sleep(0.2)
            if p.locator('#sheet .fxl').count():
                handle_fx(p)
            did = True
            continue
        if bar.locator('[data-a=openChoice]').count() or p.locator('#sheet [data-a=chooseKeep], #sheet [data-a=chooseDiscard]').count():
            if not p.locator('#sheet [data-a=chooseKeep], #sheet [data-a=chooseDiscard]').count():
                close_sheets(p)
                bar.locator('[data-a=openChoice]').click()
                time.sleep(0.2)
            if p.locator('#sheet [data-a=chooseKeep]').count():
                p.locator('#sheet [data-a=chooseKeep]').last.click()
            else:
                discard(p)
            time.sleep(0.3)
            did = True
            continue
        if bar.locator('[data-a=openBlocks]').count() or p.locator('#sheet [data-a=blkGo]').count():
            if not p.locator('#sheet [data-a=blkGo]').count():
                close_sheets(p)
                bar.locator('[data-a=openBlocks]').click()
                time.sleep(0.2)
            sheet_btn(p, 'No bloquear: recibir el daño')
            time.sleep(0.3)
            did = True
            continue
        break
    return did


def settle(host, ps, timeout=40):
    """Todos pasan la prioridad (y deciden sus disparos) hasta que la pila se vacía."""
    t0 = time.time()
    while time.time() - t0 < timeout:
        st = G(host)
        if not st['stack'] and not st['trigs']:
            time.sleep(0.2)
            if not G(host)['stack']:
                return
        moved = False
        for p in ps:
            if handle_pending(p):
                moved = True
                break
            if p.locator('.g-bar [data-a=passPrio]').count():
                close_sheets(p)
                p.locator('.g-bar [data-a=passPrio]').click()
                moved = True
                time.sleep(0.3)
                break
        if not moved:
            time.sleep(0.25)
    raise AssertionError('La pila no se vacía')


def discard(p):
    btn_ = p.locator('#sheet [data-a=chooseDiscard]')
    n = int(re.search(r'/(\d+)\)', btn_.inner_text()).group(1))
    for i in range(n):
        p.locator('#sheet [data-a=chooseSel]').nth(i).click()
    sheet_btn(p, f'Descartar ({n}/{n})')
    time.sleep(0.3)


def end_turn(host, p):
    close_sheets(p)
    before = G(host)['turn']['n']
    btn(p, 'Pasar turno')
    time.sleep(0.4)
    if p.locator('#sheet [data-a=chooseDiscard]').count() or p.locator('.g-bar [data-a=openChoice]').count():
        handle_pending(p)
    until(lambda: G(host)['turn']['n'] > before, 8, 'el turno no pasa')


def make_active(host, want, ps):
    """Pasa turnos hasta que juega `want` (y lo deja en su fase principal)."""
    for _ in range(8):
        cur = active_name(host)
        if cur == want:
            break
        end_turn(host, pages[cur])
    p = pages[want]
    if phase_name(p) in ('Enderezar', 'Mantenimiento', 'Robar'):
        goto_phase(p, 'Principal 1')
    until(lambda: phase_name(p) == 'Principal 1', 5, 'fase principal')


def check_views(host, ps):
    """Cada móvil ve lo mismo que el anfitrión (vidas, manos, campos) y nunca la mano de otro."""
    def same():
        st = G(host)
        for p in ps:
            v = p.evaluate(V_JS)
            if not v or v['v'] != st['v']:
                return False
            for hp in st['players']:
                vz = v['zones'][hp['id']]
                vp = next(x for x in v['players'] if x['id'] == hp['id'])
                assert vz['handN'] == hp['hand'] and vz['lib'] == hp['lib'] and vz['bf'] == hp['bf'], (p.name, hp['name'], vz, hp)
                assert vp['life'] == hp['life'] and vp['out'] == hp['out'], (p.name, hp['name'])
                if hp['id'] != v['me']:
                    assert vz['hand'] is None, f'{p.name} ve la mano de {hp["name"]}'
        return True
    until(same, 12, 'las vistas no coinciden con el anfitrión')


def create_room(a, deck_label, fmt='casual', rules=True):
    a.goto(BASE)
    a.wait_for_selector('.home')
    btn(a, 'Crear sala', exact=False)
    a.select_option('select[name=deck]', label=deck_label)
    a.select_option('select[name=format]', fmt)
    # La casilla recuerda lo último que se eligió: se pone siempre a mano
    a.locator('input[name=rules]').set_checked(rules)
    btn(a, 'Crear sala', exact=False)
    a.wait_for_selector('.code-big')
    a.wait_for_function("!document.querySelector('[data-a=startGame]')?.disabled", timeout=15000)
    return a.inner_text('.code-big').strip()


def join(p, code, deck_label=None, precon=False):
    p.goto(BASE)
    p.wait_for_selector('.home')
    btn(p, 'Unirse', exact=False)
    p.fill('input[name=code]', code)
    if precon:
        p.wait_for_selector('select[name=deck] option[value^="precon:"]', state='attached', timeout=10000)
        p.select_option('select[name=deck]', index=1)
        p.wait_for_function("document.querySelector('.deck-status')?.textContent.includes('guardado en tus mazos')", timeout=30000)
    elif deck_label:
        p.select_option('select[name=deck]', label=deck_label)
    btn(p, 'Unirse', exact=False)
    p.wait_for_selector('.seats', timeout=20000)


def start(a, ps):
    n = len(ps)
    a.wait_for_selector(f'.seats li:nth-child({n})', timeout=30000)
    a.wait_for_function("!document.querySelector('[data-a=startGame]')?.disabled", timeout=30000)
    btn(a, 'Empezar partida')
    for p in ps:
        p.wait_for_selector('.game', timeout=20000)
    time.sleep(0.5)
    for p in ps:
        if p.locator('.mull [data-a=keep]').count():
            p.locator('.mull [data-a=keep]').click()
    time.sleep(0.5)


def leave(a, guests):
    close_sheets(a)
    btn(a, 'Menú')
    sheet_btn(a, 'Salir')
    dialog(a, True)
    a.wait_for_selector('.home', timeout=10000)
    for p in guests:
        p.goto(BASE)


def import_deck(p, text):
    p.goto(BASE)
    btn(p, 'Mis mazos', exact=False)
    btn(p, 'Nuevo mazo', exact=False)
    p.fill('#importText', text)
    btn(p, 'Importar (sustituir)')
    p.wait_for_selector('.check', timeout=15000)
    p.wait_for_function("!document.querySelector('[data-a=doImport]')?.disabled", timeout=20000)
    time.sleep(0.4)
    p.goto(BASE)


def tap_until_changes(a, who, selector, key):
    """Pulsa un botón de la hoja de vidas/contadores y espera a que cambie el valor en el anfitrión (no se pierde ningún toque)."""
    before = player(a, who)
    a.locator(selector).first.click()
    until(lambda: player(a, who)[key] != before[key] or player(a, who)['out'] != before['out'], 4, f'cambia {key} de {who}')


def step(msg):
    print(f'· {msg}', flush=True)


# ===================================================================================
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
    a = ctx_page(browser, 'Ana')
    b = ctx_page(browser, 'Luis')
    import_deck(a, DECK_RU)
    import_deck(a, DECK_CMD)
    import_deck(b, DECK_GWB)

    # ---------------------------------------------------------------- 1. A dos con reglas
    if '1' in ONLY:
        step('Partida 1: Ana (rojo-azul) contra Luis (verde-blanco-negro), con reglas')
        code = create_room(a, 'Mazo nuevo (60)')
        join(b, code, 'Mazo nuevo (60)')
        assert 'reglas aplicadas' in a.inner_text('main')
        start(a, [a, b])
        make_active(a, 'Ana', [a, b])
        ana, luis = pid_of(a, 'Ana'), pid_of(a, 'Luis')
        fetch(b, [('Gladecover Scout', 'Al campo'), ('Paladin en-Vec', 'Al campo'), ('Tolarian Terror', 'Al campo'), ('Grizzly Bears', 'Al campo'), ('Grizzly Bears', 'Al campo'),
                  ('Giant Spider', 'Al campo'), ('Llanowar Elves', 'Al campo'), ('Forest', 'Al campo'), ('Forest', 'Al campo'), ('Plains', 'Al campo'),
                  ('Blossoming Defense', 'A la mano'), ('Fog', 'A la mano')])
        fetch(a, [('Mountain', 'Al campo')] * 7 + [('Island', 'Al campo')] * 3 + [('Plains', 'Al campo')] * 2 + [('Forest', 'Al campo'), ('Reliquary Tower', 'Al campo')]
              + [('Lightning Bolt', 'A la mano')] * 4 + [('Burst Lightning', 'A la mano')] * 2)
        check_views(a, [b])

        step('Tierras: una por turno y solo en tu turno')
        fetch(a, [('Mountain', 'A la mano'), ('Mountain', 'A la mano')])
        fetch(b, [('Forest', 'A la mano')])
        assert 'cant' not in a.locator('.hcard:has(img[alt="Mountain"])').first.get_attribute('class')
        hand_card(a, 'Mountain')
        sheet_btn(a, 'Jugar tierra')
        lands_played = lambda: a.evaluate('window.__mesa.S.room.game.players.reduce((n, p) => n + p.lands, 0)')
        until(lambda: lands_played() == 1, 5, 'Ana juega una tierra')
        until(lambda: 'cant' in a.locator('.hcard:has(img[alt="Mountain"])').first.get_attribute('class'), 5, 'las tierras se apagan')
        hand_card(a, 'Mountain')
        sheet_btn(a, 'Jugar tierra')
        t = dialog_text(a)
        assert 'Ya has jugado tu tierra de este turno' in t and 'solo puedes jugar una tierra' in t, t
        shot(a, 'r00-tierras')
        dialog(a, False)
        assert 'cant' in b.locator('.hcard:has(img[alt="Forest"])').first.get_attribute('class')
        hand_card(b, 'Forest')
        sheet_btn(b, 'Jugar tierra')
        assert 'Solo puedes jugar tierras en tu turno' in dialog_text(b)
        dialog(b, False)
        assert lands_played() == 1

        step('Prioridad: sin ella se pregunta y, si se fuerza, se avisa a todos')
        cast_at(a, 'Lightning Bolt', 'Luis')
        until(lambda: b.locator('.g-bar [data-a=passPrio]').count(), 8, 'Luis recibe la prioridad')
        hand_card(a, 'Lightning Bolt')
        sheet_btn(a, 'Lanzar')
        assert 'No tienes la prioridad' in dialog_text(a)
        shot(a, 'r01-prioridad')
        dialog(a, True)
        a.wait_for_selector('#sheet .fxl')
        assert 'No tienes la prioridad' in a.inner_text('#sheet')
        chip(a, 'Luis').click()
        sheet_btn(a, 'Lanzar')
        until(lambda: G(a)['stack'] == 2, 6, 'dos rayos en la pila')
        assert 'Ana lanza Lightning Bolt sin tener la prioridad' in logs(a)
        settle(a, [a, b])
        assert player(a, 'Luis')['life'] == 14

        step('Objetivos protegidos: antimaleficio, protección y guarda')
        hand_card(a, 'Lightning Bolt')
        sheet_btn(a, 'Lanzar')
        a.wait_for_selector('#sheet .fxl')
        g = chip(a, 'Gladecover Scout')
        assert 'dim' in g.get_attribute('class') and 'antimaleficio' in g.inner_text(), g.inner_text()
        pal = chip(a, 'Paladin en-Vec')
        assert 'dim' in pal.get_attribute('class') and 'protección contra el rojo' in pal.inner_text(), pal.inner_text()
        assert 'guarda' in chip(a, 'Tolarian Terror').inner_text()
        shot(a, 'r02-objetivos')
        g.click()
        sheet_btn(a, 'Lanzar')
        assert 'tiene antimaleficio' in dialog_text(a)
        shot(a, 'r03-objetivo-protegido')
        dialog(a, False)
        tapped = lambda: len([c for c in cards(a, owner=ana, z='battlefield') if c['tapped']])
        before = tapped()
        chip(a, 'Tolarian Terror').click()
        sheet_btn(a, 'Lanzar')
        until(lambda: G(a)['stack'] == 1, 6, 'rayo a Tolarian Terror')
        assert tapped() - before == 3, 'el rayo y la guarda {2} se pagan girando tres tierras'
        settle(a, [a, b])
        assert cards(a, 'Tolarian Terror', z='battlefield')[0]['dmg'] == 3

        step('Responder con antimaleficio: el hechizo no se resuelve')
        hand_card(a, 'Burst Lightning')
        sheet_btn(a, 'Lanzar')
        a.wait_for_selector('#sheet [data-ch=payKick]')
        shot(a, 'r04-pago-estimulo')
        sheet_btn(a, 'Seguir')
        a.wait_for_selector('#sheet .fxl')
        chip(a, 'Grizzly Bears').click()
        sheet_btn(a, 'Lanzar')
        until(lambda: b.locator('.g-bar [data-a=respond]').count(), 8, 'Luis puede responder')
        btn(b, 'Responder')
        b.locator('#sheet [data-a=respCast]:has(img[alt="Blossoming Defense"])').first.click()
        b.wait_for_selector('#sheet .fxl')
        chip(b, 'Grizzly Bears').click()
        sheet_btn(b, 'Lanzar')
        settle(a, [a, b])
        assert 'Burst Lightning no se resuelve' in logs(a), logs(a)[-600:]
        assert len(cards(a, 'Grizzly Bears', z='battlefield')) == 2
        until(lambda: pt_badge(b, 'Grizzly Bears') == '4/4', 5, 'Grizzly Bears 4/4 en el móvil de Luis')

        step('Estímulo: {4} más')
        untap_all(a)
        hand_card(a, 'Burst Lightning')
        sheet_btn(a, 'Lanzar')
        a.locator('#sheet [data-ch=payKick]').check()
        time.sleep(0.2)
        assert 'girando' in a.inner_text('#sheet .check')
        sheet_btn(a, 'Seguir')
        a.wait_for_selector('#sheet .fxl')
        assert 'estímulo' in a.inner_text('#sheet')
        chip(a, 'Luis').click()
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        assert 'Ana lanza Burst Lightning con estímulo {4}' in logs(a)
        assert player(a, 'Luis')['life'] == 12
        assert 'If Burst Lightning was kicked' in logs(a)  # el «si se pagó el estímulo» se hace a mano

        step('Evocar: entra, roba dos y se sacrifica')
        untap_all(a)
        fetch(a, [('Mulldrifter', 'A la mano')])
        hand_n = player(a, 'Ana')['hand']
        hand_card(a, 'Mulldrifter')
        sheet_btn(a, 'Lanzar')
        a.locator('#sheet [data-ch=payEvoke]').check()
        time.sleep(0.2)
        shot(a, 'r05-evocar')
        sheet_btn(a, 'Seguir')
        settle(a, [a, b])
        zs = [c['z'] for c in cards(a, 'Mulldrifter')]
        assert 'graveyard' in zs and 'battlefield' not in zs, zs
        assert player(a, 'Ana')['hand'] == hand_n - 1 + 2
        assert 'Se sacrifica (evocar)' in logs(a)

        step('Retrospectiva y Goblin Electromancer (abarata)')
        untap_all(a)
        fetch(a, [('Think Twice', 'A la mano'), ('Goblin Electromancer', 'Al campo')])
        hand_card(a, 'Think Twice')
        sheet_btn(a, 'Lanzar')
        a.wait_for_selector('#sheet .fxl')
        assert 'Goblin Electromancer −1' in a.inner_text('#sheet'), a.inner_text('#sheet')
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        a.locator('[data-a=zone][data-z=graveyard]').first.click()
        a.locator('#sheet .gcard:has(img[alt="Think Twice"])').first.click()
        sheet_btn(a, 'Lanzar')
        a.wait_for_selector('#sheet .fxl')
        assert 'retrospectiva' in a.inner_text('#sheet')
        shot(a, 'r06-retrospectiva')
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        assert 'exile' in [c['z'] for c in cards(a, 'Think Twice')]

        step('Convocar: dos criaturas pagan {R}{R}')
        untap_all(a)
        fetch(a, [('Stoke the Flames', 'A la mano'), ('Goblin Guide', 'Al campo'), ('Boggart Brute', 'Al campo')])
        hand_card(a, 'Stoke the Flames')
        sheet_btn(a, 'Lanzar')
        a.wait_for_selector('#sheet [data-a=payConv]')
        chip(a, 'Goblin Guide').click()
        chip(a, 'Boggart Brute').click()
        time.sleep(0.2)
        assert 'convocando con Goblin Guide, Boggart Brute' in a.inner_text('#sheet .check'), a.inner_text('#sheet .check')
        shot(a, 'r07-convocar')
        sheet_btn(a, 'Seguir')
        a.wait_for_selector('#sheet .fxl')
        chip(a, 'Luis').click()
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        assert cards(a, 'Goblin Guide', z='battlefield')[0]['tapped'] and cards(a, 'Boggart Brute', z='battlefield')[0]['tapped']
        assert player(a, 'Luis')['life'] == 8

        step('Excavar: el cementerio paga el genérico')
        untap_all(a)
        fetch(a, [('Treasure Cruise', 'A la mano')])
        exiled = len(cards(a, z='exile', owner=ana))
        hand_card(a, 'Treasure Cruise')
        sheet_btn(a, 'Lanzar')
        a.wait_for_selector('#sheet [data-a=payDelve]')
        for i in range(a.locator('#sheet [data-a=payDelve]').count()):
            a.locator('#sheet [data-a=payDelve]').nth(i).click()
            time.sleep(0.08)
        shot(a, 'r08-excavar')
        sheet_btn(a, 'Seguir')
        a.wait_for_selector('#sheet .fxl')
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        assert len(cards(a, z='exile', owner=ana)) - exiled >= 4
        assert 'excava' in logs(a)

        step('Afinidad por los artefactos')
        fetch(a, [('Ornithopter', 'Al campo'), ('Ornithopter', 'Al campo'), ('Sol Ring', 'Al campo'), ('Bonesplitter', 'Al campo'), ('Frogmite', 'A la mano')])
        assert 'cant' not in a.locator('.hcard:has(img[alt="Frogmite"])').first.get_attribute('class')
        hand_card(a, 'Frogmite')
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        assert 'afinidad −4' in logs(a)
        assert cards(a, 'Frogmite', z='battlefield')

        step('Thalia encarece; Electromancer abarata')
        fetch(b, [('Thalia, Guardian of Thraben', 'Al campo')])
        untap_all(a)
        hand_card(a, 'Lightning Bolt')
        sheet_btn(a, 'Lanzar')
        a.wait_for_selector('#sheet .fxl')
        txt = a.inner_text('#sheet')
        assert 'Thalia, Guardian of Thraben +1' in txt and 'Goblin Electromancer −1' in txt, txt
        close_sheets(a)

        step('Señores, Glorious Anthem, equipar y auras')
        fetch(a, [('Goblin King', 'Al campo'), ('Krenko, Mob Boss', 'Al campo'), ('Rancor', 'A la mano'), ('Pacifism', 'A la mano'), ('Serra Angel', 'Al campo')])
        until(lambda: pt_badge(a, 'Goblin Guide') == '3/3', 5, 'Goblin Guide 3/3 con Goblin King')
        assert pt_badge(a, 'Boggart Brute') == '4/3'
        fetch(b, [('Glorious Anthem', 'Al campo')])
        until(lambda: pt_badge(b, 'Grizzly Bears', 1) == '3/3', 5, 'Grizzly Bears 3/3 con Glorious Anthem')
        untap_all(a)
        board_card(a, 'Bonesplitter')
        a.locator('#sheet [data-a=gAct]').first.click()
        a.wait_for_selector('#sheet .fxl')
        chip(a, 'Goblin Guide').click()
        sheet_btn(a, 'Activar')
        settle(a, [a, b])
        assert cards(a, 'Bonesplitter', z='battlefield')[0]['attach'] == cards(a, 'Goblin Guide', z='battlefield')[0]['iid']
        until(lambda: pt_badge(a, 'Goblin Guide') == '5/3', 5, 'Goblin Guide 5/3 equipada')
        assert 'Goblin Guide' in a.locator('.board .cd:has(img[alt="Bonesplitter"]) .on').inner_text()
        cast_at(a, 'Rancor', 'Krenko, Mob Boss')
        settle(a, [a, b])
        assert cards(a, 'Rancor', owner=ana, z='battlefield')[0]['attach'] == cards(a, 'Krenko, Mob Boss', z='battlefield')[0]['iid']
        until(lambda: pt_badge(a, 'Krenko, Mob Boss') == '6/4', 5, 'Krenko 6/4 (rey y Rancor)')
        board_card(a, 'Krenko, Mob Boss')
        det = a.inner_text('#sheet')
        assert 'arrollar' in det and 'Rancor' in det, det
        shot(a, 'r09-krenko')
        close_sheets(a)
        cast_at(a, 'Pacifism', 'Giant Spider')
        settle(a, [a, b])
        shot(a, 'r10-mesa')

        step('Combate: bloqueos ilegales (volar, amenaza, Pacifismo) y niebla')
        untap_all(a)
        goto_phase(a, 'Declarar atacantes')
        for nm in ('Serra Angel', 'Boggart Brute', 'Goblin Guide'):
            board_card(a, nm)
            sheet_btn(a, 'Atacar')
            time.sleep(0.25)
        cast_at(b, 'Fog')
        settle(a, [a, b])
        btn(a, 'Ir a bloqueos ›')
        b.wait_for_selector('#sheet .att-h', timeout=8000)
        bears_vs_angel = chip(b, 'Grizzly Bears', 'Serra Angel').inner_text()
        assert 'no puede' in bears_vs_angel and 'vuela' in bears_vs_angel, bears_vs_angel
        assert 'no puede bloquear' in chip(b, 'Giant Spider', 'Goblin Guide').inner_text()
        shot(b, 'r11-bloqueos')
        chip(b, 'Grizzly Bears', 'Boggart Brute').click()
        time.sleep(0.2)
        assert 'amenaza' in b.inner_text('#sheet')
        sheet_btn(b, 'Confirmar bloqueos')
        assert 'amenaza' in dialog_text(b)
        shot(b, 'r12-bloqueo-ilegal')
        dialog(b, False)
        chip(b, 'Llanowar Elves', 'Boggart Brute').click()
        chip(b, 'Paladin en-Vec', 'Goblin Guide').click()
        chip(b, 'Gladecover Scout', 'Serra Angel').click()
        sheet_btn(b, 'Confirmar bloqueos')
        assert 'vuela' in dialog_text(b)
        dialog(b, True)
        until(lambda: 'Daño' in phase_name(a), 8, 'daño de combate')
        L = logs(a)
        assert 'bloquea a Serra Angel con Gladecover Scout, que no puede: vuela' in L, L[-800:]
        assert 'se previene todo (niebla)' in L
        assert player(a, 'Luis')['life'] == 8
        assert len(cards(a, 'Grizzly Bears', z='battlefield')) == 2

        step('Regla de leyendas: el Rancor de la que se va también se va')
        goto_phase(a, 'Principal 2')
        fetch(a, [('Krenko, Mob Boss', 'Al campo')])
        until(lambda: a.locator('.g-bar [data-a=openChoice]').count() or a.locator('#sheet [data-a=chooseKeep]').count(), 6, 'elección de leyenda')
        if not a.locator('#sheet [data-a=chooseKeep]').count():
            a.locator('.g-bar [data-a=openChoice]').click()
        assert 'Regla de leyendas' in a.inner_text('#sheet')
        shot(a, 'r13-leyendas')
        a.locator('#sheet [data-a=chooseKeep]').nth(1).click()
        until(lambda: len(cards(a, 'Krenko, Mob Boss', z='battlefield')) == 1, 6, 'una sola Krenko')
        assert [c['z'] for c in cards(a, 'Rancor', owner=ana)] == ['graveyard']
        assert 'Rancor va al cementerio' in logs(a)

        step('Furnace of Rath dobla el daño')
        fetch(a, [('Furnace of Rath', 'Al campo')])
        untap_all(a)
        cast_at(a, 'Lightning Bolt', 'Luis')
        settle(a, [a, b])
        assert player(a, 'Luis')['life'] == 2

        step('Limpieza: Reliquary Tower no obliga a descartarse; Luis sí')
        fetch(a, [('Mountain', 'A la mano')] * 3)
        assert player(a, 'Ana')['hand'] > 7
        end_turn(a, a)
        assert active_name(a) == 'Luis'
        fetch(b, [('Forest', 'A la mano')] * 3)
        # Al principio del turno, «Jugar tierra» ofrece pasar a la fase principal y jugarla
        assert phase_name(b) == 'Mantenimiento'
        hand_card(b, 'Forest')
        sheet_btn(b, 'Jugar tierra')
        assert 'Aún no estás en tu fase principal' in dialog_text(b)
        shot(b, 'r14a-ir-y-jugarla')
        dialog(b, True)
        until(lambda: phase_name(b) == 'Principal 1' and b.evaluate('window.__mesa.S.room.view.players.find((p) => p.id === window.__mesa.S.room.view.me).lands') == 1, 6, 'Luis en principal 1 con su tierra jugada')
        btn(b, 'Pasar turno')
        b.wait_for_selector('#sheet [data-a=chooseDiscard]', timeout=8000)
        shot(b, 'r14-descarte')
        # Luis no decide: el anfitrión sigue sin esperar y se descarta solo de las últimas que robó
        close_sheets(b)
        until(lambda: a.locator('.g-bar [data-a=forceChoice]').count(), 6, 'botón Seguir del anfitrión')
        assert 'se descarte' in a.inner_text('.g-bar')
        a.locator('.g-bar [data-a=forceChoice]').click()
        dialog(a, True)
        until(lambda: active_name(a) == 'Ana', 6, 'turno de Ana')
        assert player(a, 'Luis')['hand'] == 7
        assert 'se descarta de' in logs(a)
        check_views(a, [b])
        goto_phase(a, 'Principal 1')

        step('Jugador con antimaleficio (Leyline of Sanctity)')
        fetch(b, [('Leyline of Sanctity', 'Al campo')])
        fetch(a, [('Burst Lightning', 'A la mano'), ('Stoke the Flames', 'A la mano')])
        hand_card(a, 'Burst Lightning')
        sheet_btn(a, 'Lanzar')
        sheet_btn(a, 'Seguir')  # hoja de pago (estímulo)
        a.wait_for_selector('#sheet .fxl')
        lc = chip(a, 'Luis')
        assert 'dim' in lc.get_attribute('class') and 'antimaleficio (Leyline of Sanctity)' in lc.inner_text(), lc.inner_text()
        close_sheets(a)

        step('Habilidad activada sin la prioridad: se pregunta')
        hand_card(a, 'Stoke the Flames')
        sheet_btn(a, 'Lanzar')
        sheet_btn(a, 'Seguir')  # hoja de pago (convocar), sin convocar
        a.wait_for_selector('#sheet .fxl')
        chip(a, 'Llanowar Elves').click()
        sheet_btn(a, 'Lanzar')
        until(lambda: b.locator('.g-bar [data-a=passPrio]').count(), 8, 'prioridad de Luis')
        board_card(a, 'Krenko, Mob Boss')
        a.locator('#sheet [data-a=gAct]').first.click()
        assert 'No tienes la prioridad' in dialog_text(a)
        dialog(a, False)
        close_sheets(a)
        settle(a, [a, b])
        assert cards(a, 'Llanowar Elves', z='graveyard')

        step('Anexar a mano: Bonesplitter pasa a Boggart Brute')
        board_card(a, 'Bonesplitter')
        sheet_btn(a, 'Anexar a otra…')
        chip(a, 'Boggart Brute').click()
        until(lambda: cards(a, 'Bonesplitter', z='battlefield')[0]['attach'] == cards(a, 'Boggart Brute', z='battlefield')[0]['iid'], 6, 'Bonesplitter en Boggart Brute')
        assert 'anexa Bonesplitter a Boggart Brute' in logs(a)

        step('Protección contra el rojo previene el daño de combate')
        board_card(a, 'Furnace of Rath')  # sin Furnace, para que Krenko aguante el golpe del paladín
        sheet_btn(a, 'Al cementerio')
        goto_phase(a, 'Declarar atacantes')
        board_card(a, 'Krenko, Mob Boss')
        sheet_btn(a, 'Atacar')
        time.sleep(0.3)
        btn(a, 'Ir a bloqueos ›')
        b.wait_for_selector('#sheet .att-h', timeout=8000)
        chip(b, 'Paladin en-Vec', 'Krenko').click()
        sheet_btn(b, 'Confirmar bloqueos')
        until(lambda: 'Daño' in phase_name(a), 8, 'daño')
        assert cards(a, 'Paladin en-Vec', z='battlefield')[0]['dmg'] == 0
        assert cards(a, 'Krenko, Mob Boss', z='battlefield')[0]['dmg'] == 3
        assert 'Paladin en-Vec tiene protección contra el rojo' in logs(a), logs(a)[-500:]
        end_turn(a, a)

        step('Infectar en combate da veneno (con el +1/+1 del himno); Pacifismo no deja atacar (se avisa)')
        fetch(b, [('Plague Stinger', 'Al campo')])
        goto_phase(b, 'Declarar atacantes')
        board_card(b, 'Plague Stinger')
        sheet_btn(b, 'Atacar')
        time.sleep(0.3)
        board_card(b, 'Giant Spider')
        sheet_btn(b, 'Atacar')
        time.sleep(0.3)
        assert 'Giant Spider no puede atacar' in logs(a)
        board_card(b, 'Giant Spider')
        sheet_btn(b, 'Retirar del ataque')
        life_before = player(a, 'Ana')['life']
        btn(b, 'Ir a bloqueos ›')
        a.wait_for_selector('#sheet .att-h', timeout=8000)
        sheet_btn(a, 'No bloquear: recibir el daño')
        until(lambda: player(a, 'Ana')['poison'] == 2, 8, 'Ana con 2 de veneno (Plague Stinger 2/2 con Glorious Anthem)')
        assert player(a, 'Ana')['life'] == life_before
        end_turn(a, b)
        check_views(a, [b])

        step('Fin de partida por vidas y devolver a la partida')
        close_sheets(a)
        a.locator(f'.pchip:has-text("Luis") .life').click()
        a.locator('#sheet [data-a=pAdj][data-k=life][data-d="-5"]').click()
        until(lambda: player(a, 'Luis')['out'], 6, 'Luis pierde')
        assert '0 vidas' in player(a, 'Luis')['lost'] or 'vidas' in player(a, 'Luis')['lost']
        until(lambda: '¡Has ganado la partida!' in a.inner_text('.over'), 6, 'banner de Ana')
        until(lambda: 'Ana gana la partida' in b.inner_text('.over'), 6, 'banner de Luis')
        shot(a, 'r15-ganado')
        shot(b, 'r15-perdido')
        a.wait_for_selector('#sheet [data-a=revive]')
        sheet_btn(a, 'Ha sido un error: devolver a la partida')
        dialog(a, True)
        until(lambda: not player(a, 'Luis')['out'] and not G(a)['over'], 6, 'Luis vuelve')
        assert player(a, 'Luis')['life'] == 1
        until(lambda: not b.locator('.over').count(), 6, 'sin banner')

        step('Fin de partida por veneno')
        close_sheets(a)
        a.locator('.pchip:has-text("Luis") .life').click()
        for _ in range(10):
            tap_until_changes(a, 'Luis', '#sheet [data-a=pAdj][data-k=poison][data-d="1"]', 'poison')
        until(lambda: player(a, 'Luis')['out'], 6, 'Luis pierde por veneno')
        assert 'veneno' in player(a, 'Luis')['lost']
        sheet_btn(a, 'Ha sido un error: devolver a la partida')
        dialog(a, True)
        until(lambda: not player(a, 'Luis')['out'], 6, 'Luis vuelve')
        close_sheets(a)

        step('Fin de partida por robar con la biblioteca vacía')
        b.locator('.zone.lib').first.click()
        sheet_btn(b, 'Moler…')
        b.fill('#dialog input', '99')
        dialog(b, True)
        until(lambda: player(a, 'Luis')['lib'] == 0, 6, 'biblioteca vacía')
        btn(b, 'Robar')
        until(lambda: player(a, 'Luis')['out'], 6, 'Luis pierde por robar')
        assert 'biblioteca vacía' in player(a, 'Luis')['lost']
        assert G(a)['over']['winner'] == ana
        until(lambda: 'gana la partida' in b.inner_text('.over'), 6, 'Luis ve que ha perdido')
        assert 'Partida terminada' in b.inner_text('.g-bar') and not b.locator('.g-bar .btn').count()
        shot(b, 'r16-biblioteca')
        leave(a, [b])

    # ---------------------------------------------------------------- 2. Commander
    if '2' in ONLY:
        step('Partida 2: Commander, Ana (Krenko) contra Luis (precon)')
        code = create_room(a, 'Krenko (100)', fmt='commander')
        join(b, code, precon=True)
        start(a, [a, b])
        make_active(a, 'Ana', [a, b])
        assert player(a, 'Luis')['life'] == 40
        fetch(a, [('Mountain', 'Al campo')] * 4)
        close_sheets(a)
        btn(a, 'Mando', exact=False)
        a.locator('#sheet .gcard').first.click()
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        assert cards(a, 'Krenko, Mob Boss', z='battlefield')
        goto_phase(a, 'Declarar atacantes')
        board_card(a, 'Krenko, Mob Boss')
        sheet_btn(a, 'Atacar')
        time.sleep(0.3)
        btn(a, 'Ir a bloqueos ›')
        handle_pending(b)
        until(lambda: player(a, 'Luis')['life'] == 37, 8, 'Krenko hace 3 de comandante')
        assert '3 de comandante' in logs(a)
        close_sheets(a)
        a.locator('.pchip:has-text("Luis") .life').click()
        for _ in range(18):
            tap_until_changes(a, 'Luis', '#sheet [data-a=cmdAdj][data-d="1"]', 'life')
        until(lambda: player(a, 'Luis')['out'], 6, 'Luis pierde por daño de comandante')
        assert 'comandante' in player(a, 'Luis')['lost'] and player(a, 'Luis')['life'] == 19
        shot(a, 'r17-comandante')
        leave(a, [b])

    # ---------------------------------------------------------------- 3. Reglas desactivadas
    if '3' in ONLY:
        step('Partida 3: sin «Aplicar las reglas»: todo se avisa y se deja hacer')
        code = create_room(a, 'Mazo nuevo (60)', rules=False)
        join(b, code, 'Mazo nuevo (60)')
        assert 'reglas solo avisadas' in a.inner_text('main')
        start(a, [a, b])
        make_active(a, 'Ana', [a, b])
        fetch(b, [('Grizzly Bears', 'Al campo')])
        fetch(a, [('Mountain', 'Al campo')] * 3 + [('Lightning Bolt', 'A la mano')] * 2 + [('Serra Angel', 'Al campo'), ('Krenko, Mob Boss', 'Al campo'), ('Krenko, Mob Boss', 'Al campo')])
        time.sleep(0.4)
        assert not a.locator('.g-bar [data-a=openChoice]').count() and len(cards(a, 'Krenko, Mob Boss', z='battlefield')) == 2
        cast_at(a, 'Lightning Bolt', 'Luis')
        until(lambda: b.locator('.g-bar [data-a=passPrio]').count(), 8, 'prioridad de Luis')
        hand_card(a, 'Lightning Bolt')
        sheet_btn(a, 'Lanzar')
        a.wait_for_selector('#sheet .fxl', timeout=5000)  # sin preguntar
        assert not a.locator('#dialog.open').count()
        chip(a, 'Luis').click()
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        assert 'Aviso: Ana lanza Lightning Bolt sin tener la prioridad' in logs(a)
        goto_phase(a, 'Declarar atacantes')
        board_card(a, 'Serra Angel')
        sheet_btn(a, 'Atacar')
        btn(a, 'Ir a bloqueos ›')
        b.wait_for_selector('#sheet .att-h', timeout=8000)
        chip(b, 'Grizzly Bears', 'Serra Angel').click()
        sheet_btn(b, 'Confirmar bloqueos')
        time.sleep(0.4)
        assert not b.locator('#dialog.open').count()
        until(lambda: 'que no puede: vuela' in logs(a), 6, 'aviso del bloqueo')
        close_sheets(a)
        a.locator('.pchip:has-text("Luis") .life').click()
        for _ in range(4):
            tap_until_changes(a, 'Luis', '#sheet [data-a=pAdj][data-k=life][data-d="-5"]', 'life')
        until(lambda: player(a, 'Luis')['life'] <= 0, 6, 'Luis a 0')
        time.sleep(0.4)
        assert not player(a, 'Luis')['out']
        assert 'ha perdido (puede abandonar desde el menú)' in logs(a)
        leave(a, [b])

    # ---------------------------------------------------------------- 4. Seis jugadores
    if '4' in ONLY:
        step('Partida 4: seis jugadores con mazos distintos')
        others = []
        for name, deck in (('Marta', DECK_A), ('Pablo', DECK_BW), ('Sara', DECK_ART)):
            p = ctx_page(browser, name)
            import_deck(p, deck)
            others.append(p)
        iker = ctx_page(browser, 'Iker')
        code = create_room(a, 'Mazo nuevo (60)')
        join(b, code, 'Mazo nuevo (60)')
        for p in others:
            join(p, code, 'Mazo nuevo (60)')
        join(iker, code, precon=True)
        everyone = [a, b, *others, iker]
        assert 'reglas aplicadas' in a.inner_text('main')
        start(a, everyone)
        st = G(a)
        assert len(st['players']) == 6 and all(p['hand'] == 7 for p in st['players'])
        check_views(a, everyone)
        shot(iker, 'r18-seis')

        # Prioridad entre seis: un rayo de Ana pasa por los otros cinco antes de resolverse
        make_active(a, 'Ana', everyone)
        fetch(a, [('Mountain', 'Al campo')] * 3 + [('Lightning Bolt', 'A la mano')])
        cast_at(a, 'Lightning Bolt', 'Pablo')
        seen = set()
        for _ in range(12):
            st = G(a)
            if not st['stack']:
                break
            prio = next(p['name'] for p in st['players'] if p['id'] == st['turn']['prio'])
            seen.add(prio)
            pages[prio].locator('.g-bar [data-a=passPrio]').click()
            time.sleep(0.35)
        assert seen == {'Luis', 'Marta', 'Pablo', 'Sara', 'Iker'}, seen
        assert player(a, 'Pablo')['life'] == 17
        check_views(a, everyone)

        def bot_turn(p, attack):
            name = p.name
            pid = pid_of(a, name)
            close_sheets(p)
            handle_pending(p)
            if phase_name(p) in ('Enderezar', 'Mantenimiento', 'Robar'):
                goto_phase(p, 'Principal 1')
                settle(a, everyone)
            hand = [c for c in cards(a, z='hand', owner=pid)]
            land = next((c for c in hand if 'Land' in c['type']), None)
            if land:
                hand_card(p, land['name'])
                sheet_btn(p, 'Jugar tierra')
                time.sleep(0.25)
            did = [f'tierra {land["name"]}'] if land else []
            for _ in range(2):
                nm = cast_any(p)
                if not nm:
                    break
                did.append(nm)
                settle(a, everyone)
            if attack:
                ready = [c for c in cards(a, z='battlefield') if c['ctrl'] == pid and 'Creature' in c['type'] and not c['tapped'] and not c['sick']]
                if ready:
                    goto_phase(p, 'Declarar atacantes')
                    settle(a, everyone)
                    for c in ready[:3]:
                        board = p.locator(f'.board .cd:has(img[alt="{c["name"]}"]):not(.att)')
                        if not board.count():
                            continue
                        board.first.click()
                        if not p.locator('#sheet').get_by_role('button', name='Atacar', exact=True).count():
                            close_sheets(p)
                            continue
                        sheet_btn(p, 'Atacar')
                        time.sleep(0.3)
                        if p.locator('#sheet [data-a=attTo]').count():
                            # cada atacante va contra un rival distinto
                            opts = p.locator('#sheet [data-a=attTo]')
                            k = (len(did) + rnd_n[0]) % opts.count()
                            did.append(f'{c["name"]} ataca a {opts.nth(k).inner_text().splitlines()[0]}')
                            opts.nth(k).click()
                            rnd_n[0] += 1
                            time.sleep(0.3)
                    if p.get_by_role('button', name='Ir a bloqueos ›').count():
                        btn(p, 'Ir a bloqueos ›')
                        time.sleep(0.6)
                        for q in everyone:
                            if q is not p:
                                if q.locator('#sheet [data-a=blkGo]').count() or q.locator('.g-bar [data-a=openBlocks]').count():
                                    # el primero que pueda bloquear legalmente lo hace; los demás no bloquean
                                    if not q.locator('#sheet [data-a=blkGo]').count():
                                        close_sheets(q)
                                        q.locator('.g-bar [data-a=openBlocks]').click()
                                    legal = q.locator('#sheet .tgc:not(.dim)')
                                    if legal.count():
                                        legal.first.click()
                                        sheet_btn(q, 'Confirmar bloqueos')
                                        time.sleep(0.3)
                                        if q.locator('#dialog.open').count():
                                            dialog(q, False)
                                            sheet_btn(q, 'No bloquear: recibir el daño')
                                    else:
                                        sheet_btn(q, 'No bloquear: recibir el daño')
                                    time.sleep(0.3)
                        until(lambda: G(a)['turn']['phase'] >= 7, 10, 'daño de combate')
                        settle(a, everyone)
            print(f'    {name}: {", ".join(did) or "nada"}', flush=True)
            end_turn(a, p)

        rnd_n = [0]
        for rnd in range(3):
            step(f'Ronda {rnd + 1}')
            if rnd == 1:
                # Pablo pierde: la partida sigue con cinco y su turno se salta
                close_sheets(a)
                a.locator('.pchip:has-text("Pablo") .life').click()
                for _ in range(10):
                    pb = player(a, 'Pablo')
                    if pb['out']:
                        break
                    a.locator('#sheet [data-a=pAdj][data-k=life][data-d="-5"]').click()
                    until(lambda: player(a, 'Pablo')['life'] != pb['life'] or player(a, 'Pablo')['out'], 4, 'la vida de Pablo cambia')
                until(lambda: player(a, 'Pablo')['out'], 6, 'Pablo pierde')
                close_sheets(a)
                assert not G(a)['over']
                assert 'Has perdido' in pages['Pablo'].inner_text('.over')
                assert 'puedes seguir mirando' in pages['Pablo'].inner_text('.g-bar') and not pages['Pablo'].locator('.g-bar .btn').count()
            alive = [p['name'] for p in G(a)['players'] if not p['out']]
            order = []
            start_n = G(a)['turn']['n']
            for _ in range(len(alive)):
                cur = active_name(a)
                order.append(cur)
                bot_turn(pages[cur], attack=rnd > 0)
                check_views(a, everyone)
            assert len(set(order)) == len(alive), order
            if rnd >= 1:
                assert 'Pablo' not in order
            shot(pages[order[0]], f'r19-ronda{rnd + 1}')
        st = G(a)
        full = a.evaluate('window.__mesa.S.room.game.log.map((e) => e.m)')
        n_att = sum(1 for m in full if ' ataca a ' in m)
        n_blk = sum(1 for m in full if ' bloquea: ' in m)
        n_dmg = sum(1 for m in full if m.startswith('Daño de combate:'))
        print('  vidas:', {p['name']: p['life'] for p in st['players']}, 'turno', st['turn']['n'], f'· {n_att} ataques, {n_blk} bloqueos, {n_dmg} combates')
        assert n_att >= 3 and n_dmg >= 2, (n_att, n_dmg)
        assert any(p['life'] < 20 for p in st['players'] if p['name'] not in ('Pablo',))
        shot(a, 'r20-final-ana')
        shot(iker, 'r20-final-iker')
        leave(a, [b, *others, iker])

    browser.close()

if errors:
    print('ERRORES DE CONSOLA:', *errors, sep='\n')
    sys.exit(1)
print('Sin errores de consola')
print('OK')
