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
  zSourceText, zLexicon, zCurriculum, zAudioSidecar, zText, zGrammarMeta, zVerbSpecs, zLanguage,
  type Language, type SourceText, type Text, type Token, type WordToken,
  type Phrase, type LexiconEntry, type Curriculum, type AudioSidecar, type VerbEntry,
} from '../../content/schema.ts'
import { createConjugator, type VerbSpecs } from '../../engine/conjugate.ts'
import { annotate, createAnalyzer } from '../../engine/analyze.ts'
import { tokenize, wordSurfaces, hashBody } from './tokenize.ts'

export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const CONTENT = join(ROOT, 'content')

/** content/<lang>/ — every path a course reads is relative to this. */
export const courseDir = (lang: string) => join(CONTENT, lang)

/**
 * Every course that declares itself with a language.json, in id order.
 * Planned courses are included, so the app can list them as coming soon;
 * callers that compile filter to status 'live'.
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

function walkJson(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((entry: string) => {
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) return walkJson(p)
    return p.endsWith('.json') ? [p] : []
  })
}

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'))

export type CompiledText = Text & { body: string; bodyHash: string }

export interface CompiledCorpus {
  texts: CompiledText[]
  /** Every lemma encountered, derived from the texts and curated overrides. */
  lexicon: Record<string, LexiconEntry & { firstSeenIn: string }>
  curriculum: Curriculum
  /** Every verb the course uses, and the irregularity data to conjugate them. */
  verbs: { specs: VerbSpecs; entries: VerbEntry[] }
  diagnostics: Diagnostics
}

export function compileAll(language: Language): CompiledCorpus {
  const errors: string[] = []
  const warnings: string[] = []
  const lang = language.id
  const dir = courseDir(lang)

  const curriculum = zCurriculum.parse(readJson(join(dir, 'curriculum.json')))
  const curated = zLexicon.parse(readJson(join(dir, 'lexicon.json')))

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

  for (const id of ordered) {
    const src = sources.get(id)
    if (!src) continue
    const { text, errors: e, warnings: w } = compileText(src, curated, lang)
    errors.push(...e)
    warnings.push(...w)
    if (!text) continue

    // --- the progressive-vocabulary gate ---------------------------------
    const declared = new Set(src.newLemmas)
    const unexplained = new Set<string>()
    for (const word of text.tokens.filter((t): t is WordToken => t.k === 'w')) {
      if (isName(word.pos)) continue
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
          level: own?.level ?? src.level,
          ...(own?.note ? { note: own.note } : {}),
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
    if (!isFirst && src.newLemmas.length > 12) {
      warnings.push(`${id}: introduces ${src.newLemmas.length} new lemmas (target is 8–12) — consider splitting`)
    }

    // --- grammar cross-references ----------------------------------------
    for (const ref of src.grammarRefs) {
      if (!grammar(lang).ids.has(ref)) errors.push(`${id}: grammarRefs "${ref}" has no matching doc in content/${lang}/grammar/`)
    }

    texts.push({ ...text, body: src.body, bodyHash: hashBody(src.body) })
  }

  errors.push(...grammar(lang).errors)

  const verbs = language.features.conjugation
    ? checkVerbs(lang, texts, lexicon, curated, errors, warnings)
    : { specs: {}, entries: [] }

  return { texts, lexicon, curriculum, verbs, diagnostics: { errors, warnings } }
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
  lang: string,
  texts: CompiledText[],
  lexicon: CompiledCorpus['lexicon'],
  curated: Record<string, LexiconEntry>,
  errors: string[],
  warnings: string[],
): CompiledCorpus['verbs'] {
  const parsed = zVerbSpecs.safeParse(readJson(join(courseDir(lang), 'verbs.json')))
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

/** Parse every grammar page's frontmatter, so a bad category fails the check. */
function grammar(lang: string): { ids: Set<string>; errors: string[] } {
  const hit = _grammar.get(lang)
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
      ids.add(parsed.data.id)
    }
  }
  walk(join(courseDir(lang), 'grammar'))
  const result = { ids, errors: errs }
  _grammar.set(lang, result)
  return result
}

export function compileText(
  src: SourceText,
  curated: Record<string, LexiconEntry>,
  lang: string,
): { text: Text | null; errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []

  // ---- tokenize and attach glosses ----------------------------------------
  const raw = tokenize(src.body)
  const tokens: Token[] = []
  const missing = new Set<string>()
  let wi = 0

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
      curated[t.s.toLowerCase()]
    if (!entry) {
      missing.add(t.s)
      // Keep compiling so one run reports every missing gloss, not just the first.
      tokens.push({ k: 'w', i: wi++, s: t.s, lemma: t.s.toLowerCase(), gloss: '???' })
      continue
    }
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
        `      -> add to content/${lang}/lexicon.json (shared) or this text's "glosses" (context-specific)`
    )
  }

  // ---- resolve phrases from surface text to word-index ranges -------------
  const surfaces = wordSurfaces(src.body).map((s) => s.toLowerCase())
  const phrases: Phrase[] = []

  for (const p of src.phrases) {
    const needle = wordSurfaces(p.s).map((s) => s.toLowerCase())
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
    phrases.push({ from, to: from + needle.length - 1, s: p.s, gloss: p.gloss, ...(p.note ? { note: p.note } : {}) })
  }

  // ---- attach audio if a sidecar exists and still matches the prose -------
  const audio = loadAudio(lang, src, wi, errors, warnings)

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

function loadAudio(lang: string, src: SourceText, wordCount: number, errors: string[], warnings: string[]) {
  const file = join(courseDir(lang), 'audio', `${src.id}.json`)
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

  if (side.bodyHash !== hashBody(src.body)) {
    warnings.push(`${src.id}: text changed since audio was generated — timings are stale, re-run: npm run content:audio`)
    return null
  }
  if (side.starts.length !== wordCount) {
    errors.push(`${src.id}: audio has ${side.starts.length} timings for ${wordCount} words`)
    return null
  }
  return { file: `audio/${lang}/${src.id}.mp3`, voice: side.voice, rate: side.rate, duration: side.duration, starts: side.starts }
}
