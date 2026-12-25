#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Rebuild tools/words/answers.txt + tools/words/guesses.txt from the derived candidates and tools/curation.py.
   Inputs (written by tools/derive_candidates.py into /tmp/wl): cands.txt, guess.txt
   After this, run tools/make_data.py to regenerate src/words-*.js.
   NOTE: tools/words/answers.txt is the source of truth afterwards and may be edited by hand."""
import re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import curation as C
ROOT = Path(__file__).resolve().parent.parent
norm = lambda w: w.replace('ё', 'е')
RX = re.compile('^[а-яё]{5}$')
guess = set(Path('/tmp/wl/guess.txt').read_text(encoding='utf-8').split()) | set(map(norm, C.EXTRA_GUESSES))
guess = {g for g in guess if not any(r in g for r in C.BLOCK_GUESSES_ROOTS)}
cands = [l.split()[0] for l in Path('/tmp/wl/cands.txt').read_text(encoding='utf-8').splitlines()]
rem = set(map(norm, C.REMOVE))
ans, seen = [], set()
for w in cands + C.ADD:
    k = norm(w)
    if k in rem or k in seen: continue
    assert RX.match(w), w
    if k not in guess: print('not in guess list, skipped:', w); continue
    seen.add(k); ans.append(w)
ans.sort(key=norm)
(ROOT / 'tools' / 'words' / 'answers.txt').write_text('\n'.join(ans) + '\n', encoding='utf-8')
(ROOT / 'tools' / 'words' / 'guesses.txt').write_text('\n'.join(sorted(guess)) + '\n', encoding='utf-8')
print('answers', len(ans), 'guesses', len(guess), 'with ё', sum('ё' in a for a in ans))
