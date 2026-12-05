import { z } from 'zod'
import type { AiOptions } from '../schemas/project'
import { validateEditPlan, type CaptionStyle, type CaptionWord, type EditPlan, type Graphic, type Zoom } from '../schemas/editplan'
import type { Transcript, TranscriptWord } from '../schemas/transcript'
import { buildTimeMap, sourceToOutput } from '../timemap'
import { computeKeep, DEFAULT_CUT_OPTIONS } from './cuts'
import { pickHighlights } from './rules'

/**
 * What the LLM returns. It works in WORD INDICES (which it can read off the
 * numbered transcript) rather than seconds (which models get wrong); we turn
 * it into an EditPlan in seconds with `llmPlanToEditPlan`.
 */
function makeLlmPlanSchema(strict: boolean) {
  // Strict bounds go into the JSON schema the model sees; parsing is lenient
  // (values are clamped in llmPlanToEditPlan) so a scale of 1.4 doesn't cost a retry.
  const num = (min: number, max: number) => (strict ? z.number().min(min).max(max) : z.number())
  const str = (max: number) => (strict ? z.string().max(max) : z.string())
  const index = z.int().min(0)
  return z.object({
    keep: z
      .array(z.object({ from: index, to: index }))
      .min(1)
      .describe('Word index ranges to keep, inclusive, in order. Everything else is cut.'),
    highlights: z.array(index).describe('Indices of words to highlight in the captions: 1-2 per caption line.'),
    zooms: z
      .array(z.object({ atWord: index, durationSec: num(0.6, 4), scale: num(1.05, 1.35) }))
      .describe('Punch-in zooms on emphasised words, one every 4-8 seconds.'),
    graphics: z
      .array(
        z.object({
          type: z.enum(['pop_caption', 'label_tag', 'emoji_pop', 'lower_third']),
          atWord: index,
          durationSec: num(0.8, 4),
          text: str(40).optional(),
          emoji: str(8).optional(),
          position: z.enum(['top', 'center', 'bottom']).optional()
        })
      )
      .describe('Motion graphics, at most one every 5 seconds.'),
    hook: (strict ? z.string().min(3).max(70) : z.string().min(1)).describe('Punchy on-screen hook for the first 2 seconds, max 7 words.'),
    cta: (strict ? z.string().min(3).max(40) : z.string().min(1)).describe('Short call to action for the end, e.g. "Follow for part 2".')
  })
}

/** Schema shown to the model (with bounds). */
export const LlmPlanSchema = makeLlmPlanSchema(true)
const LlmPlanParseSchema = makeLlmPlanSchema(false)
export type LlmPlan = z.infer<typeof LlmPlanSchema>

export const TransliterationSchema = z.object({ words: z.array(z.string()) })

/** JSON schema for structured output (Gemini responseJsonSchema / Ollama format). */
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip)
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, val] of Object.entries(v)) {
        if (k === '$schema' || k === 'additionalProperties') continue
        if ((k === 'maximum' || k === 'minimum') && typeof val === 'number' && Math.abs(val) >= Number.MAX_SAFE_INTEGER) continue
        out[k] = strip(val)
      }
      return out
    }
    return v
  }
  return strip(z.toJSONSchema(schema, { target: 'draft-2020-12', io: 'output' })) as Record<string, unknown>
}

export const PLAN_SYSTEM_PROMPT = `You are an expert short-form video editor (TikTok, Reels, Shorts).
You get the transcript of a talking-head video as numbered words. Each line is "index|start seconds|word". Lines like "-- pause 1.3s --" mark silences.
Plan an edit that turns it into a tight, engaging vertical reel. Rules:
- keep: word index ranges to keep. Cut filler words (um, uh, erm, "you know" used as filler), false starts, repeated words and rambling asides. Long pauses are cut automatically between ranges, so split ranges at pauses. Keep every sentence whole: never cut inside a sentence you keep. Keep the meaning and the story; usually 75-95% of the words survive.
- highlights: 1-2 key words per caption line (about every 3-4 words): numbers, strong verbs, surprising or emotional words. Never highlight filler or stop words.
- zooms: a punch-in every 4-8 seconds on an emphasised word. Vary scale between 1.08 and 1.25 and duration between 1.2 and 2.5 s.
- graphics: at most one every 5 seconds, never in the first 2 seconds.
  - label_tag: short topic/list label when a new point starts (e.g. "TIP #1", "THE MISTAKE"), max 4 words, position top.
  - pop_caption: big punchy text for a key number or phrase (e.g. "90 DAYS", "$500"), max 3 words, position center.
  - emoji_pop: one emoji that matches the moment (emoji field), position top.
  - lower_third: only when the speaker says their name or role; text "Name · Role", position bottom.
- hook: a scroll-stopping line shown over the first 2 seconds, max 7 words, from the video's main promise. Do not just repeat the first words.
- cta: a short call to action for the end that fits the content.
- Write hook, cta and graphic text in the language and script the captions use.
Return JSON only, matching the schema.`

const LINE_MAX_WORDS = 4

export function formatTranscriptForLlm(words: readonly TranscriptWord[]): string {
  const lines: string[] = []
  words.forEach((w, i) => {
    const prev = words[i - 1]
    if (prev && w.start - prev.end >= 0.4) lines.push(`-- pause ${(w.start - prev.end).toFixed(1)}s --`)
    lines.push(`${i}|${w.start.toFixed(2)}|${w.text}`)
  })
  return lines.join('\n')
}

export function planUserPrompt(transcript: Transcript, duration: number, opts: AiOptions): string {
  const asks: string[] = []
  if (!opts.cutSilences) asks.push('The user turned cutting off: return ONE keep range covering every word.')
  if (!opts.autoZoom) asks.push('The user turned zooms off: return an empty zooms array.')
  if (!opts.motionGraphics) asks.push('The user turned motion graphics off: return an empty graphics array.')
  else if (!opts.brollEmojis) asks.push('Do not use emoji_pop graphics.')
  return [
    `Video length: ${duration.toFixed(1)} s. Spoken language: ${transcript.language}. Words: ${transcript.words.length} (indices 0-${transcript.words.length - 1}).`,
    ...asks,
    '',
    formatTranscriptForLlm(transcript.words)
  ].join('\n')
}

export type ConvertResult = { ok: true; plan: EditPlan; warnings: string[] } | { ok: false; errors: string[] }

const r3 = (n: number): number => Math.round(n * 1000) / 1000
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/**
 * Turns the LLM's word-index plan into an EditPlan in source seconds,
 * enforcing the rules the model may have ignored (spacing, limits, user
 * options). Problems the model must fix come back as errors for a retry.
 */
export function llmPlanToEditPlan(
  raw: unknown,
  transcript: Transcript,
  duration: number,
  opts: AiOptions & { style: CaptionStyle }
): ConvertResult {
  const parsed = LlmPlanParseSchema.safeParse(raw)
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) }
  }
  const llm = parsed.data
  const words = transcript.words
  const last = words.length - 1
  const errors: string[] = []
  const warnings: string[] = []

  llm.keep.forEach((r, i) => {
    if (r.to < r.from) errors.push(`keep[${i}]: "to" (${r.to}) is before "from" (${r.from})`)
    if (r.from > last || r.to > last) errors.push(`keep[${i}]: index past the last word (${last})`)
  })
  if (errors.length) return { ok: false, errors }

  // Word mask: true = cut.
  const cut = words.map(() => true)
  for (const r of llm.keep) for (let i = r.from; i <= Math.min(r.to, last); i++) cut[i] = false
  const keptCount = cut.filter((c) => !c).length
  if (keptCount < Math.max(1, Math.floor(words.length * 0.4))) {
    return { ok: false, errors: [`keep only keeps ${keptCount} of ${words.length} words; keep every sentence that carries the message (usually 75-95%).`] }
  }
  const keep = opts.cutSilences ? computeKeep(words, transcript.silences, duration, DEFAULT_CUT_OPTIONS, cut) : [{ start: 0, end: duration }]
  const map = buildTimeMap(keep, duration)
  const outAt = (t: number): number | null => sourceToOutput(map, t)
  const keptIdx = words.map((_, i) => i).filter((i) => !cut[i] || !opts.cutSilences)
  /** First kept word at or after `i` (graphics/zooms on a cut word move forward). */
  const snap = (i: number): number | null => keptIdx.find((k) => k >= i) ?? null

  // Captions with highlights, capped at 2 per line-sized window.
  const wanted = new Set(llm.highlights.filter((i) => i <= last))
  const keptWords = keptIdx.map((i) => words[i]!)
  let marks = keptIdx.map((i) => wanted.has(i))
  if (!marks.some(Boolean)) {
    marks = pickHighlights(keptWords)
    warnings.push('the AI picked no highlight words; chose them automatically')
  }
  for (let i = 0; i < marks.length; i += LINE_MAX_WORDS) {
    let n = 0
    for (let j = i; j < Math.min(marks.length, i + LINE_MAX_WORDS); j++) {
      if (marks[j] && ++n > 2) marks[j] = false
    }
  }
  const captionWords: CaptionWord[] = keptWords.map((w, i) => ({
    text: w.text,
    start: r3(w.start),
    end: r3(Math.max(w.start, w.end)),
    ...(marks[i] ? { highlight: true } : {})
  }))

  const zooms: Zoom[] = []
  if (opts.autoZoom) {
    let lastOut = -Infinity
    for (const z of [...llm.zooms].sort((a, b) => a.atWord - b.atWord)) {
      const i = snap(z.atWord)
      if (i === null) continue
      const at = words[i]!.start
      const o = outAt(at)
      if (o === null || o - lastOut < 3.5) continue
      zooms.push({ at: r3(at), duration: r3(clamp(z.durationSec, 0.6, 4)), scale: Math.round(clamp(z.scale, 1.05, 1.35) * 100) / 100 })
      lastOut = o
    }
  }

  const graphics: Graphic[] = []
  if (opts.motionGraphics) {
    let lastOut = -Infinity
    let n = 0
    for (const g of [...llm.graphics].sort((a, b) => a.atWord - b.atWord)) {
      if (g.type === 'emoji_pop' && (!opts.brollEmojis || !g.emoji)) continue
      if (g.type !== 'emoji_pop' && !g.text?.trim()) continue
      const i = snap(g.atWord)
      if (i === null) continue
      const start = words[i]!.start
      const o = outAt(start)
      if (o === null || o < 2 || o - lastOut < 5) continue
      const trimmed = g.text?.trim().slice(0, 40)
      const text = g.type === 'pop_caption' || g.type === 'label_tag' ? trimmed?.toUpperCase() : trimmed
      graphics.push({
        id: `g${++n}`,
        type: g.type,
        start: r3(start),
        end: r3(Math.min(duration, start + clamp(g.durationSec, 0.8, 4))),
        ...(text ? { text } : {}),
        ...(g.type === 'emoji_pop' && g.emoji ? { emoji: g.emoji } : {}),
        position: g.position ?? (g.type === 'lower_third' ? 'bottom' : g.type === 'pop_caption' ? 'center' : 'top')
      })
      lastOut = o
    }
    if (llm.graphics.length > graphics.length) warnings.push(`kept ${graphics.length} of ${llm.graphics.length} graphics (spacing and options)`)
  }
  graphics.push({ id: 'progress', type: 'progress_bar', start: keep[0]!.start, end: keep[keep.length - 1]!.end, position: 'top' })

  const plan: EditPlan = {
    keep,
    captions: { style: opts.style, words: captionWords },
    zooms,
    graphics,
    hook: { text: llm.hook.trim().slice(0, 80) },
    cta: { text: llm.cta.trim().slice(0, 50) }
  }
  const v = validateEditPlan(plan, duration)
  if (!v.ok) return v
  return { ok: true, plan: v.plan, warnings: [...warnings, ...v.warnings] }
}

/** Replaces caption word text (e.g. with Roman Urdu), keeping timings and highlights. */
export function applyCaptionText(plan: EditPlan, texts: ReadonlyMap<number, string>): EditPlan {
  return {
    ...plan,
    captions: {
      ...plan.captions,
      words: plan.captions.words.map((w, i) => {
        const t = texts.get(i)?.trim()
        return t ? { ...w, text: t } : w
      })
    }
  }
}

export const TRANSLITERATE_SYSTEM_PROMPT = `You convert Urdu or Hindi words into Roman Urdu: the way people type Urdu in Latin letters on WhatsApp and Instagram (e.g. "کیا حال ہے" -> "kya haal hai", "बहुत अच्छा" -> "bohat acha").
Use common, casual spellings. Words that are already English or Latin stay as they are. Keep punctuation attached to its word.
You get a JSON array of words. Return {"words": [...]} with EXACTLY the same number of items, in the same order, one output item per input item.`

export function needsRomanCaptions(script: 'auto' | 'roman' | 'native', language: string): boolean {
  if (script === 'native') return false
  if (script === 'roman') return language !== 'en'
  return language === 'ur' || language === 'hi'
}
