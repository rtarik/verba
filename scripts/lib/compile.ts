/**
 * Compiles authoring sources (prose + glosses) into the token format the app
 * consumes, and reports every problem it finds along the way.
 *
 * Both `content:build` and `content:check` call compileAll(). The validator is
 * simply the build without the writes, so a passing check guarantees a
 * buildable corpus. Imports nothing from src/ — this runs with no app present.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  zSourceText, zLexicon, zCurriculum, zAudioSidecar, zText, zGrammarMeta, zVerbSpecs, zLanguage, zHanzi,
  type Language, type SourceText, type HanziEntry, type Text, type Token, type WordToken,
  type Phrase, type LexiconEntry, type Curriculum, type AudioSidecar, type VerbEntry,
} from '../../content/schema.ts'
import { createConjugator, type VerbSpecs } from '../../engine/conjugate.ts'
import { annotate, createAnalyzer } from '../../engine/analyze.ts'
import { applySandhi, checkWord, joinSyllables, type RunSyllable } from '../../engine/pinyin.ts'
import { isCompoundNumber, numberValue } from '../../engine/chinese-numbers.ts'
import { UNTRACKED_NUMBER } from '../../content/pos.ts'
import { tokenize, wordSurfaces, hashBody, isHan, type TokenizerMode } from './tokenize.ts'

export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const CONTENT = join(ROOT, 'content')

/** content/<lang>/ — every path a course reads is relative to this. */
export const courseDir = (lang: string) => join(CONTENT, lang)

/**
 * Every course that declares itself with a language.json, in id order.
 * Planned courses are included, so the app can list them as coming soon;
 * callers that compile filter with isBuilt().
 */
export function listLanguages(): Language[] {
  return readdirSync(CONTENT)
    .filter((d: string) => existsSync(join(CONTENT, d, 'language.json')))
    .sort()
    .map((d: string) => {
      const lang = zLanguage.parse(readJson(join(CONTENT, d, 'language.json')))
      if (lang.id !== d) throw new Error(`content/${d}/language.json declares id "${lang.id}" — it must match its folder`)
      return lang
    })
}

export interface Diagnostics { errors: string[]; warnings: string[] }

/**
 * Tokens that aren't vocabulary and must stay out of the stats and the
 * progressive gate: proper nouns, and — from B2 onwards, where the texts
 * discuss grammar in Spanish — meta-linguistic fragments like the quoted
 * suffixes in «-ron» and «-ra».
 */
const isName = (pos?: string) => pos === 'name' || pos === 'suffix'

/**
 * A compound number in a segmented course (十八, 二〇二六). Its meaning and
 * pinyin are derived from its characters, so it is not vocabulary of its own;
 * the gate checks its digits instead.
 */
const NUMBER_POS = UNTRACKED_NUMBER

function walkJson(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((entry: string) => {
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) return walkJson(p)
    return p.endsWith('.json') ? [p] : []
  })
}

/** Live and draft courses are checked and built; planned ones have nothing to build. */
export const isBuilt = (l: Language) => l.status !== 'planned'

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'))

/** Everything about the course that compiling one text needs. */
interface Ctx {
  lang: string
  dir: string
  mode: TokenizerMode
  levels: Set<string>
  categories: Set<string>
  /** Character readings; null for courses without pinyin. */
  hanzi: Record<string, HanziEntry> | null
}

export type CompiledText = Text & { body: string; bodyHash: string }

export interface CompiledCorpus {
  texts: CompiledText[]
  /** Every lemma encountered, derived from the texts and curated overrides. */
  lexicon: Record<string, LexiconEntry & { firstSeenIn: string }>
  curriculum: Curriculum
  /** Every verb the course uses, and the irregularity data to conjugate them. */
  verbs: { specs: VerbSpecs; entries: VerbEntry[] }
  /** Pinyin courses: the hanzi.json entries for every character the texts use. */
  hanzi: Record<string, HanziEntry>
  diagnostics: Diagnostics
}

/**
 * Compile one course. `dir` defaults to content/<lang>/; the tests point it at
 * a scratch copy to check that each rule fails when it should.
 */
export function compileAll(language: Language, dir = courseDir(language.id)): CompiledCorpus {
  const errors: string[] = []
  const warnings: string[] = []
  const lang = language.id

  const curriculum = zCurriculum.parse(readJson(join(dir, 'curriculum.json')))
  const curated = zLexicon.parse(readJson(join(dir, 'lexicon.json')))

  let hanzi: Record<string, HanziEntry> | null = null
  if (language.features.pinyin) {
    const file = join(dir, 'hanzi.json')
    const parsed = existsSync(file) ? zHanzi.safeParse(readJson(file)) : null
    if (!parsed) errors.push(`content/${lang}/hanzi.json is missing — a pinyin course needs every character's readings`)
    else if (!parsed.success) for (const issue of parsed.error.issues) errors.push(`hanzi.json: ${issue.path.join('.')} — ${issue.message}`)
    hanzi = parsed?.success ? parsed.data : {}
  }

  const ctx: Ctx = {
    lang, dir, mode: language.tokenizer, hanzi,
    levels: new Set(language.levels.map((l) => l.id)),
    categories: new Set(language.grammarCategories),
  }
  const levelList = language.levels.map((l) => l.id).join(', ')
  for (const u of curriculum.units) {
    if (!ctx.levels.has(u.level)) errors.push(`curriculum.json: unit ${u.unit} has level "${u.level}" — this course's levels are ${levelList}`)
  }
  for (const l of Object.keys(language.budget.byLevel ?? {})) {
    if (!ctx.levels.has(l)) errors.push(`language.json: budget.byLevel has "${l}" — this course's levels are ${levelList}`)
  }
  for (const [word, e] of Object.entries(curated)) {
    if (e.level && !ctx.levels.has(e.level)) errors.push(`lexicon.json: "${word}" has level "${e.level}" — this course's levels are ${levelList}`)
  }

  // ---- load sources -------------------------------------------------------
  const sources = new Map<string, SourceText>()
  for (const file of walkJson(join(dir, 'texts'))) {
    const parsed = zSourceText.safeParse(readJson(file))
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${file}: ${issue.path.join('.')} — ${issue.message}`)
      }
      continue
    }
    const rel = file.slice(ROOT.length + 1)
    if (sources.has(parsed.data.id)) errors.push(`${rel}: duplicate text id "${parsed.data.id}"`)
    if (!ctx.levels.has(parsed.data.level)) errors.push(`${parsed.data.id}: level "${parsed.data.level}" — this course's levels are ${levelList}`)
    sources.set(parsed.data.id, parsed.data)
  }

  // ---- curriculum <-> files must agree ------------------------------------
  const ordered = curriculum.units.flatMap((u) => u.textIds)
  for (const id of ordered) {
    if (!sources.has(id)) errors.push(`curriculum.json lists "${id}" but no text file defines it`)
  }
  for (const id of sources.keys()) {
    if (!ordered.includes(id)) warnings.push(`text "${id}" exists but no unit in curriculum.json lists it — it will not appear in the library`)
  }

  // ---- compile in curriculum order, tracking vocabulary as we go ----------
  const texts: CompiledText[] = []
  const lexicon: CompiledCorpus['lexicon'] = {}
  const introduced = new Set<string>()
  /** Characters met so far, for the per-text character budget. */
  const charsMet = new Set<string>()
  const charsUsed = new Set<string>()

  for (const id of ordered) {
    const src = sources.get(id)
    if (!src) continue
    const { text, errors: e, warnings: w } = compileText(src, curated, ctx)
    errors.push(...e)
    warnings.push(...w)
    if (!text) continue

    // --- the progressive-vocabulary gate ---------------------------------
    const declared = new Set(src.newLemmas)
    const unexplained = new Set<string>()
    for (const word of text.tokens.filter((t): t is WordToken => t.k === 'w')) {
      if (isName(word.pos)) continue
      if (word.pos === NUMBER_POS) {
        for (const c of new Set(word.s)) if (!introduced.has(c) && !declared.has(c)) unexplained.add(c)
        continue
      }
      const lemma = word.lemma
      if (!introduced.has(lemma) && !declared.has(lemma)) unexplained.add(lemma)
      if (!lexicon[lemma]) {
        // curated is keyed by surface form, so curated[lemma] can be another
        // word spelled the same: the noun "trabajo" would find the verb form
        // "trabajo" (I work). Only use the entry if it is this lemma.
        const own = curated[lemma]?.lemma === lemma ? curated[lemma] : undefined
        lexicon[lemma] = {
          lemma,
          gloss: own?.gloss ?? word.gloss,
          pos: own?.pos ?? word.pos ?? 'unknown',
          ...(own?.level === null ? {} : { level: own?.level ?? src.level }),
          ...(own?.note ? { note: own.note } : {}),
          // Dictionary pinyin, printed: the vocabulary list shows the word, not this text's tone changes.
          ...(word.py ? { py: word.pyDict ?? word.py } : {}),
          firstSeenIn: id,
        }
      }
    }
    if (unexplained.size) {
      errors.push(
        `${id}: uses ${unexplained.size} lemma(s) never introduced earlier and not listed in newLemmas: ` +
          [...unexplained].sort().join(', ')
      )
    }
    for (const lemma of declared) {
      if (introduced.has(lemma)) {
        warnings.push(`${id}: declares "${lemma}" as new, but it was already introduced in an earlier text`)
      }
    }
    declared.forEach((l) => introduced.add(l))

    const isFirst = id === ordered[0]
    const budget = { ...language.budget, ...language.budget.byLevel?.[src.level] }
    if (!isFirst && src.newLemmas.length > budget.words) {
      warnings.push(`${id}: introduces ${src.newLemmas.length} new lemmas (budget is ${budget.words}) — consider splitting`)
    }

    // --- the character budget (pinyin courses) ---------------------------
    // A new word built from known characters is cheap; a new character is the
    // real cost. Names are left out, as they are from the vocabulary gate.
    if (hanzi) {
      const fresh = new Set<string>()
      for (const word of text.tokens) {
        if (word.k !== 'w') continue
        for (const c of word.s) charsUsed.add(c)
        if (isName(word.pos)) continue
        for (const c of word.s) if (!charsMet.has(c)) fresh.add(c)
      }
      if (!isFirst && budget.chars && fresh.size > budget.chars) {
        warnings.push(`${id}: introduces ${fresh.size} new characters (budget is ${budget.chars}): ${[...fresh].join('')}`)
      }
      if (budget.length) {
        const n = text.tokens.reduce((k, t) => k + (t.k === 'w' ? [...t.s].length : 0), 0)
        const [lo, hi] = budget.length
        if (n < lo || n > hi) warnings.push(`${id}: ${n} characters long (${src.level} texts run ${lo}–${hi})`)
      }
      fresh.forEach((c) => charsMet.add(c))
    }

    // --- grammar cross-references ----------------------------------------
    for (const ref of src.grammarRefs) {
      if (!grammar(ctx).ids.has(ref)) errors.push(`${id}: grammarRefs "${ref}" has no matching doc in content/${lang}/grammar/`)
    }

    texts.push({ ...text, body: src.body, bodyHash: hashBody(src.body, ctx.mode) })
  }

  errors.push(...grammar(ctx).errors)

  const verbs = language.features.conjugation
    ? checkVerbs(dir, texts, lexicon, curated, errors, warnings)
    : { specs: {}, entries: [] }

  const usedHanzi: Record<string, HanziEntry> = {}
  for (const c of [...charsUsed].sort()) if (hanzi?.[c]) usedHanzi[c] = hanzi[c]

  return { texts, lexicon, curriculum, verbs, hanzi: usedHanzi, diagnostics: { errors, warnings } }
}

/** Words that only ever come before a noun, never before a verb. */
const DETERMINERS = new Set(['el', 'un', 'una', 'unos', 'unas', 'del', 'mi', 'tu', 'su', 'mis', 'tus', 'sus', 'aquel', 'aquella', 'cada', 'nuestro', 'nuestra', 'vuestro', 'vuestra'])

/**
 * The conjugation engine checked against the course: every verb form that
 * appears in a text must be one the engine can produce for its lemma. This
 * catches engine gaps and mis-lemmatised words alike, before a drill ever
 * asks for a form the engine gets wrong.
 */
function checkVerbs(
  dir: string,
  texts: CompiledText[],
  lexicon: CompiledCorpus['lexicon'],
  curated: Record<string, LexiconEntry>,
  errors: string[],
  warnings: string[],
): CompiledCorpus['verbs'] {
  const parsed = zVerbSpecs.safeParse(readJson(join(dir, 'verbs.json')))
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors.push(`verbs.json: ${issue.path.join('.')} — ${issue.message}`)
    return { specs: {}, entries: [] }
  }
  const specs = parsed.data

  // Lemmas of words tagged as verbs on the page. The compiled lexicon's own pos
  // cannot be used: it is looked up by surface form, so the adjective
  // "abierto" inherits the pos of the participle "abierto".
  const known = new Set<string>()
  for (const t of texts) for (const w of t.tokens) if (w.k === 'w' && w.pos === 'verb') known.add(w.lemma)
  const lemmas = [...known]

  for (const [inf, spec] of Object.entries(specs)) {
    if (!known.has(inf)) warnings.push(`verbs.json: "${inf}" is not a verb any text uses`)
    if (spec.base && !inf.endsWith(spec.base)) errors.push(`verbs.json: "${inf}" has base "${spec.base}", which is not its ending`)
    if (spec.base && specs[spec.base] === undefined && !known.has(spec.base)) {
      errors.push(`verbs.json: "${inf}" has base "${spec.base}", which has no entry and is not a course verb`)
    }
  }

  const conj = createConjugator(specs)
  let analyzer: ReturnType<typeof createAnalyzer>
  try {
    analyzer = createAnalyzer(conj, lemmas)
  } catch (e) {
    errors.push(`conjugation engine failed: ${(e as Error).message}`)
    return { specs, entries: [] }
  }

  const seen = new Set<string>()
  for (const t of texts) {
    for (const w of t.tokens) {
      if (w.k !== 'w' || w.pos !== 'verb') continue
      const key = `${w.s.toLowerCase()}|${w.lemma}`
      if (seen.has(key)) continue
      seen.add(key)
      if (!analyzer.readingsAs(w.s, w.lemma).length) {
        const other = [...new Set(analyzer.analyze(w.s).map((a) => a.lemma))]
        errors.push(
          `${t.id}: "${w.s}" is tagged as a form of "${w.lemma}", but the engine cannot produce it` +
            (other.length ? ` (it reads as: ${other.join(', ')})` : ' — fix content/es/verbs.json or the lemma')
        )
      }
    }
  }

  // Readings for the hover card, written onto the tokens themselves.
  for (const t of texts) {
    const words: Array<{ s: string; lemma: string; isVerb: boolean; joinedToNext: boolean; token: WordToken }> = []
    t.tokens.forEach((tok, k) => {
      if (tok.k !== 'w') return
      let j = k + 1
      while (j < t.tokens.length && t.tokens[j].k === 'p' && /^\s+$/.test((t.tokens[j] as { s: string }).s)) j++
      words.push({ s: tok.s.toLowerCase(), lemma: tok.lemma, isVerb: tok.pos === 'verb', joinedToNext: t.tokens[j]?.k === 'w', token: tok })
    })
    annotate(analyzer, words).forEach((morph, i) => {
      if (morph?.length) words[i].token.morph = morph
    })

    // A conjugated verb straight after a determiner is almost always a noun
    // spelled like one: "el trabajo", "una pregunta". The shared lexicon is
    // keyed by spelling, so the fix is a noun gloss in this text's glosses.
    words.forEach((w, i) => {
      const prev = words[i - 1]
      if (!w.isVerb || !prev?.joinedToNext || !DETERMINERS.has(prev.s)) return
      if (w.token.morph?.some((m) => m.tense === 'infinitivo' || m.tense === 'participio')) return
      warnings.push(`${t.id}: "${prev.s} ${w.s}" — "${w.s}" is tagged as a verb after a determiner; if it is a noun, gloss it in this text`)
    })
  }

  const entries: VerbEntry[] = []
  for (const inf of lemmas) {
    const gloss = specs[inf]?.gloss ?? curated[inf]?.gloss
    if (!gloss) {
      errors.push(`verb "${inf}" has no gloss — add the infinitive to lexicon.json, or "gloss" in verbs.json`)
      continue
    }
    const entry = lexicon[inf]
    entries.push({ inf, gloss, level: entry.level ?? 'A1' })
  }
  return { specs, entries }
}

const _grammar = new Map<string, { ids: Set<string>; errors: string[] }>()

/** Parse every grammar page's frontmatter, so a bad category or level fails the check. */
function grammar(ctx: Ctx): { ids: Set<string>; errors: string[] } {
  const hit = _grammar.get(ctx.dir)
  if (hit) return hit
  const ids = new Set<string>()
  const errs: string[] = []
  const walk = (d: string) => {
    if (!existsSync(d)) return
    for (const entry of readdirSync(d)) {
      const p = join(d, entry)
      if (statSync(p).isDirectory()) { walk(p); continue }
      if (!entry.endsWith('.md')) continue
      const rel = p.slice(ROOT.length + 1)
      const raw = readFileSync(p, 'utf8')
      const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
      if (!m) { errs.push(`${rel}: missing frontmatter block`); continue }
      const fields: Record<string, unknown> = {}
      for (const line of m[1].split(/\r?\n/)) {
        const i = line.indexOf(':')
        if (i < 0) continue
        const key = line.slice(0, i).trim()
        const val = line.slice(i + 1).trim().replace(/^["']|["']$/g, '')
        fields[key] = key === 'order' ? Number(val)
          : key === 'related' ? val.replace(/[[\]]/g, '').split(',').map((x) => x.trim()).filter(Boolean)
          : val
      }
      const parsed = zGrammarMeta.safeParse(fields)
      if (!parsed.success) {
        for (const issue of parsed.error.issues) errs.push(`${rel}: ${issue.path.join('.')} — ${issue.message}`)
        continue
      }
      if (ids.has(parsed.data.id)) errs.push(`${rel}: duplicate grammar id "${parsed.data.id}"`)
      if (!ctx.categories.has(parsed.data.category)) {
        errs.push(`${rel}: category "${parsed.data.category}" — use one of: ${[...ctx.categories].join(', ')}`)
      }
      if (!ctx.levels.has(parsed.data.level)) errs.push(`${rel}: level "${parsed.data.level}" is not one of this course's levels`)
      ids.add(parsed.data.id)
    }
  }
  walk(join(ctx.dir, 'grammar'))
  const result = { ids, errors: errs }
  _grammar.set(ctx.dir, result)
  return result
}

function compileText(
  src: SourceText,
  curated: Record<string, LexiconEntry>,
  ctx: Ctx,
): { text: Text | null; errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const { lang, mode } = ctx

  // ---- tokenize and attach glosses ----------------------------------------
  const raw = tokenize(src.body, mode)
  const tokens: Token[] = []
  const missing = new Set<string>()
  /** The entry each word resolved to, by word index — the pinyin pass needs it. */
  const entries: Array<{ py?: string; sandhi?: boolean } | undefined> = []
  let wi = 0

  if (mode === 'segmented') checkPunctuation(src, raw, errors)

  for (const t of raw) {
    if (t.k === 'br') { tokens.push({ k: 'br' }); continue }
    if (t.k === 'p') { tokens.push({ k: 'p', s: t.s }); continue }

    // Text-level override first (context-specific meaning), then the shared
    // dictionary. Exact case before lowercase, so "Se" finds "se" but a
    // deliberately capitalised entry still wins.
    const entry =
      src.glosses[t.s] ??
      src.glosses[t.s.toLowerCase()] ??
      curated[t.s] ??
      curated[t.s.toLowerCase()] ??
      (mode === 'segmented' && isCompoundNumber(t.s) ? numberEntry(src.id, t.s, curated, errors) : undefined)
    if (!entry) {
      missing.add(t.s)
      // Keep compiling so one run reports every missing gloss, not just the first.
      entries.push(undefined)
      tokens.push({ k: 'w', i: wi++, s: t.s, lemma: t.s.toLowerCase(), gloss: '???' })
      continue
    }
    entries.push(entry)
    tokens.push({
      k: 'w', i: wi++, s: t.s,
      lemma: entry.lemma,
      gloss: entry.gloss,
      ...(entry.pos ? { pos: entry.pos } : {}),
      ...('note' in entry && entry.note ? { note: entry.note } : {}),
    })
  }

  if (missing.size) {
    errors.push(
      `${src.id}: ${missing.size} word(s) have no gloss: ${[...missing].sort().join(', ')}\n` +
        `      -> add to content/${lang}/lexicon.json (shared) or this text's "glosses" (context-specific)` +
        (mode === 'segmented' ? `\n      -> or check the spaces: a word missing from the lexicon is often two words run together, or one split apart` : '')
    )
  }

  if (ctx.hanzi) attachPinyin(src.id, tokens, entries, ctx.hanzi, errors)

  // ---- resolve phrases from surface text to word-index ranges -------------
  const surfaces = wordSurfaces(src.body, mode).map((s) => s.toLowerCase())
  const phrases: Phrase[] = []

  for (const p of src.phrases) {
    const needle = wordSurfaces(p.s, mode).map((s) => s.toLowerCase())
    if (!needle.length) { errors.push(`${src.id}: phrase "${p.s}" contains no words`); continue }

    const hits: number[] = []
    for (let i = 0; i + needle.length <= surfaces.length; i++) {
      if (needle.every((w, k) => surfaces[i + k] === w)) hits.push(i)
    }

    if (!hits.length) { errors.push(`${src.id}: phrase "${p.s}" does not appear in the body`); continue }
    if (hits.length > 1 && p.at === undefined) {
      errors.push(`${src.id}: phrase "${p.s}" appears ${hits.length} times — add "at" with one of: ${hits.join(', ')}`)
      continue
    }
    const from = p.at ?? hits[0]
    if (!hits.includes(from)) {
      errors.push(`${src.id}: phrase "${p.s}" has at=${from}, but it occurs at: ${hits.join(', ')}`)
      continue
    }
    // A segmented phrase is written with spaces like the body; shown without them.
    const shown = mode === 'segmented' ? p.s.replace(/\s+/g, '') : p.s
    phrases.push({ from, to: from + needle.length - 1, s: shown, gloss: p.gloss, ...(p.note ? { note: p.note } : {}) })
  }

  // ---- attach audio if a sidecar exists and still matches the prose -------
  const audio = loadAudio(ctx, src, wi, errors, warnings)

  const candidate = {
    id: src.id, level: src.level, unit: src.unit, order: src.order,
    title: src.title, titleEn: src.titleEn, blurbEn: src.blurbEn,
    grammarRefs: src.grammarRefs, newLemmas: src.newLemmas,
    tokens, phrases, translationEn: src.translationEn, audio,
  }

  const parsed = zText.safeParse(candidate)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors.push(`${src.id}: ${issue.path.join('.')} — ${issue.message}`)
    return { text: null, errors, warnings }
  }
  return { text: parsed.data, errors, warnings }
}

function loadAudio({ lang, dir, mode }: Ctx, src: SourceText, wordCount: number, errors: string[], warnings: string[]) {
  const file = join(dir, 'audio', `${src.id}.json`)
  if (!existsSync(file)) {
    warnings.push(`${src.id}: no audio yet — run: npm run content:audio`)
    return null
  }
  const parsed = zAudioSidecar.safeParse(readJson(file))
  if (!parsed.success) {
    errors.push(`${src.id}: malformed audio sidecar`)
    return null
  }
  const side: AudioSidecar = parsed.data

  if (side.bodyHash !== hashBody(src.body, mode)) {
    warnings.push(`${src.id}: text changed since audio was generated — timings are stale, re-run: npm run content:audio`)
    return null
  }
  if (side.starts.length !== wordCount) {
    errors.push(`${src.id}: audio has ${side.starts.length} timings for ${wordCount} words`)
    return null
  }
  return { file: `audio/${lang}/${src.id}.mp3`, voice: side.voice, rate: side.rate, duration: side.duration, starts: side.starts }
}

/* ---- pinyin courses ------------------------------------------------------ */

/** Punctuation a Chinese text may use. Everything else that is not Han is a mistake. */
const ZH_PUNCT = new Set([...'，。！？、；：“”‘’《》（）—…·'])

/**
 * In a segmented text every non-Han character must be full-width punctuation.
 * Digits and Latin letters are refused outright: the audio reads "2025" as one
 * timed piece, which breaks per-character alignment, and pinyin belongs in the
 * glosses, not the prose.
 */
function checkPunctuation(src: SourceText, raw: ReturnType<typeof tokenize>, errors: string[]) {
  const digits = new Set<string>()
  const latin = new Set<string>()
  const halfWidth = new Set<string>()
  for (const t of raw) {
    if (t.k !== 'p') continue
    for (const c of t.s) {
      if (ZH_PUNCT.has(c)) continue
      if (/\p{Nd}/u.test(c)) digits.add(c)
      else if (/\p{L}/u.test(c)) latin.add(c)
      else halfWidth.add(c)
    }
  }
  if (digits.size) errors.push(`${src.id}: digits in the text (${[...digits].join(' ')}) — write numbers in characters: 二十五, not 25`)
  if (latin.size) errors.push(`${src.id}: Latin letters in the text (${[...latin].join(' ')}) — the body is characters only; pinyin goes in the lexicon`)
  if (halfWidth.size) errors.push(`${src.id}: half-width punctuation (${[...halfWidth].map((c) => `"${c}"`).join(' ')}) — use full-width: ，。！？：；“”（）`)
}

/**
 * Check every word's pinyin against its characters, then work out how each is
 * printed in this text: 一 and 不 change tone with the word after them, and a
 * pause (any punctuation, or a paragraph break) resets that.
 */
/** The derived entry for a compound number: 十八 -> "18", shí bā. */
function numberEntry(id: string, s: string, curated: Record<string, { py?: string }>, errors: string[]) {
  const value = numberValue(s)
  if (value === null) {
    errors.push(`${id}: "${s}" is not a well-formed number`)
    return undefined
  }
  const parts = [...s].map((c) => curated[c]?.py)
  const missing = [...s].filter((_, k) => !parts[k])
  if (missing.length) {
    errors.push(`${id}: the number "${s}" needs a lexicon entry with pinyin for ${[...new Set(missing)].join('、')}`)
    return undefined
  }
  return { lemma: s, gloss: String(value), pos: NUMBER_POS, py: parts.join(' ') }
}

function attachPinyin(
  id: string,
  tokens: Token[],
  entries: Array<{ py?: string; sandhi?: boolean } | undefined>,
  hanzi: Record<string, HanziEntry>,
  errors: string[],
) {
  const readings = (c: string) => hanzi[c]?.py
  const perWord: Array<{ token: WordToken; sylls: RunSyllable[] }> = []
  const runs: RunSyllable[][] = [[]]
  const noPinyin = new Set<string>()

  for (const t of tokens) {
    if (t.k !== 'w') {
      // Any punctuation is a pause: 一 and 不 do not change across it.
      if (runs[runs.length - 1].length) runs.push([])
      continue
    }
    const entry = entries[t.i]
    if (!entry) continue // already reported as a missing gloss
    for (const c of t.s) if (!isHan(c)) errors.push(`${id}: "${t.s}" contains "${c}", which is not a character`)
    if (!entry.py) {
      noPinyin.add(t.s)
      continue
    }
    const { syllables, errors: e } = checkWord(t.s, entry.py, readings)
    for (const msg of e) errors.push(`${id}: ${msg}`)
    if (e.length) continue
    const sylls = syllables.map((syl) => ({ ...syl, word: t.i, noSandhi: entry.sandhi === false }))
    perWord.push({ token: t, sylls })
    runs[runs.length - 1].push(...sylls)
  }
  if (noPinyin.size) errors.push(`${id}: no pinyin for ${[...noPinyin].join('、')} — add "py" to its lexicon entry or gloss`)

  const printed = new Map<RunSyllable, string>()
  for (const run of runs) applySandhi(run, readings).forEach((py, k) => printed.set(run[k], py))

  for (const { token, sylls } of perWord) {
    const dict = joinSyllables(sylls.map((s) => s.py))
    const shown = joinSyllables(sylls.map((s) => printed.get(s) ?? s.py))
    token.py = shown
    if (shown !== dict) token.pyDict = dict
    token.syl = sylls.map((s) => ({ c: s.chars, py: s.py }))
  }
}
