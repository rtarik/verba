# Reference data

`hsk-2025-words.csv` is the official HSK word list from the November 2025 syllabus (《HSK 考试大纲》),
11,000 entries across HSK 1–6 and 7–9, with level, pinyin and part of speech. It is a copy of
`词汇.csv` from [ofou/hsk](https://github.com/ofou/hsk) (MIT), which mirrors the official query
system at chinesetest.cn and checks its counts against the published syllabus on every sync.
Downloaded 2026-11-27.

Used by `npm run content:hsk`, and as the source of the `level` on every word in `../lexicon.json`.

`hsk-2025-grammar.csv` is the syllabus grammar list (`语法.csv` from the same source): 593 points,
with level, category and example sentences. Each level's audit checks the pages against it.
