/**
 * When the reader shows pinyin above the characters. Remembered per course in
 * this browser — a reading preference, not progress, so it stays out of backups.
 *
 *   unknown  above words you have not learned yet; it disappears as you learn
 *            them, the way the highlight does (the default)
 *   always   above every word
 *   never    characters only
 */
import { useCallback, useState } from 'react'
import { storageKey } from './storage'

export type PinyinMode = 'unknown' | 'always' | 'never'
export const PINYIN_MODES: Array<[PinyinMode, string]> = [['unknown', 'New words'], ['always', 'All'], ['never', 'Off']]

function read(key: string): PinyinMode {
  try {
    const v = localStorage.getItem(key)
    return v === 'always' || v === 'never' ? v : 'unknown'
  } catch {
    return 'unknown'
  }
}

export function usePinyinMode(lang: string): [PinyinMode, (m: PinyinMode) => void] {
  const key = storageKey(lang, 'pinyin')
  const [mode, setMode] = useState<PinyinMode>(() => read(key))
  const set = useCallback((m: PinyinMode) => {
    setMode(m)
    try {
      localStorage.setItem(key, m)
    } catch {
      /* non-fatal: the choice just will not be remembered */
    }
  }, [key])
  return [mode, set]
}
