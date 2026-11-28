"""Genera data/booster-sets.json: ediciones con sobres válidos para Sellado (Play Booster o Draft Booster).

Fuente: definiciones de sobres de https://github.com/taw/magic-search-engine (carpeta data/boosters).
Uso:
    git clone --depth 1 --filter=blob:none --sparse https://github.com/taw/magic-search-engine /tmp/mse
    git -C /tmp/mse sparse-checkout set data/boosters
    python3 tools/booster-sets.py /tmp/mse data/booster-sets.json
"""
import json, os, subprocess, sys

src = sys.argv[1].rstrip('/') + '/data/boosters'
# Sobres clásicos (antes de que existieran los de draft): sí se abrían en sobres normales
CLASSIC = {'lea', 'leb', '2ed', '3ed', '4ed', 'arn', 'atq', 'leg', 'drk', 'fem', 'ice', 'hml', 'all', 'chr', 'ren', 'rin', 'por', 'p02', 'ptk', 's99', 'sum'}
sets = {}
for code in sorted(os.listdir(src)):
    d = os.path.join(src, code)
    if not os.path.isdir(d):
        continue
    files = set(os.listdir(d))
    if 'play.yaml' in files:
        sets[code] = 'play'
    elif 'draft.yaml' in files:
        sets[code] = 'draft'
    elif 'default.yaml' in files and code in CLASSIC:
        sets[code] = 'classic'
date = subprocess.run(['git', '-C', sys.argv[1], 'log', '-1', '--format=%cs'], capture_output=True, text=True).stdout.strip()
json.dump({'updated': date, 'source': 'https://github.com/taw/magic-search-engine', 'sets': sets}, open(sys.argv[2], 'w'), indent=0, sort_keys=True)
print(len(sets), 'ediciones;', sum(v == 'play' for v in sets.values()), 'play,', sum(v == 'draft' for v in sets.values()), 'draft,', sum(v == 'classic' for v in sets.values()), 'clásicas; datos de', date)
