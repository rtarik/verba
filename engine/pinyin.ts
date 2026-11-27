/**
 * Pinyin: checking it against the characters, applying the 一/不 tone
 * changes, and joining syllables the way they are printed.
 *
 * Pure functions, no content loaded — the compiler hands in the character
 * readings, so this runs the same in the build, the tests and the browser.
 *
 * Conventions in the content:
 *   - Dictionary pinyin is written one syllable per character, separated by
 *     spaces: "zhōng guó rén". That makes checking exact — no guessing where
 *     "xian" splits — and printing adds nothing back but the joins.
 *   - 儿 as a suffix is folded into the syllable before it: 一点儿 is
 *     "yī diǎnr", three characters and two syllables, as it is said.
 *   - A neutral tone is written without a mark ("péng you"), and is accepted
 *     for any character: unstressed syllables are not listed in hanzi.json.
 */

export type Tone = 0 | 1 | 2 | 3 | 4

const MARKS: Record<string, [string, Tone]> = {}
for (const [base, marked] of [
  ['a', 'āáǎà'], ['e', 'ēéěè'], ['i', 'īíǐì'], ['o', 'ōóǒò'], ['u', 'ūúǔù'], ['ü', 'ǖǘǚǜ'],
] as const) {
  ;[...marked].forEach((m, k) => (MARKS[m] = [base, (k + 1) as Tone]))
}

/** Tone of a syllable from its mark; unmarked is neutral (0). */
export function toneOf(syllable: string): Tone {
  for (const ch of syllable.normalize('NFC').toLowerCase()) if (MARKS[ch]) return MARKS[ch][1]
  return 0
}

/** The syllable with its tone mark removed: "zhōng" -> "zhong". */
export function toneless(syllable: string): string {
  return [...syllable.normalize('NFC').toLowerCase()].map((ch) => MARKS[ch]?.[0] ?? ch).join('')
}

/** Put a tone mark on a toneless syllable, by the standard placement rule. */
export function withTone(bare: string, tone: Tone): string {
  if (tone === 0) return bare
  const lower = bare.toLowerCase()
  // a or e takes the mark; in "ou" the o does; otherwise the last vowel.
  let at = lower.search(/[ae]/)
  if (at < 0) at = lower.indexOf('ou')
  if (at < 0) {
    for (let k = lower.length - 1; k >= 0; k--) if ('iouü'.includes(lower[k])) { at = k; break }
  }
  if (at < 0) return bare
  const marked = Object.entries(MARKS).find(([, [b, t]]) => b === lower[at] && t === tone)?.[0]
  if (!marked) return bare
  const ch = bare[at] === lower[at] ? marked : marked.toUpperCase()
  return bare.slice(0, at) + ch + bare.slice(at + 1)
}

export interface Syllable {
  /** The character(s) it covers: one, or two for an 儿 suffix ("点儿"). */
  chars: string
  /** As written in the dictionary pinyin, capitalisation kept. */
  py: string
}

/**
 * Pair a word's characters with its dictionary syllables, checking each one.
 * Returns the syllables, or the problems found — every one, not just the first.
 */
export function checkWord(
  word: string,
  py: string,
  readings: (c: string) => string[] | undefined,
): { syllables: Syllable[]; errors: string[] } {
  const chars = [...word]
  const sylls = py.trim().split(/\s+/)
  const errors: string[] = []
  const syllables: Syllable[] = []

  let c = 0
  for (let s = 0; s < sylls.length; s++) {
    const syl = sylls[s]
    if (c >= chars.length) {
      errors.push(`"${word}" has more syllables than characters in "${py}"`)
      return { syllables, errors }
    }
    let ch = chars[c]
    let target = syl
    // An 儿 suffix rides on the syllable before it: "diǎnr" covers 点 + 儿.
    // ("zhèr" for 这儿 too; only a bare "er" is 儿 said as its own syllable.)
    const erhua = chars[c + 1] === '儿' && sylls.length - s < chars.length - c && /r$/.test(toneless(syl)) && toneless(syl) !== 'er'
    if (erhua) target = syl.slice(0, -1)

    const known = readings(ch)
    if (!known) {
      errors.push(`"${ch}" (in "${word}") is not in hanzi.json`)
    } else {
      const t = toneless(target)
      const ok = known.some((r) => r.normalize('NFC').toLowerCase() === target.normalize('NFC').toLowerCase())
        // Neutral tone: any reading's syllable, unmarked.
        || (toneOf(target) === 0 && known.some((r) => toneless(r) === t))
      if (!ok) errors.push(`"${ch}" in "${word}" is read "${target}", but hanzi.json gives ${known.map((r) => `"${r}"`).join(' / ')}`)
    }
    if (erhua) {
      ch += '儿'
      c++
    }
    syllables.push({ chars: ch, py: syl })
    c++
  }
  if (c < chars.length) errors.push(`"${word}" has ${chars.length} characters but only ${sylls.length} syllable(s) in "${py}"`)
  return { syllables, errors }
}

/** One syllable in running text, with what the tone rules need to know about it. */
export interface RunSyllable extends Syllable {
  /** Index of the word token it belongs to. */
  word: number
  /** The word opted out of 一/不 changes (第一, 一月, 十一). */
  noSandhi: boolean
}

/** Numerals after which 一 is a digit, not "a/one" before something: 十一, 第一, 二〇一. */
const NUMERAL = new Set([...'零〇一二三四五六七八九十两第'])
/** Numerals 一 still changes before: 一百 yìbǎi, 一千, 一万 yíwàn, 一亿. */
const MAGNITUDE = new Set([...'百千万亿'])

/**
 * The 一 and 不 tone changes, applied to one stretch of text with no
 * punctuation in it (a pause resets them). Returns the printed syllable for
 * each input syllable, in order.
 *
 *   不 bù -> bú before a fourth tone:            不是 búshì
 *   一 yī -> yí before a fourth tone:             一个 yí ge
 *          yì before a first, second or third:    一天 yìtiān
 *          and stays yī at the end of a stretch, inside a number, or when the
 *          word opts out.
 *
 * The next syllable's *underlying* tone decides, so a neutral-tone 个 (ge)
 * still counts as its dictionary fourth tone (gè). Third-tone sandhi is not
 * marked; that is the usual textbook convention.
 */
export function applySandhi(run: RunSyllable[], readings: (c: string) => string[] | undefined): string[] {
  const underlying = (syl: RunSyllable): Tone => {
    const t = toneOf(syl.py)
    if (t !== 0) return t
    // Neutral as written: use the dictionary tone if the character has only one.
    const first = [...syl.chars][0]
    const tones = new Set((readings(first) ?? []).filter((r) => toneless(r) === toneless(syl.py)).map(toneOf))
    return tones.size === 1 ? [...tones][0] : 0
  }

  return run.map((syl, k) => {
    const next = run[k + 1]
    const prev = run[k - 1]
    const bare = toneless(syl.py)
    if (!next || syl.noSandhi) return syl.py

    if (syl.chars === '不' && toneOf(syl.py) === 4 && bare === 'bu') {
      return underlying(next) === 4 ? withTone('bu', 2) : syl.py
    }
    if (syl.chars === '一' && toneOf(syl.py) === 1 && bare === 'yi') {
      if (prev && prev.word === syl.word && NUMERAL.has([...prev.chars][0])) return syl.py
      const nc = [...next.chars][0]
      if (NUMERAL.has(nc) && !MAGNITUDE.has(nc)) return syl.py
      if (nc === '月') return syl.py
      const t = underlying(next)
      if (t === 4) return withTone('yi', 2)
      if (t >= 1) return withTone('yi', 4)
      return syl.py
    }
    return syl.py
  })
}

/**
 * Join a word's printed syllables as pinyin is printed: run together, with an
 * apostrophe before a syllable starting with a/o/e (Xī'ān), and a space before
 * a capitalised syllable so names stay apart (Wáng Míng).
 */
export function joinSyllables(sylls: string[]): string {
  return sylls
    .map((s, k) => {
      if (k === 0) return s
      if (/^\p{Lu}/u.test(s)) return ' ' + s
      if (/^[aeoāáǎàēéěèōóǒò]/i.test(s)) return "'" + s
      return s
    })
    .join('')
}
