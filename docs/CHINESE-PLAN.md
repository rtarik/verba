# Chinese — Execution Plan

Mandarin from zero by reading, on the same model as the Spanish course: progressive texts,
hover translation, word-synced audio, a grammar reference, vocabulary tracking. The Spanish
course stays exactly as it is. Chinese is a second course on the same app.

The approach is the one that worked for Spanish. Set the foundation first, prove it with a
vertical slice (Unit 1 complete), then add content unit by unit with audits at each level
boundary.

---

## 0. Decisions

Recommended defaults. The ones marked **open** need a yes before step 2 starts.

| Area | Choice | Why |
|---|---|---|
| Script | **Simplified** (open) | What HSK, mainland media and most learners use. A traditional toggle can be added later by converting at build time (OpenCC), so this choice does not block that |
| Levels | **HSK 1–6, the November 2025 syllabus** | Revised 2026-11-27 (§1). Was HSK 1–4 under the 2021 standard. The 2025 syllabus is the one in force for exams from December 2026; HSK 5–6 is where the course becomes useful to an intermediate reader |
| Pinyin | **Shown above unknown words only** (open) | The Chinese version of the highlight that fades as you learn: once you know a word, its pinyin disappears. Toggle for always and never |
| Tone marks | Stored as dictionary tones, with the 一/不 tone changes applied at build | Matches textbook practice. Third-tone sandhi is explained on a reference page but not marked, which is standard |
| Word boundaries | **Written explicitly in the source** | See §2.1. Chinese has no spaces, so somebody has to decide where words end. That should be the author, and the validator should check it, not a segmenter guessing silently |
| Vocabulary unit | Words, with characters as a second, derived count | Words are what you read. Characters are what you recognise, and they get their own budget and stats |
| Audio | edge-tts, `zh-CN-XiaoxiaoNeural` at `-20%` | Same pipeline as Spanish. Timing is aligned by character position, see §2.4 |
| URLs | `#/zh/...` and `#/es/...`, old Spanish links redirect | Each course gets its own namespace, and no existing link or saved progress breaks |
| Practice tab | Spanish-only at first | It is a conjugation engine, and Chinese has no conjugation. Chinese drills (tones, characters, measure words) get their own plan once there is content to drill (§5) |

---

## 1. Curriculum shape

*Revised 2026-11-27.* The first version followed the 2021 HSK 3.0 standard and stopped at HSK 4.
It now follows the **November 2025 syllabus**, which is the one in force for exams from December
2026, and runs to **HSK 6**.

### What the syllabus asks for

From the official query system, mirrored with checks by [ofou/hsk](https://github.com/ofou/hsk).
The word list is kept in `content/zh/reference/hsk-2025-words.csv`. A second, independent list
([bezlant/hsk-3-vocabulary](https://github.com/bezlant/hsk-3-vocabulary)) gives the same level
for every one of the 10,894 words the two lists share.

| Level | New words | Cumulative | New characters (reading) | New characters (writing) | Grammar points |
|---|---|---|---|---|---|
| HSK 1 | 300 | 300 | 246 | — | 70 |
| HSK 2 | 200 | 500 | 125 | 100 | 78 |
| HSK 3 | 500 | 1,000 | 284 | 150 | 96 |
| HSK 4 | 1,000 | 2,000 | 441 | 150 | 95 |
| HSK 5 | 1,600 | 3,600 | 431 | 150 | 70 |
| HSK 6 | 1,800 | 5,400 | 413 | 150 | 50 |

Growth is far from linear: HSK 2 adds 200 words, HSK 6 nine times as many. New *characters*
stay roughly level from HSK 3 on, at 280–440 a level. From HSK 4, most new words are built
from characters already known, which is what makes the larger word counts readable.

### Units and budgets

The units follow the new words, not an even split. New words per text rise with the level, and
texts grow longer so the share of new words in a text stays at about 5%.

| Level | Units | Texts | New words per text | Text length (characters) | New characters per text |
|---|---|---|---|---|---|
| HSK 1 | 5 | 30 | ~10 (the first texts fewer) | 50–100 | ≤ 8 |
| HSK 2 | 4 | 24 | ~12, including the rest of HSK 1 | 90–180 | ≤ 8 |
| HSK 3 | 6 | 36 | ~14 | 180–320 | ≤ 8 |
| HSK 4 | 8 | 48 | ~21 | 320–550 | ≤ 10 |
| HSK 5 | 10 | 60 | ~27 | 550–850 | ≤ 8 |
| HSK 6 | 10 | 60 | ~30 | 700–1,000 | ≤ 8 |

**43 units, 258 texts, about 5,400 words and 1,940 characters.** That is all of HSK 1–6. HSK
7–9 (5,600 more words) is out of scope.

The limits are set per level in `language.json` (`budget.byLevel`): new words per text at most
14 / 16 / 18 / 26 / 32 / 36, new characters at most 8 (10 at HSK 4), and the length ranges above.
The content check warns on any text outside them.

### Where HSK 1 stands

Four units are written (24 texts). Measured against the official list (`npm run content:hsk`):

- **149 of the 300 HSK 1 words are taught.** The early texts were limited by the character
  budget more than the word budget, so they introduced fewer words than planned. The other 151
  include whole families still to come: food (米饭 面条儿 饺子 牛奶 水果), time (上午 中午 小时
  时候 去年 明年), weather, transport, 听 读 学习 知道 觉得 可以, and the 这个/这里/这些 series.
- **21 words in HSK 1 texts are officially HSK 2–3**: 但是 高 生日 快乐 班 床 啊 书包 后面 前面
  旁边 近 教室 打 出去 咖啡 (HSK 2), and 张 把 节 男生 女生 (HSK 3). None is wrong to use. They
  are a cost to the reader, and they leave less room for HSK 1 words.
- **Proper nouns** (北京 美国 英国, 美国人 英文) are in an ungraded appendix of the syllabus, so
  they carry no level (`"level": null`). Days of the week and compounds such as 中国人 take the
  level of their parts.

Unit 5 is added to HSK 1 for most of the remaining 151. The rest are spread through the HSK 2
units, which have room: HSK 2 itself adds only 200 words.

### What this means for the course's use

HSK 1–3 is 1,000 words and comes quickly. For a reader who already knows that material, it is
review and writing practice (§5). The bulk of the course, and of the work, is HSK 4–6.

### Grammar territory

| Level | Grammar territory |
|---|---|
| HSK 1 | 是, 吗/呢/question words, 的, 很 + adjective, 有/没有, 在, numbers, time and dates, measure words, 想/要/会/能, 不 vs 没, 了 |
| HSK 2 | 过 for experience, 正在 and 着, 要…了, comparison with 比, degree complements with 得, 因为…所以, 虽然…但是, 就 vs 才, 已经, result complements (完 到 好), direction complements (来/去), 还是 vs 或者 |
| HSK 3 | 把, 被, potential complements (听得懂 / 看不见), compound direction complements, 是…的, 越来越, 一…就, 除了…以外, 只要/如果…就, 连…都, reduplication, separable verbs, 对…来说 |
| HSK 4 | 不但…而且, 无论…都, 即使…也, 既然, 尽管, 难道, 竟然/居然, 毕竟, first written register (之 于 而 以…为), first chengyu, argument |
| HSK 5 | Written register in earnest: formal connectives (从而 进而 以便 鉴于), 所 + verb, 为…所 passives, four-character expressions, news and essay reading |
| HSK 6 | Literary and classical traces (之乎者也 in set phrases), chengyu in running text, argument and commentary, long-form narrative |

This is the course's own split. The official grammar list (`语法.csv` in the same source, 459
points for HSK 1–6) is the check for each level's audit.

## 2. Foundation: what has to change

### 2.1 Words and segmentation

The current tokenizer treats a run of letters as one word. For Chinese that would make a whole
sentence one word. The fix is to write the boundaries in the source:

```json
"body": "我 叫 王明 。 我 是 中国人 。\n\n我 住在 北京 ……"
```

The build splits on spaces, separates full-width punctuation, and renders with no spaces. The
reader shows where words end on hover and through the pinyin. The prose stays readable in a git
diff, and every boundary is a decision you can review.

Why not use an automatic segmenter (jieba and similar) at build time: it would make its own
decisions, sometimes split differently from the lexicon, and nothing would flag it. A
`content:segment` helper can still pre-segment a draft against the lexicon (longest match)
for convenience. Its output is reviewed and committed, never run at build.

### 2.2 The Chinese lexicon

- `content/zh/lexicon.json`, keyed by word: `{ pinyin, gloss, pos, hsk? }`. No inflection, so the
  surface form and the lemma are the same word. That makes this simpler than Spanish.
- `content/zh/hanzi.json`, a new file keyed by character: `{ readings[], gloss }`. It powers the
  character breakdown in the hover card (学生 → 学 *study* + 生 *be born; student*) and the
  pinyin check below.
- **Characters with several readings** (了 le/liǎo, 长 cháng/zhǎng, 得 de/dé/děi, 行
  xíng/háng). The word's pinyin settles most of them. A single-character word that reads
  differently in one text gets a per-text gloss override, as Spanish already does.

### 2.3 New validator checks

On top of the existing progressive-vocabulary, gloss, grammar-ref and phrase checks:

- **Pinyin agrees with characters.** One syllable per character (儿 suffixes handled), and each
  syllable must be one of that character's readings in `hanzi.json`. This plays the same role the
  conjugation check plays for Spanish: a mechanical guarantee that what's shown is correct.
- **Character budget** per text, as above.
- **Every word is in the lexicon.** A word that isn't is almost always a segmentation mistake.
- Full-width punctuation only, numbers written in characters (二十五, not 25), and no stray Latin
  letters outside names.

### 2.4 Audio alignment

Spanish audio relies on edge-tts reporting one timing per word that matches the tokenizer
exactly. For Chinese that will almost certainly fail, because Microsoft splits words its own
way. The fix is to **align by character position instead of word count**. Join the reported
pieces, map each one to its character range in the text, and give each of our words the start
time of the piece containing its first character, interpolating when one piece covers several of
our words.

The safety check is just as strict: the reported text joined together must equal the text's
characters exactly, or the script refuses to write audio. That is the Chinese equivalent of the
Spanish word-count check.

### The probe (step 1)

`edge-tts` 7.2.8 got a 403 from Microsoft's endpoint, so Spanish regeneration was broken as well.
7.3.1 fixes it, and `requirements.txt` now pins `>=7.3.1`. Spanish was rechecked on three texts
(A1, B1 and the final B2 text, 44 / 124 / 225 words), and every timing matched its word.

Mandarin, across 7 test passages and 4 voices:

- **The joined pieces matched the source text exactly, every time**, with punctuation removed.
  That held for quotes “”, 《》, ——, 、, ；, …… and 儿 words (一点儿, 在哪儿). So the exact-text
  check is reliable.
- **Microsoft's pieces don't match our word boundaries**, as expected, and they fail in three ways:
  - They merge words: `我是中国人`, `不大`, and `你吃饭了吗` (5 words in one 1.16s piece).
  - They follow their own idea of a word: `一点儿`, `在哪儿`, `二十五号`.
  - **They straddle a boundary**: `小 | 张都` puts the name 小张 and the adverb 都 in different
    pieces. That rules out mapping whole pieces to whole words. Timing has to work per character:
    each character's time is interpolated across its piece, and a word starts at its first
    character's time.
- Pieces are long, sometimes 5 characters in one, so the highlight will be coarser within a
  phrase than in Spanish. It is still accurate at every piece boundary.
- Digits come back as one piece (`2025年3月5号`), which would make interpolation meaningless, so
  numbers written in characters stays a hard rule.
- **Not machine-checkable: whether the voice reads polyphones correctly** (长城 cháng vs 长大 zhǎng,
  行 xíng vs 银行 háng). edge-tts accepts plain text only, with no way to force a pronunciation.
  The Unit 1 slice needs a listening pass. If a voice misreads a common word, the fallback is
  rewording that sentence.
- Voices that work: `zh-CN-XiaoxiaoNeural`, `XiaoyiNeural` (female), `YunxiNeural`,
  `YunjianNeural` (male). Default: **Xiaoxiao at `-20%`**. `-30%` adds about 15% duration, and
  either rate works with the alignment.

### 2.5 Two courses in one app

- **Content moves to `content/es/`**, and Chinese goes in `content/zh/`. Each course gets a small
  `language.json` declaring its levels, voice and rate, tokenizer, grammar categories, and
  which features it has (conjugation, pinyin).
- The schema keeps one shared core. Level becomes a per-language list instead of the hard-coded
  `A1`–`B2`, and the word token gains optional `py` (pinyin) and `chars` fields.
- **Saved progress.** Spanish keeps its existing `localStorage` keys untouched, so there is
  nothing to migrate and nothing to lose. Chinese uses `verba.zh.*` keys. A backup holds one
  course and says which. Importing it into the other course is refused with a message, and old
  backups with no course are treated as Spanish.
- **Routing.** `#/es/...` and `#/zh/...`, plus a language switch in the header that remembers the
  last course. Old `#/read/<id>` links redirect to `#/es/read/<id>`.

### 2.6 Reading Chinese

- A CJK font stack (PingFang SC, Noto Sans CJK SC, Microsoft YaHei), so no webfont download, at a
  larger size, with line height that leaves room for pinyin above the characters.
- Pinyin shown above characters (`<ruby>`), defaulting to unknown words only. Tone colours are
  optional (§6).
- The hover card shows the word, its pinyin, its gloss, a character-by-character breakdown, and
  the HSK level.
- Stats show words known, characters known (derived: a character counts once any known word
  contains it), and coverage per HSK level.

### 2.7 Grammar categories (Chinese)

A closed set, as in Spanish: `Pronunciation & writing` (tones, pinyin, sandhi, radicals),
`Sentence structure`, `Particles`, `Aspect & time`, `Measure words & numbers`, `Complements`,
`Comparison & emphasis`, `Connectors`.

---

## 3. Steps

Each step is one commit and leaves the site working.

**Foundation**

- [x] **1. Audio probe.** `edge-tts` updated to 7.3.1, Spanish confirmed working, Mandarin probed.
  Character-position alignment is confirmed as necessary and workable (§2.4).
- [x] **2. Two-course refactor, no visible change.** `content/es/`, `language.json`,
  per-language build output, `#/es/` routes with redirects, a header switch (Chinese shown as
  "coming soon"). Exit: `content:check` and `test:conjugation` pass, the Spanish site is unchanged,
  and existing progress survives.
  *Done.* The compiled Spanish output is byte-identical to before, apart from audio paths
  (`audio/es/...`). Old links (`#/read/<id>`, `#/practice?unit=3`, ...) redirect. Progress saved
  under the old keys loads unchanged. The only visible change is the course switch in the header.
  To fit it, the phone header tightens its spacing and uses 28px buttons. Even before this change,
  the header overflowed below about 368px wide (on 360px Android phones, for example), which is
  still the case.
- [x] **3. Chinese content model.** Spaced tokenizer, schema additions, `hanzi.json`, the pinyin
  and character checks, 一/不 tone changes at build. Exit: one hand-written text passes, and the
  validator correctly fails on each new rule.
  *Done.* Levels, grammar categories and budgets now come from each course's `language.json`.
  A new `draft` status means a course is checked and built but not yet shown. Chinese is draft,
  with the 24-unit outline and its first text, 我叫王明 (49 words, 29 lemmas, 36 characters).
  `npm run test:chinese` (also in CI) runs 40 checks: the pinyin engine on known cases (儿
  suffixes, neutral tones, every 一/不 rule), and the compiler on broken copies of the course.
  Each of these fails: digits, Latin letters, half-width punctuation, bad segmentation, a wrong
  tone, a syllable count mismatch, a character missing from `hanzi.json`, missing pinyin, a
  wrong level, a word never introduced, a wrong grammar category, and the character budget.
  The Spanish output is still byte-identical, with the same 73 warnings.
  **A limit to know:** the pinyin check catches readings a character *cannot* have (长 as
  chāng), not the wrong one of two real readings (长城 written zhǎngchéng). That still needs a
  reader's eye, as does the voice's pronunciation (§2.4).
- [x] **4. Chinese audio.** Character-position alignment in `tts.py`. Exit: the karaoke highlight
  tracks the sample text against the audio clock.
  *Done.* The manifest now tells `tts.py` how to align (`words` for Spanish, `chars` for Chinese)
  and gives it the text with the authoring spaces removed, so the voice does not pause between
  every word. 我叫王明 came back as 42 pieces for 49 words, 23s, with the exact-text check
  passing.
  **Checked against the audio itself:** the MP3 was decoded (`afconvert`) and its pauses found
  by energy. There were 14 pauses for 14 clause-initial words, and every clause start fell
  within 84 ms of where the speech resumed. Every timing comes about 70 ms *early*, and the
  Spanish audio shows the same lead at its sentence starts, so it comes from Microsoft's reported
  offsets rather than the alignment. For a highlight, slightly early is the better side to err on.
  **Draft courses now open on the dev server** (`isOpen()` in `content.ts`), shown as "draft, dev
  only" in the switch. The production build compiles the check to `status === 'live'`, so the
  published site still lists Chinese as coming soon. The MP3 and the draft texts are deployed,
  though nothing links to them.
  On the dev server, playing the text and sampling the highlight 14 times showed the word whose
  time span contained the audio clock every time. The page itself is still the Spanish reader
  (Latin reading font, no pinyin), which is step 5.
- [x] **5. Chinese reader.** Font, pinyin above characters with the three modes, hover card with
  character breakdown, library, grammar and stats per course, Practice hidden for Chinese. Exit:
  the sample text reads end to end on desktop and phone, in light and dark.
  *Done:* system CJK fonts only (no webfont). Pinyin is ruby above each word, in the UI sans at
  0.54em; the mode (new words / all / off) is kept per course under `verba.zh.pinyin.v1`. A
  learned word hides its pinyin but keeps its width, so learning a word never reflows the line;
  names always show theirs. The hover card shows pinyin, HSK level, the 一/不 tone change when
  one applies, and each character with its meaning. Stats shows characters known, words known
  per HSK level, and a vocabulary list searchable by toneless pinyin. Backups now carry their
  course, and one course's backup is refused by another. Checked at 375px (no sideways scroll)
  and on desktop, light and dark; the Spanish reader is unchanged. The grammar page is empty
  until step 6. The static `index.html` meta still names Spanish; the page title is set per
  course at runtime.

**Vertical slice**

- [x] **6. Unit 1 complete.** 6 texts, audio, and the first grammar pages (tones and pinyin, 是,
  吗, 的, 很 + adjective). If anything about the pipeline is wrong, it surfaces at 6 texts, not
  60. The Chinese course goes live after this step.
  *Done, and live.* Five new texts: 我的朋友, 我的爸爸妈妈, 我们是同学, 认识你很高兴 (the first
  dialogue, with speaker names), 那是谁？. Unit 1 is 386 characters over 6 texts (53–81 each),
  288 words, 63 lemmas and 75 characters. Every text after the first stays within both budgets
  (at most 9 new words, 8 new characters), and the build shows no warnings. Five grammar pages,
  all HSK 1: tones and pinyin (with the 一/不 changes and the unmarked third-tone change), 是,
  很 + adjective, questions with 吗/呢/question words, and 的 (including dropping it with family).
  Each text links the pages it uses. All six texts have audio, and every one passed the
  exact-text check. On the dev server the highlight was sampled through the dialogue and moved
  with the speech. Printed tone changes were checked by hand: 不太 → bú, 一只 → yì, while 不好,
  不高 and 不喜欢 keep bù.
  **Found on the way:** the segmentation test used 中国 + 人 as a "wrong split", but 中国 is now a
  real word, so it moved to 漂 + 亮. As the course grows, splits that produce two real words
  will pass the checker; the audio's exact-text check does not catch those either, since the
  characters are the same. A fluent reader's pass is still the check for segmentation, polyphones
  and naturalness. The HSK levels on 美国人 and 英国人 were assigned by hand and should be checked
  against the official list.
  `index.html` now names both languages, and the README says Chinese is being built unit by unit.

**Content, one unit per commit**

- [x] 7. Units 2–4, then **audit** (planned as the end of HSK 1; under the 2025 list it is not, see step 8)
  *Done.* 18 texts (50–94 characters), all with audio passing the exact-text check. HSK 1 now
  has 24 texts, 1,211 words, 187 lemmas, 197 characters, and no budget warnings. 18 grammar
  pages, plus the audit's two new ones. **Compound numbers** (十八, 四十五, 二〇二六) are now derived
  by the compiler (`engine/chinese-numbers.ts`): meaning and pinyin come from their digits, the
  gate checks the digits, and the app treats them like names (`content/pos.ts`). Spanish is
  untouched: its own `number` part of speech is still vocabulary.
  **HSK 1 audit:** five structures used but unexplained: 也/都 before the verb (15 texts), nouns
  and adjectives before nouns without 的 (10), 去/来/回 + place (6), quotes and the list comma 、
  (5 and 4), 给 + person (2), and the negative question 你不喝茶吗 (1). Fixed with a word-order
  page, a reading-the-page page, and sections added to 的 and 吗/呢. No text needed changing.
  Not yet checked in the browser beyond the content build. HSK levels on 咖啡, 咖啡店 and 苹果
  are set to HSK2 by hand; all levels still want a check against the official list.
- [x] 8. **Levels checked against the official list.** The curriculum was reshaped for the
  2025 syllabus and HSK 5–6 (§1). Every word now carries its official level. 24 changed:
  most HSK 1 guesses were in fact HSK 2 or 3, 苹果 went down to HSK 1, and 台 is HSK 4. The
  compiler now rejects a lexicon level the course does not have. Our pinyin matched the
  official pinyin on every listed word but one (学生 is xuéshēng, not xuésheng). `npm run
  content:hsk` reports coverage per level, and lists what is missing at a level.
- [x] 9. Unit 5, per-level budgets, the 43-unit outline, and the **HSK 1 audit** against the
  official grammar list.
  *Done.* Unit 5 (我们一起去吧) adds 6 texts and 59 words, chosen by what they cost in new
  characters. HSK 1 now covers **205 of the 300** official words. The other 95 need 26 more new
  characters (时候 知道 衣服 穿 找 飞机 …) and go into the HSK 2 units, as planned. Every text is
  within its level's limits, and the Chinese course builds with no warnings. New words now take
  their level straight from the official list, so levels are no longer guessed.
  The outline in `curriculum.json` has all 43 units, drawn from the official grammar points of
  each level. Levels HSK 5 and 6 are added, so the library shows the whole route.
  **Official grammar audit (70 HSK 1 points):** most were covered. Eleven small gaps were
  filled in existing pages: A不A questions (想不想, 有没有), 零 and 千, minutes and 两点, years,
  ordinals with 第, 非常 beside 很/真/太, 不要, 呢 for an action in progress, 和…一起, two
  verbs in a row (来中国学汉语), verb + 一下, and the word parts 小- 第- -们 -边. Three new pages
  came with Unit 5: 吧/可以/请, 怎么/怎么样, 正在. One point waits on purpose: separable verbs
  (睡觉, 上课) are listed at HSK 1, but no text splits one yet, and Unit 15 covers them.
  The official grammar list is kept at `content/zh/reference/hsk-2025-grammar.csv`.
- [x] 10. HSK 2 (4 units), then **audit**
  *Done.* Units 6–9 add 24 texts (比 and 最; 过, 着, 已经, 快要…了; 得, result complements,
  doubled words, 地; 是…的, direction complements, 因为…所以, 虽然…但是, 别), with 15 HSK 2
  grammar pages. Every text is within the HSK 2 limits (16 words, 8 characters, 90–180
  characters long), and the course builds with no warnings. 110 new characters, 385 in all.
  **Words:** HSK 1 is now at **296 of 300** and HSK 2 at **196 of 197**. What is left is 边 and
  事 on their own (both taught in 旁边, 外边, 没事, 事情), the prefix 第 and the suffixes 们 and 面,
  which are taught in 第一, 我们, 外面 but never stand alone. 18 HSK 2 words had come in early,
  in HSK 1 texts (但是 高 旁边 …). Doubled forms (看看 走走 慢慢) and 什么的 are graded by hand.
  **Official grammar audit (78 HSK 2 points):** three structures were not used at all and were
  added to texts: 一…就 (u9-01), 什么的 (u8-06), A 比 B + verb + 得 (u8-01). Twelve were used, or
  are core, but explained nowhere. Two new pages cover them: *small adverbs* (还, 就, 都…了, 再,
  还是…吧, 好 and 多 as "so", 正…呢) and *more sentence patterns* (topic + comment
  他身体很好, object first, 让/请 + person + verb, double objects, a clause before a noun,
  separable verbs). Sections were added to four pages: 比…得 and A 有 B 那么 (comparisons), place
  + verb + 着 + thing (着), A一A, A了A, ABAB and AABB (doubled words), and 几 and 好多 (numbers).
  One wording mistake was caught on the way: 进去一个饭馆 is now 进了一个饭馆.
- [x] 11. HSK 3 (6 units), then **audit**
  *Done.* Units 10–15 add 36 texts: 把 and 被, more result complements, 先…再…然后, 又…又 and
  一边; 听得懂/看不见, 极了/得很, 越来越; 如果…的话, 只要/只有, 为了; 不但…而且, 跟…一样,
  比…更; 对…来说, question words meaning "any", separable verbs, and compass points. There are
  20 HSK 3 grammar pages. Every text is within the HSK 3 limits (18 words, 8 characters, 170–320
  characters long), and the course builds with no warnings. 278 new characters, about 660 in all.
  **Words:** HSK 3 is at **489 of 491**. The two left are the suffixes 员 and 子, taught inside
  服务员, 运动员, 桌子, 包子 and explained on a grammar page. Six HSK 3 words came early (把 公园
  节 男生 女生 张). Province names (山东 河北 河南) and 黄河 are names, so they don't use up the
  word budget.
  **Official grammar audit (96 HSK 3 points):** 23 structures were not used anywhere, so they
  were added to existing texts: 谁…谁, 好像在哪儿见过, 个个, the verb measures 口/遍/声,
  一件一件地, 不大不小, 不一会儿, 看起来/看上去, 在…看来, 一般来说, 不怎么样, 从…起,
  X什么啊, 想出, 哭了起来, 坚持下去, 不是…吗, 比别人早到一个小时, 不比, place + 开过来了一辆
  / 飞走了三只, 是很简单的, 踢足球踢了一个下午, 或者…或者, 一会儿…一会儿, 七八个, 老王, and 得
  děi. Many more were used but explained nowhere. Three new pages cover them: *HSK 3 adverbs* (才
  vs 就, 刚, 一直, 总, 好像, 其实, 挺…的, 必须/应该/得/愿意, 或者 vs 还是, 咱们, 向/关于/根据),
  *direction words with new meanings* (出, 起来, 下去, 看起来, and sentences where something
  appears or goes), and *more HSK 3 patterns* (the rest, plus the suffixes -家 -员 -子 and
  stacked descriptions). Five pages gained sections: 谁…谁 and "somewhere" (question words),
  不比 and 早到一个小时 (comparisons), 把…给, 一会儿…一会儿, and 打不开/完成不了 (potential
  complements). 不必 is HSK 4 in the word list, so 不用 stands in for it.
- [x] 12. HSK 4 (8 units), then **audit**
  *Done.* Units 16–23 add 48 texts, following the narrator through a year of university: exams
  and roommates, a trip to Britain, a part-time office job, his sister's first flat, then a
  summer course in Britain and the flight home. The grammar covers 无论/不管, 即使, 既然/由于,
  要是…否则, 不仅…甚至, 连/并, 不是…而是, 尽管…却, 难道/竟然, 差点儿/千万, causatives with
  让/叫/使, 让/叫 passives, longer 把 sentences, 首先…其次, 对于/作为/按照, 不如/相比, the
  written words 自/将/由/与/之/已, fractions, percentages and 倍, 之前/之后/来得及/恐怕,
  一方面…另一方面/随着/各, and 有说有笑/一问一答/多么/任何. There are 22 HSK 4 grammar pages
  (orders 700–910). Every text is within the HSK 4 limits (26 words, 10 characters, 300–550
  characters long). 438 new characters, 1,099 in all.
  **Words:** HSK 4 is at **990 of 990**, and every word is used in a text. The suffixes 感
  and 者 (in 历史感 and 学习者) are counted like names, as 员 and 子 were at HSK 3. 好好 and 台
  came early. 说不定 is HSK 5 in the word list but an HSK 4 grammar point, so it is taught here.
  有的是 and 不怎么 are not on the word list. Some characters needed extra readings: 差 chāi,
  打 dá, 嗯 ǹg, and 得 děi, which is glossed per text in the two texts that use it.
  **Official grammar audit (95 HSK 4 points):** these structures were not used anywhere, so they
  were added to existing texts: 一打, 一屋子/一桌子/一脸, 当…时, 将 for 把, 无儿无女, 有的是,
  说不定, 不怎么, 一天比一天, 在…方面, 够…的, 拿…来说, 再也不, 怎么也想不起来, 为了…而,
  过一天是一天, 有什么好担心的, 汉语是汉语, 去也得去, 拿就是了, 还功夫呢, 你忙你的吧,
  让你多说你就多说, 说什么也得, 买就买吧, 好看是好看就是, 谁不想…呢, 洗一洗, 说了一顿,
  把…往…扔, 选我做, 首先…然后, 连…也…更, 不是…就是, …好让…, 不睡觉也要, and 三百来个.
  Two new pages cover the spoken patterns and the remaining connectors. Six pages gained
  sections.
- [x] 13. HSK 5 (10 units), then **audit**
  *Done.* Units 24–33 add 60 texts. The narrator starts work at a Beijing tech company. Xiao
  Wang opens an online shop and marries. David meets Li Yue, meets her parents and proposes,
  and the step ends with their wedding at the start of the year. Along the way there are trips
  to Grandma's village, which gets a new school with books from the company. The grammar covers
  万一/一旦/假如, 立即/即将, 再…也, 不但不…反而, 哪怕…也, 得 + clause, 据/据说, 得不得了,
  自从…以来, the HSK 5 time, degree and attitude adverbs, extended 下来/下去/起来/过来, 凭/依据,
  可见/从而/因而/总之, 似乎/仿佛/似的, 要不/不然/要不是, 以/以及, the spoken formats X什么X and
  不X白不X, and the HSK 5 measure words with 彼此/如此/本人. There are 25 HSK 5 grammar pages
  (orders 1000–1240). Every text is within the HSK 5 limits (32 words, 8 characters, 520–850
  characters long). 430 new characters, 1,529 in all.
  **Words:** HSK 5 is at **1579 of 1579**, and every word is used in a text. Off-list helpers
  (喜, 桌, 盒, 用不着 and others) are glossed in the text that uses them. 白 and 可 got their
  adverb meanings in the lexicon. Extra readings were needed for 划 huá, 尽 jìn, 角 jué,
  同 tòng, 神 shén, 仔 zǎi and 与 yù.
  **Units:** the old outline's unit titles and foci didn't match the texts as written, so
  `curriculum.json` was updated for Units 26–33.
  **Official grammar audit (70 HSK 5 points):** these structures were not used anywhere, so they
  were added to existing texts: 没日没夜, 说走就走, 大的大小的小, 看来看去都是, 坐也不是站也不是,
  打也打不得, 好是它坏也是它, 闲着也是闲着, 什么谢不谢的, 说什么就是什么, 真有你的,
  不管怎么说, 碰不得, 写有, 把碗一放, 把奖金都买了书, 高我一头, 被…给, 为的是, 不看不知道,
  不是光…还, and 白 meaning "for nothing". Five new pages cover the four-character patterns, the
  spoken formats, the remaining connectors, the special sentence types, and the prepositions and
  adverbs. The measure words 册, 行 (háng) and 集 appear only on the measure-word page.
- [x] 14. HSK 6 (10 units), then a **final audit**
  *Done.* Units 34–43 add 60 texts, which brings the course to 258. The narrator runs a new
  overseas department. Xiao Wang's company gets through a crisis. Li Yue publishes a novel, and she
  and David have a daughter. Grandma falls ill and recovers, and there is New Year with the
  narrator's family. A flood hits the mountains, and Xiao Ye's warning saves two villages, then has
  to be defended in front of officials and in Europe. There are trips to Xi'an and to the sea. The
  story ends with a proposal under the snowy mountain where they met, a wedding by the lake, and a
  night under the stars before Xiao Ye's next expedition.
  **Grammar:** the HSK 6 prefixes and suffixes, 要么/除非/凡是/就算/以便/不料, 所/于/至于/因, the tone
  adverbs (明明, 倒是, 干脆, 总算, 恰好, 未必, 嘛, 啦, 也好), the time and manner adverbs, the spoken
  formats (算了, 得了, X归X, 放着X不Y, 看你X的, 好你个X and others), and 把 with a thing or a causer as
  subject. Also 透了, 到…为止, 一时…一时, 东一A西一A, 之/而/以 with 除…外, 左A右B, A这A那, and the
  一- adverbs. There are 10 HSK 6 grammar pages (orders 1300–1390). Every text is within the HSK 6
  limits: at most 36 words and 8 characters, and 680–1000 characters long. 412 new characters,
  1,941 in all.
  **Words:** HSK 6 is at **1777 of 1777**, and every word is used in a text. Off-list helpers
  (西安, 火山, 文人 and others) and names are glossed in the text that uses them. 禁 got its
  reading jīn.
  **Units:** `curriculum.json` titles and summaries were rewritten for Units 34–43 to match the
  texts. Unit 36 is now 新书 and Unit 43 is 山和你.
  **Official grammar audit (50 HSK 6 points):** every point appears in at least one text. The
  last gaps had no page: 人家, 大都, 特, 一番 and the measure words 串, 滴, 枝, 扇, 卷. They are
  now on one closing page, `renjia-liangci`. Three texts over the 8-character limit were rebalanced
  by moving words to sibling texts. The segmentation test in `test-chinese.ts` no longer splits
  漂亮, because 漂 is now an HSK 6 lemma; it splits 咪咪 instead.

Each audit is the sweep the Spanish course needed four times: structures *used* in the texts but
*explained* nowhere. The vocabulary check cannot see these. In Spanish, four audits found 21 gaps,
and 15 of them needed only a reference page. Expect the same in Chinese, especially with
complements and 了, which texts use long before they are formally taught.

---

## 4. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| edge-tts timing pieces don't match our words | Confirmed | Character-position alignment with an exact-text check (§2.4). Exact-text match held in every probe |
| Voice misreads a polyphone | Medium | Cannot be checked automatically. Listening pass in the Unit 1 slice; reword the sentence if needed |
| edge-tts breaks again (the current 403) | Medium | Audio is generated once and committed. Kokoro/Piper + forced alignment is still the fallback |
| Wrong word boundaries | Medium | Boundaries written by hand, and every word must be in the lexicon |
| Wrong pinyin or tones, especially polyphones | High, since learners copy it | Per-character reading check against `hanzi.json`, plus per-text overrides |
| The refactor breaks Spanish progress | High | Spanish storage keys unchanged, and step 2 must leave the Spanish site unchanged before it ships |
| Content volume (144 texts, all hand-authored) | High | Vertical slice first, then unit by unit, as with Spanish |

---

## 5. Later: Chinese practice

Its own plan once HSK 1 is written. Candidates: tone recognition (hear it, pick the tones),
typing pinyin with tone numbers (`ni3 hao3`), measure-word choice, character → meaning recall
from texts already read.

**Writing practice** is the strongest candidate, since the early levels double as review. The
syllabus has its own list of characters to *write*: 1,200 for HSK 2–6, 100–150 a level
(`手写汉字.csv` in the same source). A drill could take each level's writing characters, show
them in sentences from texts already read, and ask for them to be written or typed back.

## 6. Later: polish

Tone colours on pinyin, a traditional-character toggle (OpenCC at build), stroke order for new
characters, a radicals reference page.
