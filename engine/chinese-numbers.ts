/**
 * Compound numbers in Chinese text: 十八, 四十八, 一百二十, 二〇二六.
 *
 * Each is made of number characters the reader has already learned, so the
 * course does not list them one by one as vocabulary. The compiler derives
 * their meaning and pinyin from the characters instead.
 */

const DIGITS: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
}
const UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000 }

/** Every character a number can be written with. */
export const NUMBER_CHARS = new Set([...Object.keys(DIGITS), ...Object.keys(UNITS), '万'])

/** A word of two or more characters, all of them number characters. */
export const isCompoundNumber = (s: string) => [...s].length > 1 && [...s].every((c) => NUMBER_CHARS.has(c))

/**
 * The value of a written number, or null if it is not well formed.
 *   十八 -> 18, 四十八 -> 48, 一百零五 -> 105, 两万 -> 20000
 *   二〇二六 -> "2026" (a year, read digit by digit: returned as a string)
 */
export function numberValue(s: string): number | string | null {
  const chars = [...s]
  // Digit by digit, as years are written: no 十 百 千 万 at all.
  if (chars.every((c) => c in DIGITS)) return chars.map((c) => DIGITS[c]).join('')

  let total = 0
  let section = 0
  let digit: number | null = null
  for (const c of chars) {
    if (c in DIGITS) {
      if (digit !== null && digit !== 0 && DIGITS[c] !== 0) return null // two digits in a row
      digit = DIGITS[c]
    } else if (c in UNITS) {
      // A bare 十 at the start means 一十: 十八 is 18.
      section += (digit ?? (section === 0 && UNITS[c] === 10 ? 1 : NaN)) * UNITS[c]
      digit = null
    } else if (c === '万') {
      total += (section + (digit ?? 0)) * 10000
      section = 0
      digit = null
    } else return null
  }
  const value = total + section + (digit ?? 0)
  return Number.isFinite(value) ? value : null
}
