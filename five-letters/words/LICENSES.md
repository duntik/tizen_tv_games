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
