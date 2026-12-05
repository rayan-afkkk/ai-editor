import type { Range } from './schemas/editplan'

/**
 * Source <-> output time mapping.
 *
 * The output video is the concatenation of the `keep` segments (sorted,
 * non-overlapping; run plans through `validateEditPlan` first). Segments are
 * half-open: [start, end). A source time inside a cut maps to nothing.
 */

export interface TimeMap {
  /** Keep segments with their position in the output. */
  readonly segments: readonly MappedSegment[]
  /** Total output duration in seconds. */
  readonly outputDuration: number
  /** Total source seconds that were cut away (inside [0, sourceDuration]). */
  readonly removed: number
}

export interface MappedSegment {
  readonly start: number
  readonly end: number
  readonly outStart: number
  readonly outEnd: number
}

export function buildTimeMap(keep: readonly Range[], sourceDuration: number): TimeMap {
  let out = 0
  const segments: MappedSegment[] = []
  for (const r of keep) {
    const len = r.end - r.start
    if (len <= 0) continue
    segments.push({ start: r.start, end: r.end, outStart: out, outEnd: out + len })
    out += len
  }
  return { segments, outputDuration: out, removed: Math.max(0, sourceDuration - out) }
}

/** Index of the segment that contains source time `t` ([start, end)), or -1. */
function findSourceSegment(map: TimeMap, t: number): number {
  const segs = map.segments
  let lo = 0
  let hi = segs.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const s = segs[mid]!
    if (t < s.start) hi = mid - 1
    else if (t >= s.end) lo = mid + 1
    else return mid
  }
  return -1
}

/** Maps a source time to output time, or `null` if that moment was cut. */
export function sourceToOutput(map: TimeMap, t: number): number | null {
  const i = findSourceSegment(map, t)
  if (i < 0) return null
  const s = map.segments[i]!
  return s.outStart + (t - s.start)
}

/**
 * Maps a source time to output time, snapping cut moments forward to the
 * start of the next kept segment (or to the output end). Useful for events
 * like zooms or graphics that begin inside a cut.
 */
export function sourceToOutputClamped(map: TimeMap, t: number): number {
  const direct = sourceToOutput(map, t)
  if (direct !== null) return direct
  for (const s of map.segments) {
    if (s.start >= t) return s.outStart
  }
  return map.outputDuration
}

/**
 * Maps an output time to the source time shown at that moment. Output times
 * at or past the end map to the end of the last segment.
 */
export function outputToSource(map: TimeMap, t: number): number {
  const segs = map.segments
  if (segs.length === 0) return 0
  if (t <= 0) return segs[0]!.start
  let lo = 0
  let hi = segs.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const s = segs[mid]!
    if (t < s.outStart) hi = mid - 1
    else if (t >= s.outEnd) lo = mid + 1
    else return s.start + (t - s.outStart)
  }
  return segs[segs.length - 1]!.end
}

/**
 * Maps a source range to the output ranges it covers (a range spanning a cut
 * becomes several pieces). Empty if the whole range was cut.
 */
export function sourceRangeToOutput(
  map: TimeMap,
  start: number,
  end: number
): { start: number; end: number }[] {
  const pieces: { start: number; end: number }[] = []
  for (const s of map.segments) {
    const a = Math.max(start, s.start)
    const b = Math.min(end, s.end)
    if (b > a) pieces.push({ start: s.outStart + (a - s.start), end: s.outStart + (b - s.start) })
  }
  return pieces
}

/** Converts seconds to a frame index at `fps`, rounding to the nearest frame. */
export function secondsToFrame(t: number, fps: number): number {
  return Math.round(t * fps + 1e-9)
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number): string => n.toString().padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}
