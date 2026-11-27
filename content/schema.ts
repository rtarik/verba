/**
 * The single source of truth for content shape.
 *
 * Both consumers derive from this file and nothing else:
 *   - scripts/validate.ts  (standalone, no app code)
 *   - src/lib/content.ts   (the app's only content adapter)
 *
 * App types come from z.infer here, so validator rules and TypeScript types
 * cannot drift apart.
 */
import { z } from 'zod'
import { TENSE_IDS, TENSES, type VerbSpec } from '../engine/conjugate.ts'

/* ------------------------------------------------------------------ *
 * Courses
 *
 * Each course lives in content/<id>/ and declares itself in
 * content/<id>/language.json. Its status decides how far it gets:
 *   planned  nothing to build; listed in the app's switch as coming soon
 *   draft    checked and built like a live course, still coming soon in the app
 *   live     checked, built, and shown
 * ------------------------------------------------------------------ */

export const zLanguage = z.object({
  id: z.string().regex(/^[a-z]{2,3}$/),
  name: z.string().min(1),
  nativeName: z.string().min(1),
  /** BCP 47 tag for text in this language, so browsers pick the right glyphs: "zh-Hans", not "zh". */
  locale: z.string().min(2),
  status: z.enum(['live', 'draft', 'planned']),
  /** In course order, with the name shown beside each in the library filter. */
  levels: z.array(z.object({ id: z.string().min(1), name: z.string().min(1) })).min(1),
  /**
   * How prose becomes words. 'latin': a word is a run of letters, as in
   * Spanish. 'segmented': the author writes a space between words and the
   * build drops the spaces, for scripts that put none between words (Chinese).
   */
  tokenizer: z.enum(['latin', 'segmented']).default('latin'),
  /**
   * Grammar sections, in the order they are displayed. Keeping this a closed
   * set (rather than free text) is what stops the reference fragmenting into
   * thirty ad-hoc headings as it grows.
   *
   * Spanish ends with 'Conjugation reference', deliberately different: the
   * other sections teach, one idea per page, and their tables are cut down to
   * the forms a learner needs at that moment. Those are lookup tables — every
   * person including `vosotros`, every irregular spelled out, and the same verb
   * repeated across pages on purpose.
   */
  grammarCategories: z.array(z.string().min(1)).min(1),
  /** Per-text limits, warned on (not errors) from the second text on. */
  budget: z.object({
    /** New words a text may introduce. */
    words: z.number().int().positive(),
    /** New characters a text may introduce. Only for courses with pinyin. */
    chars: z.number().int().positive().optional(),
    /**
     * Overrides for one level, by level id: later levels allow more new words
     * per text. `length` is the expected text length in characters, warned on
     * when a text falls outside it (pinyin courses).
     */
    byLevel: z.record(z.string(), z.object({
      words: z.number().int().positive().optional(),
      chars: z.number().int().positive().optional(),
      length: z.tuple([z.number().int().nonnegative(), z.number().int().positive()]).optional(),
    })).optional(),
  }),
  tts: z.object({ voice: z.string().min(1), rate: z.string() }),
  features: z.object({
    /** The conjugation engine: verb checks, morphology in the hover card, the Practice tab. */
    conjugation: z.boolean(),
    /**
     * Pinyin and characters: every word carries pinyin, checked syllable by
     * syllable against content/<id>/hanzi.json, with 一/不 tone changes applied.
     */
    pinyin: z.boolean().default(false),
  }),
})
export type Language = z.infer<typeof zLanguage>

/** A level id such as "A1" or "HSK1". Checked against the course's levels by the compiler. */
const zLevel = z.string().min(1)

/** A real word: hoverable, trackable, and time-synced to audio. */
export const zWordToken = z.object({
  k: z.literal('w'),
  /** Word index. Sequential 0..n-1 across word tokens only, ignoring punctuation. */
  i: z.number().int().nonnegative(),
  /** Surface form exactly as printed, e.g. "llamo". */
  s: z.string().min(1),
  /** Dictionary form used for vocabulary tracking, e.g. "llamar". */
  lemma: z.string().min(1),
  /** Short English gloss shown on hover. */
  gloss: z.string().min(1),
  /**
   * Part of speech. Two values are load-bearing rather than cosmetic:
   * 'name' (proper nouns) and 'suffix' (meta-linguistic fragments such as the
   * quoted «-ron» in a text about verb endings) are excluded from vocabulary
   * tracking and from the progressive gate.
   */
  pos: z.string().optional(),
  /** Optional longer explanation, e.g. why this form is reflexive. */
  note: z.string().optional(),
  /** Pinyin as shown, tone changes applied: "yí ge", "Zhōngguórén". Pinyin courses only. */
  py: z.string().optional(),
  /** Dictionary pinyin, present only when a tone change made `py` differ from it. */
  pyDict: z.string().optional(),
  /**
   * The word split into syllables, each with the character(s) it covers and its
   * dictionary pinyin: 中国人 -> 中 zhōng, 国 guó, 人 rén; 一点儿 -> 一 yī, 点儿 diǎnr.
   * The hover card's character breakdown reads this.
   */
  syl: z.array(z.object({ c: z.string().min(1), py: z.string().min(1) })).optional(),
  /**
   * Verbs only, added by the build from the conjugation engine: every
   * reading of the form (hable → present subjunctive, yo or él). A form of
   * haber and the participle after it share one compound-tense reading.
   */
  morph: z
    .array(
      z.object({
        tense: z.string(),
        persons: z.array(z.number().int().min(0).max(5)).optional(),
        compound: z.string().optional(),
      })
    )
    .optional(),
})

/** Punctuation and spacing. Rendered, never hoverable or tracked. */
export const zPunctToken = z.object({ k: z.literal('p'), s: z.string().min(1) })

/** Paragraph break. */
export const zBreakToken = z.object({ k: z.literal('br') })

export const zToken = z.discriminatedUnion('k', [zWordToken, zPunctToken, zBreakToken])

/** A multi-word expression, so hovering can explain a group rather than a word. */
export const zPhrase = z
  .object({
    /** Inclusive range over word indices (token.i), not array positions. */
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    s: z.string().min(1),
    gloss: z.string().min(1),
    note: z.string().optional(),
  })
  .refine((p) => p.to >= p.from, { message: 'phrase.to must be >= phrase.from' })

/** Written by scripts/tts.py. Null until audio has been generated. */
export const zAudio = z.object({
  file: z.string().min(1),
  voice: z.string().min(1),
  rate: z.string(),
  duration: z.number().positive(),
  /** starts[i] = seconds at which word token i begins. Indexed by token.i. */
  starts: z.array(z.number().nonnegative()),
})

export const zText = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/, 'id must be kebab-case'),
    level: zLevel,
    unit: z.number().int().positive(),
    order: z.number().int().positive(),
    title: z.string().min(1),
    titleEn: z.string().min(1),
    blurbEn: z.string().min(1),
    grammarRefs: z.array(z.string()),
    /** Lemmas this text is allowed to introduce for the first time. */
    newLemmas: z.array(z.string()),
    tokens: z.array(zToken).min(1),
    phrases: z.array(zPhrase),
    translationEn: z.string().min(1),
    audio: zAudio.nullable(),
  })
  .superRefine((t, ctx) => {
    const words = t.tokens.filter((x) => x.k === 'w')

    // Word indices must be dense and sequential — audio timings and vocab
    // tracking both address words by this index.
    words.forEach((w, n) => {
      if (w.i !== n) {
        ctx.addIssue({
          code: 'custom',
          message: `word "${w.s}" has i=${w.i} but is word #${n} (indices must be sequential from 0)`,
        })
      }
    })

    for (const p of t.phrases) {
      if (p.to >= words.length) {
        ctx.addIssue({ code: 'custom', message: `phrase "${p.s}" ends at ${p.to}, past last word ${words.length - 1}` })
      }
    }

    // The drift guard: audio timings must cover exactly the words present.
    if (t.audio && t.audio.starts.length !== words.length) {
      ctx.addIssue({
        code: 'custom',
        message: `audio has ${t.audio.starts.length} timings for ${words.length} words — regenerate with: npm run content:audio`,
      })
    }
  })

/**
 * Shared dictionary, keyed by *surface form* as it appears in the texts
 * ("llamo", "llamas", "llamó"), each pointing at its dictionary form.
 *
 * This is where vocabulary lives. A text only needs `glosses` entries for
 * words whose meaning is specific to that context — everything else resolves
 * here, so text 6 does not have to re-gloss "mi", "es", "y" and "de".
 */
export const zLexiconEntry = z.object({
  lemma: z.string().min(1),
  gloss: z.string().min(1),
  pos: z.string().min(1),
  /**
   * The word's level. Left out, it takes the level of the text that first
   * uses it. null: deliberately outside the level system, as for the proper
   * nouns the HSK lists do not grade (北京, 美国人).
   */
  level: zLevel.nullable().optional(),
  note: z.string().optional(),
  /**
   * Pinyin courses: dictionary pinyin, one syllable per character separated by
   * spaces ("zhōng guó rén"; "yī diǎnr" for 一点儿). Neutral tones unmarked.
   */
  py: z.string().optional(),
  /** false to keep 一/不 at their dictionary tone in this word (第一, 一月). */
  sandhi: z.boolean().optional(),
})
export const zLexicon = z.record(z.string(), zLexiconEntry)

export const zUnit = z.object({
  unit: z.number().int().positive(),
  level: zLevel,
  title: z.string().min(1),
  titleEn: z.string().min(1),
  focus: z.array(z.string()),
  /** One line on what the unit covers. Shown for units not yet written. */
  summaryEn: z.string().optional(),
  /**
   * The unit's practice set: tenses drilled with the verbs from its texts.
   * Units that introduce a tense drill it; the others review the tenses their
   * texts lean on.
   */
  practice: z
    .object({
      tenses: z
        .array(z.enum(TENSE_IDS).refine((t) => !TENSES[t].readOnly, { message: 'this tense is read-only, not drilled' }))
        .min(1),
    })
    .optional(),
  /**
   * Reading order within the unit, and the spine of the progressive-vocabulary
   * walk. An empty list marks a unit as planned but not yet written — the
   * library renders those as "coming soon" rather than hiding them, so the
   * shape of the whole course is visible from the start.
   */
  textIds: z.array(z.string()),
})
export const zCurriculum = z.object({ units: z.array(zUnit) })

export const zGrammarMeta = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  level: zLevel,
  /** One of the course's grammarCategories, checked by the compiler. */
  category: z.string().min(1),
  /** Sort order within the category. Lower comes first. */
  order: z.number().int().nonnegative().default(50),
  related: z.array(z.string()).default([]),
})

export type WordToken = z.infer<typeof zWordToken>
export type Token = z.infer<typeof zToken>
export type Phrase = z.infer<typeof zPhrase>
export type Audio = z.infer<typeof zAudio>
export type Text = z.infer<typeof zText>
export type LexiconEntry = z.infer<typeof zLexiconEntry>
export type Lexicon = z.infer<typeof zLexicon>
export type Unit = z.infer<typeof zUnit>
export type Curriculum = z.infer<typeof zCurriculum>
export type GrammarMeta = z.infer<typeof zGrammarMeta>

/** Word tokens only, in reading order. Shared by app and scripts. */
export const wordsOf = (t: Text): WordToken[] => t.tokens.filter((x): x is WordToken => x.k === 'w')

/* ------------------------------------------------------------------ *
 * Authoring source
 *
 * What a human (or Claude) actually writes. Prose stays prose so git
 * diffs read like Spanish rather than like a token array. `npm run
 * content:build` compiles this into the zText above.
 * ------------------------------------------------------------------ */

/** Gloss for one surface form, e.g. "llamo" -> lemma "llamar". */
export const zGlossEntry = z.object({
  lemma: z.string().min(1),
  gloss: z.string().min(1),
  pos: z.string().optional(),
  note: z.string().optional(),
  /** As in the lexicon: dictionary pinyin, one syllable per character. */
  py: z.string().optional(),
  sandhi: z.boolean().optional(),
})

export const zSourcePhrase = z.object({
  s: z.string().min(1),
  gloss: z.string().min(1),
  note: z.string().optional(),
  /** Word index of the phrase start. Required only when `s` occurs more than once. */
  at: z.number().int().nonnegative().optional(),
})

export const zSourceText = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'id must be kebab-case'),
  level: zLevel,
  unit: z.number().int().positive(),
  order: z.number().int().positive(),
  title: z.string().min(1),
  titleEn: z.string().min(1),
  blurbEn: z.string().min(1),
  grammarRefs: z.array(z.string()).default([]),
  newLemmas: z.array(z.string()).default([]),
  /**
   * The text. Blank line = paragraph break. For a 'segmented' course, a space
   * between every word and before punctuation: "我 叫 王明 。"
   */
  body: z.string().min(1),
  /** Surface form -> gloss. Overrides the lexicon for context-specific meaning. */
  glosses: z.record(z.string(), zGlossEntry).default({}),
  phrases: z.array(zSourcePhrase).default([]),
  translationEn: z.string().min(1),
})

/**
 * Audio sidecar, written by scripts/tts.py to content/audio/<id>.json.
 *
 * Kept out of the text source deliberately: `bodyHash` pins timings to the
 * exact prose they were generated from, so editing a sentence marks the audio
 * stale (a clear validator warning) instead of silently desyncing playback.
 */
export const zAudioSidecar = z.object({
  id: z.string().min(1),
  voice: z.string().min(1),
  rate: z.string(),
  duration: z.number().positive(),
  starts: z.array(z.number().nonnegative()),
  bodyHash: z.string().min(1),
})

export type GlossEntry = z.infer<typeof zGlossEntry>
export type SourcePhrase = z.infer<typeof zSourcePhrase>
export type SourceText = z.infer<typeof zSourceText>
export type AudioSidecar = z.infer<typeof zAudioSidecar>

/* ------------------------------------------------------------------ *
 * Verbs
 *
 * content/verbs.json lists only what each irregular verb does differently;
 * engine/conjugate.ts derives everything else. The zod shape and the
 * engine's interface are pinned together below, so neither can drift.
 * ------------------------------------------------------------------ */

const zCell = z.union([z.string().min(1), z.array(z.string().min(1)).min(1), z.null()])
const zSix = z.array(zCell).length(6)

export const zVerbSpec = z
  .object({
    base: z.string().optional(),
    stem: z.enum(['e>ie', 'o>ue', 'u>ue', 'e>i']).optional(),
    accent: z.boolean().optional(),
    yo: z.string().optional(),
    subj: z.string().optional(),
    pret: z.string().optional(),
    fut: z.string().optional(),
    impf: z.string().optional(),
    part: z.string().optional(),
    ger: z.string().optional(),
    impTu: z.string().optional(),
    forms: z
      .object({
        presente: zSix.optional(),
        preterito: zSix.optional(),
        imperfecto: zSix.optional(),
        'subj-presente': zSix.optional(),
        imperativo: zSix.optional(),
      })
      .strict()
      .optional(),
    refl: z.boolean().optional(),
    only: z.enum(['third', 'impersonal']).optional(),
    noCommand: z.boolean().optional(),
    drillIn: z.array(z.enum(TENSE_IDS)).optional(),
    gloss: z.string().optional(),
  })
  .strict()
export const zVerbSpecs = z.record(z.string(), zVerbSpec)

// Compile-time guarantee that verbs.json's schema is exactly what the engine reads.
const _specsAgree: [VerbSpec, z.infer<typeof zVerbSpec>] = [{} as z.infer<typeof zVerbSpec>, {} as VerbSpec]
void _specsAgree

/** One drillable verb, as the build emits it for the app. */
export interface VerbEntry {
  inf: string
  gloss: string
  level: string
}

/* ------------------------------------------------------------------ *
 * Characters (pinyin courses)
 *
 * content/<id>/hanzi.json: every character the course uses, with all of its
 * dictionary readings. A word's pinyin is checked against it one syllable per
 * character, so a wrong tone or a misread polyphone (长 cháng / zhǎng) fails
 * the build. The app gets the subset the texts use, for the hover card's
 * character breakdown.
 * ------------------------------------------------------------------ */

export const zHanziEntry = z.object({
  /** Every reading, tone-marked: ["zhǎng", "cháng"]. Neutral-tone use needs no entry. */
  py: z.array(z.string().min(1)).min(1),
  gloss: z.string().min(1),
})
export const zHanzi = z.record(z.string().length(1), zHanziEntry)
export type HanziEntry = z.infer<typeof zHanziEntry>
