# Dictionaries of «Балда» / Balda: sources and licences

`ru.txt` / `en.txt` (one word per line: the word, a tab, its tier 1–4, and `-` for a tier-1 word that is not used as a
starting word) and the generated `src/words-ru.js` / `src/words-en.js` are made by `tools/build_words.py`. Every word
in them is a word of the word list named below; the other sources were used only to choose and rank, nothing of them
is bundled.

## Russian — 48 368 nouns

| Source | What was used | Version | Licence |
|---|---|---|---|
| Harrix/Russian-Nouns (github.com/Harrix/Russian-Nouns), `dist/russian_nouns.txt` | the words: nouns in the nominative singular (51 300) | `main`, downloaded 2027-01-01 (the copy «5 букв» used) | MIT, © 2018-present Sergienko Anton — text in `LICENSE-Harrix-Russian-Nouns.md` |
| OpenCorpora dictionary via `pymorphy3` + `pymorphy3-dicts-ru` 2.4.417150.4580142 | filtering only: words whose every reading is a name, a place, an organisation, plural-only or not a noun are dropped; the «clean» reading for the tiers | OpenCorpora 0.92, revision 417150 | data CC BY-SA 3.0, package MIT |
| hermitdave/FrequencyWords (github.com/hermitdave/FrequencyWords), `content/2018/ru/ru_full.txt` | ranking only: how common a word is (the word and its case forms in OpenSubtitles 2018), for the tiers | `master`, downloaded 2027-01-01 | CC BY-SA 4.0 |

Filtered out by hand-written rules in `tools/build_words.py`: obscene and rude words and insults (a list of roots and
words, with exceptions for innocent words that share the letters: команда, колебание, мандарин…), drugs, a few grim or
adult words. ё is folded into е. Tiers: 1 — the 3 000 most common «clean» nouns (the easy computer and the starting
words), 2 — the next 6 000 (medium), 3 — the rest seen in the subtitles (hard), 4 — everything else (accepted from
players, never played by the computer).

Licence of the bundled Russian list: the words are a subset of Harrix/Russian-Nouns (MIT). The selection and the tiers
were worked out with OpenCorpora (CC BY-SA 3.0) and FrequencyWords (CC BY-SA 4.0); to be on the safe side — as «5 букв»
does with its lists — treat `ru.txt` and `src/words-ru.js` as **CC BY-SA 4.0** (attribution: Anton Sergienko,
OpenCorpora contributors, Hermit Dave / OpenSubtitles). If a list free of share-alike terms is ever needed, rebuild
with the tiers from the word list alone (the game works the same, the computer's word choice is less natural).

## English — 24 355 nouns

| Source | What was used | Version | Licence |
|---|---|---|---|
| Princeton WordNet 3.1 via the npm package `wordnet-db` 3.1.14 (`dict/data.noun`, `index.adv`, `index.adj`) | the nouns (lower-case lemmas only, so no names); adverbs and adjectives are not starting words | WordNet 3.1 | WordNet licence (permissive; text in `WordNet-LICENSE.txt`) |
| SCOWL via the npm package `wordlist-english` 1.2.1 (`english`, `american`, `british` lists of levels 10–60) | the words must be in SCOWL; the SCOWL level gives the tier (≤ 20 → 1, 35 → 2, 40–50 → 3, 55–60 → 4) | SCOWL 2016 | permissive, text in `SCOWL-Copyright.txt` |

Plurals of other nouns, two-letter words other than ad, ax, ox, id, pa, ma, pi, mu, nu, xi, and rude words are left
out. The English list is under the WordNet and SCOWL terms (no share-alike).
