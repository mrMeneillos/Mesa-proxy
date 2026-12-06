"""Ayudas comunes de las pruebas en Chrome para la pantalla de partida rediseñada (docs/planos/planos-interfaz.html).

- La mano va en abanico solapado (cada carta tapa más o menos el 55 % de la anterior): para tocar una carta hay que
  tocar la parte que se ve (su borde izquierdo), no su centro, que está debajo de la siguiente.
- En horizontal y en el PC no hay columna izquierda: el menú de la partida está en el panel ☰ («Más acciones»).
"""
import time


def hand_loc(p, name, nth=0):
    """La carta de tu mano con ese nombre (la n.ª si hay varias)."""
    return p.locator(f'#app .hand .hcard:has(img[alt="{name}"])').nth(nth)


VISIBLE_JS = """(el) => { const r = el.getBoundingClientRect();
  const on = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
  // Un punto entero con margen: los eventos del navegador redondean las coordenadas (y el borde es de la vecina)
  const ok = (x, y) => [[0, 0], [-5, 0], [5, 0], [0, -5], [0, 5]].every(([dx, dy]) => on(x + dx, y + dy));
  // (en el PC la mano asoma desde el borde: solo vale la parte de la carta que queda dentro de la pantalla)
  for (const fy of [0.4, 0.55, 0.3, 0.7, 0.2, 0.85, 0.1]) for (let fx = 0.03; fx < 0.98; fx += 0.03) {
    const x = Math.round(r.left + r.width * fx), y = Math.round(r.top + r.height * fy);
    if (y > innerHeight - 8 || x > innerWidth - 8) continue;
    if (ok(x, y)) return { x, y, rx: x - r.left, ry: y - r.top }; }
  const x = Math.round(r.left + r.width / 2), y = Math.round(Math.min(r.top + r.height / 2, innerHeight - 8));
  return { x, y, rx: x - r.left, ry: y - r.top }; }"""


def mouse_off(p):
    """En el PC, aparta el ratón de la mano: la carta bajo el ratón sube y tapa parte de sus vecinas."""
    if not p.context.pages or (p.viewport_size or {}).get('width', 0) < 700:
        return
    p.mouse.move(2, 2)
    time.sleep(0.25)


def visible_point(loc):
    """Un punto de la carta que no tapa la siguiente del abanico (la parte de la izquierda que se ve), relativo a su
    caja. Las cartas van giradas, así que se busca en la pantalla un punto donde la carta de arriba sea ella."""
    pt = loc.evaluate(VISIBLE_JS)
    return {'x': pt['rx'], 'y': pt['ry']}


def hand_point(p, name, nth=0):
    """Coordenadas en la pantalla de un punto visible de una carta de la mano."""
    loc = hand_loc(p, name, nth)
    loc.wait_for(state='visible', timeout=5000)
    mouse_off(p)
    try:
        loc.scroll_into_view_if_needed(timeout=3000)
    except Exception:
        # No se queda quieta: se apunta qué se mueve (la carta, la mano o la mesa) para poder arreglarlo
        snap = """(e) => { const r = e.getBoundingClientRect(); const h = e.closest('.hand').getBoundingClientRect(); const g = document.querySelector('#app .game');
          return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(h.left), Math.round(h.right), e.className, e.closest('.hslot').className, g.className, g.style.cssText.slice(0, 200), getComputedStyle(e).animationName, getComputedStyle(e.closest('.hslot')).transform]; }"""
        for k in range(4):
            print('    [mano inquieta]', loc.evaluate(snap), flush=True)
            time.sleep(0.3)
        raise
    pt = loc.evaluate(VISIBLE_JS)
    return pt['x'], pt['y']


def hand_click(p, name, nth=0, button='left', click_count=1):
    """Clic (o clic derecho con button='right', o doble clic con click_count=2) en una carta de la mano, en la parte
    que se ve. Se usa el ratón en coordenadas de la pantalla: con las cartas giradas, el «position» de Playwright se
    mide desde la esquina girada y caería en la carta de al lado."""
    # La mano se repinta con cada novedad de la partida: si la carta cambia de sitio a mitad, se vuelve a intentar
    for k in range(6):
        loc = hand_loc(p, name, nth)
        try:
            # Con el ratón encima de otra carta, esa está elevada y tapa a sus vecinas: primero, fuera de la mano
            if p.locator('#app .hand .hslot.hov').count():
                p.mouse.move(2, p.viewport_size['height'] // 3)
                for _ in range(20):
                    if not p.locator('#app .hand .hslot.hov').count():
                        break
                    time.sleep(0.1)
                time.sleep(0.25)  # (la carta que estaba elevada termina de bajar)
            loc.wait_for(state='visible', timeout=5000)
            loc.scroll_into_view_if_needed(timeout=3000)  # en vertical la mano puede desplazarse de lado
            iid = loc.get_attribute('data-i')
            pt = loc.evaluate(VISIBLE_JS)
            hit = p.evaluate("([x, y]) => document.elementFromPoint(x, y)?.closest('.hcard')?.dataset.i", [pt['x'], pt['y']])
            if hit != iid:
                raise RuntimeError(f'la carta {name} no está debajo del puntero')
            p.mouse.click(pt['x'], pt['y'], button=button, click_count=click_count)
            return
        except Exception:
            if k == 5:
                raise
            time.sleep(0.25)


def touch_hold(p, x, y, ms=600):
    """Mantener pulsado con el dedo (pulsación larga) en un punto de la pantalla."""
    cdp = p.context.new_cdp_session(p)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    time.sleep(ms / 1000)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    cdp.detach()


def arena(p):
    """¿La partida está en horizontal o en el PC (barra de arriba, menú ☰ y panel derecho)?"""
    return p.locator('#app .game.arena').count() > 0


def open_drawer(p):
    if not p.locator('#app .drawer.on').count():
        p.locator('#app .hud [data-a=gDrawer]').click()
    p.wait_for_selector('#app .drawer.on')
    # Se desliza en 250 ms (en Chrome sin pantalla, los fotogramas pueden tardar algo más)
    for _ in range(30):
        if p.locator('#app .drawer').bounding_box()['x'] >= -1:
            break
        time.sleep(0.1)


def close_drawer(p):
    if p.locator('#app .drawer.on').count():
        p.keyboard.press('Escape')
        p.wait_for_selector('#app .drawer:not(.on)', state='attached')


def game_menu(p):
    """Abre la hoja «Menú de la partida»: en vertical, con el botón Menú de arriba; en horizontal y en el PC, con ☰ y
    «Más acciones»."""
    if arena(p):
        open_drawer(p)
        p.locator('#app .drawer [data-a=gMenu]').click()
    else:
        p.locator('#app .g-top [data-a=gMenu]').click()
    p.wait_for_selector('#sheet.open')


def undo_btn(p):
    """El botón de deshacer (arriba en vertical; en el menú ☰ en horizontal y en el PC)."""
    if arena(p):
        open_drawer(p)
        return p.locator('#app .drawer [data-a=gUndo]')
    return p.locator('#app .g-top [data-a=gUndo]')


def open_settings(p, tab=None):
    """Ajustes por secciones (el engranaje) desde la partida."""
    if arena(p):
        open_drawer(p)
        p.locator('#app .drawer [data-a=gSettings]').click()
    else:
        game_menu(p)
        p.locator('#sheet [data-a=gSettings]').click()
    p.wait_for_selector('#sheet.open .set-tabs')
    if tab:
        p.locator(f'#sheet .set-tab[data-tab={tab}]').click()
        p.wait_for_selector(f'#sheet .set-tab.on[data-tab={tab}]')


def no_overlap(p, sels, tag=''):
    """Los botones de las esquinas, la fase, la música y la mano no se tapan entre sí (cajas que se cortan)."""
    boxes = p.evaluate(
        """(sels) => sels.flatMap((s) => [...document.querySelectorAll(s)].filter((e) => {
            const st = getComputedStyle(e); const r = e.getBoundingClientRect();
            return st.visibility !== 'hidden' && st.display !== 'none' && r.width > 0 && r.height > 0 && !e.closest('[inert]');
          }).map((e) => { const r = e.getBoundingClientRect(); return { s, x: r.left, y: r.top, r: r.right, b: r.bottom }; }))""",
        sels,
    )
    bad = []
    for i, a in enumerate(boxes):
        for b in boxes[i + 1:]:
            if a['s'] == b['s']:
                continue
            if a['x'] < b['r'] - 1 and b['x'] < a['r'] - 1 and a['y'] < b['b'] - 1 and b['y'] < a['b'] - 1:
                bad.append((a['s'], b['s']))
    if bad:
        p.screenshot(path=f'/tmp/FALLO-solape-{tag.replace(" ", "_")}.png')
        print('  cajas:', [x for x in boxes if x['s'] in {s for pair in bad for s in pair}], flush=True)
    assert not bad, f'{tag}: se tapan {bad}'
