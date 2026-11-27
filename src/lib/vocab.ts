/**
 * Vocabulary tracking, persisted to localStorage.
 *
 * Two states only. A word starts unknown and highlighted; looking it up (or
 * clicking it) marks it known and it drops its highlight. There is no
 * intermediate "learning" tier — reading is the review.
 *
 * There is no backend, so this store is the entire user record. It is exposed
 * through useSyncExternalStore so the reader, the stats page, and the library
 * all reflect a change the moment it happens.
 *
 * One store per course: vocabStore('es'), or useVocabStore() for the course
 * being shown.
 */
import { useSyncExternalStore } from 'react'
import { useCourse } from './course'
import { storageKey } from './storage'

export type Status = 'unknown' | 'known'

export interface Record_ {
  status: Status
  firstSeen: string
  lastSeen: string
  seenCount: number
}

export type VocabState = Record<string, Record_>

const today = () => new Date().toISOString().slice(0, 10)

function load(KEY: string): VocabState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as VocabState
    // Older saves used 'learning' / 'ignored'; fold them into the two-state model.
    for (const rec of Object.values(parsed)) {
      if (rec.status !== 'known' && rec.status !== 'unknown') {
        rec.status = (rec.status as string) === 'learning' ? 'known' : 'unknown'
      }
    }
    return parsed
  } catch {
    return {}
  }
}

function createVocabStore(lang: string) {
  const KEY = storageKey(lang, 'vocab')
  let state: VocabState = load(KEY)
  const listeners = new Set<() => void>()

  function commit(next: VocabState) {
    state = next
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      /* quota or private mode — the session still works, it just will not persist */
    }
    listeners.forEach((l) => l())
  }

  const vocab = {
    subscribe(l: () => void) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    snapshot: () => state,

    statusOf: (lemma: string): Status => state[lemma]?.status ?? 'unknown',

    setStatus(lemma: string, status: Status) {
      const prev = state[lemma]
      commit({
        ...state,
        [lemma]: {
          status,
          firstSeen: prev?.firstSeen ?? today(),
          lastSeen: today(),
          seenCount: prev?.seenCount ?? 1,
        },
      })
    },

    toggle(lemma: string) {
      vocab.setStatus(lemma, (state[lemma]?.status ?? 'unknown') === 'known' ? 'unknown' : 'known')
    },

    /** Mark one or more lemmas known. Used when a word or phrase is looked up. */
    markKnown(lemmas: string[]) {
      const next = { ...state }
      let changed = false
      for (const lemma of lemmas) {
        if (next[lemma]?.status === 'known') continue
        const prev = next[lemma]
        next[lemma] = {
          status: 'known',
          firstSeen: prev?.firstSeen ?? today(),
          lastSeen: today(),
          seenCount: prev?.seenCount ?? 1,
        }
        changed = true
      }
      if (changed) commit(next)
    },

    /** Record that these lemmas were encountered, without changing any status. */
    markSeen(lemmas: string[]) {
      const next = { ...state }
      let changed = false
      for (const lemma of lemmas) {
        const prev = next[lemma]
        if (prev?.lastSeen === today()) continue
        next[lemma] = {
          status: prev?.status ?? 'unknown',
          firstSeen: prev?.firstSeen ?? today(),
          lastSeen: today(),
          seenCount: (prev?.seenCount ?? 0) + 1,
        }
        changed = true
      }
      if (changed) commit(next)
    },

    reset: () => commit({}),

    exportJSON: (extra: Record<string, unknown> = {}) =>
      JSON.stringify({ version: 2, exported: new Date().toISOString(), vocab: state, ...extra }, null, 2),

    /** Merge an export back in. Known always wins over unknown. */
    importJSON(raw: string): { added: number; merged: number } {
      const parsed = JSON.parse(raw) as { vocab?: VocabState }
      const incoming = parsed.vocab ?? (parsed as unknown as VocabState)
      const next = { ...state }
      let added = 0
      let merged = 0
      for (const [lemma, rec] of Object.entries(incoming)) {
        if (!rec || typeof rec.status !== 'string') continue
        const status: Status = (rec.status as string) === 'unknown' ? 'unknown' : 'known'
        if (!next[lemma]) {
          next[lemma] = { ...rec, status }
          added++
        } else {
          merged++
          next[lemma] = {
            ...next[lemma],
            status: next[lemma].status === 'known' || status === 'known' ? 'known' : 'unknown',
            seenCount: Math.max(next[lemma].seenCount, rec.seenCount ?? 0),
            firstSeen: [next[lemma].firstSeen, rec.firstSeen].filter(Boolean).sort()[0],
          }
        }
      }
      commit(next)
      return { added, merged }
    },
  }
  return vocab
}

export type VocabStore = ReturnType<typeof createVocabStore>

const stores = new Map<string, VocabStore>()

/** The vocabulary store for one course. */
export function vocabStore(lang: string): VocabStore {
  let store = stores.get(lang)
  if (!store) stores.set(lang, (store = createVocabStore(lang)))
  return store
}

/** The current course's store, for marking words. */
export function useVocabStore(): VocabStore {
  return vocabStore(useCourse().lang)
}

export function useVocab(): VocabState {
  const store = useVocabStore()
  return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot)
}

export function useStatus(lemma: string): Status {
  return useVocab()[lemma]?.status ?? 'unknown'
}

/** Share of a text's vocabulary already known. */
export function coverage(lemmas: string[], state: VocabState): number {
  if (!lemmas.length) return 0
  return lemmas.filter((l) => state[l]?.status === 'known').length / lemmas.length
}

/**
 * Counts measured against the course vocabulary, not against the saved store.
 *
 * A word you have never met is still an unknown word — it simply has no record
 * yet. Counting store entries instead would report "2 unknown" for a learner
 * who has opened one text, and would disagree with the vocabulary table below,
 * which already treats an unmarked lemma as unknown.
 *
 * Counting over the corpus also drops stale lemmas left behind by earlier
 * content edits, which would otherwise inflate the totals forever.
 */
export function tally(state: VocabState, corpusLemmas: string[]) {
  let known = 0
  let seen = 0
  for (const lemma of corpusLemmas) {
    const rec = state[lemma]
    if (rec) seen++
    if (rec?.status === 'known') known++
  }
  return { known, unknown: corpusLemmas.length - known, seen, total: corpusLemmas.length }
}
