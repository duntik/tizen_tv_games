#!/usr/bin/env python3
"""Drop lines whose word is not 5 letters or is a duplicate (authoring helper for words/en/hints-*.txt)."""
import re, sys
from pathlib import Path
D = Path(__file__).resolve().parent.parent / 'words' / 'en'
seen = set()
drop = set(sys.argv[1:])
for p in sorted(D.glob('hints-*.txt')):
    out, n = [], 0
    for line in p.read_text(encoding='utf-8').splitlines():
        if line.startswith('#') or not line.strip():
            out.append(line); continue
        w = line.split('|')[0].strip()
        if not re.fullmatch('[a-z]{5}', w) or w in seen or w in drop:
            n += 1; continue
        seen.add(w); out.append(line)
    p.write_text('\n'.join(out) + '\n', encoding='utf-8')
    if n: print(p.name, 'dropped', n)
