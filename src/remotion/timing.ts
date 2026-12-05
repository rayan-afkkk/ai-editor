import type { EditPlan, Graphic } from '@shared/schemas/editplan'
import { buildTimeMap, sourceToOutputClamped, type TimeMap } from '@shared/timemap'

/**
 * Converts an EditPlan (source seconds) into output frames for the
 * composition. Pure, so it is unit-tested.
 */

export interface SegmentFrames {
  from: number
  durationInFrames: number
  /** Source frame where this segment starts (OffthreadVideo trimBefore). */
  trimBefore: number
}

export interface WordFrames {
  text: string
  startFrame: number
  endFrame: number
  highlight: boolean
}

export interface CaptionLineFrames {
  startFrame: number
  endFrame: number
  words: WordFrames[]
  index: number
}

export interface GraphicFrames {
  graphic: Graphic
  startFrame: number
  endFrame: number
}

export interface ZoomFrames {
  startFrame: number
  endFrame: number
  scale: number
}

export interface ReelTiming {
  fps: number
  durationInFrames: number
  map: TimeMap
  segments: SegmentFrames[]
  lines: CaptionLineFrames[]
  graphics: GraphicFrames[]
  zooms: ZoomFrames[]
  hook: { text: string; endFrame: number } | null
  cta: { text: string; startFrame: number; endFrame: number } | null
}

const MIN_GRAPHIC_SEC = 0.6
export const HOOK_SECONDS = 2
export const CTA_SECONDS = 2.8

const toFrame = (s: number, fps: number): number => Math.round(s * fps + 1e-9)

/**
 * Maps a source range that starts inside a kept segment to output seconds,
 * clipped to that segment. Null if the start was cut.
 */
function mapWithinSegment(map: TimeMap, start: number, end: number): { start: number; end: number } | null {
  for (const s of map.segments) {
    if (start >= s.start && start < s.end) {
      const out = s.outStart + (start - s.start)
      const outEnd = s.outStart + (Math.min(end, s.end) - s.start)
      return { start: out, end: Math.max(out, outEnd) }
    }
  }
  return null
}

const SENTENCE_END = /[.!?…]$/

export function buildTiming(
  plan: EditPlan,
  sourceDuration: number,
  fps: number,
  maxWordsPerLine: number
): ReelTiming {
  const map = buildTimeMap(plan.keep, sourceDuration)
  const durationInFrames = Math.max(1, toFrame(map.outputDuration, fps))

  const segments: SegmentFrames[] = map.segments.map((s) => {
    const from = toFrame(s.outStart, fps)
    return {
      from,
      durationInFrames: Math.max(1, toFrame(s.outEnd, fps) - from),
      trimBefore: toFrame(s.start, fps)
    }
  })

  // ---- captions: words in output time, grouped into short lines ----
  const words: WordFrames[] = []
  for (const w of plan.captions.words) {
    const r = mapWithinSegment(map, w.start, w.end)
    if (!r) continue
    const startFrame = toFrame(r.start, fps)
    words.push({
      text: w.text,
      startFrame,
      endFrame: Math.max(startFrame + 1, toFrame(r.end, fps)),
      highlight: w.highlight === true
    })
  }

  const groups: WordFrames[][] = []
  let cur: WordFrames[] = []
  const maxGap = Math.round(0.5 * fps)
  const maxLen = Math.round(1.8 * fps)
  for (const w of words) {
    const first = cur[0]
    const last = cur[cur.length - 1]
    if (
      first &&
      last &&
      (cur.length >= maxWordsPerLine ||
        w.startFrame - last.endFrame > maxGap ||
        w.endFrame - first.startFrame > maxLen ||
        SENTENCE_END.test(last.text))
    ) {
      groups.push(cur)
      cur = []
    }
    cur.push(w)
  }
  if (cur.length) groups.push(cur)

  const linger = Math.round(0.35 * fps)
  const lines: CaptionLineFrames[] = groups.map((g, i) => {
    const next = groups[i + 1]?.[0]
    const startFrame = g[0]!.startFrame
    const lastEnd = g[g.length - 1]!.endFrame
    const endFrame = Math.min(next ? next.startFrame : durationInFrames, lastEnd + linger)
    return { startFrame, endFrame: Math.max(startFrame + 1, endFrame), words: g, index: i }
  })

  // ---- graphics ----
  const graphics: GraphicFrames[] = []
  let ctaFromGraphics = false
  for (const g of plan.graphics) {
    if (g.type === 'progress_bar') {
      graphics.push({ graphic: g, startFrame: 0, endFrame: durationInFrames })
      continue
    }
    const start = sourceToOutputClamped(map, g.start)
    let end = sourceToOutputClamped(map, g.end)
    if (end - start < MIN_GRAPHIC_SEC) end = start + Math.max(MIN_GRAPHIC_SEC, g.end - g.start)
    const startFrame = toFrame(start, fps)
    const endFrame = Math.min(durationInFrames, toFrame(end, fps))
    if (endFrame - startFrame < 2) continue
    if (g.type === 'cta') ctaFromGraphics = true
    graphics.push({ graphic: g, startFrame, endFrame })
  }

  // ---- zooms ----
  const zooms: ZoomFrames[] = plan.zooms
    .map((z) => {
      const startFrame = toFrame(sourceToOutputClamped(map, z.at), fps)
      return { startFrame, endFrame: Math.min(durationInFrames, startFrame + toFrame(z.duration, fps)), scale: z.scale }
    })
    .filter((z) => z.endFrame - z.startFrame > 2)

  const hook = plan.hook ? { text: plan.hook.text, endFrame: Math.min(durationInFrames, toFrame(HOOK_SECONDS, fps)) } : null
  const ctaLen = Math.min(toFrame(CTA_SECONDS, fps), durationInFrames)
  const cta =
    plan.cta && !ctaFromGraphics
      ? { text: plan.cta.text, startFrame: durationInFrames - ctaLen, endFrame: durationInFrames }
      : null

  return { fps, durationInFrames, map, segments, lines, graphics, zooms, hook, cta }
}
