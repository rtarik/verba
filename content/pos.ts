/**
 * Parts of speech with special handling, shared by the build and the app.
 * No imports, so the app can use it without pulling in the schema library.
 */

/** Part of speech the compiler gives a derived compound number (十八, 二〇二六). */
export const UNTRACKED_NUMBER = 'compound number'

/**
 * Whether a word counts as vocabulary: tracked, tinted until known, counted in
 * stats. Names are not, and nor are compound numbers, which are read from
 * digits already learned.
 */
export const isVocabulary = (pos?: string) => pos !== 'name' && pos !== UNTRACKED_NUMBER
