# Word lists of «Быки и коровы» / Bulls and Cows: sources and licences

`ru.txt` / `en.txt` (one word per line: the word, a tab, its tier 1–4) are the nouns of 4, 5 and 6 letters of the
dictionaries of «Балда» / Balda in this repository (`balda/tools/words/`, see `balda/tools/words/LICENSES.md` for how
those were made); `tools/build_words.py --from ../balda/tools/words` takes them again, and makes `src/words-ru.js` /
`src/words-en.js`. ё is folded into е. Tier 1 (the commonest) is where the computer takes its secret words (and the
code of the day); every tier is accepted as a guess or a player's secret.

## Russian — 9 585 nouns

| Source | What was used | Licence |
|---|---|---|
| Harrix/Russian-Nouns (github.com/Harrix/Russian-Nouns), `dist/russian_nouns.txt` | the words: nouns in the nominative singular | MIT, © 2018-present Sergienko Anton — text in `LICENSE-Harrix-Russian-Nouns.md` |
| OpenCorpora dictionary via `pymorphy3` | filtering only (names, places, plural-only words and non-nouns dropped) and the «clean» reading for the tiers | data CC BY-SA 3.0, package MIT |
| hermitdave/FrequencyWords, `content/2018/ru/ru_full.txt` | ranking only: how common a word is (OpenSubtitles 2018), for the tiers | CC BY-SA 4.0 |

As in Balda, treat `ru.txt` and `src/words-ru.js` as **CC BY-SA 4.0** (attribution: Anton Sergienko, OpenCorpora
contributors, Hermit Dave / OpenSubtitles): the words are a subset of Harrix/Russian-Nouns (MIT), the selection and the
tiers were worked out with the share-alike sources.

## English — 6 724 nouns

| Source | What was used | Licence |
|---|---|---|
| Princeton WordNet 3.1 (npm `wordnet-db` 3.1.14) | the nouns (lower-case lemmas only, so no names) | WordNet licence (permissive; text in `WordNet-LICENSE.txt`) |
| SCOWL (npm `wordlist-english` 1.2.1) | the words must be in SCOWL; its level gives the tier | permissive, text in `SCOWL-Copyright.txt` |

Plurals and rude words are left out (as in Balda), and three odd tier-1 words (`tools/build_words.py` DROP). The
English list is under the WordNet and SCOWL terms (no share-alike).
