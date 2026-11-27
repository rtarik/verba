/**
 * Chinese checks, tested both ways: the pinyin engine on known cases, and the
 * compiler on deliberately broken copies of the real course, so every rule is
 * shown to fail when it should and not only to pass on good content.
 *   npm run test:chinese
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applySandhi, checkWord, joinSyllables, type RunSyllable } from '../engine/pinyin.ts'
import { compileAll, courseDir, listLanguages } from './lib/compile.ts'
import { isCompoundNumber, numberValue } from '../engine/chinese-numbers.ts'

const RED = '\x1b[31m', GRN = '\x1b[32m', OFF = '\x1b[0m'
let failed = 0
let passed = 0
function check(name: string, ok: boolean, detail = '') {
  if (ok) passed++
  else {
    failed++
    console.log(`  ${RED}x${OFF} ${name}${detail ? `\n      ${detail}` : ''}`)
  }
}

/* ---- the pinyin engine --------------------------------------------------- */

const READINGS: Record<string, string[]> = {
  中: ['zhōng', 'zhòng'], 国: ['guó'], 人: ['rén'], 一: ['yī'], 点: ['diǎn'], 儿: ['ér'], 这: ['zhè', 'zhèi'],
  漂: ['piào', 'piāo', 'piǎo'], 亮: ['liàng'], 长: ['cháng', 'zhǎng'], 城: ['chéng'], 不: ['bù'], 是: ['shì'],
  好: ['hǎo', 'hào'], 个: ['gè'], 天: ['tiān'], 第: ['dì'], 十: ['shí'], 百: ['bǎi'], 万: ['wàn'], 月: ['yuè'],
  对: ['duì'], 起: ['qǐ'], 西: ['xī'], 安: ['ān'], 样: ['yàng'], 本: ['běn'], 年: ['nián'],
}
const readings = (c: string) => READINGS[c]

const wordCases: Array<[string, string, boolean, string]> = [
  ['中国人', 'zhōng guó rén', true, 'plain word'],
  ['中国人', 'Zhōng guó rén', true, 'capitalised'],
  ['中国人', 'zhóng guó rén', false, 'wrong tone'],
  ['中国人', 'zhōng guó', false, 'too few syllables'],
  ['中国', 'zhōng guó rén', false, 'too many syllables'],
  ['一点儿', 'yī diǎnr', true, '儿 folded into the syllable before'],
  ['这儿', 'zhèr', true, '儿 after a syllable ending in e'],
  ['漂亮', 'piào liang', true, 'neutral tone'],
  ['长城', 'cháng chéng', true, 'polyphone, right reading'],
  ['长城', 'chāng chéng', false, 'polyphone, impossible reading'],
  ['龙', 'lóng', false, 'character not in the readings'],
]
for (const [word, py, ok, name] of wordCases) {
  const r = checkWord(word, py, readings)
  check(`checkWord ${word} "${py}" — ${name}`, (r.errors.length === 0) === ok, r.errors.join('; '))
}

/** Run sandhi over words given as [characters, dictionary pinyin, noSandhi?]. */
function sandhi(words: Array<[string, string, boolean?]>): string {
  const run: RunSyllable[] = []
  const perWord: RunSyllable[][] = []
  words.forEach(([w, py, no], i) => {
    const s = checkWord(w, py, readings)
    if (s.errors.length) throw new Error(s.errors.join('; '))
    const sylls = s.syllables.map((x) => ({ ...x, word: i, noSandhi: Boolean(no) }))
    perWord.push(sylls)
    run.push(...sylls)
  })
  const out = applySandhi(run, readings)
  return perWord.map((sylls) => joinSyllables(sylls.map((s) => out[run.indexOf(s)]))).join(' ')
}

const sandhiCases: Array<[Array<[string, string, boolean?]>, string, string]> = [
  [[['不', 'bù'], ['是', 'shì']], 'bú shì', '不 before a fourth tone'],
  [[['不', 'bù'], ['好', 'hǎo']], 'bù hǎo', '不 before a third tone stays'],
  [[['不是', 'bù shì']], 'búshì', '不 inside a word'],
  [[['对不起', 'duì bu qǐ']], 'duìbuqǐ', 'neutral 不 is left alone'],
  [[['一', 'yī'], ['个', 'ge']], 'yí ge', '一 before a neutral 个 (underlying fourth tone)'],
  [[['一', 'yī'], ['天', 'tiān']], 'yì tiān', '一 before a first tone'],
  [[['一', 'yī'], ['本', 'běn']], 'yì běn', '一 before a third tone'],
  [[['一', 'yī']], 'yī', '一 alone'],
  [[['第一', 'dì yī'], ['天', 'tiān']], 'dìyī tiān', '一 after 第'],
  [[['十一', 'shí yī'], ['天', 'tiān']], 'shíyī tiān', '一 after another numeral'],
  [[['一百', 'yī bǎi']], 'yìbǎi', '一 before 百 still changes'],
  [[['一万', 'yī wàn']], 'yíwàn', '一 before 万 still changes'],
  [[['一月', 'yī yuè']], 'yīyuè', '一 before 月 (January) stays'],
  [[['一样', 'yī yàng', true]], 'yīyàng', 'a word that opts out'],
]
for (const [words, want, name] of sandhiCases) {
  const got = sandhi(words)
  check(`sandhi — ${name}`, got === want, `expected "${want}", got "${got}"`)
}

check('joinSyllables — apostrophe before a vowel', joinSyllables(['Xī', 'ān']) === "Xī'ān", joinSyllables(['Xī', 'ān']))
check('joinSyllables — names stay apart', joinSyllables(['Wáng', 'Míng']) === 'Wáng Míng', joinSyllables(['Wáng', 'Míng']))

/* ---- compound numbers ---------------------------------------------------- */

const numberCases: Array<[string, number | string | null]> = [
  ['十八', 18], ['二十', 20], ['四十八', 48], ['一百', 100], ['一百零五', 105], ['两千', 2000],
  ['三万五千', 35000], ['二〇二六', '2026'], ['十二', 12], ['九十九', 99],
  ['八八', '88'], ['十十', null], ['二三十', null],
]
for (const [s, want] of numberCases) {
  const got = numberValue(s)
  check(`numberValue ${s}`, got === want, `expected ${want}, got ${got}`)
}
check('isCompoundNumber — one character is a word, not a compound', !isCompoundNumber('八'))
check('isCompoundNumber — 星期一 is not a number', !isCompoundNumber('星期一'))

/* ---- the compiler, on broken copies of the course ------------------------ */

const zh = listLanguages().find((l) => l.id === 'zh')
if (!zh) throw new Error('no zh course')
const TEXT = 'texts/hsk1/u1-01.json'

const clean = compileAll(zh)
check('the real course compiles cleanly', clean.diagnostics.errors.length === 0, clean.diagnostics.errors.join('\n      '))

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

/** Copy the course, break it, compile it, and expect a diagnostic matching `want`. */
function broken(name: string, want: RegExp, mutate: (dir: string, edit: (file: string, fn: (j: Json) => void) => void) => void, kind: 'errors' | 'warnings' = 'errors') {
  const dir = mkdtempSync(join(tmpdir(), 'verba-zh-'))
  try {
    cpSync(courseDir('zh'), dir, { recursive: true })
    const edit = (file: string, fn: (j: Json) => void) => {
      const p = join(dir, file)
      const j = JSON.parse(readFileSync(p, 'utf8'))
      fn(j)
      writeFileSync(p, JSON.stringify(j))
    }
    mutate(dir, edit)
    const found = compileAll(zh!, dir).diagnostics[kind]
    check(`fails on ${name}`, found.some((e) => want.test(e)), `no ${kind.slice(0, -1)} matching ${want}; got:\n      ${found.join('\n      ') || '(none)'}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const body = (fn: (b: string) => string) => (_: string, edit: (f: string, fn: (j: Json) => void) => void) =>
  edit(TEXT, (t) => { t.body = fn(t.body) })

broken('digits in the text', /write numbers in characters/, body((b) => b.replace('我 有 一 只 猫', '我 有 1 只 猫')))
broken('Latin letters in the text', /Latin letters/, body((b) => b.replace('你好 ！', '你好 OK ！')))
broken('half-width punctuation', /half-width punctuation/, body((b) => b.replace('中国人 ，', '中国人 ,')))
broken('a word missing from the lexicon (bad segmentation)', /no gloss:[^\n]*漂[\s\S]*check the spaces/, body((b) => b.replace('漂亮', '漂 亮')))
broken('a wrong tone', /"猫" in "猫" is read "mào"/, (_, edit) => edit('lexicon.json', (l) => { l['猫'].py = 'mào' }))
broken('too few syllables', /3 characters but only 2 syllable/, (_, edit) => edit('lexicon.json', (l) => { l['中国人'].py = 'zhōng guó' }))
broken('a character missing from hanzi.json', /"猫" \(in "猫"\) is not in hanzi.json/, (_, edit) => edit('hanzi.json', (h) => { delete h['猫'] }))
broken('a word with no pinyin', /no pinyin for 猫/, (_, edit) => edit('lexicon.json', (l) => { delete l['猫'].py }))
broken('a level the course does not have', /level "A1"/, (_, edit) => edit(TEXT, (t) => { t.level = 'A1' }))
broken('a word never introduced', /never introduced[\s\S]*猫/, (_, edit) => edit(TEXT, (t) => { t.newLemmas = t.newLemmas.filter((l: string) => l !== '猫') }))
broken('a grammar category the course does not have', /category "Verbs"/, (dir) => {
  mkdirSync(join(dir, 'grammar'), { recursive: true })
  writeFileSync(join(dir, 'grammar', 'x.md'), '---\nid: x\ntitle: X\nlevel: HSK1\ncategory: Verbs\n---\nx\n')
})
broken('a second text over the character budget', /introduces 9 new characters \(budget is 8\)/, (dir, edit) => {
  const fresh: Array<[string, string, string]> = [
    ['春', 'chūn', 'spring'], ['夏', 'xià', 'summer'], ['秋', 'qiū', 'autumn'], ['冬', 'dōng', 'winter'], ['水', 'shuǐ', 'water'],
    ['火', 'huǒ', 'fire'], ['山', 'shān', 'mountain'], ['石', 'shí', 'stone'], ['田', 'tián', 'field'],
  ]
  edit('hanzi.json', (h) => { for (const [c, py, g] of fresh) h[c] = { py: [py], gloss: g } })
  edit('lexicon.json', (l) => { for (const [c, py, g] of fresh) l[c] = { lemma: c, gloss: g, pos: 'noun', py } })
  edit('curriculum.json', (c) => { c.units[0].textIds.push('hsk1-u1-02-test') })
  // A second text, beside the real first one, made only of characters it has not seen.
  const first = JSON.parse(readFileSync(join(dir, TEXT), 'utf8'))
  writeFileSync(join(dir, 'texts', 'hsk1', 'u1-02-test.json'), JSON.stringify({
    ...first,
    id: 'hsk1-u1-02-test', order: 2,
    body: fresh.map(([c]) => c).join(' ') + ' 。',
    newLemmas: fresh.map(([c]) => c), phrases: [], glosses: {},
  }))
}, 'warnings')

console.log(failed ? `\n${RED}${failed} failed${OFF}, ${passed} passed\n` : `\n${GRN}${passed} Chinese checks passed${OFF}\n`)
process.exit(failed ? 1 : 0)
