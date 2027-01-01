# Word lists: sources and licences

`answers.txt` and `guesses.txt` (and the generated `src/words-*.js`) are derived data. Treat them as
**CC BY-SA** (attribution + share-alike), because the largest source is share-alike.

| Source | What was used | Version | Licence |
|---|---|---|---|
| OpenCorpora dictionary (opencorpora.org), packaged as `pymorphy3-dicts-ru` on PyPI | part of speech, case, number and the Name/Surn/Geox/Abbr/Slng/Arch… tags; noun lemmas | package 2.4.417150.4580142 = OpenCorpora dictionary 0.92, revision 417150 | data: CC BY-SA 3.0 (OpenCorpora); package: MIT |
| Harrix/Russian-Nouns (github.com/Harrix/Russian-Nouns), `dist/russian_nouns.txt` | list of nouns in the nominative singular (51 300 words) | `main` branch as downloaded on 2026-12-19 | MIT, © 2018-present Sergienko Anton — text in `LICENSE-Harrix-Russian-Nouns.md` |
| hermitdave/FrequencyWords (github.com/hermitdave/FrequencyWords), `content/2018/ru/ru_50k.txt` | word-form counts from OpenSubtitles 2018, used only to rank answer candidates | `master` branch as downloaded on 2026-12-19 | content: CC BY-SA 4.0; code: MIT |

Attribution: © OpenCorpora contributors (CC BY-SA 3.0); © Anton Sergienko (MIT);
© Hermit Dave, FrequencyWords (CC BY-SA 4.0), built on the OpenSubtitles corpus (opus.nlpl.eu).

## English (0.4.0)

| Source | What was used | Version | Licence |
|---|---|---|---|
| SCOWL (Spell Checker Oriented Word Lists), © 2000-2016 Kevin Atkinson, via the npm package `wordlist-english` 1.2.1 | `english/american/british-words-{10..60}.json`, lowercase five-letter words → `words/en/scowl-5.txt` (valid guesses only) | SCOWL 2016 / npm 1.2.1 | permissive (use, copy, modify, distribute with the notice) — full text in `words/en/SCOWL-Copyright.txt` |
| hermitdave/FrequencyWords `content/2018/en/en_50k.txt` | used only to rank candidates while writing the answer list (not bundled) | `master`, 2026-12-25 | CC BY-SA 4.0 |

English answers (1561), their hints and the 55 festive words with notes are written by hand (`words/en/hints-*.txt`, `words/en/xmas.txt`).

## Other word lengths (1.2.0)

`words/len/<lang>-N-{answers,guesses,cands}.txt` for N = 4, 6, 7, 8 and the generated `src/words-len-ru.js`,
`src/words-len-en.js` come from the same sources and stay **CC BY-SA**:

| Source | What was used | Version | Licence |
|---|---|---|---|
| OpenCorpora via `pymorphy3-dicts-ru` + Harrix/Russian-Nouns | Russian guesses (noun lemmas, nominative) and answer candidates (in both, singular, no Name/Surn/Geox/Slng/Arch… tags) | as above (package 2.4.417150.4580142; Harrix `main` downloaded 2027-01-01) | CC BY-SA 3.0 / MIT |
| SCOWL via npm `wordlist-english` 1.2.1 | English guesses (levels 10–60, English/American/British); answer candidates: levels ≤ 35 | SCOWL 2016 | permissive, `words/en/SCOWL-Copyright.txt` |
| hermitdave/FrequencyWords `content/2018/{ru,en}/{ru,en}_full.txt` | only to rank the answer candidates (not bundled) | `master`, downloaded 2027-01-01 | CC BY-SA 4.0 |

Pipeline: `tools/derive_lengths.py` (candidates) -> `tools/curation_len.py` + `tools/build_lengths.py` (answers) ->
`tools/make_data_len.py` (the `.js` files). See NOTES.md, «Word lengths».
