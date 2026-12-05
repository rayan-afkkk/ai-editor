import type { CaptionWord } from '@shared/schemas/editplan'

export interface CaptionLine {
  start: number
  end: number
  words: CaptionWord[]
}

/** Groups words into short caption lines (max 4 words, split on pauses). */
export function groupCaptionLines(words: readonly CaptionWord[], maxWords = 4, maxGap = 0.6, maxLen = 1.8): CaptionLine[] {
  const lines: CaptionLine[] = []
  let cur: CaptionWord[] = []
  for (const w of words) {
    const first = cur[0]
    const last = cur[cur.length - 1]
    const breakHere =
      first !== undefined &&
      last !== undefined &&
      (cur.length >= maxWords || w.start - last.end > maxGap || w.end - first.start > maxLen)
    if (breakHere) {
      lines.push({ start: first.start, end: last.end, words: cur })
      cur = []
    }
    cur.push(w)
  }
  const first = cur[0]
  const last = cur[cur.length - 1]
  if (first && last) lines.push({ start: first.start, end: last.end, words: cur })
  return lines
}
