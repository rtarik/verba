import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { languageById } from '@/lib/content'
import { useCourse, useCoursePath } from '@/lib/course'
import { coverage, tally, useVocab, useVocabStore, type Status } from '@/lib/vocab'
import { useGrammarProgress, useGrammarStore, useProgress, useProgressStore, type GrammarReadState, type ProgressState } from '@/lib/progress'
import { mastery, useMastery, type MasteryState } from '@/lib/mastery'
import { MasteryGrid } from '@/components/MasteryGrid'

const COLORS: Record<Status, string> = {
  known: 'var(--accent)',
  unknown: 'var(--unknown-line)',
}
const FILTERS: Array<Status | 'all'> = ['all', 'unknown', 'known']

/** The list is for scanning, not exhaustive reading; search narrows it. */
const ROW_CAP = 200

export default function Stats() {
  const { lang, meta, lexicon, readingOrder } = useCourse()
  const to = useCoursePath()
  const conjugation = meta.features.conjugation
  const vocab = useVocabStore()
  const progress = useProgressStore()
  const grammarProgress = useGrammarStore()
  const state = useVocab()
  const readState = useProgress()
  const grammarState = useGrammarProgress()
  const masteryState = useMastery()
  const corpusLemmas = useMemo(() => Object.keys(lexicon), [lexicon])
  const counts = tally(state, corpusLemmas)
  const pinyin = meta.features.pinyin

  /**
   * Pinyin courses: characters you can read, counted from words you know. A
   * character is known once any known word contains it, and the total is every
   * character in the course's words. Names are left out, as they are from the
   * word count.
   */
  const chars = useMemo(() => {
    if (!pinyin) return null
    const all = new Set<string>()
    const known = new Set<string>()
    for (const [lemma, entry] of Object.entries(lexicon)) {
      if (entry.pos === 'name') continue
      for (const c of lemma) {
        all.add(c)
        if (state[lemma]?.status === 'known') known.add(c)
      }
    }
    return { known: known.size, total: all.size }
  }, [pinyin, lexicon, state])

  /** Pinyin courses: known words per HSK level, in course order. */
  const byLevel = useMemo(() => {
    if (!pinyin) return []
    return meta.levels
      .map((l) => {
        const lemmas = Object.entries(lexicon).filter(([, e]) => e.level === l.id && e.pos !== 'name').map(([k]) => k)
        return { id: l.id, known: lemmas.filter((k) => state[k]?.status === 'known').length, total: lemmas.length }
      })
      .filter((l) => l.total > 0)
  }, [pinyin, meta, lexicon, state])
  const fileInput = useRef<HTMLInputElement>(null)
  const [filter, setFilter] = useState<Status | 'all'>('unknown')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<string | null>(null)


  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return Object.entries(lexicon)
      .map(([lemma, entry]) => ({ lemma, entry, rec: state[lemma] }))
      .filter(({ lemma, entry, rec }) => {
        const status: Status = rec?.status ?? 'unknown'
        if (filter !== 'all' && status !== filter) return false
        if (!q) return true
        return lemma.toLowerCase().includes(q) || entry.gloss.toLowerCase().includes(q) ||
          // Pinyin search ignores tone marks: "zhongguo" finds 中国人.
          Boolean(entry.py && entry.py.normalize('NFD').replace(/\p{M}/gu, '').replace(/[\s']/g, '').toLowerCase().includes(q.replace(/\s/g, '')))
      })
      .sort((a, b) => (b.rec?.seenCount ?? 0) - (a.rec?.seenCount ?? 0) || a.lemma.localeCompare(b.lemma))
  }, [lexicon, state, filter, query])

  const download = () => {
    // Every store travels together — exporting only vocabulary would quietly
    // drop which texts and grammar pages have been read, and drill history.
    // A backup is one course's progress, and says which course it belongs to.
    const blob = new Blob(
      [vocab.exportJSON({ course: lang, progress: readState, grammar: grammarState, ...(conjugation ? { drills: masteryState } : {}) })],
      { type: 'application/json' }
    )
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `verba-${lang === 'es' ? '' : `${lang}-`}progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const upload = async (file: File) => {
    try {
      const raw = await file.text()
      const parsed = JSON.parse(raw) as { course?: string; progress?: ProgressState; grammar?: GrammarReadState; drills?: MasteryState }
      // Backups from before there were two courses carry no course: they are Spanish.
      const course = parsed.course ?? 'es'
      if (course !== lang) {
        const name = languageById(course)?.name ?? course
        setNotice(`That backup is for the ${name} course. Switch to it to import.`)
        return
      }
      const { added, merged } = vocab.importJSON(raw)
      if (parsed.progress) progress.replace({ ...readState, ...parsed.progress })
      if (parsed.grammar) grammarProgress.merge(parsed.grammar)
      if (parsed.drills && conjugation) mastery.merge(parsed.drills)
      setNotice(`Imported — ${added} new word${added === 1 ? '' : 's'}, ${merged} merged.`)
    } catch {
      setNotice('That file could not be read as a Verba backup.')
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-5 pt-8">
      <h1 className="text-2xl font-semibold" style={{ fontFamily: 'var(--font-reading)' }}>Progress</h1>

      <div className="mt-6 grid grid-cols-3 gap-3">
        {[
          { label: 'Words known', value: counts.known },
          chars
            ? { label: 'Characters known', value: `${chars.known}/${chars.total}` }
            : { label: 'Unknown', value: counts.unknown },
          { label: 'Texts read', value: `${Object.keys(readState).length}/${readingOrder.length}` },
        ].map((s) => (
          <div key={s.label} className="rounded-lg px-4 py-3" style={{ background: 'var(--surface)', border: '1px solid var(--edge)' }}>
            <div className="text-2xl font-semibold tabular-nums">{s.value}</div>
            <div className="mt-0.5 text-xs" style={{ color: 'var(--ink-soft)' }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <div className="flex h-2.5 overflow-hidden rounded" style={{ background: COLORS.unknown }}>
          {counts.known > 0 && (
            <div style={{ width: `${(counts.known / counts.total) * 100}%`, background: COLORS.known }} />
          )}
        </div>
        <p className="mt-2 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
          {counts.known} of {counts.total} course words known
          {counts.seen > 0 && ` · ${counts.seen} met so far in texts you have opened`}
        </p>
      </div>

      {byLevel.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {byLevel.map((l) => (
            <li key={l.id} className="flex items-center gap-3 text-sm">
              <span className="w-14 shrink-0" style={{ color: 'var(--ink-soft)' }}>{l.id.replace(/^HSK/, 'HSK ')}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded" style={{ background: 'var(--edge)' }}>
                <div className="h-full rounded" style={{ width: `${(l.known / l.total) * 100}%`, background: 'var(--accent)' }} />
              </div>
              <span className="w-20 shrink-0 text-right text-[11px] tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                {l.known} / {l.total} words
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-lg font-semibold" style={{ fontFamily: 'var(--font-reading)' }}>Readiness by text</h2>
      <p className="mt-1 text-sm" style={{ color: 'var(--ink-soft)' }}>
        How much of each text you already know. {counts.known > 0 ? 'Aim to read where this is high.' : 'Look words up as you read to fill this in.'}
      </p>
      <ul className="mt-4 space-y-2">
        {readingOrder.map((t) => {
          const cov = Math.round(coverage(t.lemmas, state) * 100)
          return (
            <li key={t.id} className="flex items-center gap-3">
              <Link to={to(`/read/${t.id}`)} className="w-44 shrink-0 truncate text-sm" style={{ color: 'var(--accent)' }}>{t.title}</Link>
              <div className="h-1.5 flex-1 overflow-hidden rounded" style={{ background: 'var(--edge)' }}>
                <div className="h-full rounded" style={{ width: `${cov}%`, background: 'var(--accent)' }} />
              </div>
              <span className="w-10 shrink-0 text-right text-[11px] tabular-nums" style={{ color: 'var(--ink-soft)' }}>{cov}%</span>
            </li>
          )
        })}
      </ul>

      <h2 className="mt-10 text-lg font-semibold" style={{ fontFamily: 'var(--font-reading)' }}>Vocabulary</h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const n = f === 'all' ? counts.total : f === 'known' ? counts.known : counts.unknown
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className="rounded px-2.5 py-1.5 text-xs capitalize"
              style={filter === f
                ? { background: 'var(--accent)', color: 'var(--paper)' }
                : { background: 'var(--accent-soft)', color: 'var(--ink-soft)' }}
            >
              {f} <span className="tabular-nums opacity-70">{n}</span>
            </button>
          )
        })}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search…"
          className="ml-auto rounded px-2.5 py-1.5 text-xs outline-none"
          style={{ background: 'var(--surface)', border: '1px solid var(--edge)', color: 'var(--ink)' }}
        />
      </div>

      <div className="mt-3 overflow-hidden rounded-lg" style={{ border: '1px solid var(--edge)' }}>
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm" style={{ color: 'var(--ink-soft)' }}>Nothing here yet.</p>
        ) : (
          rows.slice(0, ROW_CAP).map(({ lemma, entry, rec }, i) => (
            <div
              key={lemma}
              className="flex items-baseline gap-3 px-4 py-2"
              style={{ background: 'var(--surface)', borderTop: i ? '1px solid var(--edge)' : undefined }}
            >
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: COLORS[rec?.status ?? 'unknown'] }} />
              <span lang={meta.locale} className={`${pinyin ? 'w-44' : 'w-32'} shrink-0 text-sm`} style={{ fontFamily: 'var(--font-reading)' }}>
                {lemma}
                {entry.py && <span className="ml-2 text-xs" style={{ fontFamily: 'var(--font-ui)', color: 'var(--accent)' }}>{entry.py}</span>}
              </span>
              <span className="flex-1 text-sm" style={{ color: 'var(--ink-soft)' }}>{entry.gloss}</span>
              <span className="shrink-0 text-[11px]" style={{ color: 'var(--ink-soft)' }}>{entry.pos}</span>
            </div>
          ))
        )}
      </div>

      {rows.length > ROW_CAP && (
        <p className="mt-2 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
          Showing the first {ROW_CAP} of {rows.length}. Use the search box to narrow it down.
        </p>
      )}

      {conjugation && (
        <>
          <h2 className="mt-10 text-lg font-semibold" style={{ fontFamily: 'var(--font-reading)' }}>Conjugation</h2>
          <MasteryGrid />
        </>
      )}

      <h2 className="mt-10 text-lg font-semibold" style={{ fontFamily: 'var(--font-reading)' }}>Your data</h2>
      <p className="mt-1 max-w-xl text-sm leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
        Progress lives in this browser only — there is no account and no server. Clearing site data
        erases it, so export a copy now and then.
      </p>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <button onClick={download} className="rounded px-3 py-1.5" style={{ background: 'var(--accent)', color: 'var(--paper)' }}>
          Export progress
        </button>
        <button onClick={() => fileInput.current?.click()} className="rounded px-3 py-1.5" style={{ background: 'var(--accent-soft)', color: 'var(--ink-soft)' }}>
          Import backup
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void upload(f)
            e.target.value = ''
          }}
        />
        <button
          onClick={() => {
            const what = conjugation ? 'vocabulary, reading progress and drill history' : 'vocabulary and reading progress'
            const scope = lang === 'es' ? '' : ` for ${meta.name}`
            if (confirm(`Erase all ${what}${scope}? This cannot be undone.`)) {
              vocab.reset()
              progress.reset()
              grammarProgress.reset()
              if (conjugation) mastery.reset()
              setNotice('Progress cleared.')
            }
          }}
          className="rounded px-3 py-1.5"
          style={{ background: 'transparent', border: '1px solid var(--edge)', color: 'var(--ink-soft)' }}
        >
          Reset
        </button>
      </div>
      {notice && <p className="mt-3 text-xs" style={{ color: 'var(--accent)' }}>{notice}</p>}
    </div>
  )
}
