/**
 * How the Chinese course covers the official HSK word list.
 *   npm run content:hsk              summary for every level
 *   npm run content:hsk -- HSK1      also list that level's words not yet taught
 *
 * Reads content/zh/reference/hsk-2025-words.csv (the November 2025 syllabus,
 * mirrored from the official query system by github.com/ofou/hsk) and the
 * built course in content/build/zh/. Run `npm run content:build` first.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './lib/compile.ts'

const LEVEL: Record<string, string> = {
  一级: 'HSK1', 二级: 'HSK2', 三级: 'HSK3', 四级: 'HSK4', 五级: 'HSK5', 六级: 'HSK6', '七-九级': 'HSK7-9',
}
const ORDER = Object.values(LEVEL)

/** Official words by level. A word listed twice counts at its first band. */
const official = new Map<string, { level: string; py: string; pos: string }>()
const csv = readFileSync(join(ROOT, 'content/zh/reference/hsk-2025-words.csv'), 'utf8').replace(/^﻿/, '')
for (const line of csv.split(/\r?\n/).slice(1)) {
  if (!line.trim()) continue
  const [, band, words, py, pos] = line.split(',')
  const level = LEVEL[band.split('（')[0]]
  // "点1" marks a homograph; "A｜B" lists variants.
  for (const w of words.split('｜').map((x) => x.trim().replace(/[0-9０-９]+$/, ''))) {
    if (!official.has(w)) official.set(w, { level, py, pos: pos ?? '' })
  }
}

type Lex = Record<string, { level?: string; pos: string; firstSeenIn: string }>
const built: Lex = JSON.parse(readFileSync(join(ROOT, 'content/build/zh/lexicon.json'), 'utf8'))
// The source lexicon too: digits such as 百 are taught, but only ever appear
// inside numbers (四百), so they never reach the built lexicon on their own.
const source: Record<string, { pos: string }> = JSON.parse(readFileSync(join(ROOT, 'content/zh/lexicon.json'), 'utf8'))
const lexicon: Lex = { ...built }
for (const [w, e] of Object.entries(source)) lexicon[w] ??= { pos: e.pos, firstSeenIn: '' }
const index = JSON.parse(readFileSync(join(ROOT, 'content/build/zh/index.json'), 'utf8')) as { texts: { id: string; level: string }[] }
const textLevel = new Map(index.texts.map((t) => [t.id, t.level]))

const want = process.argv[2]
console.log(`\nHSK 2025 word list: ${official.size} distinct words (11000 counting those graded twice). Course lexicon: ${Object.keys(lexicon).length} lemmas.\n`)
console.log('level    taught / listed   taught early   taught late')
for (const level of ORDER) {
  const listed = [...official].filter(([, o]) => o.level === level).map(([w]) => w)
  const taught = listed.filter((w) => lexicon[w])
  // Taught in a text of a lower level than the word's own: fine, but it costs the reader more.
  const early = taught.filter((w) => ORDER.indexOf(textLevel.get(lexicon[w].firstSeenIn) ?? level) < ORDER.indexOf(level))
  const late = taught.filter((w) => ORDER.indexOf(textLevel.get(lexicon[w].firstSeenIn) ?? level) > ORDER.indexOf(level))
  if (!listed.length) continue
  console.log(`${level.padEnd(8)} ${String(taught.length).padStart(5)} / ${String(listed.length).padEnd(8)} ${String(early.length).padStart(9)}   ${String(late.length).padStart(11)}`)
  if (want === level) {
    const missing = listed.filter((w) => !lexicon[w])
    const byPos = new Map<string, string[]>()
    for (const w of missing) {
      const pos = official.get(w)!.pos.split('、')[0] || '(phrase)'
      byPos.set(pos, [...(byPos.get(pos) ?? []), w])
    }
    console.log(`\n  ${level} words not yet taught (${missing.length}), by part of speech:`)
    for (const [pos, ws] of [...byPos].sort((a, b) => b[1].length - a[1].length)) console.log(`    ${pos.padEnd(4)} ${ws.join(' ')}`)
    if (early.length) console.log(`\n  ${level} words taught in lower-level texts: ${early.join(' ')}`)
    console.log()
  }
}
const graded = Object.entries(lexicon).filter(([, e]) => e.pos !== 'name')
const unlisted = graded.filter(([w]) => !official.has(w)).map(([w, e]) => `${w}${e.level ? `(${e.level})` : ''}`)
console.log(`\nCourse words not on the list under that spelling: ${unlisted.join(' ') || 'none'}\n`)
