/**
 * The app's only content adapter.
 *
 * Every component reads content through this module, never by importing JSON
 * directly. If the content format changes, this file changes and nothing else
 * does. Courses and texts are discovered by glob, so adding either needs no
 * code edit here.
 *
 * Content is per course: getCourse('es') holds everything the Spanish course
 * shows. Components reach the current course through useCourse() in
 * course.tsx rather than calling this directly.
 */
import type { Text, Unit, LexiconEntry, Language, HanziEntry } from '@content/schema'
import languagesJson from '@content/build/languages.json'

export type { Text, Unit, Language } from '@content/schema'

export interface LibraryEntry {
  id: string
  level: string
  unit: number
  order: number
  title: string
  titleEn: string
  blurbEn: string
  grammarRefs: string[]
  wordCount: number
  /** Pinyin courses only: length in characters. */
  charCount?: number
  hasAudio: boolean
  /** Distinct trackable lemmas, used for the known-coverage figure. */
  lemmas: string[]
}

export type CatalogLexicon = Record<string, LexiconEntry & { firstSeenIn: string }>

export interface GrammarDoc {
  id: string
  title: string
  level: string
  category: string
  order: number
  related: string[]
  body: string
}

/** Every course, planned ones included, in id order. */
export const languages = languagesJson as Language[]
export const DEFAULT_LANG = 'es'
export const languageById = (id: string) => languages.find((l) => l.id === id)

/**
 * Whether a course can be opened. Live courses always; draft courses only on
 * the dev server, so one can be read and played while it is being built
 * without appearing on the published site.
 */
export const isOpen = (l: Language | undefined): l is Language =>
  l?.status === 'live' || (import.meta.env.DEV && l?.status === 'draft')

type IndexJson = { units: Unit[]; texts: LibraryEntry[] }

const indexModules = import.meta.glob<IndexJson>('/content/build/*/index.json', { eager: true, import: 'default' })
const lexiconModules = import.meta.glob<CatalogLexicon>('/content/build/*/lexicon.json', { eager: true, import: 'default' })
const hanziModules = import.meta.glob<Record<string, HanziEntry>>('/content/build/*/hanzi.json', { eager: true, import: 'default' })
const textModules = import.meta.glob<{ default: Text }>('/content/build/*/texts/*.json')
const grammarModules = import.meta.glob<string>('/content/*/grammar/**/*.md', { query: '?raw', import: 'default', eager: true })

/** Resolve an asset path against the deploy base (/verba/ on GitHub Pages). */
export const assetUrl = (p: string) => `${import.meta.env.BASE_URL}${p.replace(/^\//, '')}`

function parseGrammar(raw: string): GrammarDoc | null {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!m) return null
  const meta = Object.fromEntries(
    m[1].split(/\r?\n/).map((line) => {
      const idx = line.indexOf(':')
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim().replace(/^["']|["']$/g, '')]
    })
  )
  if (!meta.id) return null
  return {
    id: meta.id,
    title: meta.title,
    level: meta.level,
    category: meta.category,
    order: Number(meta.order ?? 50),
    related: (meta.related ?? '').replace(/[[\]]/g, '').split(',').map((s) => s.trim()).filter(Boolean),
    body: m[2],
  }
}

export interface Course {
  lang: string
  meta: Language
  units: Unit[]
  library: LibraryEntry[]
  lexicon: CatalogLexicon
  /** Pinyin courses: readings and meanings of every character the texts use. Empty otherwise. */
  hanzi: Record<string, HanziEntry>
  /** Reading order across the whole curriculum. */
  readingOrder: LibraryEntry[]
  neighbours: (id: string) => { prev: LibraryEntry | null; next: LibraryEntry | null }
  loadText: (id: string) => Promise<Text>
  grammarDocs: GrammarDoc[]
  /** Grammar grouped into its display sections, empty categories dropped. */
  grammarByCategory: Array<{ category: string; docs: GrammarDoc[] }>
  grammarById: (id: string) => GrammarDoc | undefined
  /** Texts that reference a grammar topic, for back-links from the reference. */
  textsUsingGrammar: (gid: string) => LibraryEntry[]
}

function buildCourse(meta: Language): Course {
  const lang = meta.id
  const index = indexModules[`/content/build/${lang}/index.json`] ?? { units: [], texts: [] }
  const lexicon = lexiconModules[`/content/build/${lang}/lexicon.json`] ?? {}
  const { units, texts: library } = index

  const readingOrder = units
    .flatMap((u) => u.textIds)
    .map((id) => library.find((t) => t.id === id))
    .filter((t): t is LibraryEntry => Boolean(t))

  const cache = new Map<string, Text>()
  const loadText = async (id: string): Promise<Text> => {
    const hit = cache.get(id)
    if (hit) return hit
    const loader = textModules[`/content/build/${lang}/texts/${id}.json`]
    if (!loader) throw new Error(`No text "${id}"`)
    const mod = await loader()
    cache.set(id, mod.default)
    return mod.default
  }

  const prefix = `/content/${lang}/grammar/`
  const grammarDocs = Object.entries(grammarModules)
    .filter(([path]) => path.startsWith(prefix))
    .map(([, raw]) => parseGrammar(raw))
    .filter((d): d is GrammarDoc => Boolean(d))
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))

  const grammarByCategory = meta.grammarCategories.map((category) => ({
    category,
    docs: grammarDocs.filter((d) => d.category === category),
  })).filter((g) => g.docs.length > 0)

  const refsByText = new Map(library.map((t) => [t.id, t.grammarRefs ?? []]))

  return {
    lang,
    meta,
    units,
    library,
    lexicon,
    hanzi: hanziModules[`/content/build/${lang}/hanzi.json`] ?? {},
    readingOrder,
    neighbours: (id) => {
      const i = readingOrder.findIndex((t) => t.id === id)
      return { prev: i > 0 ? readingOrder[i - 1] : null, next: i >= 0 && i < readingOrder.length - 1 ? readingOrder[i + 1] : null }
    },
    loadText,
    grammarDocs,
    grammarByCategory,
    grammarById: (id) => grammarDocs.find((d) => d.id === id),
    textsUsingGrammar: (gid) => library.filter((t) => refsByText.get(t.id)?.includes(gid)),
  }
}

const courses = new Map<string, Course>()

/** An open course by id (see isOpen). Throws for any other. */
export function getCourse(lang: string): Course {
  const hit = courses.get(lang)
  if (hit) return hit
  const meta = languageById(lang)
  if (!isOpen(meta)) throw new Error(`No open course "${lang}"`)
  const course = buildCourse(meta)
  courses.set(lang, course)
  return course
}
