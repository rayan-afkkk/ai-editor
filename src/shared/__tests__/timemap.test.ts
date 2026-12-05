import { describe, expect, it } from 'vitest'
import {
  buildTimeMap,
  formatDuration,
  outputToSource,
  secondsToFrame,
  sourceRangeToOutput,
  sourceToOutput,
  sourceToOutputClamped
} from '../timemap'

// Source 0..20s, keeping [1,3) [5,9) [12,20) -> output 2 + 4 + 8 = 14s
const keep = [
  { start: 1, end: 3 },
  { start: 5, end: 9 },
  { start: 12, end: 20 }
]
const map = buildTimeMap(keep, 20)

describe('buildTimeMap', () => {
  it('computes output duration and removed seconds', () => {
    expect(map.outputDuration).toBe(14)
    expect(map.removed).toBe(6)
    expect(map.segments.map((s) => [s.outStart, s.outEnd])).toEqual([
      [0, 2],
      [2, 6],
      [6, 14]
    ])
  })

  it('handles an empty keep list', () => {
    const m = buildTimeMap([], 10)
    expect(m.outputDuration).toBe(0)
    expect(m.removed).toBe(10)
    expect(sourceToOutput(m, 5)).toBeNull()
    expect(outputToSource(m, 1)).toBe(0)
  })

  it('ignores zero-length segments', () => {
    const m = buildTimeMap([{ start: 2, end: 2 }, { start: 3, end: 4 }], 5)
    expect(m.segments).toHaveLength(1)
    expect(m.outputDuration).toBe(1)
  })
})

describe('sourceToOutput', () => {
  it('maps times inside kept segments', () => {
    expect(sourceToOutput(map, 1)).toBe(0)
    expect(sourceToOutput(map, 2.5)).toBe(1.5)
    expect(sourceToOutput(map, 5)).toBe(2)
    expect(sourceToOutput(map, 8.5)).toBe(5.5)
    expect(sourceToOutput(map, 12)).toBe(6)
    expect(sourceToOutput(map, 19.999)).toBeCloseTo(13.999, 9)
  })

  it('returns null inside cuts and outside the video', () => {
    expect(sourceToOutput(map, 0)).toBeNull()
    expect(sourceToOutput(map, 0.999)).toBeNull()
    expect(sourceToOutput(map, 4)).toBeNull()
    expect(sourceToOutput(map, 10)).toBeNull()
    expect(sourceToOutput(map, -1)).toBeNull()
    expect(sourceToOutput(map, 25)).toBeNull()
  })

  it('treats segment ends as exclusive (no double mapping at boundaries)', () => {
    expect(sourceToOutput(map, 3)).toBeNull()
    expect(sourceToOutput(map, 9)).toBeNull()
    expect(sourceToOutput(map, 20)).toBeNull()
  })

  it('handles back-to-back segments without a gap', () => {
    const m = buildTimeMap([{ start: 0, end: 2 }, { start: 2, end: 4 }], 4)
    expect(sourceToOutput(m, 1.999)).toBeCloseTo(1.999, 9)
    expect(sourceToOutput(m, 2)).toBe(2)
    expect(outputToSource(m, 2)).toBe(2)
  })
})

describe('sourceToOutputClamped', () => {
  it('snaps cut times forward to the next kept segment', () => {
    expect(sourceToOutputClamped(map, 0.2)).toBe(0)
    expect(sourceToOutputClamped(map, 4)).toBe(2)
    expect(sourceToOutputClamped(map, 3)).toBe(2)
    expect(sourceToOutputClamped(map, 10)).toBe(6)
  })
  it('snaps times after the last segment to the output end', () => {
    expect(sourceToOutputClamped(map, 20)).toBe(14)
    expect(sourceToOutputClamped(map, 30)).toBe(14)
  })
})

describe('outputToSource', () => {
  it('maps output times back to source times', () => {
    expect(outputToSource(map, 0)).toBe(1)
    expect(outputToSource(map, 1.5)).toBe(2.5)
    expect(outputToSource(map, 2)).toBe(5)
    expect(outputToSource(map, 5.5)).toBe(8.5)
    expect(outputToSource(map, 6)).toBe(12)
    expect(outputToSource(map, 13.5)).toBe(19.5)
  })
  it('clamps before the start and after the end', () => {
    expect(outputToSource(map, -3)).toBe(1)
    expect(outputToSource(map, 14)).toBe(20)
    expect(outputToSource(map, 100)).toBe(20)
  })
  it('round-trips with sourceToOutput for every frame at 30 fps', () => {
    for (let f = 0; f < 14 * 30; f++) {
      const out = f / 30
      const src = outputToSource(map, out)
      const back = sourceToOutput(map, src)
      expect(back).not.toBeNull()
      expect(back!).toBeCloseTo(out, 9)
    }
  })
})

describe('sourceRangeToOutput', () => {
  it('splits a range that spans cuts', () => {
    expect(sourceRangeToOutput(map, 2, 13)).toEqual([
      { start: 1, end: 2 },
      { start: 2, end: 6 },
      { start: 6, end: 7 }
    ])
  })
  it('returns nothing for a range fully inside a cut', () => {
    expect(sourceRangeToOutput(map, 9.5, 11)).toEqual([])
  })
  it('returns nothing for an empty range', () => {
    expect(sourceRangeToOutput(map, 6, 6)).toEqual([])
  })
})

describe('secondsToFrame', () => {
  it('rounds to the nearest frame and survives float error', () => {
    expect(secondsToFrame(0, 30)).toBe(0)
    expect(secondsToFrame(1, 30)).toBe(30)
    expect(secondsToFrame(0.1 + 0.2, 30)).toBe(9)
    expect(secondsToFrame(1 / 30, 30)).toBe(1)
    expect(secondsToFrame(1001 / 30000, 29.97)).toBe(1)
  })
})

describe('formatDuration', () => {
  it('formats m:ss and h:mm:ss', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(65.4)).toBe('1:05')
    expect(formatDuration(3725)).toBe('1:02:05')
  })
})
