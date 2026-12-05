import { describe, expect, it } from 'vitest'
import { validateEditPlan } from '../schemas/editplan'
import type { Transcript, TranscriptWord } from '../schemas/transcript'
import { computeKeep, markCutWords } from '../plan/cuts'
import { buildRulePlan, emojiFor, pickHighlights, ruleHook } from '../plan/rules'
import { buildTimeMap, sourceToOutput } from '../timemap'

/** Words spaced 0.4 s apart (0.3 s long) starting at `t0`. */
function say(text: string, t0 = 0, step = 0.4): TranscriptWord[] {
  return text.split(' ').map((w, i) => ({ text: w, start: t0 + i * step, end: t0 + i * step + 0.3 }))
}

function transcript(words: TranscriptWord[], silences: { start: number; end: number }[] = []): Transcript {
  return { version: 1, createdAt: '2026-01-01T00:00:00.000Z', requestedLanguage: 'en', language: 'en', model: 'base.en', durationSec: 60, words, silences }
}

describe('markCutWords', () => {
  it('cuts fillers and stutters', () => {
    const w = say('So um I I think, uh, yes')
    expect(markCutWords(w)).toEqual([false, true, true, false, false, true, false])
  })
})

describe('computeKeep', () => {
  it('keeps speech with padding and removes long pauses between words', () => {
    const words = [...say('hello there friend'), ...say('second part', 5)]
    const keep = computeKeep(words, [], 10)
    expect(keep).toEqual([
      { start: 0, end: 1.18 },
      { start: 4.92, end: 5.78 }
    ])
  })

  it('removes a filler in the middle of a sentence', () => {
    const keep = computeKeep(say('this um works'), [], 5)
    expect(keep).toHaveLength(2)
    expect(keep[0]!.end).toBeCloseTo(0.38)
    expect(keep[1]!.start).toBeCloseTo(0.72)
  })

  it('cuts silences that ffmpeg found even when whisper stretched a word over them', () => {
    const words: TranscriptWord[] = [{ text: 'long', start: 0, end: 3 }, { text: 'word', start: 3.1, end: 3.4 }]
    const keep = computeKeep(words, [{ start: 1, end: 2.5 }], 5)
    expect(keep).toEqual([
      { start: 0, end: 1.08 },
      { start: 2.42, end: 3.48 }
    ])
  })

  it('falls back to non-silent parts when there is no speech', () => {
    expect(computeKeep([], [{ start: 2, end: 4 }], 6)).toEqual([
      { start: 0, end: 2.08 },
      { start: 3.92, end: 6 }
    ])
    expect(computeKeep([], [], 6)).toEqual([{ start: 0, end: 6 }])
  })
})

describe('rule plan helpers', () => {
  it('maps keywords to emojis', () => {
    expect(emojiFor('Money!')).toBe('💰')
    expect(emojiFor('table')).toBeNull()
  })

  it('highlights about one strong word per chunk, preferring numbers', () => {
    const h = pickHighlights(say('I made 500 dollars in the first week'))
    expect(h.filter(Boolean).length).toBe(2)
    expect(h[2]).toBe(true)
  })

  it('writes a hook from the first sentence', () => {
    expect(ruleHook(say('Stop scrolling. This matters'))).toBe('Stop scrolling')
    expect(ruleHook([])).toBeNull()
  })
})

describe('buildRulePlan', () => {
  const script =
    'Here are three things nobody tells you about growing a channel. ' +
    'First, consistency beats talent every single time. ' +
    'Um second, your hook is everything because you have two seconds. ' +
    'Third, just post the video and stop thinking about it. ' +
    'I posted every day for ninety days and it changed everything. ' +
    'So follow along if you want the money and the growth.'
  const words = say(script, 0.5, 0.45)
  const duration = words.at(-1)!.end + 1
  const plan = buildRulePlan(transcript(words), duration, { style: 'bold', cutSilences: true })

  it('produces a valid EditPlan', () => {
    const v = validateEditPlan(plan, duration)
    expect(v.ok).toBe(true)
  })

  it('drops fillers from the captions and the cut', () => {
    expect(plan.captions.words.some((w) => /^um$/i.test(w.text))).toBe(false)
    expect(plan.keep.length).toBeGreaterThan(1)
  })

  it('spaces zooms and graphics in output time', () => {
    const map = buildTimeMap(plan.keep, duration)
    const zoomTimes = plan.zooms.map((z) => sourceToOutput(map, z.at)!)
    for (let i = 1; i < zoomTimes.length; i++) expect(zoomTimes[i]! - zoomTimes[i - 1]!).toBeGreaterThanOrEqual(5.5)
    expect(plan.zooms.length).toBeGreaterThanOrEqual(2)
    const g = plan.graphics.filter((x) => x.type !== 'progress_bar').map((x) => sourceToOutput(map, x.start)!)
    for (let i = 1; i < g.length; i++) expect(g[i]! - g[i - 1]!).toBeGreaterThanOrEqual(5)
    expect(g.length).toBeGreaterThanOrEqual(2)
  })

  it('labels list items and adds the progress bar, hook and CTA', () => {
    expect(plan.graphics.filter((g) => g.type === 'label_tag').map((g) => g.text)).toContain('FIRST, CONSISTENCY BEATS TALENT')
    expect(plan.graphics.filter((g) => g.type === 'progress_bar')).toHaveLength(1)
    expect(plan.hook?.text).toBe('Here are three things nobody tells you')
    expect(plan.cta?.text).toBeTruthy()
    expect(plan.captions.words.filter((w) => w.highlight).length).toBeGreaterThan(5)
  })

  it('keeps everything when cutting is off', () => {
    const p = buildRulePlan(transcript(words), duration, { style: 'hype', cutSilences: false })
    expect(p.keep).toEqual([{ start: 0, end: duration }])
    expect(p.captions.style).toBe('hype')
  })
})
