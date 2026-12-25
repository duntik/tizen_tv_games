#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""English data for «5 букв» / Five Letters.
   tools/words/en/hints-*.txt (answers + hints, source of truth)
   tools/words/en/xmas.txt    (festive words: word|category|associations|note)
   tools/words/en/scowl-5.txt (valid guesses, SCOWL) + tools/words/en/extra-guesses.txt
   -> src/words-en.js  (var FIVE_EN = {...})"""
import json, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
D = ROOT / 'tools' / 'words' / 'en'
RX = re.compile('^[a-z]{5}$')
CATS = {
    'animal': 'Animal', 'plant': 'Plant', 'food': 'Food and drink', 'nature': 'Nature and weather',
    'object': 'Object', 'clothes': 'Clothes and jewellery', 'place': 'Place or building', 'person': 'Person',
    'transport': 'Transport', 'body': 'Body and health', 'time': 'Time', 'event': 'Action or event',
    'feeling': 'Feeling or character', 'idea': 'Idea', 'art': 'Arts and music', 'sport': 'Sport and games',
    'material': 'Material or substance', 'society': 'Society and money', 'science': 'Science and tech',
    'word': 'Words and language', 'sound': 'Sound', 'myth': 'Myth and fairy tale', 'shape': 'Shape and colour',
    'quality': 'Describing word', 'doing': 'Doing word',
}
XCATS = {
    'winter': 'Winter weather', 'tree': 'Tree and decorations', 'table': 'Festive table',
    'story': 'Stories and characters', 'fun': 'Winter fun', 'north': 'Far North',
    'home': 'Cosy home', 'clothes': 'Warm clothes', 'magic': 'Festive magic',
}
MAX_ASSOC = 16
# never accepted as a guess and never an answer (the TV should not "approve" these)
BLOCK = set('''bitch whore pussy penis boobs asses fucks dicks cocks sperm semen sluts rapes raped
horny prick moron idiot booze vodka drunk drugs pills opium porno porny slaty nigga negro gypsy queer
farts turds skank twats wanks wanky bongs spliff hooch tipsy lynch shits shite bimbo pubes pubic
kinky nazis slave fatso retard spunk gonad dildo
dykes homos spics kikes chink honky gooks craps boner vulva titty bonks pimps slags wench cunts hussy
porno nooky jizzy'''.split())
problems = []

def assoc_problem(word, a):
    w, x = word.lower(), a.lower()
    if not x or len(a) > MAX_ASSOC:
        return 'length'
    for t in re.split(r"[\s\-']+", x):
        if len(t) >= 3 and t[:3] == w[:3]:
            return 'first three letters'
    for i in range(len(w) - 3):
        if w[i:i + 4] in x:
            return 'shared root ' + w[i:i + 4]
    return None

def read(path, cats, with_note=False):
    out, order, notes = {}, [], {}
    for n, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        if not line.strip() or line.startswith('#'):
            continue
        parts = line.split('|')
        where = '%s:%d %s' % (path.name, n, parts[0])
        if len(parts) != (4 if with_note else 3):
            problems.append('fields ' + where); continue
        w, c, a = parts[0].strip(), parts[1].strip(), parts[2]
        if not RX.match(w):
            problems.append('not five letters ' + where); continue
        if w in BLOCK:
            problems.append('blocked ' + where); continue
        if w in out:
            problems.append('duplicate ' + where); continue
        if c not in cats:
            problems.append('unknown category %r %s' % (c, where)); continue
        al = [x.strip() for x in a.split(',') if x.strip()]
        if not 2 <= len(al) <= 3:
            problems.append('need 2-3 associations ' + where); continue
        bad = [(x, assoc_problem(w, x)) for x in al if assoc_problem(w, x)]
        if bad:
            problems.append('%s: %s' % (where, bad)); continue
        out[w] = '|'.join([c] + al)
        order.append(w)
        if with_note:
            notes[w] = parts[3].strip()
    return out, order, notes

hints, answers = {}, []
for p in sorted(D.glob('hints-*.txt')):
    h, o, _ = read(p, CATS)
    for w in o:
        if w in hints:
            problems.append('duplicate across files ' + w); continue
        hints[w] = h[w]; answers.append(w)
xh, xmas, notes = read(D / 'xmas.txt', XCATS, True) if (D / 'xmas.txt').exists() else ({}, [], {})
scowl = set(l.strip() for l in (D / 'scowl-5.txt').read_text().splitlines() if l.strip() and not l.startswith('#'))
extra = set()
if (D / 'extra-guesses.txt').exists():
    extra = set(l.strip() for l in (D / 'extra-guesses.txt').read_text().splitlines() if l.strip() and not l.startswith('#'))
notdict = [w for w in answers + xmas if w not in scowl and w not in extra]
guesses = sorted((scowl | extra | set(answers) | set(xmas)) - BLOCK)
assert all(RX.match(w) for w in guesses)
for p in problems:
    print('PROBLEM', p)
if notdict:
    print('NOT IN SCOWL (add to extra-guesses.txt if real):', ' '.join(notdict))
if '--check' in sys.argv:
    print('answers', len(answers), 'xmas', len(xmas), 'guesses', len(guesses))
    sys.exit(1 if problems else 0)
if problems:
    sys.exit('fix the problems above')
data = {'version': 1, 'answers': answers, 'packed': ''.join(guesses), 'xmas': xmas, 'notes': notes,
        'cats': CATS, 'xcats': XCATS, 'hints': hints, 'xhints': xh}
(ROOT / 'src' / 'words-en.js').write_text(
    '/* Five Letters — English data, generated by tools/make_data_en.py, do not edit by hand.\n'
    '   Answers, hints and festive words: written by hand (tools/words/en/*.txt).\n'
    '   Valid guesses: SCOWL (c) 2000-2016 Kevin Atkinson, permissive licence — see tools/words/en/SCOWL-Copyright.txt.\n'
    '   The English daily word depends on the answer list order. */\n'
    'var FIVE_EN = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
print('answers', len(answers), 'xmas', len(xmas), 'guesses', len(guesses))
