"""Prueba completa de las reglas en Chrome: partidas reales entre móviles conectados por WebRTC.

1. A dos jugadores con «Aplicar las reglas» (y 5: la misma partida jugando el invitado): prioridad, objetivos protegidos, guarda, responder con
   antimaleficio, estímulo, evocar, retrospectiva, convocar, excavar, afinidad, cartas que abaratan o
   encarecen, señores, equipar, auras, Pacifismo, bloqueos ilegales, niebla, regla de leyendas,
   Furnace of Rath, limpieza, fin de partida (vidas, veneno, biblioteca vacía) y devolver a la partida.
2. Commander: daño de comandante en combate y a mano.
3. Con «Aplicar las reglas» desactivado: todo se deja hacer y solo se avisa.
4. Seis jugadores con mazos distintos: varias rondas, combate entre varios, prioridad entre seis,
   un jugador eliminado; todas las vistas coherentes y sin errores.

Requiere el servidor PeerJS local y el servidor web (ver README). Uso: python3 tests/e2e/rules.py [12345]
"""
import json, os, re, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from mock_scryfall import handle
from mock_youtube import mock_youtube

BASE = os.environ.get('MESA_BASE', 'http://localhost:8080/')
SHOTS = '/tmp/shots-rules'
os.makedirs(SHOTS, exist_ok=True)
# Las cartas en inglés: las pruebas buscan las cartas por su nombre oficial (las de castellano se prueban en run.py)
NET = {'prio': True, 'peerHost': '127.0.0.1', 'peerPort': '9000', 'peerPath': '/myapp', 'peerSecure': False, 'cardLang': 'en', 'fx': False, 'prioTimer': False, 'anim': False}  # combate desde los menús (el visual se prueba en run.py)
ONLY = sys.argv[1] if len(sys.argv) > 1 else '12345'

DECK_RU = """Deck
4 Lightning Bolt
3 Burst Lightning
2 Stoke the Flames
1 Think Twice
1 Counterspell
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
12 Mountain
1 Thornwood Falls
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
    # Las pruebas juegan con «Aplicar las reglas» y «Automatizaciones» (en la app salen desactivadas por defecto)
    ctx.add_init_script("for (const k of ['reglasOn', 'autoOn']) if (localStorage.getItem('mtgprox.' + k) === null) localStorage.setItem('mtgprox.' + k, 'true')")
    ctx.add_init_script(f"localStorage.setItem('mtgprox.settings', JSON.stringify({json.dumps(dict(NET, name=name))}))")
    # Guarda los avisos que van saliendo (duran unos segundos en pantalla)
    ctx.add_init_script("""window.addEventListener('DOMContentLoaded', () => { window.__toasts = []; if (!document.getElementById('toasts')) return; new MutationObserver(() => { document.querySelectorAll('#toasts .toast').forEach((t) => { if (!t.dataset.seen) { t.dataset.seen = 1; window.__toasts.push(t.textContent); } }); }).observe(document.getElementById('toasts'), { childList: true }); });""")
    ctx.route(lambda u: '.scryfall.' in u or 'mymemory' in u or 'fonts.g' in u or 'images.unsplash.com' in u, handle)
    mock_youtube(ctx)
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
    """Pulsa un botón de la hoja abierta. Si está tras «Más acciones» (menú de una carta), lo abre antes: plegado no
    está en el árbol de accesibilidad y get_by_role no lo encuentra."""
    b = p.locator('#sheet').get_by_role('button', name=text, exact=exact).first
    try:
        b.wait_for(state='visible', timeout=1500)
    except Exception:
        more = p.locator('#sheet details.amore:not([open]) > summary')
        if more.count():
            more.first.click()
    b.click()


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


def life_btn(p, host, name):
    """Las vidas de un rival: su lado enfrente (con su pestaña, si hay varios) y el botón de su vida."""
    pid = player(host, name)['id']
    tab = p.locator(f'#app .otabs .tab[data-id="{pid}"]')
    if tab.count() and not p.locator(f'#app :is(.rival, .ophud)[data-id="{pid}"]').count():
        tab.click()
    p.wait_for_selector(f'#app :is(.rival, .ophud)[data-id="{pid}"]', timeout=4000)
    return p.locator(f'#app button.life[data-id="{pid}"]').first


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
    p.wait_for_function("!document.querySelector('#sheet.open')", timeout=5000)
    for nm, dest in from_hand:
        if p.locator(f'.hand .hcard:has(img[alt="{nm}"])').count():
            if dest == 'Al campo':
                hand_card(p, nm)
                sheet_btn(p, 'Al campo sin lanzar')
                time.sleep(0.25)
            continue
        # Se descartó: está en el cementerio
        p.locator(f'[data-a=zone][data-z=graveyard][data-id="{p.evaluate("window.__mesa.S.room.view.me")}"]').first.click()
        loc = p.locator(f'#sheet .gcard:has(img[alt="{nm}"])')
        assert loc.count(), f'{nm} no está en la biblioteca, la mano ni el cementerio de {p.name}'
        loc.first.click()
        sheet_btn(p, 'Al campo' if dest == 'Al campo' else 'A la mano')
        time.sleep(0.25)
        close_sheets(p)


def hand_card(p, name):
    # Sus acciones: clic derecho (en el móvil, pulsación larga); un toque solo la enseña en grande
    p.locator(f'.hand .hcard:has(img[alt="{name}"])').first.click(button='right')
    p.wait_for_selector('#sheet.open .card-detail', timeout=3000)


def board_card(p, name, nth=0):
    p.locator(f'.board .cd:has(img[alt="{name}"])').nth(nth).click(button='right')


def attack(p, name, expect=None):
    """Declara a una criatura como atacante. Si la app pregunta (mareo, girada, «no puede atacar»...),
    se comprueba el motivo (expect) y se hace igualmente. Devuelve el texto de la pregunta."""
    board_card(p, name)
    sheet_btn(p, 'Atacar')
    txt = ''
    try:
        p.wait_for_selector('#dialog.open', timeout=900)
        txt = p.inner_text('#dialog')
    except Exception:
        pass
    if txt:
        assert 'Hacerlo igualmente' in txt, txt
        if expect:
            assert expect in txt, txt
        p.locator('#dialog [data-x="1"]').click()
    elif expect:
        raise AssertionError(f'Se esperaba «{expect}» al atacar con {name}')
    time.sleep(0.3)
    return txt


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


def debug_state(p, tag):
    shot(p, f'FALLO-{tag}')
    print('FALLO', tag, p.evaluate("[document.querySelector('#dialog.open')?.innerText, document.querySelector('#sheet.open')?.innerText?.slice(0, 400), document.querySelector('.g-bar')?.innerText, document.querySelector('.phase')?.innerText, !!document.querySelector('.zoomv')]"), flush=True)
    print('PILA', p.evaluate("JSON.stringify((window.__mesa.S.room.view.stack || []).map((x) => [x.kind, x.srcName || x.iid, x.text || x.fxText]))"), flush=True)
    print('REGISTRO', p.evaluate("(window.__mesa.S.room.view.log || []).slice(-8).map((e) => e.m).join(' | ')"), flush=True)


def goto_phase(p, label):
    close_sheets(p)
    p.locator('.phase').click()
    try:
        p.locator('#sheet').get_by_role('button', name=label).first.click(timeout=10000)
    except Exception:
        debug_state(p, 'fase')
        raise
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


def cast_any(p, first=()):
    """Lanza la primera carta de la mano que se pueda pagar (no tierras); antes las de «first». Devuelve su nombre o None."""
    close_sheets(p)
    imgs = p.locator('.hand .hcard:not(.cant) img')
    names = [imgs.nth(i).get_attribute('alt') for i in range(imgs.count())]
    names.sort(key=lambda n: n not in first)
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
        if bar.locator('[data-a=openChoice]').count() or p.locator('#sheet [data-a=chooseKeep], #sheet [data-a=chooseDiscard], #sheet [data-a=chooseCounter]').count():
            if not p.locator('#sheet [data-a=chooseKeep], #sheet [data-a=chooseDiscard], #sheet [data-a=chooseCounter]').count():
                close_sheets(p)
                if not bar.locator('[data-a=openChoice]').count():  # ya se decidió (o se abrió sola): otra vuelta
                    continue
                bar.locator('[data-a=openChoice]').click(timeout=5000)
                time.sleep(0.2)
            if p.locator('#sheet [data-a=chooseCounter]').count():
                sheet_btn(p, 'Sí, contrarrestar')  # ¿contrarrestar? (al resolverse)
            elif p.locator('#sheet [data-a=chooseKeep]').count():
                p.locator('#sheet [data-a=chooseKeep]').last.click()
            else:
                discard(p)
            time.sleep(0.3)
            did = True
            continue
        # Repartir el daño de combate (punto 16): el reparto automático
        if p.locator('#sheet [data-a=splitGo]').count() or p.locator('#splitBar [data-a=splitOpen]').count():
            if not p.locator('#sheet [data-a=splitGo]').count():
                close_sheets(p)
                p.locator('#splitBar [data-a=splitOpen]').click()
                time.sleep(0.2)
            p.locator('#sheet [data-a=splitAuto]').click()
            p.locator('#sheet [data-a=splitGo]').click()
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
            # Un disparo puede llegar un instante después: se comprueba otra vez (pila, disparos y botones)
            time.sleep(0.35)
            st2 = G(host)
            if not st2['stack'] and not st2['trigs'] and not any(p.locator('.g-bar [data-a=passPrio]').count() for p in ps):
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
    # Con algo en la pila (p. ej. el disparo de una tierra que entra) no se puede pasar el turno: antes se resuelve
    if G(host)['stack']:
        settle(host, list(pages.values()))
        close_sheets(p)
    before = G(host)['turn']['n']
    try:
        p.get_by_role('button', name='Pasar turno', exact=True).first.click(timeout=10000)
    except Exception:
        debug_state(p, 'pasar-turno')
        raise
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
        # MESA_PRECON=n: el precon n.º n de la lista (para jugar contra rivales distintos)
        vals = p.eval_on_selector_all('select[name=deck] option[value^="precon:"]', 'os => os.map((o) => o.value)')
        first = vals[int(os.environ.get('MESA_PRECON', '0')) % len(vals)]
        print(f'    precon de {p.name if hasattr(p, "name") else "invitado"}: {first}', flush=True)
        p.select_option('select[name=deck]', value=first)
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


def import_deck(p, text, name=None):
    p.goto(BASE)
    btn(p, 'Mis mazos', exact=False)
    btn(p, 'Nuevo mazo', exact=False)
    p.fill('#importText', text)
    btn(p, 'Importar (sustituir)')
    p.wait_for_selector('.check', timeout=15000)
    p.wait_for_function("!document.querySelector('[data-a=doImport]')?.disabled", timeout=20000)
    time.sleep(0.4)
    if name:
        p.fill('[data-ch=deckName]', name)
        p.press('[data-ch=deckName]', 'Tab')
        time.sleep(0.3)
    p.goto(BASE)


def tap_until_changes(p, host, who, selector, key):
    """Pulsa un botón de la hoja de vidas/contadores y espera a que cambie el valor en el anfitrión (no se pierde ningún toque)."""
    before = player(host, who)
    p.locator(selector).first.click()
    until(lambda: player(host, who)[key] != before[key] or player(host, who)['out'] != before['out'], 4, f'cambia {key} de {who}')


def revive(host, X, Y, yid):
    """Devolver a la partida a quien ha perdido: solo puede el anfitrión (aunque sea él quien ha perdido)."""
    if host is X:
        X.wait_for_selector('#sheet [data-a=revive]')
        sheet_btn(X, 'Ha sido un error: devolver a la partida')
    else:
        # El invitado ve que ha perdido, pero no puede devolverlo
        until(lambda: 'Ha perdido' in X.inner_text('#sheet'), 5, 'el invitado ve «Ha perdido»')
        assert not X.locator('#sheet [data-a=revive]').count()
        close_sheets(X)
        close_sheets(host)
        host.locator(f'.life[data-id="{yid}"]').click()
        host.wait_for_selector('#sheet [data-a=revive]')
        sheet_btn(host, 'Ha sido un error: devolver a la partida')
    dialog(host, True)


def rules_game(host, X, Y, tag):
    """Partida de reglas: X juega (rojo-azul) y Y defiende (verde-blanco-negro). host: el móvil anfitrión."""
    XN, YN = X.name, Y.name
    make_active(host, XN, [X, Y])
    xid, yid = pid_of(host, XN), pid_of(host, YN)
    fetch(Y, [('Gladecover Scout', 'Al campo'), ('Paladin en-Vec', 'Al campo'), ('Tolarian Terror', 'Al campo'), ('Grizzly Bears', 'Al campo'), ('Grizzly Bears', 'Al campo'),
              ('Giant Spider', 'Al campo'), ('Llanowar Elves', 'Al campo'), ('Forest', 'Al campo'), ('Forest', 'Al campo'), ('Plains', 'Al campo'),
              ('Blossoming Defense', 'A la mano'), ('Fog', 'A la mano')])
    fetch(X, [('Mountain', 'Al campo')] * 7 + [('Island', 'Al campo')] * 3 + [('Plains', 'Al campo')] * 2 + [('Forest', 'Al campo'), ('Reliquary Tower', 'Al campo')]
          + [('Lightning Bolt', 'A la mano')] * 4 + [('Burst Lightning', 'A la mano')] * 2)
    check_views(host, [X, Y])

    step('Tierras: una por turno y solo en tu turno')
    fetch(X, [('Mountain', 'A la mano'), ('Mountain', 'A la mano')])
    fetch(Y, [('Forest', 'A la mano')])
    assert 'cant' not in X.locator('.hcard:has(img[alt="Mountain"])').first.get_attribute('class')
    hand_card(X, 'Mountain')
    sheet_btn(X, 'Jugar tierra')
    lands_played = lambda: host.evaluate('window.__mesa.S.room.game.players.reduce((n, p) => n + p.lands, 0)')
    until(lambda: lands_played() == 1, 5, f'{XN} juega una tierra')
    until(lambda: 'cant' in X.locator('.hcard:has(img[alt="Mountain"])').first.get_attribute('class'), 5, 'las tierras se apagan')
    hand_card(X, 'Mountain')
    sheet_btn(X, 'Jugar tierra')
    t = dialog_text(X)
    assert 'Ya has jugado tu tierra de este turno' in t and 'solo puedes jugar una tierra' in t, t
    shot(X, f'{tag}00-tierras')
    dialog(X, False)
    assert 'cant' in Y.locator('.hcard:has(img[alt="Forest"])').first.get_attribute('class')
    hand_card(Y, 'Forest')
    sheet_btn(Y, 'Jugar tierra')
    assert 'Solo puedes jugar tierras en tu turno' in dialog_text(Y)
    dialog(Y, False)
    assert lands_played() == 1

    step('Tierra que entra girada: no se endereza a mano ni da maná este turno')
    fetch(X, [('Thornwood Falls', 'Al campo')])
    until(lambda: cards(host, 'Thornwood Falls', z='battlefield') and cards(host, 'Thornwood Falls', z='battlefield')[0]['tapped'], 5, 'Thornwood Falls entra girada')
    settle(host, [X, Y])  # su disparo: ganas 1 vida
    board_card(X, 'Thornwood Falls')
    sheet_btn(X, 'Enderezar')
    t = dialog_text(X)
    assert 'Esta tierra ha entrado girada' in t and 'no se endereza ni da maná' in t, t
    shot(X, f'{tag}00a-tierra-girada')
    dialog(X, False)
    time.sleep(0.3)
    close_sheets(X)
    assert cards(host, 'Thornwood Falls', z='battlefield')[0]['tapped']

    step('Momento: las criaturas, en tu turno; los instantáneos, cuando sea')
    fetch(Y, [('Grizzly Bears', 'A la mano')])
    fetch(X, [('Goblin Guide', 'A la mano')])
    until(lambda: 'cant' in Y.locator('.hcard:has(img[alt="Grizzly Bears"])').first.get_attribute('class'), 5, 'criatura apagada fuera de tu turno')
    assert 'cant' not in Y.locator('.hcard:has(img[alt="Fog"])').first.get_attribute('class'), 'los instantáneos se pueden lanzar'
    hand_card(Y, 'Grizzly Bears')
    sheet_btn(Y, 'Lanzar')
    t = dialog_text(Y)
    assert 'No es tu turno' in t and 'Las criaturas solo se lanzan en tu turno (salvo que tengan destello)' in t, t
    shot(Y, f'{tag}00b-momento')
    dialog(Y, False)
    time.sleep(0.3)
    assert not G(host)['stack']

    step('Prioridad: sin ella se pregunta y, si se fuerza, se avisa a todos')
    cast_at(X, 'Lightning Bolt', YN)
    until(lambda: Y.locator('.g-bar [data-a=passPrio]').count(), 8, f'{YN} recibe la prioridad')
    # Una criatura, sin la prioridad y con algo en la pila: las dos cosas en la misma pregunta
    hand_card(X, 'Goblin Guide')
    sheet_btn(X, 'Lanzar')
    t = dialog_text(X)
    assert 'No tienes la prioridad' in t and 'Las criaturas se lanzan con la pila vacía' in t, t
    dialog(X, False)
    hand_card(X, 'Lightning Bolt')
    sheet_btn(X, 'Lanzar')
    assert 'No tienes la prioridad' in dialog_text(X)
    shot(X, f'{tag}01-prioridad')
    dialog(X, True)
    X.wait_for_selector('#sheet .fxl')
    assert 'No tienes la prioridad' in X.inner_text('#sheet')
    chip(X, YN).click()
    sheet_btn(X, 'Lanzar')
    until(lambda: G(host)['stack'] == 2, 6, 'dos rayos en la pila')
    assert f'{XN} lanza Lightning Bolt sin tener la prioridad' in logs(host)
    settle(host, [X, Y])
    assert player(host, YN)['life'] == 14

    step('Objetivos protegidos: antimaleficio, protección y guarda')
    hand_card(X, 'Lightning Bolt')
    sheet_btn(X, 'Lanzar')
    X.wait_for_selector('#sheet .fxl')
    g = chip(X, 'Gladecover Scout')
    assert 'dim' in g.get_attribute('class') and 'antimaleficio' in g.inner_text(), g.inner_text()
    pal = chip(X, 'Paladin en-Vec')
    assert 'dim' in pal.get_attribute('class') and 'protección contra el rojo' in pal.inner_text(), pal.inner_text()
    assert 'guarda' in chip(X, 'Tolarian Terror').inner_text()
    shot(X, f'{tag}02-objetivos')
    g.click()
    sheet_btn(X, 'Lanzar')
    assert 'tiene antimaleficio' in dialog_text(X)
    shot(X, f'{tag}03-objetivo-protegido')
    dialog(X, False)
    tapped = lambda: len([c for c in cards(host, owner=xid, z='battlefield') if c['tapped']])
    before = tapped()
    chip(X, 'Tolarian Terror').click()
    sheet_btn(X, 'Lanzar')
    until(lambda: G(host)['stack'] == 1, 6, 'rayo a Tolarian Terror')
    assert tapped() - before == 3, 'el rayo y la guarda {2} se pagan girando tres tierras'
    settle(host, [X, Y])
    assert cards(host, 'Tolarian Terror', z='battlefield')[0]['dmg'] == 3

    step('Responder con antimaleficio: el hechizo no se resuelve')
    hand_card(X, 'Burst Lightning')
    sheet_btn(X, 'Lanzar')
    X.wait_for_selector('#sheet [data-ch=payKick]')
    shot(X, f'{tag}04-pago-estimulo')
    sheet_btn(X, 'Seguir')
    X.wait_for_selector('#sheet .fxl')
    chip(X, 'Grizzly Bears').click()
    sheet_btn(X, 'Lanzar')
    until(lambda: Y.locator('.g-bar [data-a=respond]').count(), 8, f'{YN} puede responder')
    btn(Y, 'Responder')
    Y.locator('#sheet [data-a=respCast]:has(img[alt="Blossoming Defense"])').first.click()
    Y.wait_for_selector('#sheet .fxl')
    chip(Y, 'Grizzly Bears').click()
    sheet_btn(Y, 'Lanzar')
    settle(host, [X, Y])
    assert 'Burst Lightning no se resuelve' in logs(host), logs(host)[-600:]
    assert len(cards(host, 'Grizzly Bears', z='battlefield')) == 2
    until(lambda: pt_badge(Y, 'Grizzly Bears') == '4/4', 5, f'Grizzly Bears 4/4 en el móvil de {YN}')

    step('Contrarrestar: al resolverse, quien contrarresta confirma')
    untap_all(X)
    untap_all(Y)
    fetch(X, [('Counterspell', 'A la mano')])
    fetch(Y, [('Blossoming Defense', 'A la mano')])
    cast_at(Y, 'Blossoming Defense', 'Gladecover Scout')
    until(lambda: X.locator('.g-bar [data-a=respond]').count(), 8, f'{XN} puede responder')
    btn(X, 'Responder')
    X.locator('#sheet [data-a=respCast]:has(img[alt="Counterspell"])').first.click()
    X.wait_for_selector('#sheet .fxl')
    if 'on' not in (chip(X, 'Blossoming Defense').get_attribute('class') or ''):  # si es el único, ya viene elegido
        chip(X, 'Blossoming Defense').click()
    sheet_btn(X, 'Lanzar')
    until(lambda: Y.locator('.g-bar [data-a=passPrio]').count(), 8, f'{YN} recibe la prioridad')
    Y.locator('.g-bar [data-a=passPrio]').click()
    until(lambda: X.locator('.g-bar [data-a=passPrio], #sheet [data-a=chooseCounter]').count(), 8, f'{XN} pasa o decide')
    if X.locator('.g-bar [data-a=passPrio]').count():
        X.locator('.g-bar [data-a=passPrio]').click()
    # Se va a resolver Counterspell: a X se le pregunta; Y ve que espera
    X.wait_for_selector('#sheet [data-a=chooseCounter]', timeout=8000)
    assert '¿Contrarrestas Blossoming Defense?' in X.inner_text('#sheet'), X.inner_text('#sheet')
    until(lambda: 'decida si contrarresta Blossoming Defense' in Y.inner_text('.g-bar'), 6, f'{YN} espera la decisión')
    shot(X, f'{tag}04b-contrarrestar')
    sheet_btn(X, 'Sí, contrarrestar')
    settle(host, [X, Y])
    assert 'contrarresta Blossoming Defense' in logs(host), logs(host)[-500:]
    assert cards(host, 'Counterspell', z='graveyard') and not cards(host, 'Blossoming Defense', z='stack')

    step('Estímulo: {4} más')
    untap_all(X)
    hand_card(X, 'Burst Lightning')
    sheet_btn(X, 'Lanzar')
    X.locator('#sheet [data-ch=payKick]').check()
    time.sleep(0.2)
    assert 'girando' in X.inner_text('#sheet .check')
    sheet_btn(X, 'Seguir')
    X.wait_for_selector('#sheet .fxl')
    assert 'estímulo' in X.inner_text('#sheet')
    chip(X, YN).click()
    sheet_btn(X, 'Lanzar')
    settle(host, [X, Y])
    assert f'{XN} lanza Burst Lightning con estímulo {{4}}' in logs(host)
    assert player(host, YN)['life'] == 12
    assert 'If Burst Lightning was kicked' in logs(host)  # el «si se pagó el estímulo» se hace a mano

    step('Evocar: entra, roba dos y se sacrifica')
    untap_all(X)
    fetch(X, [('Mulldrifter', 'A la mano')])
    hand_n = player(host, XN)['hand']
    hand_card(X, 'Mulldrifter')
    sheet_btn(X, 'Lanzar')
    X.locator('#sheet [data-ch=payEvoke]').check()
    time.sleep(0.2)
    shot(X, f'{tag}05-evocar')
    sheet_btn(X, 'Seguir')
    settle(host, [X, Y])
    zs = [c['z'] for c in cards(host, 'Mulldrifter')]
    assert 'graveyard' in zs and 'battlefield' not in zs, zs
    assert player(host, XN)['hand'] == hand_n - 1 + 2
    assert 'Se sacrifica (evocar)' in logs(host)
    # El disparo de Mulldrifter («al entrar, roba dos»): a su dueño, un aviso corto; al rival, arriba y con el
    # texto de la carta para que pueda comprobarlo (sin botones)
    until(lambda: any(t.startswith('Disparo') and 'Mulldrifter' in t for t in X.evaluate('window.__toasts')), 6, f'aviso del disparo en el móvil de {XN}')
    until(lambda: any(t.startswith('Mulldrifter |') and 'When Mulldrifter enters' in t for t in (Y.evaluate('window.__trigNotes') or [])), 6, f'el rival {YN} ve el disparo con su texto')

    step('Retrospectiva y Goblin Electromancer (abarata)')
    untap_all(X)
    fetch(X, [('Think Twice', 'A la mano'), ('Goblin Electromancer', 'Al campo')])
    hand_card(X, 'Think Twice')
    sheet_btn(X, 'Lanzar')
    X.wait_for_selector('#sheet .fxl')
    assert 'Goblin Electromancer −1' in X.inner_text('#sheet'), X.inner_text('#sheet')
    sheet_btn(X, 'Lanzar')
    settle(host, [X, Y])
    X.locator(f'[data-a=zone][data-z=graveyard][data-id="{X.evaluate("window.__mesa.S.room.view.me")}"]').first.click()
    X.locator('#sheet .gcard:has(img[alt="Think Twice"])').first.click()
    sheet_btn(X, 'Lanzar')
    X.wait_for_selector('#sheet .fxl')
    assert 'retrospectiva' in X.inner_text('#sheet')
    shot(X, f'{tag}06-retrospectiva')
    sheet_btn(X, 'Lanzar')
    settle(host, [X, Y])
    assert 'exile' in [c['z'] for c in cards(host, 'Think Twice')]

    step('Convocar: dos criaturas pagan {R}{R}')
    untap_all(X)
    fetch(X, [('Stoke the Flames', 'A la mano'), ('Goblin Guide', 'Al campo'), ('Boggart Brute', 'Al campo')])
    hand_card(X, 'Stoke the Flames')
    sheet_btn(X, 'Lanzar')
    X.wait_for_selector('#sheet [data-a=payConv]')
    chip(X, 'Goblin Guide').click()
    chip(X, 'Boggart Brute').click()
    time.sleep(0.2)
    assert 'convocando con Goblin Guide, Boggart Brute' in X.inner_text('#sheet .check'), X.inner_text('#sheet .check')
    shot(X, f'{tag}07-convocar')
    sheet_btn(X, 'Seguir')
    X.wait_for_selector('#sheet .fxl')
    chip(X, YN).click()
    sheet_btn(X, 'Lanzar')
    settle(host, [X, Y])
    assert cards(host, 'Goblin Guide', z='battlefield')[0]['tapped'] and cards(host, 'Boggart Brute', z='battlefield')[0]['tapped']
    assert player(host, YN)['life'] == 8

    step('Excavar: el cementerio paga el genérico')
    untap_all(X)
    fetch(X, [('Treasure Cruise', 'A la mano')])
    exiled = len(cards(host, z='exile', owner=xid))
    hand_card(X, 'Treasure Cruise')
    sheet_btn(X, 'Lanzar')
    X.wait_for_selector('#sheet [data-a=payDelve]')
    for i in range(X.locator('#sheet [data-a=payDelve]').count()):
        X.locator('#sheet [data-a=payDelve]').nth(i).click()
        time.sleep(0.08)
    shot(X, f'{tag}08-excavar')
    sheet_btn(X, 'Seguir')
    X.wait_for_selector('#sheet .fxl')
    sheet_btn(X, 'Lanzar')
    settle(host, [X, Y])
    assert len(cards(host, z='exile', owner=xid)) - exiled >= 4
    assert 'excava' in logs(host)

    step('Afinidad por los artefactos')
    fetch(X, [('Ornithopter', 'Al campo'), ('Ornithopter', 'Al campo'), ('Sol Ring', 'Al campo'), ('Bonesplitter', 'Al campo'), ('Frogmite', 'A la mano')])
    assert 'cant' not in X.locator('.hcard:has(img[alt="Frogmite"])').first.get_attribute('class')
    hand_card(X, 'Frogmite')
    sheet_btn(X, 'Lanzar')
    settle(host, [X, Y])
    assert 'afinidad −4' in logs(host)
    assert cards(host, 'Frogmite', z='battlefield')

    step('Thalia encarece; Electromancer abarata')
    fetch(Y, [('Thalia, Guardian of Thraben', 'Al campo')])
    untap_all(X)
    hand_card(X, 'Lightning Bolt')
    sheet_btn(X, 'Lanzar')
    X.wait_for_selector('#sheet .fxl')
    txt = X.inner_text('#sheet')
    assert 'Thalia, Guardian of Thraben +1' in txt and 'Goblin Electromancer −1' in txt, txt
    close_sheets(X)

    step('Señores, Glorious Anthem, equipar y auras')
    fetch(X, [('Goblin King', 'Al campo'), ('Krenko, Mob Boss', 'Al campo'), ('Rancor', 'A la mano'), ('Pacifism', 'A la mano'), ('Serra Angel', 'Al campo')])
    until(lambda: pt_badge(X, 'Goblin Guide') == '3/3', 5, 'Goblin Guide 3/3 con Goblin King')
    assert pt_badge(X, 'Boggart Brute') == '4/3'
    fetch(Y, [('Glorious Anthem', 'Al campo')])
    until(lambda: pt_badge(Y, 'Grizzly Bears', 1) == '3/3', 5, 'Grizzly Bears 3/3 con Glorious Anthem')
    untap_all(X)
    board_card(X, 'Bonesplitter')
    X.locator('#sheet [data-a=gAct]').first.click()
    X.wait_for_selector('#sheet .fxl')
    chip(X, 'Goblin Guide').click()
    sheet_btn(X, 'Activar')
    settle(host, [X, Y])
    assert cards(host, 'Bonesplitter', z='battlefield')[0]['attach'] == cards(host, 'Goblin Guide', z='battlefield')[0]['iid']
    until(lambda: pt_badge(X, 'Goblin Guide') == '5/3', 5, 'Goblin Guide 5/3 equipada')
    assert 'Goblin Guide' in X.locator('.board .cd:has(img[alt="Bonesplitter"]) .on').inner_text()
    cast_at(X, 'Rancor', 'Krenko, Mob Boss')
    settle(host, [X, Y])
    assert cards(host, 'Rancor', owner=xid, z='battlefield')[0]['attach'] == cards(host, 'Krenko, Mob Boss', z='battlefield')[0]['iid']
    until(lambda: pt_badge(X, 'Krenko, Mob Boss') == '6/4', 5, 'Krenko 6/4 (rey y Rancor)')
    board_card(X, 'Krenko, Mob Boss')
    det = X.inner_text('#sheet')
    assert 'arrollar' in det and 'Rancor' in det, det
    shot(X, f'{tag}09-krenko')
    close_sheets(X)
    cast_at(X, 'Pacifism', 'Giant Spider')
    settle(host, [X, Y])
    shot(X, f'{tag}10-mesa')

    step('Combate: bloqueos ilegales (volar, amenaza, Pacifismo) y niebla')
    untap_all(X)
    goto_phase(X, 'Declarar atacantes')
    attack(X, 'Serra Angel', 'mareo de invocación')  # llegó este turno (la prueba la pone en el campo)
    attack(X, 'Boggart Brute', 'mareo de invocación')
    assert not attack(X, 'Goblin Guide'), 'Goblin Guide tiene prisa: ataca sin preguntar'
    cast_at(Y, 'Fog')
    settle(host, [X, Y])
    btn(X, 'Ir a bloqueos')
    Y.wait_for_selector('#sheet .att-h', timeout=8000)
    bears_vs_angel = chip(Y, 'Grizzly Bears', 'Serra Angel').inner_text()
    assert 'no puede' in bears_vs_angel and 'vuela' in bears_vs_angel, bears_vs_angel
    assert 'no puede bloquear' in chip(Y, 'Giant Spider', 'Goblin Guide').inner_text()
    shot(Y, f'{tag}11-bloqueos')
    chip(Y, 'Grizzly Bears', 'Boggart Brute').click()
    time.sleep(0.2)
    assert 'amenaza' in Y.inner_text('#sheet')
    sheet_btn(Y, 'Confirmar bloqueos')
    assert 'amenaza' in dialog_text(Y)
    shot(Y, f'{tag}12-bloqueo-ilegal')
    dialog(Y, False)
    chip(Y, 'Llanowar Elves', 'Boggart Brute').click()
    chip(Y, 'Paladin en-Vec', 'Goblin Guide').click()
    # Vista previa del daño de ese bloqueo: con la niebla de este turno no se hacen daño
    pv = Y.locator('#sheet li:has(.att-h:has-text("Goblin Guide")) .blk-prev').inner_text()
    assert 'Paladin en-Vec' in pv and 'niebla' in pv and 'muere' not in pv, pv
    chip(Y, 'Gladecover Scout', 'Serra Angel').click()
    sheet_btn(Y, 'Confirmar bloqueos')
    assert 'vuela' in dialog_text(Y)
    dialog(Y, True)
    until(lambda: 'Daño' in phase_name(X), 8, 'daño de combate')
    L = logs(host)
    assert 'bloquea a Serra Angel con Gladecover Scout, que no puede: vuela' in L, L[-800:]
    assert 'se previene todo (niebla)' in L
    assert player(host, YN)['life'] == 8
    assert len(cards(host, 'Grizzly Bears', z='battlefield')) == 2

    step('Regla de leyendas: el Rancor de la que se va también se va')
    goto_phase(X, 'Principal 2')
    fetch(X, [('Krenko, Mob Boss', 'Al campo')])
    until(lambda: X.locator('.g-bar [data-a=openChoice]').count() or X.locator('#sheet [data-a=chooseKeep]').count(), 6, 'elección de leyenda')
    if not X.locator('#sheet [data-a=chooseKeep]').count():
        X.locator('.g-bar [data-a=openChoice]').click()
    assert 'Regla de leyendas' in X.inner_text('#sheet')
    shot(X, f'{tag}13-leyendas')
    X.locator('#sheet [data-a=chooseKeep]').nth(1).click()
    until(lambda: len(cards(host, 'Krenko, Mob Boss', z='battlefield')) == 1, 6, 'una sola Krenko')
    assert [c['z'] for c in cards(host, 'Rancor', owner=xid)] == ['graveyard']
    assert 'Rancor va al cementerio' in logs(host)

    step('Furnace of Rath dobla el daño')
    fetch(X, [('Furnace of Rath', 'Al campo')])
    untap_all(X)
    cast_at(X, 'Lightning Bolt', YN)
    settle(host, [X, Y])
    assert player(host, YN)['life'] == 2

    step(f'Limpieza: Reliquary Tower no obliga a descartarse; {YN} sí')
    # Las que hagan falta para pasar de 7 (la mano de antes depende de la partida)
    need = max(3, 8 - player(host, XN)['hand'])
    fetch(X, [('Mountain', 'A la mano')] * need + [('Island', 'A la mano')] * need)
    assert player(host, XN)['hand'] > 7, player(host, XN)['hand']
    end_turn(host, X)
    assert active_name(host) == YN
    fetch(Y, [('Forest', 'A la mano')] * 3)
    # Al principio del turno, «Lanzar» una criatura y «Jugar tierra» ofrecen pasar a la fase principal
    assert phase_name(Y) == 'Mantenimiento'
    assert 'cant' not in Y.locator('.hcard:has(img[alt="Grizzly Bears"])').first.get_attribute('class')
    hand_card(Y, 'Grizzly Bears')
    sheet_btn(Y, 'Lanzar')
    t = dialog_text(Y)
    assert 'Aún no estás en tu fase principal' in t and 'Ir y lanzarla' in t, t
    shot(Y, f'{tag}14a0-ir-y-lanzarla')
    dialog(Y, False)
    assert phase_name(Y) == 'Mantenimiento'
    hand_card(Y, 'Forest')
    sheet_btn(Y, 'Jugar tierra')
    assert 'Aún no estás en tu fase principal' in dialog_text(Y)
    shot(Y, f'{tag}14a-ir-y-jugarla')
    dialog(Y, True)
    until(lambda: phase_name(Y) == 'Principal 1' and Y.evaluate('window.__mesa.S.room.view.players.find((p) => p.id === window.__mesa.S.room.view.me).lands') == 1, 6, f'{YN} en principal 1 con su tierra jugada')
    # Girar una criatura de maná añade su maná a la reserva (Llanowar Elves)
    pool_g = lambda: host.evaluate(f"window.__mesa.S.room.game.players.find((p) => p.name === '{YN}').pool.G")
    g0 = pool_g()
    board_card(Y, 'Llanowar Elves')
    shot(Y, f'{tag}14a1-elfo')
    sheet_btn(Y, 'Girar y añadir su maná')
    until(lambda: pool_g() == g0 + 1, 5, 'el maná de Llanowar Elves en la reserva')
    btn(Y, 'Pasar turno')
    Y.wait_for_selector('#sheet [data-a=chooseDiscard]', timeout=8000)
    shot(Y, f'{tag}14-descarte')
    if host is X:
        # El invitado no decide: el anfitrión sigue sin esperar y se descarta solo de las últimas que robó
        close_sheets(Y)
        until(lambda: X.locator('.g-bar [data-a=forceChoice]').count(), 6, 'botón Seguir del anfitrión')
        assert 'se descarte' in X.inner_text('.g-bar')
        X.locator('.g-bar [data-a=forceChoice]').click()
        dialog(X, True)
    else:
        # El que se descarta es el anfitrión: el invitado, que no juega este turno, solo espera
        until(lambda: 'se descarte' in X.inner_text('.g-bar'), 6, f'{XN} espera el descarte')
        assert not X.locator('.g-bar [data-a=forceChoice]').count()
        discard(Y)
    until(lambda: active_name(host) == XN, 6, f'turno de {XN}')
    assert player(host, YN)['hand'] == 7
    assert 'se descarta de' in logs(host)
    check_views(host, [X, Y])
    goto_phase(X, 'Principal 1')

    step('Jugador con antimaleficio (Leyline of Sanctity)')
    fetch(Y, [('Leyline of Sanctity', 'Al campo')])
    fetch(X, [('Burst Lightning', 'A la mano'), ('Stoke the Flames', 'A la mano')])
    hand_card(X, 'Burst Lightning')
    sheet_btn(X, 'Lanzar')
    sheet_btn(X, 'Seguir')  # hoja de pago (estímulo)
    X.wait_for_selector('#sheet .fxl')
    lc = chip(X, YN)
    assert 'dim' in lc.get_attribute('class') and 'antimaleficio (Leyline of Sanctity)' in lc.inner_text(), lc.inner_text()
    close_sheets(X)

    step('Habilidad activada sin la prioridad: se pregunta')
    hand_card(X, 'Stoke the Flames')
    sheet_btn(X, 'Lanzar')
    sheet_btn(X, 'Seguir')  # hoja de pago (convocar), sin convocar
    X.wait_for_selector('#sheet .fxl')
    chip(X, 'Llanowar Elves').click()
    sheet_btn(X, 'Lanzar')
    until(lambda: Y.locator('.g-bar [data-a=passPrio]').count(), 8, f'prioridad de {YN}')
    board_card(X, 'Krenko, Mob Boss')
    X.locator('#sheet [data-a=gAct]').first.click()
    assert 'No tienes la prioridad' in dialog_text(X)
    dialog(X, False)
    close_sheets(X)
    settle(host, [X, Y])
    assert cards(host, 'Llanowar Elves', z='graveyard')

    step('Anexar a mano: Bonesplitter pasa a Boggart Brute')
    board_card(X, 'Bonesplitter')
    sheet_btn(X, 'Anexar a otra…')
    chip(X, 'Boggart Brute').click()
    until(lambda: cards(host, 'Bonesplitter', z='battlefield')[0]['attach'] == cards(host, 'Boggart Brute', z='battlefield')[0]['iid'], 6, 'Bonesplitter en Boggart Brute')
    assert 'anexa Bonesplitter a Boggart Brute' in logs(host)

    step('Protección contra el rojo previene el daño de combate')
    board_card(X, 'Furnace of Rath')  # sin Furnace, para que Krenko aguante el golpe del paladín
    sheet_btn(X, 'Al cementerio')
    goto_phase(X, 'Declarar atacantes')
    attack(X, 'Krenko, Mob Boss')
    btn(X, 'Ir a bloqueos')
    Y.wait_for_selector('#sheet .att-h', timeout=8000)
    chip(Y, 'Paladin en-Vec', 'Krenko').click()
    sheet_btn(Y, 'Confirmar bloqueos')
    until(lambda: 'Daño' in phase_name(X), 8, 'daño')
    assert cards(host, 'Paladin en-Vec', z='battlefield')[0]['dmg'] == 0
    assert cards(host, 'Krenko, Mob Boss', z='battlefield')[0]['dmg'] == 3
    assert 'Paladin en-Vec tiene protección contra el rojo' in logs(host), logs(host)[-500:]
    end_turn(host, X)

    step('Infectar en combate da veneno (con el +1/+1 del himno); Pacifismo no deja atacar (se pregunta)')
    fetch(Y, [('Plague Stinger', 'Al campo')])
    goto_phase(Y, 'Declarar atacantes')
    attack(Y, 'Plague Stinger', 'mareo de invocación')
    txt = attack(Y, 'Giant Spider', 'Giant Spider no puede atacar')
    assert 'Ahora no puedes atacar' not in txt
    until(lambda: 'ataca con Giant Spider, que no puede atacar' in logs(host), 5, 'aviso de Pacifismo en el registro')
    board_card(Y, 'Giant Spider')
    sheet_btn(Y, 'Retirar del ataque')
    life_before = player(host, XN)['life']
    btn(Y, 'Ir a bloqueos')
    X.wait_for_selector('#sheet .att-h', timeout=8000)
    sheet_btn(X, 'No bloquear: recibir el daño')
    until(lambda: player(host, XN)['poison'] == 2, 8, f'{XN} con 2 de veneno (Plague Stinger 2/2 con Glorious Anthem)')
    assert player(host, XN)['life'] == life_before
    end_turn(host, Y)
    check_views(host, [X, Y])

    step('Fin de partida por vidas y devolver a la partida')
    close_sheets(X)
    X.locator(f'.life[data-id="{yid}"]').click()
    X.locator('#sheet [data-a=pAdj][data-k=life][data-d="-5"]').click()
    until(lambda: player(host, YN)['out'], 6, f'{YN} pierde')
    assert '0 vidas' in player(host, YN)['lost'] or 'vidas' in player(host, YN)['lost']
    until(lambda: '¡Has ganado la partida!' in X.inner_text('.over'), 6, f'banner de {XN}')
    until(lambda: f'{XN} gana la partida' in Y.inner_text('.over'), 6, f'banner de {YN}')
    shot(X, f'{tag}15-ganado')
    shot(Y, f'{tag}15-perdido')
    revive(host, X, Y, yid)
    until(lambda: not player(host, YN)['out'] and not G(host)['over'], 6, f'{YN} vuelve')
    assert player(host, YN)['life'] == 1
    until(lambda: not Y.locator('.over').count(), 6, 'sin banner')

    step('Fin de partida por veneno')
    close_sheets(X)
    X.locator(f'.life[data-id="{yid}"]').click()
    for _ in range(10):
        tap_until_changes(X, host, YN, '#sheet [data-a=pAdj][data-k=poison][data-d="1"]', 'poison')
    until(lambda: player(host, YN)['out'], 6, f'{YN} pierde por veneno')
    assert 'veneno' in player(host, YN)['lost']
    revive(host, X, Y, yid)
    until(lambda: not player(host, YN)['out'], 6, f'{YN} vuelve')
    close_sheets(X)
    close_sheets(host)

    step('Fin de partida por robar con la biblioteca vacía')
    Y.locator('.zone.lib').first.click()
    sheet_btn(Y, 'Moler…')
    Y.fill('#dialog input', '99')
    dialog(Y, True)
    until(lambda: player(host, YN)['lib'] == 0, 6, 'biblioteca vacía')
    btn(Y, 'Robar carta')
    # No es su paso de robar: se pregunta (como si una carta le hiciera robar) y roba igualmente
    t = dialog_text(Y)
    assert 'No te toca robar' in t and 'Robar igualmente' in t, t
    shot(Y, f'{tag}15c-robar')
    dialog(Y, True)
    until(lambda: player(host, YN)['out'], 6, f'{YN} pierde por robar')
    assert 'biblioteca vacía' in player(host, YN)['lost']
    assert G(host)['over']['winner'] == xid
    until(lambda: 'gana la partida' in Y.inner_text('.over'), 6, f'{YN} ve que ha perdido')
    # Abajo solo queda ver las estadísticas (que se abren solas al terminar)
    assert 'Partida terminada' in Y.inner_text('.g-bar') and [x.get_attribute('data-a') for x in Y.locator('.g-bar .btn').all()] == ['statsOpen']
    until(lambda: Y.locator('#sheet .sc-ps').count() == 1, 5, f'{YN} ve las estadísticas al acabar')
    close_sheets(Y)
    shot(Y, f'{tag}16-biblioteca')




def step(msg):
    print(f'· {msg}', flush=True)


# ===================================================================================
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
    a = ctx_page(browser, 'Ana')
    b = ctx_page(browser, 'Luis')
    import_deck(a, DECK_RU, 'Rojo-azul')
    import_deck(a, DECK_GWB, 'Verde-blanco-negro')
    import_deck(a, DECK_CMD)
    import_deck(b, DECK_GWB, 'Verde-blanco-negro')
    import_deck(b, DECK_RU, 'Rojo-azul')

    # ---------------------------------------------------------------- 1. A dos con reglas (juega el anfitrión)
    if '1' in ONLY:
        step('Partida 1: Ana (anfitriona, rojo-azul) juega contra Luis (invitado, verde-blanco-negro), con reglas')
        code = create_room(a, 'Rojo-azul (60)')
        join(b, code, 'Verde-blanco-negro (60)')
        assert 'reglas aplicadas' in a.inner_text('main')
        start(a, [a, b])
        rules_game(a, a, b, 'r')
        leave(a, [b])

    # ---------------------------------------------------------------- 5. Lo mismo, jugando el invitado
    if '5' in ONLY:
        step('Partida 5: los papeles al revés: Luis (invitado, rojo-azul) juega contra Ana (anfitriona)')
        code = create_room(a, 'Verde-blanco-negro (60)')
        join(b, code, 'Rojo-azul (60)')
        start(a, [a, b])
        rules_game(a, b, a, 'g')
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
        # Tu zona de mando (en vertical se ven las dos: la del rival va antes)
        a.locator(f'[data-z=command][data-id="{a.evaluate("window.__mesa.S.room.view.me")}"]').first.click()
        a.locator('#sheet .gcard').first.click()
        sheet_btn(a, 'Lanzar')
        settle(a, [a, b])
        assert cards(a, 'Krenko, Mob Boss', z='battlefield')
        goto_phase(a, 'Declarar atacantes')
        attack(a, 'Krenko, Mob Boss', 'mareo de invocación')  # se acaba de lanzar
        btn(a, 'Ir a bloqueos')
        handle_pending(b)
        until(lambda: player(a, 'Luis')['life'] == 37, 8, 'Krenko hace 3 de comandante')
        assert '3 de comandante' in logs(a)
        close_sheets(a)
        life_btn(a, a, 'Luis').click()
        for _ in range(18):
            tap_until_changes(a, a, 'Luis', '#sheet [data-a=cmdAdj][data-d="1"]', 'life')
        until(lambda: player(a, 'Luis')['out'], 6, 'Luis pierde por daño de comandante')
        assert 'comandante' in player(a, 'Luis')['lost'] and player(a, 'Luis')['life'] == 19
        shot(a, 'r17-comandante')
        leave(a, [b])

    # ---------------------------------------------------------------- 3. Reglas desactivadas
    if '3' in ONLY:
        step('Partida 3: sin «Aplicar las reglas»: todo se avisa y se deja hacer')
        code = create_room(a, 'Rojo-azul (60)', rules=False)
        join(b, code, 'Verde-blanco-negro (60)')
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
        assert not attack(a, 'Serra Angel'), 'sin «Aplicar las reglas» no se pregunta: solo se avisa'
        btn(a, 'Ir a bloqueos')
        b.wait_for_selector('#sheet .att-h', timeout=8000)
        chip(b, 'Grizzly Bears', 'Serra Angel').click()
        sheet_btn(b, 'Confirmar bloqueos')
        time.sleep(0.4)
        assert not b.locator('#dialog.open').count()
        until(lambda: 'que no puede: vuela' in logs(a), 6, 'aviso del bloqueo')
        close_sheets(a)
        life_btn(a, a, 'Luis').click()
        for _ in range(4):
            tap_until_changes(a, a, 'Luis', '#sheet [data-a=pAdj][data-k=life][data-d="-5"]', 'life')
        until(lambda: player(a, 'Luis')['life'] <= 0, 6, 'Luis a 0')
        time.sleep(0.4)
        # Quedarse a 0 vidas se aplica siempre, también sin «Aplicar las reglas»: Luis pierde y gana Ana
        until(lambda: player(a, 'Luis')['out'], 6, 'Luis debería perder a 0 vidas')
        until(lambda: a.evaluate("window.__mesa.S.room.view.over?.winner") == pid_of(a, 'Ana'), 6, 'la partida debería acabar')
        close_sheets(a)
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
        code = create_room(a, 'Rojo-azul (60)')
        join(b, code, 'Verde-blanco-negro (60)')
        for p in others:
            join(p, code, 'Mazo nuevo (60)')
        join(iker, code, precon=True)
        everyone = [a, b, *others, iker]
        assert 'reglas aplicadas' in a.inner_text('main')
        start(a, everyone)
        # En esta partida todos juegan con el combate visual (tocar para atacar y bloquear, flechas)
        for q in everyone:
            q.evaluate("() => { const k = 'mtgprox.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.fx = true; localStorage.setItem(k, JSON.stringify(s)); }")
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
                # Antes las criaturas, para que haya combates
                creatures = {c['name'] for c in cards(a, z='hand', owner=pid) if 'Creature' in c['type']}
                nm = cast_any(p, creatures)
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
                        # Combate visual: tocar la criatura la declara atacante
                        board.first.click()
                        time.sleep(0.3)
                        if p.locator('#dialog.open').count():
                            # p. ej. tiene Pacifismo encima: la app lo dice y el jugador no ataca con ella
                            why = p.inner_text('#dialog')
                            assert 'no puede atacar' in why, why
                            dialog(p, False)
                            did.append(f'{c["name"]} no puede atacar')
                            continue
                        if p.locator('#sheet [data-a=attTo]').count():
                            # cada atacante va contra un rival distinto
                            opts = p.locator('#sheet [data-a=attTo]')
                            k = (len(did) + rnd_n[0]) % opts.count()
                            did.append(f'{c["name"]} ataca a {opts.nth(k).inner_text().splitlines()[0]}')
                            opts.nth(k).click()
                            rnd_n[0] += 1
                            time.sleep(0.3)
                    attacking = [c for c in cards(a, z='battlefield') if c['ctrl'] == pid and c['att']]
                    if attacking:
                        # Cada atacante se eleva y tiene su flecha naranja
                        try:
                            until(lambda: p.locator('#fxArrows path.arr.att').count() >= 1, 4, 'flecha de ataque')
                        except AssertionError:
                            shot(p, 'FAIL-flecha')
                            print('    atacantes', [(c['name'], c.get('attTo')) for c in attacking], 'chips', p.inner_text('.players')[:200])
                            raise
                        assert p.locator('.board .cd.att.lev').count() >= 1
                        fx_stats['att'] += len(attacking)
                    if attacking and p.get_by_role('button', name='Ir a bloqueos').count():
                        btn(p, 'Ir a bloqueos')
                        time.sleep(0.6)
                        for q in everyone:
                            if q is p or not q.locator('.g-bar [data-a=fxBlkGo]').count():
                                continue
                            close_sheets(q)
                            # Ve arriba a quien le ataca y sus bloqueadoras brillan
                            assert q.locator('.incoming .cd.att').count() >= 1
                            mine = q.locator('.board .brow:not(.incoming .brow) .cd.can-blk')
                            blocked = False
                            if mine.count():
                                mine.first.click()
                                time.sleep(0.25)
                                if not q.locator('.cd.blkp').count():
                                    q.locator('.incoming .cd.att').first.click()
                                    time.sleep(0.25)
                                until(lambda: q.locator('#fxArrows path.arr.plan').count() >= 1, 4, 'flecha de bloqueo')
                                q.locator('.g-bar [data-a=fxBlkGo]').click()
                                time.sleep(0.3)
                                if q.locator('#dialog.open').count():
                                    # bloqueo ilegal (volar, amenaza…): no se hace y no bloquea
                                    dialog(q, False)
                                    q.locator('.cd.blkp').first.click()
                                    time.sleep(0.2)
                                    q.locator('.g-bar [data-a=fxBlkGo]').click()
                                else:
                                    blocked = True
                                    fx_stats['blk'] += 1
                            else:
                                q.locator('.g-bar [data-a=fxBlkGo]').click()
                            time.sleep(0.3)
                            if blocked:
                                did.append(f'{q.name} bloquea')
                        until(lambda: G(a)['turn']['phase'] >= 7, 10, 'daño de combate')
                        settle(a, everyone)
            print(f'    {name}: {", ".join(did) or "nada"}', flush=True)
            end_turn(a, p)

        rnd_n = [0]
        fx_stats = {'att': 0, 'blk': 0}
        for rnd in range(int(os.environ.get('MESA_ROUNDS', '3'))):
            step(f'Ronda {rnd + 1}')
            if rnd == 1:
                # Pablo pierde: la partida sigue con cinco y su turno se salta
                close_sheets(a)
                life_btn(a, a, 'Pablo').click()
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
                # Eliminado: solo mira (y puede ver las estadísticas)
                assert 'puedes seguir mirando' in pages['Pablo'].inner_text('.g-bar') and [x.get_attribute('data-a') for x in pages['Pablo'].locator('.g-bar .btn').all()] == ['statsOpen']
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
        assert n_att >= 2 and n_dmg >= 1, (n_att, n_dmg)  # depende de las cartas que roben
        print('  combate visual:', fx_stats)
        assert fx_stats['att'] >= 2, fx_stats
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
