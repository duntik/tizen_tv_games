#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Step 2 of the word lists for 4, 6, 7 and 8 letters (see tools/derive_lengths.py and NOTES.md):
   tools/words/len/<lang>-N-cands.txt + tools/curation_len.py -> tools/words/len/<lang>-N-answers.txt
   and cleans tools/words/len/<lang>-N-guesses.txt (blocked words out, every answer in).
   After this the answers files are the source of truth and may be edited by hand;
   then run tools/make_data_len.py."""
import re
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import curation as C5          # noqa: E402  (BLOCK_GUESSES_ROOTS of the Russian five-letter list)
import curation_len as C       # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / 'tools' / 'words' / 'len'
LENGTHS = (4, 6, 7, 8)
norm = lambda w: w.replace('ё', 'е')


def en_block():
    src = (ROOT / 'tools' / 'make_data_en.py').read_text(encoding='utf-8')
    m = re.search(r"BLOCK = set\('''(.*?)'''", src, re.S)
    return set(m.group(1).split()) | C.EN_BLOCK_GUESS


def read_words(p):
    return [l.split()[0] for l in p.read_text(encoding='utf-8').splitlines() if l.strip() and not l.startswith('#')]


def en_form(w, allw):
    """adverbs, plurals, comparatives and superlatives of another word SCOWL has"""
    if w.endswith('ly') and (w[:-2] in allw or (w.endswith('ily') and w[:-3] + 'y' in allw) or w[:-2] + 'e' in allw
                             or (w.endswith('ally') and w[:-4] in allw) or (w.endswith('ably') and w[:-4] + 'able' in allw)):
        return 'adverb'
    if w.endswith('oes') and w[:-2] in allw: return 'plural'
    if w.endswith('ves') and (w[:-3] + 'f' in allw or w[:-3] + 'fe' in allw): return 'plural'
    if w.endswith('men') and w[:-3] + 'man' in allw: return 'plural'
    if w.endswith('ier') and w[:-3] + 'y' in allw: return 'comparative'
    if w.endswith('iest') and w[:-4] + 'y' in allw: return 'superlative'
    if w.endswith('er') and len(w) > 5 and w[-3] == w[-4] and w[:-3] in allw: return 'comparative'
    if w.endswith('est') and len(w) > 6 and w[-4] == w[-5] and w[:-4] in allw: return 'superlative'
    if w.endswith('er') and (w[:-2] in allw or w[:-1] in allw) and w[:-2] in ADJ: return 'comparative'
    return None


ADJ = set('''great small quick cheap short tough clear tight simple thin sweet quiet thick weird bright smart
young old high low long strong close fast hard soft warm cold deep wide late near safe brave kind rich poor
loud fresh light dark calm fine firm wild proud plain rough sharp slow smooth straight strict tall weak'''.split())


def main():
    block = en_block()
    roots = C5.BLOCK_GUESSES_ROOTS
    for lang in ('ru', 'en'):
        for n in LENGTHS:
            gfile = D / ('%s-%d-guesses.txt' % (lang, n))
            head = [l for l in gfile.read_text(encoding='utf-8').splitlines() if l.startswith('#')]
            guesses = set(read_words(gfile))
            if lang == 'ru':
                guesses = {g for g in guesses if g in C.RU_ROOT_OK or not any(r in g for r in roots)}
            else:
                guesses = {g for g in guesses if g not in block}
            cands = read_words(D / ('%s-%d-cands.txt' % (lang, n)))[:C.CUT[(lang, n)]]
            rem = set(map(norm, C.REMOVE.get((lang, n), [])))
            out, seen, why = [], set(), {}
            for w in cands + C.ADD.get((lang, n), []):
                w = C.RU_DISPLAY.get(w, w)
                k = norm(w)
                if k in seen:
                    continue
                if k in rem:
                    why['hand'] = why.get('hand', 0) + 1; continue
                if lang == 'en':
                    if w in C.EN_FUNCTION or w in block:
                        why['function'] = why.get('function', 0) + 1; continue
                    f = en_form(w, guesses)
                    if f:
                        why[f] = why.get(f, 0) + 1; continue
                if k not in guesses:
                    print('%s-%d: %s is not a valid guess — skipped' % (lang, n, w)); continue
                assert len(w) == n, w
                seen.add(k)
                out.append(w)
            out.sort(key=norm)
            (D / ('%s-%d-answers.txt' % (lang, n))).write_text('\n'.join(out) + '\n', encoding='utf-8')
            gfile.write_text('\n'.join(head + sorted(guesses)) + '\n', encoding='utf-8')
            print('%s %d: answers %d, guesses %d, removed %s' % (lang, n, len(out), len(guesses), why))


if __name__ == '__main__':
    main()
