"""Simulación de la API de Scryfall para las pruebas (el entorno de pruebas no tiene acceso a internet)."""
import json, re, urllib.parse

ALL_FORMATS = ['standard', 'pioneer', 'modern', 'legacy', 'vintage', 'pauper', 'premodern', 'commander', 'paupercommander', 'brawl', 'standardbrawl']


def leg(**over):
    d = {k: 'legal' for k in ALL_FORMATS}
    d.update(over)
    return d


def img(cid):
    return {'small': f'https://cards.scryfall.io/small/front/x/y/{cid}.jpg', 'normal': f'https://cards.scryfall.io/normal/front/x/y/{cid}.jpg'}


def card(cid, name, cost, cmc, tl, text='', colors=(), ci=None, p=None, t=None, loyalty=None, kw=(), legal=None, setc='tst', cn='1', parts=None, **extra):
    c = {
        'object': 'card', 'id': cid, 'oracle_id': 'o-' + cid, 'name': name, 'lang': 'en', 'layout': extra.pop('layout', 'normal'),
        'mana_cost': cost, 'cmc': cmc, 'type_line': tl, 'oracle_text': text, 'colors': list(colors),
        'color_identity': list(ci if ci is not None else colors), 'keywords': list(kw), 'legalities': legal or leg(),
        'set': setc, 'collector_number': cn, 'image_uris': img(cid),
    }
    if p is not None:
        c['power'], c['toughness'] = p, t
    if loyalty is not None:
        c['loyalty'] = loyalty
    if parts:
        c['all_parts'] = parts
    c.update(extra)
    return c


def part(cid, name, tl, comp='token'):
    return {'object': 'related_card', 'id': cid, 'component': comp, 'name': name, 'type_line': tl, 'uri': f'https://api.scryfall.com/cards/{cid}'}


CARDS = [
    card('bolt', 'Lightning Bolt', '{R}', 1, 'Instant', 'Lightning Bolt deals 3 damage to any target.', 'R', legal=leg(standard='not_legal', pioneer='not_legal'), setc='m10', cn='146'),
    card('mtn', 'Mountain', '', 0, 'Basic Land — Mountain', '({T}: Add {R}.)'),
    card('isl', 'Island', '', 0, 'Basic Land — Island', '({T}: Add {U}.)'),
    card('frst', 'Forest', '', 0, 'Basic Land — Forest', '({T}: Add {G}.)'),
    card('guide', 'Goblin Guide', '{R}', 1, 'Creature — Goblin Scout', 'Haste\nWhenever Goblin Guide attacks, defending player reveals the top card of their library. If it\'s a land card, that player puts it into their hand.', 'R', p='2', t='2', kw=['Haste']),
    card('bears', 'Grizzly Bears', '{1}{G}', 2, 'Creature — Bear', '', 'G', p='2', t='2'),
    card('elves', 'Llanowar Elves', '{G}', 1, 'Creature — Elf Druid', '{T}: Add {G}.', 'G', p='1', t='1'),
    card('angel', 'Serra Angel', '{3}{W}{W}', 5, 'Creature — Angel', 'Flying, vigilance', 'W', p='4', t='4', kw=['Flying', 'Vigilance']),
    card('cspell', 'Counterspell', '{U}{U}', 2, 'Instant', 'Counter target spell.', 'U'),
    card('alarm', 'Raise the Alarm', '{1}{W}', 2, 'Instant', 'Create two 1/1 white Soldier creature tokens.', 'W', parts=[part('tsold', 'Soldier', 'Token Creature — Soldier')]),
    card('tsold', 'Soldier', '', 0, 'Token Creature — Soldier', '', 'W', p='1', t='1', layout='token', setc='tm10'),
    # La misma ficha impresa en la colección de Raise the Alarm (tst -> fichas en «ttst»)
    card('tsold-tst', 'Soldier', '', 0, 'Token Creature — Soldier', '', 'W', p='1', t='1', layout='token', setc='ttst'),
    card('ttreas', 'Treasure', '', 0, 'Token Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.', layout='token', setc='tsnc'),
    card('jace', 'Jace Beleren', '{1}{U}{U}', 3, 'Legendary Planeswalker — Jace', '+2: Each player draws a card.\n−1: Target player draws a card.\n−10: Target player mills twenty cards.', 'U', loyalty='3'),
    card('krenko', 'Krenko, Mob Boss', '{2}{R}{R}', 4, 'Legendary Creature — Goblin Warrior', '{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.', 'R', p='3', t='3', parts=[part('tgob', 'Goblin', 'Token Creature — Goblin')]),
    card('tgob', 'Goblin', '', 0, 'Token Creature — Goblin', '', 'R', p='1', t='1', layout='token', setc='tm13'),
    card('visionary', 'Elvish Visionary', '{1}{G}', 2, 'Creature — Elf Shaman', 'When Elvish Visionary enters the battlefield, draw a card.', 'G', p='1', t='1'),
    card('kavu', 'Flametongue Kavu', '{3}{R}', 4, 'Creature — Kavu', 'When Flametongue Kavu enters the battlefield, it deals 4 damage to target creature.', 'R', p='4', t='2'),
    # Para probar las reglas: estímulo, evocar, antimaleficio y amenaza
    card('burst', 'Burst Lightning', '{R}', 1, 'Instant', 'Kicker {4} (You may pay an additional {4} as you cast this spell.)\nBurst Lightning deals 2 damage to any target. If this spell was kicked, it deals 4 damage instead.', 'R', kw=['Kicker']),
    card('drifter', 'Mulldrifter', '{4}{U}', 5, 'Creature — Elemental', 'Flying\nWhen Mulldrifter enters, draw two cards.\nEvoke {2}{U} (You may cast this spell for its evoke cost. If you do, it\'s sacrificed when it enters.)', 'U', p='2', t='2', kw=['Flying', 'Evoke']),
    card('scout', 'Gladecover Scout', '{G}', 1, 'Creature — Elf Scout', 'Hexproof (This creature can\'t be the target of spells or abilities your opponents control.)', 'G', p='1', t='1', kw=['Hexproof']),
    # Más cartas para la prueba de las reglas (tests/e2e/rules.py)
    card('swp', 'Swamp', '', 0, 'Basic Land — Swamp', '({T}: Add {B}.)'),
    card('pln', 'Plains', '', 0, 'Basic Land — Plains', '({T}: Add {W}.)'),
    card('paladin', 'Paladin en-Vec', '{1}{W}{W}', 3, 'Creature — Human Knight', 'First strike, protection from black and from red', 'W', p='2', t='2', kw=['First strike', 'Protection']),
    card('terror', 'Tolarian Terror', '{6}{U}', 7, 'Creature — Serpent', 'This spell costs {1} less to cast for each instant and sorcery card in your graveyard.\nWard {2}', 'U', p='5', t='5', kw=['Ward']),
    card('brute', 'Boggart Brute', '{2}{R}', 3, 'Creature — Goblin Berserker', 'Menace (This creature can\'t be blocked except by two or more creatures.)', 'R', p='3', t='2', kw=['Menace']),
    card('spider', 'Giant Spider', '{3}{G}', 4, 'Creature — Spider', 'Reach', 'G', p='2', t='4', kw=['Reach']),
    card('gking', 'Goblin King', '{1}{R}{R}', 3, 'Creature — Goblin', 'Other Goblin creatures get +1/+1 and have mountainwalk.', 'R', p='2', t='2', kw=['Mountainwalk']),
    card('anthem', 'Glorious Anthem', '{1}{W}{W}', 3, 'Enchantment', 'Creatures you control get +1/+1.', 'W'),
    card('rancor', 'Rancor', '{G}', 1, 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+0 and has trample.\nWhen Rancor is put into a graveyard from the battlefield, return Rancor to its owner\'s hand.', 'G', kw=['Enchant']),
    card('pacifism', 'Pacifism', '{1}{W}', 2, 'Enchantment — Aura', 'Enchant creature\nEnchanted creature can\'t attack or block.', 'W', kw=['Enchant']),
    card('fog', 'Fog', '{G}', 1, 'Instant', 'Prevent all combat damage that would be dealt this turn.', 'G'),
    card('furnace', 'Furnace of Rath', '{1}{R}{R}{R}', 4, 'Enchantment', 'If a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.', 'R'),
    card('defense', 'Blossoming Defense', '{G}', 1, 'Instant', 'Target creature you control gets +2/+2 and gains hexproof until end of turn.', 'G'),
    card('stinger', 'Plague Stinger', '{1}{B}', 2, 'Creature — Insect Horror', 'Flying\nInfect (This creature deals damage to creatures in the form of -1/-1 counters and to players in the form of poison counters.)', 'B', p='1', t='1', kw=['Flying', 'Infect']),
    card('murder', 'Murder', '{1}{B}{B}', 3, 'Instant', 'Destroy target creature.', 'B'),
    card('think', 'Think Twice', '{1}{U}', 2, 'Instant', 'Draw a card.\nFlashback {2}{U} (You may cast this card from your graveyard for its flashback cost. Then exile it.)', 'U', kw=['Flashback']),
    card('stoke', 'Stoke the Flames', '{2}{R}{R}', 4, 'Instant', 'Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature\'s color.)\nStoke the Flames deals 4 damage to any target.', 'R', kw=['Convoke']),
    card('cruise', 'Treasure Cruise', '{7}{U}', 8, 'Sorcery', 'Delve (Each card you exile from your graveyard while casting this spell pays for {1}.)\nDraw three cards.', 'U', kw=['Delve']),
    card('frog', 'Frogmite', '{4}', 4, 'Artifact Creature — Frog', 'Affinity for artifacts (This spell costs {1} less to cast for each artifact you control.)', p='2', t='2', kw=['Affinity']),
    card('brass', 'City of Brass', '', 0, 'Land', 'Whenever City of Brass becomes tapped, it deals 1 damage to you.\n{T}: Add one mana of any color.'),
    card('karpl', 'Karplusan Forest', '', 0, 'Land', '{T}: Add {C}.\n{T}: Add {R} or {G}. Karplusan Forest deals 1 damage to you.'),
    card('copter', "Smuggler's Copter", '{2}', 2, 'Artifact — Vehicle', 'Flying\nCrew 1', '', p='3', t='3', kw=['Flying']),
    card('tower', 'Command Tower', '', 0, 'Land', "{T}: Add one mana of any color in your commander's color identity."),
    card('dupl', 'Duplicant', '{6}', 6, 'Artifact Creature — Shapeshifter', "Devoid\nWhen Duplicant enters, you may exile target nontoken creature.\nAs long as a card exiled with Duplicant is a creature card, Duplicant has the power, toughness, and creature types of the last creature card exiled with Duplicant. It's still a Shapeshifter.", '', p='2', t='4'),
    card('oring', 'Oblivion Ring', '{2}{W}', 3, 'Enchantment', "When Oblivion Ring enters, exile another target nonland permanent.\nWhen Oblivion Ring leaves the battlefield, return the exiled card to the battlefield under its owner's control.", 'W'),
    card('balo', 'Leatherback Baloth', '{G}{G}{G}', 3, 'Creature — Beast', '', 'G', p='4', t='5'),
    card('tfalls', 'Thornwood Falls', '', 0, 'Land', 'This land enters tapped.\nWhen this land enters, you gain 1 life.\n{T}: Add {G} or {U}.'),
    # Criatura 0/0: al lanzarla se pregunta si va al campo o al cementerio (tests/e2e/cero.py)
    card('endless', 'Endless One', '{X}', 0, 'Creature — Eldrazi', 'Endless One enters with X +1/+1 counters on it.', p='0', t='0'),
    card('thopter', 'Ornithopter', '{0}', 0, 'Artifact Creature — Thopter', 'Flying', p='0', t='2', kw=['Flying']),
    card('electro', 'Goblin Electromancer', '{U}{R}', 2, 'Creature — Goblin Wizard', 'Instant and sorcery spells you cast cost {1} less to cast.', 'UR', p='2', t='2'),
    card('thalia', 'Thalia, Guardian of Thraben', '{1}{W}', 2, 'Legendary Creature — Human Soldier', 'First strike\nNoncreature spells cost {1} more to cast.', 'W', p='2', t='1', kw=['First strike']),
    card('tower', 'Reliquary Tower', '', 0, 'Land', 'You have no maximum hand size.\n{T}: Add {C}.'),
    card('leyline', 'Leyline of Sanctity', '{2}{W}{W}', 4, 'Enchantment', 'If Leyline of Sanctity is in your opening hand, you may begin the game with it on the battlefield.\nYou have hexproof.', 'W'),
    card('split', 'Bonesplitter', '{1}', 1, 'Artifact — Equipment', 'Equipped creature gets +2/+0.\nEquip {1} ({1}: Attach to target creature you control. Equip only as a sorcery.)', kw=['Equip']),
    card('ring', 'Sol Ring', '{1}', 1, 'Artifact', '{T}: Add {C}{C}.', legal=leg(modern='not_legal', pioneer='not_legal', standard='not_legal', legacy='banned', vintage='restricted', pauper='not_legal')),
]
# Carta de doble cara (transformar): las imágenes están en cada cara
delver = card('delver', 'Delver of Secrets // Insectile Aberration', '{U}', 1, 'Creature — Human Wizard // Creature — Human Insect', colors='U', layout='transform')
del delver['image_uris']
delver.pop('oracle_text', None)
delver['card_faces'] = [
    {'name': 'Delver of Secrets', 'mana_cost': '{U}', 'type_line': 'Creature — Human Wizard', 'oracle_text': 'At the beginning of your upkeep, look at the top card of your library. You may reveal that card. If an instant or sorcery card is revealed this way, transform Delver of Secrets.', 'power': '1', 'toughness': '1', 'image_uris': img('delver-f')},
    {'name': 'Insectile Aberration', 'mana_cost': '', 'type_line': 'Creature — Human Insect', 'oracle_text': 'Flying', 'power': '3', 'toughness': '2', 'image_uris': img('delver-b')},
]
CARDS.append(delver)
# Impresión en español de Lightning Bolt (para probar nombres en otro idioma)
rayo = dict(CARDS[0], id='bolt-es', lang='es', printed_name='Rayo', printed_type_line='Instantáneo', printed_text='Rayo hace 3 puntos de daño a cualquier objetivo.', image_uris=img('bolt-es'))
CARDS.append(rayo)

BY_ID = {c['id']: c for c in CARDS}
NAMES = {c['id']: c.get('printed_name') or c['name'] for c in CARDS}
NAMES['delver-f'] = 'Delver of Secrets'
NAMES['delver-b'] = 'Insectile Aberration'
COLORS = {'R': '#a33b2b', 'U': '#2b5aa3', 'G': '#2f7a3a', 'W': '#c9bf9a', 'B': '#3b3340', '': '#7a7a7a'}


def find_name(name, multi=False):
    n = name.lower()
    for c in CARDS:
        if c.get('lang', 'en') != 'en' and not multi:
            continue
        names = [c['name'].lower()] + [f['name'].lower() for f in c.get('card_faces', [])]
        if multi and c.get('printed_name'):
            names.append(c['printed_name'].lower())
        if n in names:
            return c
    return None


BASICS = {'plains', 'island', 'swamp', 'mountain', 'forest', 'wastes'}


def generic(i):
    """Carta inventada para cualquier nombre que no esté en la lista (sirve para importar precons)."""
    name = i.get('name') or f"Gen {i.get('set', '')} {i.get('collector_number', '')}"
    cid = 'gen-' + re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')
    if cid in BY_ID:
        return BY_ID[cid]
    base = name.lower().replace('snow-covered ', '')
    tl = f'Basic Land — {name}' if base in BASICS else 'Legendary Creature — Test'
    c = card(cid, name, '{2}', 2, tl, 'Texto de prueba.', p=None if base in BASICS else '2', t=None if base in BASICS else '2',
             setc=i.get('set', 'gen'), cn=i.get('collector_number', '0'))
    BY_ID[cid] = c
    NAMES[cid] = name
    return c


SETS = [
    {'object': 'set', 'code': 'fin', 'name': 'Final Fantasy', 'set_type': 'expansion', 'released_at': '2025-06-13', 'card_count': 580, 'digital': False},
    {'object': 'set', 'code': 'acr', 'name': "Assassin's Creed", 'set_type': 'expansion', 'released_at': '2024-07-05', 'card_count': 280, 'digital': False},
    {'object': 'set', 'code': 'fic', 'name': 'Final Fantasy Commander', 'set_type': 'commander', 'released_at': '2025-06-13', 'card_count': 480, 'digital': False},
    {'object': 'set', 'code': 'm19', 'name': 'Core Set 2019', 'set_type': 'core', 'released_at': '2018-07-13', 'card_count': 314, 'digital': False},
    {'object': 'set', 'code': 'jmp', 'name': 'Jumpstart', 'set_type': 'draft_innovation', 'released_at': '2020-07-17', 'card_count': 496, 'digital': False},
    {'object': 'set', 'code': 'y24', 'name': 'Alchemy 2024', 'set_type': 'alchemy', 'released_at': '2024-01-01', 'card_count': 200, 'digital': True},
]


def synthetic_set(code):
    """Colección inventada para probar la apertura de sobres."""
    out = []
    cols = 'WUBRG'
    for rar, n in (('common', 100), ('uncommon', 80), ('rare', 50), ('mythic', 15)):
        for i in range(n):
            col = cols[i % 5]
            cid = f'{code}-{rar}-{i}'
            tl = 'Creature — Test' if i % 3 else 'Instant'
            c = card(cid, f'{rar.capitalize()} {col} {i}', f'{{{1 + i % 4}}}{{{col}}}', 2 + i % 4, tl, 'Texto.', col, p='2' if i % 3 else None, t='2' if i % 3 else None, setc=code, cn=str(len(out) + 1))
            c['rarity'], c['booster'] = rar, True
            out.append(c)
    for name, col in (('Plains', 'W'), ('Island', 'U'), ('Swamp', 'B'), ('Mountain', 'R'), ('Forest', 'G')):
        c = card(f'{code}-{name.lower()}', name, '', 0, f'Basic Land — {name}', setc=code, cn=str(len(out) + 1))
        c['rarity'], c['booster'] = 'common', True
        out.append(c)
    promo = card(f'{code}-promo', 'Promo Only', '{W}', 1, 'Creature — Test', setc=code, cn='999')
    promo['rarity'], promo['booster'] = 'rare', False
    out.append(promo)
    for c in out:
        BY_ID[c['id']] = c
        NAMES[c['id']] = c['name']
    return out


def handle(route, request):
    url = urllib.parse.urlparse(request.url)
    host = url.hostname
    if host == 'cards.scryfall.io':
        cid = url.path.rsplit('/', 1)[-1].split('.')[0]
        name = NAMES.get(cid, cid)
        base = BY_ID.get(cid.replace('-f', '').replace('-b', ''), {})
        col = COLORS.get((base.get('colors') or [''])[0], '#7a7a7a')
        svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 488 680"><rect width="488" height="680" rx="26" fill="#111"/><rect x="18" y="18" width="452" height="644" rx="16" fill="{col}"/><rect x="34" y="34" width="420" height="52" rx="8" fill="#eee"/><text x="48" y="70" font-family="sans-serif" font-size="30" font-weight="bold">{name}</text><rect x="34" y="100" width="420" height="300" fill="#3a3a3a"/><rect x="34" y="420" width="420" height="44" rx="6" fill="#ddd"/><text x="46" y="450" font-family="sans-serif" font-size="22">{base.get('type_line', '')[:34]}</text><rect x="34" y="476" width="420" height="160" fill="#efe9dc"/></svg>'''
        return route.fulfill(status=200, content_type='image/svg+xml', body=svg)
    if host == 'images.unsplash.com':  # fondos de la mesa: un degradado en lugar de la foto
        svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 160"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a7fa8"/><stop offset="1" stop-color="#2d4a2a"/></linearGradient></defs><rect width="90" height="160" fill="url(#g)"/><circle cx="60" cy="40" r="18" fill="#f3d27a"/></svg>'
        return route.fulfill(status=200, content_type='image/svg+xml', body=svg)
    if host == 'svgs.scryfall.io':
        sym = url.path.rsplit('/', 1)[-1].split('.')[0]
        col = {'R': '#e49977', 'U': '#aae0fa', 'G': '#9bd3ae', 'W': '#fffbd5', 'B': '#cbc2bf'}.get(sym, '#ccc')
        return route.fulfill(status=200, content_type='image/svg+xml', body=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="{col}"/><text x="50" y="66" text-anchor="middle" font-size="48" font-family="sans-serif">{sym}</text></svg>')
    if host == 'api.mymemory.translated.net':  # traducción automática: «[ES] » delante del texto
        qq = urllib.parse.parse_qs(urllib.parse.urlparse(request.url).query).get('q', [''])[0]
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'responseData': {'translatedText': '[ES] ' + qq}}), headers={'Access-Control-Allow-Origin': '*'})
    if host != 'api.scryfall.com':
        return route.abort()
    path = url.path
    q = urllib.parse.parse_qs(url.query)
    j = lambda obj, status=200: route.fulfill(status=status, content_type='application/json', body=json.dumps(obj), headers={'Access-Control-Allow-Origin': '*'})
    if request.method == 'OPTIONS':
        return route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST'})
    if path == '/cards/collection':
        ids = json.loads(request.post_data)['identifiers']
        data, nf = [], []
        for i in ids:
            c = None
            if 'collector_number' in i:
                c = next((x for x in CARDS if x['set'] == i['set'] and x['collector_number'] == i['collector_number'] and x.get('lang', 'en') == 'en'), None)
            elif 'name' in i:
                c = find_name(i['name'])
                if c and 'set' in i and c['set'] != i['set']:
                    c = None
            if not c and 'Inexistente' not in i.get('name', '') and not find_name(i.get('name', ''), multi=True):
                c = generic(i)
            (data.append(c) if c else nf.append(i))
        return j({'object': 'list', 'data': data, 'not_found': nf})
    if path == '/cards/named':
        c = find_name(q.get('fuzzy', [''])[0])
        return j(c) if c else j({'object': 'error', 'details': 'No card found'}, 404)
    if path == '/sets':
        return j({'object': 'list', 'has_more': False, 'data': SETS})
    if path == '/cards/search' and q.get('q', [''])[0].startswith('set:'):
        data = synthetic_set(q['q'][0][4:])
        page = int(q.get('page', ['1'])[0])
        chunk = data[(page - 1) * 175: page * 175]
        more = page * 175 < len(data)
        nxt = f"https://api.scryfall.com/cards/search?q={urllib.parse.quote(q['q'][0])}&unique=prints&order=set&page={page + 1}"
        return j({'object': 'list', 'total_cards': len(data), 'has_more': more, 'next_page': nxt if more else None, 'data': chunk})
    if path == '/cards/search' and q.get('q', [''])[0].startswith('lang:'):
        # Versiones en otro idioma: «lang:es ((set:x cn:"y") or ...)» o «lang:es (!"A" or !"B")»
        term = q['q'][0]
        lang = re.match(r'^lang:(\w+)', term).group(1)
        prints = re.findall(r'\(set:(\w+) cn:"([^"]+)"\)', term)
        names = [n.lower() for n in re.findall(r'!"([^"]+)"', term)]
        res = [c for c in CARDS if c.get('lang', 'en') == lang and ((c['set'], c['collector_number']) in prints or c['name'].lower() in names)]
        if not res:
            return j({'object': 'error', 'details': 'No cards found'}, 404)
        return j({'object': 'list', 'total_cards': len(res), 'has_more': False, 'data': res})
    if path == '/cards/search':
        term = q.get('q', [''])[0]
        multi = q.get('include_multilingual', ['false'])[0] == 'true'
        token = 't:token' in term
        term = term.replace('t:token', '').strip()
        # Filtro de colección: «(set:ttst or set:tst)»
        sets = re.findall(r'set:(\w+)', term)
        term = re.sub(r'\((?:\s*set:\w+\s*(?:or)?)+\)', '', term).strip()
        m = re.match(r'^!"(.*)"$', term)
        exact = m.group(1).lower() if m else None
        words = [w for w in term.lower().split() if ':' not in w]
        res = []
        for c in CARDS:
            is_tok = c['layout'] == 'token'
            if token != is_tok:
                continue
            if sets and c['set'] not in sets:
                continue
            if c.get('lang', 'en') != 'en' and not multi:
                continue
            names = (c['name'] + ' ' + (c.get('printed_name') or '')).lower()
            if exact is not None:
                if exact not in [c['name'].lower(), (c.get('printed_name') or '').lower()]:
                    continue
            elif words and not all(w in names + ' ' + c['type_line'].lower() for w in words):
                continue
            res.append(c)
        if not res:
            return j({'object': 'error', 'details': 'No cards found'}, 404)
        return j({'object': 'list', 'total_cards': len(res), 'has_more': False, 'data': res})
    m = re.match(r'^/cards/([\w-]+)$', path)
    if m and m.group(1) in BY_ID:
        return j(BY_ID[m.group(1)])
    return j({'object': 'error', 'details': 'not found'}, 404)
