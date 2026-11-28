"""Convierte listas de precons a data/precons.json para Mesa Proxy.

Las listas salen del repositorio https://github.com/taw/magic-preconstructed-decks (copias de las
listas oficiales que publica Wizards of the Coast). Uso:

    git clone --depth 1 https://github.com/taw/magic-preconstructed-decks /tmp/precons
    python3 tools/precons.py /tmp/precons data/precons.json

Para añadir más mazos, añade su archivo a SEL (ruta dentro de data/cmd/, producto y tema).
"""
import json, re, sys
SRC = sys.argv[1].rstrip('/') + '/data/cmd/'
# Orden: popularidad de su comandante en EDHREC (aprox.)
SEL = [
    ('c17/Draconic Domination.txt', 'Commander 2017', 'Dragones'),
    ('c17/Vampiric Bloodlust.txt', 'Commander 2017', 'Vampiros'),
    ('fic/Scions & Spellcraft (FINAL FANTASY XIV).txt', 'Final Fantasy Commander', 'Hechizos y drenar vidas'),
    ('c16/Breed Lethality.txt', 'Commander 2016', 'Contadores y proliferar'),
    ('cmd/Heavenly Inferno.txt', 'Commander 2011', 'Ángeles, demonios y dragones'),
    ('khc/Elven Empire.txt', 'Kaldheim Commander', 'Elfos'),
    ('fic/Limit Break (FINAL FANTASY VII).txt', 'Final Fantasy Commander', 'Equipos'),
    ('afc/Planar Portal.txt', 'Forgotten Realms Commander', 'Jugar cartas desde el exilio'),
    ('mic/Undead Unleashed.txt', 'Midnight Hunt Commander', 'Zombis'),
    ('cmm/Sliver Swarm.txt', 'Commander Masters', 'Fragmentados (Slivers)'),
    ('cmm/Eldrazi Unbound.txt', 'Commander Masters', 'Eldrazi'),
    ('lcc/Veloci-Ramp-Tor.txt', 'Lost Caverns of Ixalan Commander', 'Dinosaurios'),
    ('lcc/Explorers of the Deep.txt', 'Lost Caverns of Ixalan Commander', 'Tritones (Merfolk)'),
    ('c15/Plunder the Graves.txt', 'Commander 2015', 'Cementerio y criaturas que mueren'),
    ('blc/Family Matters.txt', 'Bloomburrow Commander', ''),
    ('blc/Peace Offering.txt', 'Bloomburrow Commander', 'Ayudar a todos (group hug)'),
]
LINE = re.compile(r'^(\d+)\s+(.+?)\s*((?:\[[^\]]*\]\s*)*)$')
out = []
for path, product, theme in SEL:
    txt = open(SRC + path, encoding='utf-8').read().splitlines()
    meta = {k.lower(): v for k, v in (re.match(r'^// (\w+): (.*)$', l).groups() for l in txt if re.match(r'^// \w+: ', l))}
    cmd, main = [], []
    skip = False
    for l in txt:
        if not l.strip() or l.startswith('//'):
            continue
        if re.match(r'^(Display Commanders?|Sideboard|Planes?|Schemes?|Tokens?)\s*$', l.strip(), re.I):
            skip = True  # cartas de exposición (oversized) o extras que no forman parte del mazo
            continue
        if re.match(r'^(Deck|Main ?deck)\s*$', l.strip(), re.I):
            skip = False
            continue
        if skip:
            continue
        is_cmd = l.startswith('COMMANDER:')
        if l.startswith('SIDEBOARD:'):
            continue
        l2 = re.sub(r'^COMMANDER:\s*', '', l)
        m = LINE.match(l2.strip())
        if not m:
            print('?', path, l, file=sys.stderr); continue
        n, name, tags = int(m.group(1)), m.group(2), m.group(3)
        pr = re.search(r'\[([A-Za-z0-9]+):([^\]]+)\]', tags)
        e = {'n': n, 'name': name}
        if pr:
            e['set'] = pr.group(1).lower()
            if re.match(r'^[A-Za-z0-9★†-]+$', pr.group(2)):
                e['cn'] = pr.group(2)

        (cmd if is_cmd else main).append(e)
    total = sum(e['n'] for e in cmd + main)
    fmt = lambda e: f"{e['n']} {e['name']}" + (f" ({e['set'].upper()})" if 'set' in e else '') + (f" {e['cn']}" if 'cn' in e else '')
    text = 'Commander\n' + '\n'.join(fmt(e) for e in cmd) + '\n\nDeck\n' + '\n'.join(fmt(e) for e in main)
    deck_id = re.sub(r'[^a-z0-9]+', '-', (path.split('/')[0] + '-' + meta['name']).lower()).strip('-')
    c0 = cmd[0]
    out.append({'id': deck_id, 'name': meta['name'], 'product': product, 'year': int(meta['date'][:4]), 'theme': theme,
                'commander': c0['name'], 'cmdSet': c0.get('set') or path.split('/')[0], 'cmdCn': c0.get('cn'),
                'source': meta.get('source', ''), 'total': total, 'text': text})
    print(f"{total:4} {meta['name']} — {', '.join(e['name'] for e in cmd)}", file=sys.stderr)
json.dump({'updated': '2026-11-28', 'decks': out}, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
