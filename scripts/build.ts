/**
 * Compiles every live and draft course in content/<lang>/ into content/build/<lang>/,
 * which is what the app imports. Refuses to emit anything if any course has
 * errors, so a broken course never ships beside a working one.
 */
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { compileAll, isBuilt, listLanguages, ROOT } from './lib/compile.ts'
import { isVocabulary } from '../content/pos.ts'

const languages = listLanguages()
const corpora = languages.filter(isBuilt).map((lang) => ({ lang, ...compileAll(lang) }))

let failed = 0
for (const { lang, diagnostics } of corpora) {
  for (const w of diagnostics.warnings) console.log(`  ! [${lang.id}] ${w}`)
  for (const e of diagnostics.errors) console.error(`  x [${lang.id}] ${e}`)
  failed += diagnostics.errors.length
}
if (failed) {
  console.error(`\ncontent build failed with ${failed} error(s)\n`)
  process.exit(1)
}

const BUILD = join(ROOT, 'content', 'build')
rmSync(BUILD, { recursive: true, force: true })
mkdirSync(BUILD, { recursive: true })

// The course list, planned ones included, for the app's language switch.
writeFileSync(join(BUILD, 'languages.json'), JSON.stringify(languages, null, 2))

for (const { lang, texts, lexicon, curriculum, verbs, hanzi } of corpora) {
  const OUT = join(BUILD, lang.id)
  mkdirSync(join(OUT, 'texts'), { recursive: true })

  for (const t of texts) {
    writeFileSync(join(OUT, 'texts', `${t.id}.json`), JSON.stringify(t))
  }
  writeFileSync(join(OUT, 'lexicon.json'), JSON.stringify(lexicon, null, 2))
  // Irregularity data plus the course's verb list: all the app needs to run the
  // conjugation engine in the browser. Empty for courses without conjugation.
  writeFileSync(join(OUT, 'verbs.json'), JSON.stringify(verbs))
  // Readings and meanings of the characters the texts use, for the hover card.
  if (lang.features.pinyin) writeFileSync(join(OUT, 'hanzi.json'), JSON.stringify(hanzi))

  // Library index: everything needed to list and sort texts without loading them.
  writeFileSync(
    join(OUT, 'index.json'),
    JSON.stringify(
      {
        units: curriculum.units,
        texts: texts.map((t) => ({
          id: t.id, level: t.level, unit: t.unit, order: t.order,
          title: t.title, titleEn: t.titleEn, blurbEn: t.blurbEn,
          grammarRefs: t.grammarRefs,
          wordCount: t.tokens.filter((x) => x.k === 'w').length,
          // Pinyin courses count length in characters, as Chinese readers do.
          ...(lang.features.pinyin
            ? { charCount: t.tokens.reduce((n, x) => n + (x.k === 'w' ? [...x.s].length : 0), 0) }
            : {}),
          hasAudio: Boolean(t.audio),
          lemmas: [...new Set(t.tokens.flatMap((x) => (x.k === 'w' && isVocabulary(x.pos) ? [x.lemma] : [])))],
        })),
      },
      null,
      2
    )
  )

  // Manifest for scripts/tts.py. Python never tokenizes — it consumes the word
  // list produced here, so there is exactly one tokenizer in the project.
  writeFileSync(
    join(OUT, 'tts-manifest.json'),
    JSON.stringify(
      {
        lang: lang.id,
        voice: lang.tts.voice,
        rate: lang.tts.rate,
        // How timings map onto words. 'words': one spoken word per written word
        // (Spanish). 'chars': the voice groups characters its own way, so timings
        // are mapped by character position instead (Chinese).
        align: lang.tokenizer === 'segmented' ? 'chars' : 'words',
        texts: texts.map((t) => ({
          id: t.id,
          // What the voice reads. A segmented text loses its authoring spaces,
          // which would otherwise be read as pauses between every word.
          speak: lang.tokenizer === 'segmented' ? t.body.replace(/[^\S\n]+/g, '') : t.body,
          bodyHash: t.bodyHash,
          words: t.tokens.flatMap((x) => (x.k === 'w' ? [x.s] : [])),
          hasAudio: Boolean(t.audio),
        })),
      },
      null,
      2
    )
  )

  console.log(`content build ok [${lang.id}] — ${texts.length} text(s), ${Object.keys(lexicon).length} lemmas -> content/build/${lang.id}/`)
}
console.log()
