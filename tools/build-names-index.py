#!/usr/bin/env python3
"""Builds the name index the door resolves against.

THE KEY IS DEFINED HERE AND IN live.html AND THE TWO MUST AGREE, which is proved by namekey_parity.js rather
than asserted. It is a sound skeleton tuned to the errors the readers actually make: vowel substitutions,
doubled consonants, and the s/z, f/v, c/k/q, d/t, b/p pairs. Dropping h is what makes Dahlstrom land on
Dullstroom.
"""
import csv, json, math, re, sys

HOME = (-29.539, 31.214)     # Ballito

def name_key(w):
    s = re.sub(r'[^a-z]', '', str(w or '').lower())
    if not s:
        return ''
    s = (s.replace('ph', 'f').replace('ck', 'k').replace('q', 'k').replace('x', 'ks')
          .replace('z', 's').replace('v', 'f').replace('d', 't').replace('b', 'p')
          .replace('g', 'k').replace('y', 'i').replace('h', ''))
    s = re.sub(r'[aeiou]', '', s)
    s = re.sub(r'(.)\1+', r'\1', s)
    return s

def km(a, b):
    R = 6371.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp = p2 - p1
    dl = math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

def build(path='ZA.txt', per_key=3):
    keys = {}
    n = 0
    with open(path, encoding='utf-8') as f:
        for r in csv.reader(f, delimiter='\t'):
            if len(r) < 19 or r[6] != 'P':
                continue
            try:
                lat, lon = float(r[4]), float(r[5])
            except ValueError:
                continue
            d = km(HOME, (lat, lon))
            for nm in {r[1], r[2]} | set((r[3] or '').split(',')):
                nm = nm.strip()
                if len(re.sub(r'[^A-Za-z]', '', nm)) < 4:
                    continue
                if ' ' in nm or '-' in nm:      # single tokens only, stated as a limit
                    continue
                k = name_key(nm)
                if not k:
                    continue
                keys.setdefault(k, {})
                keys[k][nm] = min(d, keys[k].get(nm, 1e9))
                n += 1
    out = {}
    for k, names in keys.items():
        best = sorted(names.items(), key=lambda kv: kv[1])[:per_key]
        out[k] = [[nm, round(d)] for nm, d in best]
    return out, n

if __name__ == '__main__':
    idx, n = build()
    blob = json.dumps(idx, ensure_ascii=True, separators=(',', ':'))
    open('names-index.json', 'w').write(blob)
    print(f'names seen {n} · keys {len(idx)} · {len(blob)} bytes')
    for probe in ['Dullstroom', 'Dallstrom', 'Dalstroom', 'Dahlstrom', 'Ballito', 'Nquthu', 'Pedro', 'Better', 'Nieu']:
        k = name_key(probe)
        print(f'  {probe:12} key {k:8} -> {idx.get(k, "no entry")}')
