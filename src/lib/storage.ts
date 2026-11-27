/**
 * localStorage keys, per course.
 *
 * Spanish keeps the keys it had before there was a second course
 * ("verba.vocab.v1"), so existing progress is read as-is and nothing has to be
 * migrated. Every other course is namespaced ("verba.zh.vocab.v1").
 */
export const storageKey = (lang: string, name: string) =>
  lang === 'es' ? `verba.${name}.v1` : `verba.${lang}.${name}.v1`

/** The course the reader was last in, so "/" goes back to it. */
const LAST_COURSE_KEY = 'verba.course.v1'

export function lastCourse(): string | null {
  try {
    return localStorage.getItem(LAST_COURSE_KEY)
  } catch {
    return null
  }
}

export function rememberCourse(lang: string) {
  try {
    localStorage.setItem(LAST_COURSE_KEY, lang)
  } catch {
    /* non-fatal: "/" just falls back to the default course */
  }
}
