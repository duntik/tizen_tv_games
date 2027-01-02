#!/usr/bin/env python3
"""Build the dictionaries of «Балда» / Balda: tools/words/{ru,en}.txt (word<TAB>tier) and src/words-{ru,en}.js.

    python3 tools/build_words.py --src DIR [--wordnet DIR] [--scowl DIR]

DIR holds the downloaded sources (see tools/words/LICENSES.md): russian_nouns.txt (Harrix/Russian-Nouns),
ru_full.txt (hermitdave/FrequencyWords, used only to rank), and for English the WordNet database (the npm package
wordnet-db: dict/data.noun) and SCOWL (the npm package wordlist-english: <variant>-words-<level>.json). The Russian
morphology comes from pymorphy3 with its OpenCorpora dictionary (pip: pymorphy3, pymorphy3-dicts-ru), used only to
filter. After a build the .txt files are the source of truth: edit them by hand, then `--js-only` rewrites the .js.

Tiers (what the computer may play): 1 common (easy, the starting words), 2 usual (medium), 3 known (hard), 4 rare
(accepted from players, never played by the computer).

The .js format (compact, built into a trie on the TV without any lookups): words sorted, each written as one capital
letter A.. for the length of the prefix it shares with the word before, then its own letters, then its tier digit;
ё is folded into е. The starting words are the tier-1 words of 5, 6 and 7 letters."""
import argparse, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'tools' / 'words'
MAXLEN = 15

# obscene and rude roots: never accepted, never played (the roots of «5 букв» plus insults and the vulgar)
RU_BAD = re.compile('|'.join([
    '^(хуй|хуе|хуё|хуя)', 'пизд', '^(еб|ёб)', 'ебан(?!ие|а$)', 'еблан', 'бляд', 'блят', '^муда', '^мудак', '^мудил', '^манда$', '^елда',
    '^жид$', '^жидов', '^хохол$', '^кацап', '^чурка$', '^говн', '^сучк[аи]$', '^сучар', 'шлюх', 'дроч', 'залуп', '^срак', '^сран',
    'засран', '^жоп', '^пидор', '^пидар', 'педераст', '^педик$', '^гомик', 'сиськ', '^сперм', '^херн', '^херов', '^хрен',
    'дерьм', 'ублюд', 'задниц', '^мраз', '^гнид', 'паскуд', 'сволоч', 'шалав', 'потаскух', '^курв', 'минет', 'оргазм', '^порн',
    '^секс(?!т)', '^эрот', '^пенис', 'вагин', 'мошонк', '^фаллос', '^дебил', '^идиот', '^кретин', '^придур', 'лесби',
    'проститут', 'бордел', '^наркот', '^героин$', '^кокаин', 'гашиш', 'насил', 'самоубий', 'суицид', '^труп(ик)?$',
    '^полутруп', 'педофил', 'нацист', 'фашист', 'транссексуал', 'гомосексуал']))
RU_WORDS = set('сука кобель хер член кал моча пердун пердеж пук блуд блудница путана бомж негр ниггер черномазый косоглазый '
               'жиртрест дура дурак дурень тупица чмо лох лошара шваль падла гад гадина быдло урод уродина '
               'пьянь пьяница алкаш алкоголик наркоман нарик киллер бандит убийца убийство казнь виселица'.split())
RU_NOAI = set('аборт любовница любовник любовница изменник изменница проклятие'.split())   # fine words the computer doesn't play
RU_TWO = set('ад ум яд юг ас ил еж ус як ям уд ар ор ом ха'.split())    # two-letter words the computer may play

EN_BLOCK = set('''fuck shit cunt piss dick tits twat wank fags nazi slut rape arse cock dyke homo spic kike gook jizz porn
fucker faggot nigger retard rapist whore bitch bastard bollocks blowjob dildo pussy penis boob boobs sperm semen horny prick
moron idiot nigga negro gypsy queer fart turd skank shite bimbo pube kinky slave fatso spunk gonad vulva titty pimp slag wench
hussy nooky crap boner asshole arsehole butthole douche douchebag jackass dumbass wanker tosser bugger sodomy sodomite orgasm
porno pornography clitoris vagina scrotum testicle masturbation erection condom brothel prostitute harlot strumpet hooker
heroin cocaine crack meth junkie suicide murder murderer corpse rapist lynching genocide holocaust anus rectum feces
urine enema'''.split())
NOSTART = set()           # tier-1 words that are not good starting words (a column «-» in the .txt)
EN_TWO = set('ad ax ox id pa ma pi mu nu xi'.split())


def fold(w):
    return w.lower().replace('ё', 'е')


def ru_build(src):
    import pymorphy3
    m = pymorphy3.MorphAnalyzer()
    words = [w.strip() for w in (src / 'russian_nouns.txt').read_text(encoding='utf-8').split('\n') if w.strip()]
    freq = {}
    for line in (src / 'ru_full.txt').open(encoding='utf-8'):
        p = line.split()
        if len(p) == 2:
            f = fold(p[0])
            freq[f] = freq.get(f, 0) + int(p[1])
    PROPER = {'Name', 'Surn', 'Patr', 'Geox', 'Orgn', 'Trad', 'Init'}
    RARE = {'Slng', 'Arch', 'Litr', 'Erro', 'Dist', 'Infr'}
    out, clean = {}, {}
    for w in words:
        f = fold(w)
        if not re.fullmatch('[а-я]{2,%d}' % MAXLEN, f):
            continue
        if f in RU_WORDS or RU_BAD.search(f):
            continue
        ps = m.parse(w)
        known = [p for p in ps if p.is_known]
        nouns = [p for p in known if p.tag.POS == 'NOUN']
        if known and not nouns:
            continue                                    # only an interjection, an adverb…: not a noun
        lemma = [p for p in nouns if fold(p.normal_form) == f]
        if lemma and all(set(p.tag.grammemes) & PROPER for p in lemma):
            continue                                    # a name or a place
        if lemma and all('Pltm' in p.tag for p in lemma):
            continue                                    # plural only («брюки»): not a singular
        # clean: the most likely reading of the word is this noun in the nominative singular, not slang or archaic
        top = ps[0]
        ok = (top.is_known and top.tag.POS == 'NOUN' and fold(top.normal_form) == f and 'nomn' in top.tag and
              not (set(top.tag.grammemes) & (RARE | PROPER)) and 'Pltm' not in top.tag)
        out[f] = True
        clean[f] = ok and (len(f) > 2 or f in RU_TWO)
    # commonness: the subtitles' count of the word itself (at most 4 × the rest, so a name that is spelt like a noun
    # does not count for much), plus the counts of its other case forms whose likeliest reading is this noun
    score = {}
    for w in out:
        if not clean[w] or w in RU_NOAI:
            continue
        lemma = [p for p in m.parse(w) if p.tag.POS == 'NOUN' and fold(p.normal_form) == w]
        obl = 0
        if lemma:
            for f in set(fold(x.word) for x in lemma[0].lexeme) - {w}:
                tp = m.parse(f)[0]
                if tp.tag.POS == 'NOUN' and fold(tp.normal_form) == w:
                    obl += freq.get(f, 0)
        score[w] = min(freq.get(w, 0), 4 * obl + 1) + obl
    rank = sorted((w for w in score if score[w] > 0), key=lambda w: (-score[w], w))
    tier = {}
    for i, w in enumerate(rank):
        tier[w] = 1 if i < 3000 else (2 if i < 9000 else 3)
    for w in out:
        tier.setdefault(w, 4)                           # rare, or never seen in the subtitles: the computer doesn't play it
    return tier


def en_build(wordnet, scowl):
    lex = set()
    for line in (wordnet / 'dict' / 'data.noun').open(encoding='latin-1'):
        if line.startswith('  '):
            continue
        p = line.split()
        for i in range(int(p[3], 16)):
            w = re.sub(r'\(.*\)$', '', p[4 + 2 * i])
            if re.fullmatch('[a-z]{2,%d}' % MAXLEN, w):
                lex.add(w)
    lvl = {}
    for L in (10, 20, 35, 40, 50, 55, 60):
        for v in ('english', 'american', 'british'):
            for w in json.loads((scowl / ('%s-words-%d.json' % (v, L))).read_text(encoding='utf-8')):
                lvl.setdefault(w, L)
    other = set()                                       # adverbs and adjectives: not a starting word
    for f in ('index.adv', 'index.adj'):
        for line in (wordnet / 'dict' / f).open(encoding='latin-1'):
            if not line.startswith(' '):
                other.add(line.split(' ', 1)[0])
    tier = {}
    for w in lex:
        if w not in lvl or w in EN_BLOCK:
            continue
        if len(w) == 2 and w not in EN_TWO:
            continue
        if w.endswith('s') and not re.search('(ss|us|is|ics)$', w):
            if w[:-1] in lex or (w.endswith('es') and w[:-2] in lex) or (w.endswith('ies') and w[:-3] + 'y' in lex):
                continue                                # a plural of another noun
        L = lvl[w]
        tier[w] = 1 if L <= 20 else (2 if L <= 35 else (3 if L <= 50 else 4))
        if tier[w] == 1 and (w in other or w.endswith('ing')):
            NOSTART.add(w)
    return tier


def write_txt(lang, tier):
    path = OUT / (lang + '.txt')
    path.write_text(''.join('%s\t%d%s\n' % (w, tier[w], '\t-' if w in NOSTART else '') for w in sorted(tier)), encoding='utf-8')
    return path


def read_txt(lang):
    tier = {}
    for line in (OUT / (lang + '.txt')).read_text(encoding='utf-8').split('\n'):
        if line.strip():
            f = line.split('\t')
            tier[f[0]] = int(f[1])
            if len(f) > 2 and f[2] == '-':
                NOSTART.add(f[0])
    return tier


def encode(tier):
    prev, parts = '', []
    for w in sorted(tier):
        k = 0
        while k < len(prev) and k < len(w) and prev[k] == w[k]:
            k += 1
        parts.append(chr(65 + k) + w[k:] + str(tier[w]))
        prev = w
    return ''.join(parts)


def write_js(lang, tier):
    alpha = 'абвгдежзийклмнопрстуфхцчшщъыьэюя' if lang == 'ru' else 'abcdefghijklmnopqrstuvwxyz'
    starts = sorted(w for w in tier if tier[w] == 1 and 5 <= len(w) <= 7 and w not in NOSTART)
    data = encode(tier)
    counts = [sum(1 for w in tier if tier[w] == t) for t in (1, 2, 3, 4)]
    js = ('/* «Балда» / Balda — the %s dictionary (%d nouns; tiers 1–4: %s). Generated by tools/build_words.py from\n'
          '   tools/words/%s.txt — do not edit by hand. Sources and licences: tools/words/LICENSES.md. */\n'
          'var BaldaWords = BaldaWords || {};\n'
          'BaldaWords.%s = {\n  alpha: %s,\n  count: %d,\n  starts: %s,\n  data: %s\n};\n'
          'if (typeof module !== \'undefined\' && module.exports) { module.exports = BaldaWords; }\n') % (
        'Russian' if lang == 'ru' else 'English', len(tier), ' / '.join(map(str, counts)), lang, lang,
        json.dumps(alpha, ensure_ascii=False), len(tier), json.dumps(' '.join(starts), ensure_ascii=False), json.dumps(data, ensure_ascii=False))
    path = ROOT / 'src' / ('words-%s.js' % lang)
    path.write_text(js, encoding='utf-8')
    print('%s: %d words (tiers %s), %d starting words, %s %d KB' % (lang, len(tier), counts, len(starts), path.name, path.stat().st_size // 1024))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', type=Path)
    ap.add_argument('--wordnet', type=Path)
    ap.add_argument('--scowl', type=Path)
    ap.add_argument('--js-only', action='store_true')
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if not a.js_only:
        if not a.src:
            sys.exit('--src DIR is needed (or --js-only)')
        write_txt('ru', ru_build(a.src))
        write_txt('en', en_build(a.wordnet or a.src / 'wordnet-db', a.scowl or a.src / 'wordlist-english'))
    for lang in ('ru', 'en'):
        write_js(lang, read_txt(lang))


if __name__ == '__main__':
    main()
