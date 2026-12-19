#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Step 1 of the word-list pipeline (see NOTES.md). Needs: pip install pymorphy3 pymorphy3-dicts-ru, and in /tmp/wl:
     nouns.txt   <- https://raw.githubusercontent.com/Harrix/Russian-Nouns/main/dist/russian_nouns.txt
     ru_50k.txt  <- https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/ru/ru_50k.txt
   Writes /tmp/wl/guess.txt (all 5-letter nouns) and /tmp/wl/cands.txt (answer candidates by frequency).
   Step 2: tools/build_words.py (applies tools/curation.py). Step 3: tools/make_data.py."""
import re, sys, collections
import pymorphy3
m = pymorphy3.MorphAnalyzer()
RX = re.compile('^[а-яё]{5}$')
norm = lambda w: w.replace('ё','е')
harrix = [w.strip() for w in open('/tmp/wl/nouns.txt', encoding='utf-8')]
h5 = {}
for w in harrix:
    if RX.match(w): h5.setdefault(norm(w), w)
BAD = {'Name','Surn','Patr','Geox','Orgn','Trad','Abbr','Init'}
oc = {}      # norm -> (display, strict_ok)
for word, tag, nf, pid, idx in m.iter_known_word_parses():
    if tag.POS != 'NOUN' or tag.case != 'nomn': continue
    if not RX.match(word) or word != nf: continue
    g = set(str(tag).replace(' ',',').split(','))
    if g & BAD: continue
    strict = tag.number == 'sing' and not (g & {'Infr','Slng','Arch','Erro','Dist','Pltm','Fixd','Subx'})
    if tag.number == 'plur' and 'Pltm' not in g: continue
    k = norm(word)
    old = oc.get(k)
    disp = word if ('ё' in word or not old) else old[0]
    oc[k] = (disp, strict or (old[1] if old else False))
freq = collections.Counter()
for line in open('/tmp/wl/ru_50k.txt', encoding='utf-8'):
    w, c = line.split(); c = int(c)
    ps = m.parse(w)
    if not ps: continue
    p = ps[0]
    if p.tag.POS == 'NOUN' and p.score >= 0.3:
        freq[norm(p.normal_form)] += c
print('harrix5', len(h5), 'oc5', len(oc), file=sys.stderr)
guess = set(h5) | set(oc)
open('/tmp/wl/guess.txt','w').write('\n'.join(sorted(guess)))
cands = []
for k,(disp,strict) in oc.items():
    if strict and k in h5 and freq[k] > 0:
        d = disp if 'ё' in disp else (h5[k] if 'ё' in h5[k] else disp)
        cands.append((freq[k], d))
cands.sort(reverse=True)
open('/tmp/wl/cands.txt','w').write('\n'.join('%s %d' % (d,f) for f,d in cands))
print('guess', len(guess), 'cands', len(cands), file=sys.stderr)
rest = sorted(d for k,(d,s) in oc.items() if s and k in h5 and freq[k]==0)
open('/tmp/wl/rest.txt','w').write('\n'.join(rest))
only = sorted('%s'%d for k,(d,s) in oc.items() if s and k not in h5 and freq[k]>300)
open('/tmp/wl/only_oc.txt','w').write('\n'.join(only))
