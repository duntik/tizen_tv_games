# Category files

One file per category, both languages in it. A new file is a new category: run

```
python3 tools/build_questions.py
```

and the category is on the categories screen of the game, in «All topics», in the filters and on the question
cards. No code to change. The build checks every line and stops with the file name and line number of a problem.

## Format

```
# Lines starting with # are comments; empty lines are ignored.
id: heroes            # 2–16 lowercase letters/digits; the file is named heroes.txt (or heroes-more.txt)
prefix: hr            # 2–3 lowercase letters, unique; question ids are hr001, hr002… (English: ehr001…)
ru: Супергерои        # the name on the TV in Russian
en: Superheroes       # … and in English
mark_ru: Сг           # optional: the 1–2 characters on the tile (default: the first two letters of the name)
mark_en: Sh
color: red            # red orange yellow green teal blue purple pink gray
order: 40             # where the tile goes in the list (built-in ones: 10 history … 90 anything goes)

== ru
2 | Как зовут Человека-паука без маски? | Питер Паркер | Брюс Уэйн | Тони Старк | Кларк Кент
1 | Из какого города Бэтмен? | Готэм | Метрополис | Централ-Сити | Стар-Сити | Метрополис — город Супермена.
n2 | В каком году вышел первый «Железный человек»? | 2008 | 1990 | 2025 | г.

== en
1 | What is Spider-Man's real name? | Peter Parker | Bruce Wayne | Tony Stark | Clark Kent
```

- A choice question: `difficulty | question | RIGHT answer | wrong | wrong | wrong [| explanation]`. The right answer
  is always written first; the game shuffles the options (the same way every time).
- A number question («Closest wins»): `n` + difficulty `| question | answer | min | max | unit [| explanation]`
  (whole numbers; the unit `г.` / `year` shows the answer as a year).
- Difficulty: 1 easy, 2 medium, 3 hard.
- Limits: question ≤ 130 characters (≤ 100 reads best on the TV), options ≤ 40, explanation ≤ 200. No `|` inside a text.
- The English section is plain English (no Cyrillic). A category may have only one language; it is listed only in
  that language. Questions are written for each language, not translated.
- **Only add at the end of a section.** A question's id is its position in the section, and the TV remembers the
  ids it has asked (to avoid repeats). To remove a question, replace its line with a single `-`.
- A file with the id of a built-in category (`history`, `geo`, `science`, `film`, `music`, `lit`, `sport`, `tech`,
  `food`, `animals`, `misc`, `newyear`) adds questions to it; only `id` and `prefix` are needed then.
- Check facts before adding them; avoid records and «current» facts that change (the tallest, the latest, the
  current champion), and anything disputed or political.
