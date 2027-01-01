#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Word lists for the other word lengths (1.2.0): 4, 6, 7 and 8 letters, Russian and English.
   The five-letter lists are NOT touched (the daily word depends on them): they stay in tools/words/*.txt and
   tools/words/en/, built by tools/make_data.py / tools/make_data_en.py as before.

   Step 1 (this script) writes candidate files into tools/words/len/ — run it once, then curate by hand:
       python3 tools/derive_lengths.py /path/to/sources
   The sources folder must hold (see tools/words/LICENSES.md for versions and licences):
       russian_nouns.txt   Harrix/Russian-Nouns dist/russian_nouns.txt
       ru_full.txt         hermitdave/FrequencyWords content/2018/ru/ru_full.txt
       en_full.txt         hermitdave/FrequencyWords content/2018/en/en_full.txt
       wordlist-english/   the npm package wordlist-english 1.2.1 unpacked (SCOWL)
   and pymorphy3 + pymorphy3-dicts-ru must be installed (OpenCorpora).
   Output per language and length N:
       tools/words/len/<lang>-N-guesses.txt   every accepted guess (no ё: folded to е for Russian)
       tools/words/len/<lang>-N-cands.txt     answer candidates, most frequent first ("word count")
   Step 2: tools/curation_len.py (hand-made REMOVE lists) + tools/build_lengths.py -> <lang>-N-answers.txt.
   Step 3: tools/make_data_len.py -> src/words-len-ru.js, src/words-len-en.js."""
import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'tools' / 'words' / 'len'
LENGTHS = (4, 6, 7, 8)
norm = lambda w: w.replace('ё', 'е')


def russian(src):
    import pymorphy3
    m = pymorphy3.MorphAnalyzer()
    harrix = [w.strip() for w in open(src / 'russian_nouns.txt', encoding='utf-8')]
    BAD = {'Name', 'Surn', 'Patr', 'Geox', 'Orgn', 'Trad', 'Abbr', 'Init'}
    rx = {n: re.compile('^[а-яё]{%d}$' % n) for n in LENGTHS}
    h = {n: {} for n in LENGTHS}
    for w in harrix:
        for n in LENGTHS:
            if rx[n].match(w):
                h[n].setdefault(norm(w), w)
    oc = {n: {} for n in LENGTHS}          # norm -> (display, strict_ok)
    for word, tag, nf, pid, idx in m.iter_known_word_parses():
        if tag.POS != 'NOUN' or tag.case != 'nomn' or word != nf:
            continue
        n = len(word)
        if n not in rx or not rx[n].match(word):
            continue
        g = set(str(tag).replace(' ', ',').split(','))
        if g & BAD:
            continue
        if tag.number == 'plur' and 'Pltm' not in g:
            continue
        strict = tag.number == 'sing' and not (g & {'Infr', 'Slng', 'Arch', 'Erro', 'Dist', 'Pltm', 'Fixd', 'Subx'})
        k = norm(word)
        old = oc[n].get(k)
        disp = word if ('ё' in word or not old) else old[0]
        oc[n][k] = (disp, strict or (old[1] if old else False))
    freq = collections.Counter()
    cache = {}
    for line in open(src / 'ru_full.txt', encoding='utf-8'):
        parts = line.split()
        if len(parts) != 2:
            continue
        w, c = parts[0], int(parts[1])
        if c < 3:
            break                            # the file is sorted by count
        if not (4 <= len(w) <= 9) or not re.match('^[а-яё]+$', w):
            continue
        p = cache.get(w)
        if p is None:
            ps = m.parse(w)
            p = cache[w] = (ps[0].tag.POS == 'NOUN' and ps[0].score >= 0.3, ps[0].normal_form) if ps else (False, '')
        if p[0]:
            freq[norm(p[1])] += c
    for n in LENGTHS:
        guess = set(h[n]) | set(oc[n])
        (OUT / ('ru-%d-guesses.txt' % n)).write_text('\n'.join(sorted(guess)) + '\n', encoding='utf-8')
        cands = []
        for k, (disp, strict) in oc[n].items():
            if strict and k in h[n] and freq[k] > 0:
                d = disp if 'ё' in disp else (h[n][k] if 'ё' in h[n][k] else disp)
                cands.append((freq[k], d))
        cands.sort(key=lambda x: (-x[0], x[1]))
        (OUT / ('ru-%d-cands.txt' % n)).write_text('\n'.join('%s %d' % (d, f) for f, d in cands) + '\n', encoding='utf-8')
        print('ru', n, 'guesses', len(guess), 'candidates', len(cands))


def english(src):
    pkg = src / 'wordlist-english'
    rx = {n: re.compile('^[a-z]{%d}$' % n) for n in LENGTHS}
    level = {}                                # word -> lowest SCOWL level it appears in
    for f in sorted(pkg.glob('*-words-*.json')):
        dialect, _, lv = f.stem.rpartition('-words-')
        if dialect not in ('english', 'american', 'british') or int(lv) > 60:
            continue
        for w in json.loads(f.read_text(encoding='utf-8')):
            if any(r.match(w) for r in rx.values()):
                level[w] = min(level.get(w, 99), int(lv))
    freq = {}
    for line in open(src / 'en_full.txt', encoding='utf-8'):
        parts = line.split()
        if len(parts) != 2:
            continue
        if int(parts[1]) < 3:
            break
        if parts[0] in level and parts[0] not in freq:
            freq[parts[0]] = int(parts[1])
    words = set(level)
    allw = set()
    for f in sorted(pkg.glob('*-words-*.json')):
        dialect, _, lv = f.stem.rpartition('-words-')
        if dialect in ('english', 'american', 'british') and int(lv) <= 60:
            allw.update(json.loads(f.read_text(encoding='utf-8')))

    def inflected(w):
        """a plural, past tense, -ing form or comparative of a word SCOWL also has: Wordle keeps these out of the answers"""
        if w.endswith('ies') and (w[:-3] + 'y') in allw: return True
        if w.endswith('es') and w[:-2] in allw and w[-3] in 'sxzh': return True
        if w.endswith('s') and not w.endswith('ss') and w[:-1] in allw: return True
        if w.endswith('ied') and (w[:-3] + 'y') in allw: return True
        if w.endswith('ed') and (w[:-2] in allw or w[:-1] in allw or (len(w) > 4 and w[-3] == w[-4] and w[:-3] in allw)): return True
        if w.endswith('ing') and (w[:-3] in allw or (w[:-3] + 'e') in allw or (len(w) > 5 and w[-4] == w[-5] and w[:-4] in allw)): return True
        if w.endswith('er') and (w[:-2] in allw or w[:-1] in allw) and len(w) <= 6: return True
        if w.endswith('est') and (w[:-3] in allw or w[:-2] in allw): return True
        return False
    for n in LENGTHS:
        guess = sorted(w for w in words if rx[n].match(w))
        (OUT / ('en-%d-guesses.txt' % n)).write_text(
            '# %d-letter lowercase words from SCOWL (levels 10-60, English/American/British), npm wordlist-english 1.2.1\n' % n
            + '\n'.join(guess) + '\n', encoding='utf-8')
        cands = [(freq[w], w) for w in guess if level[w] <= 35 and w in freq and not inflected(w)]
        cands.sort(key=lambda x: (-x[0], x[1]))
        (OUT / ('en-%d-cands.txt' % n)).write_text('\n'.join('%s %d' % (w, f) for f, w in cands) + '\n', encoding='utf-8')
        print('en', n, 'guesses', len(guess), 'candidates', len(cands))


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    OUT.mkdir(parents=True, exist_ok=True)
    src = Path(sys.argv[1])
    english(src)
    russian(src)
