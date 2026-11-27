/**
 * The tokenizer. Deterministic and shared by every consumer — the content
 * build, the validator, and the TTS timing check all must agree on exactly
 * what counts as a word, or audio drifts out of sync with the text.
 *
 * Two modes, chosen by the course's language.json:
 *
 *   latin      a word is a run of letters (Spanish). All other characters are
 *              kept verbatim as punctuation, spaces included.
 *   segmented  the author has put a space between words, because the script
 *              puts none (Chinese: "我 叫 王明 。"). A word is a run of Han
 *              characters inside one space-separated chunk. The spaces are
 *              authoring marks and are dropped; everything else that is not
 *              Han is kept as punctuation.
 */

export type TokenizerMode = 'latin' | 'segmented'

/** Letters plus combining marks, allowing internal apostrophes and hyphens. */
const LATIN_WORD_RE = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu

/** Han characters, plus 〇 (the zero used in written-out years). */
const HAN_WORD_RE = /[\p{Script=Han}〇]+/gu

export const isHan = (c: string) => /^[\p{Script=Han}〇]$/u.test(c)

export type RawToken =
  | { k: 'w'; s: string }
  | { k: 'p'; s: string }
  | { k: 'br' }

/**
 * Split prose into word / punctuation / break tokens.
 * A blank line becomes a break.
 */
export function tokenize(body: string, mode: TokenizerMode = 'latin'): RawToken[] {
  const out: RawToken[] = []
  const paragraphs = body.trim().split(/\n\s*\n/)

  paragraphs.forEach((para, pi) => {
    if (pi > 0) out.push({ k: 'br' })
    const text = para.replace(/\s+/g, ' ').trim()
    if (mode === 'latin') {
      splitRun(text, LATIN_WORD_RE, out)
      return
    }
    // Segmented: each space-separated chunk is split on its own, so a chunk
    // like "中国人，" yields the word and its comma, and adjacent punctuation
    // from separate chunks is merged back into one run ("。" + "”" -> "。”").
    for (const chunk of text.split(' ')) splitRun(chunk, HAN_WORD_RE, out)
  })

  // Merge neighbouring punctuation tokens so rendering and diffs stay tidy.
  return out.reduce<RawToken[]>((acc, t) => {
    const prev = acc[acc.length - 1]
    if (t.k === 'p' && prev?.k === 'p') prev.s += t.s
    else acc.push(t)
    return acc
  }, [])
}

function splitRun(text: string, re: RegExp, out: RawToken[]) {
  let cursor = 0
  for (const m of text.matchAll(re)) {
    if (m.index > cursor) out.push({ k: 'p', s: text.slice(cursor, m.index) })
    out.push({ k: 'w', s: m[0] })
    cursor = m.index + m[0].length
  }
  if (cursor < text.length) out.push({ k: 'p', s: text.slice(cursor) })
}

/** Just the word surface forms, in order. This is the sequence audio timings align to. */
export const wordSurfaces = (body: string, mode: TokenizerMode = 'latin'): string[] =>
  tokenize(body, mode).filter((t): t is { k: 'w'; s: string } => t.k === 'w').map((t) => t.s)

/**
 * Stable hash of the prose, used to detect audio that no longer matches its
 * text. Built from the word sequence, so for a segmented course re-segmenting
 * a sentence also marks its audio stale — the timings are per word.
 */
export function hashBody(body: string, mode: TokenizerMode = 'latin'): string {
  const norm = wordSurfaces(body, mode).join(' ').toLowerCase()
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < norm.length; i++) {
    const c = norm.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0
  }
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0'))
}
