import type { Range } from '../schemas/editplan'
import type { Silence, TranscriptWord } from '../schemas/transcript'
import { isFiller, norm } from './words'

export interface CutOptions {
  /** Padding kept around speech, seconds. */
  pad: number
  /** Gaps between kept words shorter than this stay in. */
  joinGap: number
  /** Kept pieces shorter than this are dropped. */
  minSegment: number
}

export const DEFAULT_CUT_OPTIONS: CutOptions = { pad: 0.08, joinGap: 0.3, minSegment: 0.2 }

/**
 * Words to drop: filler sounds (um, uh...) and stutters / restarts where the
 * same word is said twice in a row ("I I think" keeps the second "I").
 * Returns a boolean per word (true = cut).
 */
export function markCutWords(words: readonly TranscriptWord[]): boolean[] {
  return words.map((w, i) => {
    if (isFiller(w.text)) return true
    const next = words[i + 1]
    if (next && norm(next.text) !== '' && norm(next.text) === norm(w.text) && next.start - w.end < 0.6) return true
    return false
  })
}

function subtract(ranges: Range[], cuts: readonly Range[]): Range[] {
  let out = ranges
  for (const c of cuts) {
    const next: Range[] = []
    for (const r of out) {
      if (c.end <= r.start || c.start >= r.end) {
        next.push(r)
        continue
      }
      if (c.start > r.start) next.push({ start: r.start, end: c.start })
      if (c.end < r.end) next.push({ start: c.end, end: r.end })
    }
    out = next
  }
  return out
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000

/**
 * Keep ranges (source seconds) for a talking-head video:
 *  - spans of spoken words, minus fillers and stutters, with a little padding
 *  - minus silences ffmpeg detected (shrunk by the padding so cuts aren't abrupt)
 * Without any words (no speech found), keeps everything except long silences.
 * If every word is cut, the result is the whole video (the caller should reject that plan).
 */
export function computeKeep(
  words: readonly TranscriptWord[],
  silences: readonly Silence[],
  duration: number,
  opts: CutOptions = DEFAULT_CUT_OPTIONS,
  /** Which words to cut (true = cut). Defaults to fillers and stutters. */
  cutMask: readonly boolean[] = markCutWords(words)
): Range[] {
  const cut = cutMask
  const kept = words.filter((_, i) => !cut[i])
  let ranges: Range[] = []
  if (kept.length === 0) {
    ranges = [{ start: 0, end: duration }]
  } else {
    for (const w of kept) {
      const start = Math.max(0, w.start - opts.pad)
      const end = Math.min(duration, w.end + opts.pad)
      const last = ranges[ranges.length - 1]
      if (last && start - last.end < opts.joinGap) last.end = Math.max(last.end, end)
      else ranges.push({ start, end })
    }
    // Cut words that sit inside a kept range must still go (e.g. "so um like").
    const cutRanges = words
      .filter((_, i) => cut[i])
      .map((w) => ({ start: w.start, end: w.end }))
      .filter((r) => r.end > r.start)
    ranges = subtract(ranges, cutRanges)
  }
  const quiet = silences
    .map((s) => ({ start: s.start + opts.pad, end: s.end - opts.pad }))
    .filter((s) => s.end - s.start > 0.1)
  ranges = subtract(ranges, quiet)
  const out = ranges
    .filter((r) => r.end - r.start >= opts.minSegment)
    .map((r) => ({ start: r3(r.start), end: r3(Math.min(duration, r.end)) }))
    .filter((r) => r.end > r.start)
  return out.length > 0 ? out : [{ start: 0, end: duration }]
}
