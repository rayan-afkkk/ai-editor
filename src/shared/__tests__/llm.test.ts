import { describe, expect, it } from 'vitest'
import { DEFAULT_AI_OPTIONS } from '../schemas/project'
import type { Transcript, TranscriptWord } from '../schemas/transcript'
import { formatTranscriptForLlm, jsonSchemaFor, llmPlanToEditPlan, LlmPlanSchema, needsRomanCaptions, type LlmPlan } from '../plan/llm'

function say(text: string, t0 = 0, step = 0.4): TranscriptWord[] {
  return text.split(' ').map((w, i) => ({ text: w, start: t0 + i * step, end: t0 + i * step + 0.3 }))
}
const words = [
  ...say('So um today I will show you three money tips.', 0.2),
  ...say('First, track every dollar you spend.', 4.5),
  ...say('Second, pay yourself first every month.', 8),
  ...say('Third, invest the rest and wait ten years.', 11.5),
  ...say('Follow for part two.', 15.5)
]
const transcript: Transcript = { version: 1, createdAt: '2026-01-01T00:00:00Z', requestedLanguage: 'en', language: 'en', model: 'base.en', durationSec: 18, words, silences: [] }
const opts = { ...DEFAULT_AI_OPTIONS, style: 'bold' as const }
const last = words.length - 1

const good: LlmPlan = {
  keep: [{ from: 0, to: 0 }, { from: 2, to: last }],
  highlights: [6, 7, 12, 30],
  zooms: [{ atWord: 7, durationSec: 1.5, scale: 1.2 }, { atWord: 9, durationSec: 1.5, scale: 1.2 }, { atWord: 20, durationSec: 2, scale: 1.5 }],
  graphics: [
    { type: 'label_tag', atWord: 10, durationSec: 2, text: 'Tip #1' },
    { type: 'emoji_pop', atWord: 12, durationSec: 1.5, emoji: '💰' },
    { type: 'pop_caption', atWord: 29, durationSec: 1.5, text: '10 years' }
  ],
  hook: '3 money rules that work',
  cta: 'Follow for part 2'
}

describe('formatTranscriptForLlm', () => {
  it('numbers words and marks pauses', () => {
    const text = formatTranscriptForLlm([{ text: 'tips.', start: 3.8, end: 4.1 }, { text: 'First,', start: 4.6, end: 4.9 }, { text: 'track', start: 5, end: 5.2 }])
    expect(text.split('\n')).toEqual(['0|3.80|tips.', '-- pause 0.5s --', '1|4.60|First,', '2|5.00|track'])
  })
})

describe('jsonSchemaFor', () => {
  it('produces a plain JSON schema without $schema or giant bounds', () => {
    const s = JSON.stringify(jsonSchemaFor(LlmPlanSchema))
    expect(s).not.toContain('$schema')
    expect(s).not.toContain('9007199254740991')
    expect(s).toContain('"enum":["pop_caption","label_tag","emoji_pop","lower_third"]')
  })
})

describe('llmPlanToEditPlan', () => {
  it('converts word indices to source seconds and enforces the rules', () => {
    const r = llmPlanToEditPlan(good, transcript, 18, opts)
    if (!r.ok) throw new Error(r.errors.join('\n'))
    const p = r.plan
    // "um" (index 1) is cut, so the first keep ends before it.
    expect(p.keep[0]!.end).toBeLessThanOrEqual(words[1]!.start + 0.01)
    expect(p.captions.words.map((w) => w.text)).not.toContain('um')
    expect(p.captions.words.filter((w) => w.highlight).map((w) => w.text)).toEqual(['you', 'three', 'every', 'Follow'])
    // zooms 3.5 s apart; scale clamped to 1.35
    expect(p.zooms).toHaveLength(2)
    expect(p.zooms[0]!.at).toBeCloseTo(words[7]!.start)
    expect(p.zooms[1]!.at).toBeCloseTo(words[20]!.start)
    expect(p.zooms[1]!.scale).toBe(1.35)
    // emoji pop is within 5 s of the label, so it's dropped
    expect(p.graphics.map((g) => g.type).sort()).toEqual(['label_tag', 'pop_caption', 'progress_bar'])
    expect(p.graphics.find((g) => g.type === 'label_tag')?.text).toBe('TIP #1')
    expect(p.graphics.find((g) => g.type === 'pop_caption')?.text).toBe('10 YEARS')
    expect(p.hook?.text).toBe('3 money rules that work')
    expect(r.warnings.join()).toContain('kept 2 of 3 graphics')
  })

  it('moves a graphic placed on a cut word to the next kept word', () => {
    const r = llmPlanToEditPlan({ ...good, keep: [{ from: 0, to: 9 }, { from: 12, to: last }], graphics: [{ type: 'label_tag', atWord: 11, durationSec: 2, text: 'x' }] }, transcript, 18, opts)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.plan.graphics.find((g) => g.type === 'label_tag')?.start).toBe(words[12]!.start)
  })

  it('honours the user options', () => {
    const r = llmPlanToEditPlan(good, transcript, 18, { ...opts, cutSilences: false, autoZoom: false, motionGraphics: false })
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.plan.keep).toEqual([{ start: 0, end: 18 }])
    expect(r.plan.zooms).toEqual([])
    expect(r.plan.graphics.map((g) => g.type)).toEqual(['progress_bar'])
    expect(r.plan.captions.words).toHaveLength(words.length)
  })

  it('returns errors the model can fix', () => {
    const bad = llmPlanToEditPlan({ ...good, keep: [{ from: 5, to: 2 }, { from: 0, to: 999 }] }, transcript, 18, opts)
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.errors.join('\n')).toMatch(/before "from"[\s\S]*past the last word/)
    const tooMuch = llmPlanToEditPlan({ ...good, keep: [{ from: 0, to: 3 }] }, transcript, 18, opts)
    expect(tooMuch.ok).toBe(false)
    const notJson = llmPlanToEditPlan({ keep: 'all' }, transcript, 18, opts)
    expect(notJson.ok).toBe(false)
  })

  it('picks highlights itself when the model gives none', () => {
    const r = llmPlanToEditPlan({ ...good, highlights: [] }, transcript, 18, opts)
    expect(r.ok && r.plan.captions.words.some((w) => w.highlight)).toBe(true)
  })
})

describe('needsRomanCaptions', () => {
  it('follows the project setting and the language', () => {
    expect(needsRomanCaptions('auto', 'ur')).toBe(true)
    expect(needsRomanCaptions('auto', 'en')).toBe(false)
    expect(needsRomanCaptions('native', 'ur')).toBe(false)
    expect(needsRomanCaptions('roman', 'hi')).toBe(true)
    expect(needsRomanCaptions('roman', 'en')).toBe(false)
  })
})
