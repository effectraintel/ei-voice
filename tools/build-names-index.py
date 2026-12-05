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

def build(path='ZA.txt', per_key=40):
    # BUILD 521. THE CAP OF THREE WAS COSTING CORRECTNESS AND SAVING NOTHING. A sound can belong to many real
    # places, and keeping only the three nearest dropped the correct spelling twice in one evening: Bloemfontein
    # lost to its own transliterations, and Nelspruit was absent from its own sound entirely. The entire
    # single-token gazetteer is 10,825 names, so keeping all of them adds about 20KB to a 276KB file. A name the
    # index does not hold is a name the resolver can invent over, which is the worst thing it can do; a name it
    # holds and never uses costs nothing.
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
                # BUILD 521. A TRANSLITERATION IS NOT A SPELLING. "blomaphante'ina" is what Bloemfontein is
                # called in another script, not a way a South African says it, so it has no business competing
                # to be the spelling the resolver puts on his screen.
                if re.search(r'[^A-Za-z]', nm):
                    continue
                if ' ' in nm or '-' in nm:      # single tokens only, stated as a limit
                    continue
                k = name_key(nm)
                if not k:
                    continue
                keys.setdefault(k, {})
                rec = keys[k].get(nm)
                prim = (nm == r[1] or nm == r[2])
                if rec is None:
                    keys[k][nm] = [d, prim]
                else:
                    rec[0] = min(d, rec[0])
                    rec[1] = rec[1] or prim
                n += 1
    out = {}
    for k, names in keys.items():
        # BUILD 521. THE PRIMARY NAME ALWAYS WINS ITS OWN SOUND.
        # Boss, 5 Dec 2026 20:23: "Bloemfontein came out is eBloemfontein". The readers were right; the INDEX
        # rewrote a correct name into a wrong one. Bloemfontein's real entry carries alternatenames including
        # EBloemfontein, IBloemfontein, Blumfonteyn and blomaphante'ina, all of which key to plmfntn, and every one
        # of them sits at the same 487km from HOME. The old sort was by distance alone, so four names tied and the
        # tie was broken by the arbitrary order of a Python set. "Bloemfontein" lost, three transliterations were
        # stored, the "already held" check never fired, and the resolver dutifully corrected the right word into
        # the wrong one. A tie must never be broken by chance: the primary name outranks any alternate of itself.
        best = sorted(names.items(), key=lambda kv: (not kv[1][1], kv[1][0], kv[0]))[:per_key]
        out[k] = [[nm, round(d)] for nm, (d, _p) in best]
    return out, n

def narrow_keys(keys):
    """BUILD 519. THE SOUNDS AN ORDINARY ENGLISH WORD ALREADY OCCUPIES.

    The resolver's spelling allowance grows with word length and stops at 2 edits for a seven- or eight-letter
    word. "Viralum" is 3 edits from "Verulam" and differs only in its vowels, which is exactly the class the
    resolver exists to fix, so 519 lets a seven-letter word drift one edit further - but only where the sound is
    free. Raised without this guard the allowance rewrote 22 ordinary words into towns over Boss's own 284
    readings: "position" into Boston six times, "already" into Alrode, "tonight" into Tongaat, "sitting" into
    Seoding, "basement" into Bosmont, "America" into Marico. Every one of those is a common English word; "Viralum"
    and "Virilum" are not words at all. So a skeleton is withheld from widening when any word at wordfreq zipf
    >= 3.0 already occupies it, computed here once and shipped with the index rather than looked up at runtime.
    """
    try:
        from wordfreq import top_n_list, zipf_frequency
    except ImportError:
        print('  wordfreq absent, so narrow cannot be computed; the resolver will not widen')
        return []
    danger = set()
    for w in top_n_list('en', 120000):
        if w.isalpha() and len(w) >= 5 and zipf_frequency(w, 'en') >= 3.0:
            danger.add(name_key(w))
    return sorted(k for k in keys if k in danger)


if __name__ == '__main__':
    idx, n = build()
    narrow = narrow_keys(set(idx))
    blob = json.dumps({'places': idx, 'narrow': narrow}, ensure_ascii=True, separators=(',', ':'))
    print(f'narrow withheld from widening: {len(narrow)}')
    open('names-index.json', 'w').write(blob)
    print(f'names seen {n} · keys {len(idx)} · {len(blob)} bytes')
    for probe in ['Dullstroom', 'Dallstrom', 'Dalstroom', 'Dahlstrom', 'Ballito', 'Nquthu', 'Pedro', 'Better', 'Nieu']:
        k = name_key(probe)
        print(f'  {probe:12} key {k:8} -> {idx.get(k, "no entry")}')
