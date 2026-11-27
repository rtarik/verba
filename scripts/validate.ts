/**
 * Standalone content check. Loads no app code, needs no dev server.
 *   npm run content:check
 * Checks every live course. Exits non-zero on any error, so it drops straight
 * into CI or a git hook.
 */
import { compileAll, isBuilt, listLanguages } from './lib/compile.ts'

const RED = '\x1b[31m', YEL = '\x1b[33m', GRN = '\x1b[32m', DIM = '\x1b[2m', OFF = '\x1b[0m'

let failed = false

for (const lang of listLanguages()) {
  if (!isBuilt(lang)) {
    console.log(`\n${DIM}${lang.name} (${lang.id}) — planned, nothing to check${OFF}`)
    continue
  }
  const { texts, lexicon, curriculum, verbs, hanzi, diagnostics } = compileAll(lang)
  const { errors, warnings } = diagnostics

  console.log(`\n${lang.name} (${lang.id})${lang.status === 'draft' ? `  ${DIM}draft — built, not yet shown in the app${OFF}` : ''}`)
  if (warnings.length) {
    console.log(`\n${YEL}warnings (${warnings.length})${OFF}`)
    for (const w of warnings) console.log(`  ${YEL}!${OFF} ${w}`)
  }
  if (errors.length) {
    console.log(`\n${RED}errors (${errors.length})${OFF}`)
    for (const e of errors) console.log(`  ${RED}x${OFF} ${e}`)
    failed = true
  }

  const words = texts.reduce((n, t) => n + t.tokens.filter((x) => x.k === 'w').length, 0)
  const withAudio = texts.filter((t) => t.audio).length

  console.log(`\n${DIM}────────────────────────────────${OFF}`)
  console.log(`  units      ${curriculum.units.length}`)
  console.log(`  texts      ${texts.length}  ${DIM}(${withAudio} with audio)${OFF}`)
  console.log(`  words      ${words}`)
  console.log(`  lexicon    ${Object.keys(lexicon).length} lemmas`)
  if (lang.features.pinyin) console.log(`  characters ${Object.keys(hanzi).length}`)
  if (lang.features.conjugation) {
    console.log(`  verbs      ${verbs.entries.length}  ${DIM}(${Object.keys(verbs.specs).length} with irregularities)${OFF}`)
  }
  console.log(`${DIM}────────────────────────────────${OFF}`)
}

if (failed) {
  console.log(`\n${RED}content check failed${OFF}\n`)
  process.exit(1)
}
console.log(`\n${GRN}content check passed${OFF}\n`)
