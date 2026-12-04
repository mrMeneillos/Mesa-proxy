"""Repartir el daño de combate (punto 16) en una partida a dos: Ana en el PC (1920 × 1080, anfitriona) y Luis en un
móvil en vertical (360 × 740). Luis ataca con un 4/4 y Ana bloquea con dos 2/2:
· a Luis se le abre «Repartir daño» sin tapar la atacante y cabe en 360 px; Ana ve «Luis está repartiendo el daño…»;
· mantener pulsado «+» avanza deprisa; los avisos no bloquean; «Repartir automático» pone 2 y 2 (letal a los dos);
· al confirmar mueren los dos osos y el ángel, queda en el historial y Ana recibe la notificación;
· un solo «Deshacer» lo revierte y el panel vuelve a abrirse; si Luis no responde en un minuto, Ana (anfitriona)
  lo reparte automáticamente.
La de tres jugadores está en interfaz.py (run_split). Uso: python3 tests/e2e/reparto.py (como run.py).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# Las ayudas de interfaz.py (y, a través de ella, las de rules.py)
exec(open(os.path.join(HERE, 'interfaz.py'), encoding='utf-8').read().split("\nif __name__ == '__main__':")[0])

SHOTS = '/tmp/shots-reparto'
os.makedirs(SHOTS, exist_ok=True)


def run2(browser):
    step('Repartir daño con 2 jugadores: Ana en el PC y Luis en el móvil en vertical (360 × 740)')
    ana = page_for(browser, 'Ana', 1920, 1080, False)
    luis = page_for(browser, 'Luis', 360, 740, True)
    PS[:] = [ana, luis]
    for p in PS:
        import_deck(p, DECK_UI, 'Interfaz')
    code = create_room(ana, 'Interfaz (60)', rules=False)
    join(luis, code, 'Interfaz (60)')
    start(ana, PS)
    split_round(ana, luis, ana, [], 'movil-360x740')
    for p in PS:
        p.context.close()
    return [e for e in errors if 'net::ERR_FAILED' not in e]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--disable-features=WebRtcHideLocalIpsWithMdns', '--no-sandbox'])
        bad = run2(browser)
        browser.close()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
    print('OK')
