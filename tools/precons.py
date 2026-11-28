"""Convierte listas de precons a data/precons.json para Mesa Proxy.

Las listas salen del repositorio https://github.com/taw/magic-preconstructed-decks (copias de las
listas oficiales que publica Wizards of the Coast). Uso:

    git clone --depth 1 https://github.com/taw/magic-preconstructed-decks /tmp/precons
    python3 tools/precons.py /tmp/precons data/precons.json

Para añadir más mazos, añade su archivo a SEL (ruta dentro de data/cmd/, producto y tema).
"""
import json, re, sys
SRC = sys.argv[1].rstrip('/') + '/data/'
# (archivo dentro de data/, producto, tema, grupo). Orden de «popular»: popularidad de su comandante en EDHREC (aprox.)
P = 'popular'
SEL = [
    ('cmd/c17/Draconic Domination.txt', 'Commander 2017', 'Dragones', P),
    ('cmd/c17/Vampiric Bloodlust.txt', 'Commander 2017', 'Vampiros', P),
    ('cmd/c16/Breed Lethality.txt', 'Commander 2016', 'Contadores y proliferar', P),
    ('cmd/cmd/Heavenly Inferno.txt', 'Commander 2011', 'Ángeles, demonios y dragones', P),
    ('cmd/khc/Elven Empire.txt', 'Kaldheim Commander', 'Elfos', P),
    ('cmd/afc/Planar Portal.txt', 'Forgotten Realms Commander', 'Jugar cartas desde el exilio', P),
    ('cmd/mic/Undead Unleashed.txt', 'Midnight Hunt Commander', 'Zombis', P),
    ('cmd/cmm/Sliver Swarm.txt', 'Commander Masters', 'Fragmentados (Slivers)', P),
    ('cmd/cmm/Eldrazi Unbound.txt', 'Commander Masters', 'Eldrazi', P),
    ('cmd/lcc/Veloci-Ramp-Tor.txt', 'Lost Caverns of Ixalan Commander', 'Dinosaurios', P),
    ('cmd/lcc/Explorers of the Deep.txt', 'Lost Caverns of Ixalan Commander', 'Tritones (Merfolk)', P),
    ('cmd/c15/Plunder the Graves.txt', 'Commander 2015', 'Cementerio y criaturas que mueren', P),
    ('cmd/blc/Family Matters.txt', 'Bloomburrow Commander', '', P),
    ('cmd/blc/Peace Offering.txt', 'Bloomburrow Commander', 'Ayudar a todos (group hug)', P),
    # Universes Beyond: los cuatro mazos de cada edición
    ('cmd/fic/Scions & Spellcraft (FINAL FANTASY XIV).txt', 'Final Fantasy Commander', 'Final Fantasy XIV', 'ff'),
    ('cmd/fic/Limit Break (FINAL FANTASY VII).txt', 'Final Fantasy Commander', 'Final Fantasy VII', 'ff'),
    ('cmd/fic/Counter Blitz (FINAL FANTASY X).txt', 'Final Fantasy Commander', 'Final Fantasy X', 'ff'),
    ('cmd/fic/Revival Trance (FINAL FANTASY VI).txt', 'Final Fantasy Commander', 'Final Fantasy VI', 'ff'),
    ('cmd/msc/Avengers Assemble.txt', 'Marvel Super Heroes Commander', '', 'marvel'),
    ('cmd/msc/Doom Prevails.txt', 'Marvel Super Heroes Commander', '', 'marvel'),
    ('cmd/msc/The Fantastic Four.txt', 'Marvel Super Heroes Commander', '', 'marvel'),
    ('cmd/msc/Wakanda Forever.txt', 'Marvel Super Heroes Commander', '', 'marvel'),
    ('cmd/40k/Forces of the Imperium.txt', 'Warhammer 40,000 Commander', '', '40k'),
    ('cmd/40k/Necron Dynasties.txt', 'Warhammer 40,000 Commander', '', '40k'),
    ('cmd/40k/The Ruinous Powers.txt', 'Warhammer 40,000 Commander', '', '40k'),
    ('cmd/40k/Tyranid Swarm.txt', 'Warhammer 40,000 Commander', '', '40k'),
    ('cmd/ltc/Riders of Rohan.txt', 'El Señor de los Anillos Commander', '', 'lotr'),
    ('cmd/ltc/Food and Fellowship.txt', 'El Señor de los Anillos Commander', '', 'lotr'),
    ('cmd/ltc/Elven Council.txt', 'El Señor de los Anillos Commander', '', 'lotr'),
    ('cmd/ltc/The Hosts of Mordor.txt', 'El Señor de los Anillos Commander', '', 'lotr'),
    ('cmd-pc/who/Blast from the Past.txt', 'Doctor Who Commander', '', 'who'),
    ('cmd-pc/who/Timey-Wimey.txt', 'Doctor Who Commander', '', 'who'),
    ('cmd-pc/who/Paradox Power.txt', 'Doctor Who Commander', '', 'who'),
    ('cmd-pc/who/Masters of Evil.txt', 'Doctor Who Commander', '', 'who'),
    ('cmd/pip/Scrappy Survivors.txt', 'Fallout Commander', '', 'fallout'),
    ('cmd/pip/Mutant Menace.txt', 'Fallout Commander', '', 'fallout'),
    ('cmd/pip/Science!.txt', 'Fallout Commander', '', 'fallout'),
    ('cmd/pip/Hail, Caesar.txt', 'Fallout Commander', '', 'fallout'),
]
LINE = re.compile(r'^(\d+)\s+(.+?)\s*((?:\[[^\]]*\]\s*)*)$')
out = []
for path, product, theme, group in SEL:
    txt = open(SRC + path, encoding='utf-8').read().splitlines()
    meta = {k.lower(): v for k, v in (re.match(r'^// (\w+): (.*)$', l).groups() for l in txt if re.match(r'^// \w+: ', l))}
    cmd, main = [], []
    section = 'main'
    for l in txt:
        if not l.strip() or l.startswith('//'):
            continue
        h = l.strip().lower()
        if h in ('commander', 'commanders'):
            section = 'cmd'
            continue
        if h in ('deck', 'main deck', 'maindeck'):
            section = 'main'
            continue
        if re.match(r'^(display commanders?|sideboard|planar deck|planes?|schemes?|tokens?|maybeboard)$', h):
            section = 'skip'  # cartas de exposición, planos o extras que no forman parte del mazo
            continue
        if section == 'skip':
            continue
        is_cmd = l.startswith('COMMANDER:') or section == 'cmd'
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
    setdir = path.split('/')[-2]
    deck_id = re.sub(r'[^a-z0-9]+', '-', (setdir + '-' + meta['name']).lower()).strip('-')
    c0 = cmd[0]
    out.append({'id': deck_id, 'name': meta['name'], 'product': product, 'year': int(meta['date'][:4]), 'theme': theme, 'group': group,
                'commander': ' y '.join(e['name'] for e in cmd), 'commanders': [e['name'] for e in cmd],
                'cmdSet': c0.get('set') or setdir, 'cmdCn': c0.get('cn'), 'cmdName': c0['name'],
                'source': meta.get('source', ''), 'total': total, 'text': text})
    print(f"{total:4} {meta['name']} — {', '.join(e['name'] for e in cmd)}", file=sys.stderr)
json.dump({'updated': '2026-11-28', 'decks': out}, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
