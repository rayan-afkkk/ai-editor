import type { CaptionStyle, CaptionWord, EditPlan, Graphic, Range, Zoom } from '../schemas/editplan'
import type { Transcript, TranscriptWord } from '../schemas/transcript'
import { buildTimeMap, sourceToOutput } from '../timemap'
import { computeKeep, markCutWords } from './cuts'
import { endsSentence, isNumberish, isStopword, norm } from './words'

/** Keyword -> emoji for emoji_pop graphics. Keys are matched against word stems. */
export const EMOJI_KEYWORDS: ReadonlyArray<[RegExp, string]> = [
  [/^(money|cash|dollars?|paid|pay|salary|income|rich|profit|sales?)$/, '💰'],
  [/^(love|loved|heart|favou?rite)$/, '❤️'],
  [/^(fire|hot|insane|crazy|viral)$/, '🔥'],
  [/^(idea|ideas|tip|tips|hack|hacks|secret|secrets|trick)$/, '💡'],
  [/^(time|minutes?|hours?|days?|weeks?|months?|years?|daily)$/, '⏰'],
  [/^(win|won|winning|best|success|successful|goal|goals)$/, '🏆'],
  [/^(think|thinking|thought|question|why)$/, '🤔'],
  [/^(look|watch|see|notice|attention)$/, '👀'],
  [/^(grow|growth|growing|launch|fast|faster|scale|views|followers|subscribers)$/, '🚀'],
  [/^(mistake|mistakes|wrong|fail|failed|failure|never|stop)$/, '❌'],
  [/^(right|correct|works|working|yes)$/, '✅'],
  [/^(phone|camera|video|videos|content|post|posting|channel)$/, '📱'],
  [/^(brain|smart|learn|learned|learning|study)$/, '🧠'],
  [/^(food|eat|eating|coffee|lunch|dinner)$/, '🍔'],
  [/^(happy|funny|laugh|lol)$/, '😂'],
  [/^(sad|hard|difficult|tired)$/, '😩'],
  [/^(shocked|shocking|wow|surprised|unbelievable)$/, '😱']
]

const LIST_MARKERS = /^(first|firstly|second|secondly|third|thirdly|fourth|fifth|finally|lastly|step|tip|rule|number)$/

export function emojiFor(text: string): string | null {
  const n = norm(text)
  for (const [re, emoji] of EMOJI_KEYWORDS) if (re.test(n)) return emoji
  return null
}

/** Picks 1 (sometimes 2) words per caption-sized chunk to highlight. */
export function pickHighlights(words: readonly TranscriptWord[], chunk = 4): boolean[] {
  const out = words.map(() => false)
  for (let i = 0; i < words.length; i += chunk) {
    let best = -1
    let bestScore = 0
    for (let j = i; j < Math.min(words.length, i + chunk); j++) {
      const w = words[j]!
      if (isStopword(w.text)) continue
      const n = norm(w.text)
      if (n.length < 3 && !isNumberish(w.text)) continue
      const score = n.length + (isNumberish(w.text) ? 10 : 0) + (emojiFor(w.text) ? 4 : 0) + (/!$/.test(w.text) ? 3 : 0)
      if (score > bestScore) {
        best = j
        bestScore = score
      }
    }
    if (best >= 0) out[best] = true
  }
  return out
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000

function title(words: readonly TranscriptWord[]): string {
  return words
    .map((w) => w.text)
    .join(' ')
    .replace(/[,;:]$/, '')
    .trim()
}

/** First sentence (up to 7 words) as the hook. */
export function ruleHook(words: readonly TranscriptWord[]): string | null {
  const out: TranscriptWord[] = []
  for (const w of words) {
    out.push(w)
    if (out.length >= 7 || endsSentence(w.text)) break
  }
  const text = title(out).replace(/[.…]+$/, '')
  return text.length >= 3 ? text : null
}

export interface RulePlanOptions {
  style: CaptionStyle
  cutSilences: boolean
}

/**
 * The plan used without an LLM (no key, offline, or after the LLM fails twice):
 * cuts fillers/pauses, highlights strong words, zooms on emphasis about every
 * 6 s, pops emojis and list labels at most once per 5 s, and adds a progress
 * bar, hook and CTA.
 */
export function buildRulePlan(transcript: Transcript, duration: number, opts: RulePlanOptions): EditPlan {
  const words = transcript.words.filter((w) => w.end <= duration + 0.5)
  const cut = markCutWords(words)
  const spoken = words.filter((_, i) => !cut[i])
  const keep: Range[] = opts.cutSilences ? computeKeep(words, transcript.silences, duration) : [{ start: 0, end: duration }]
  const map = buildTimeMap(keep, duration)
  const outAt = (t: number): number | null => sourceToOutput(map, t)

  const highlights = pickHighlights(spoken)
  const captionWords: CaptionWord[] = spoken.map((w, i) => ({
    text: w.text,
    start: r3(w.start),
    end: r3(Math.max(w.start, w.end)),
    ...(highlights[i] ? { highlight: true } : {})
  }))

  // Zooms: on a highlighted word, at least ~5 s (output time) apart.
  const zooms: Zoom[] = []
  let lastZoomOut = -Infinity
  let alt = 0
  spoken.forEach((w, i) => {
    const o = outAt(w.start)
    if (o === null || o < 1.5 || o - lastZoomOut < 5.5) return
    const strong = highlights[i] || o - lastZoomOut > 8
    if (!strong) return
    zooms.push({ at: r3(w.start), duration: alt % 2 === 0 ? 1.6 : 2.2, scale: alt % 2 === 0 ? 1.18 : 1.1 })
    lastZoomOut = o
    alt++
  })

  // Graphics: list labels > numbers > emoji pops, at most one per 5 s of output,
  // and none over the hook (first 2 s).
  const candidates: { out: number; priority: number; graphic: Omit<Graphic, 'id'> }[] = []
  spoken.forEach((w, i) => {
    const o = outAt(w.start)
    if (o === null || o < 2) return
    const n = norm(w.text)
    if (LIST_MARKERS.test(n)) {
      const next = spoken.slice(i, i + 4)
      const stop = next.findIndex((_, k) => k > 0 && endsSentence(spoken[i + k - 1]!.text))
      const label = title(stop > 0 ? next.slice(0, stop) : next).replace(/[.!?]+$/, '')
      candidates.push({ out: o, priority: 3, graphic: { type: 'label_tag', start: r3(w.start), end: r3(w.start + 2.2), text: label.toUpperCase(), position: 'top' } })
    } else if (highlights[i] && isNumberish(w.text)) {
      const phrase = title(spoken.slice(i, i + 2)).replace(/[.!?,]+$/, '')
      candidates.push({ out: o, priority: 2, graphic: { type: 'pop_caption', start: r3(w.start), end: r3(w.start + 1.6), text: phrase.toUpperCase(), position: 'center' } })
    } else {
      const emoji = emojiFor(w.text)
      if (emoji) candidates.push({ out: o, priority: 1, graphic: { type: 'emoji_pop', start: r3(w.start), end: r3(w.start + 1.4), emoji, position: 'top' } })
    }
  })
  candidates.sort((a, b) => b.priority - a.priority || a.out - b.out)
  const chosen: typeof candidates = []
  for (const c of candidates) if (chosen.every((x) => Math.abs(x.out - c.out) >= 5)) chosen.push(c)
  chosen.sort((a, b) => a.out - b.out)
  const graphics: Graphic[] = chosen.map((c, i) => ({ id: `g${i + 1}`, ...c.graphic }))

  const first = keep[0]!
  const lastKeep = keep[keep.length - 1]!
  graphics.push({ id: 'progress', type: 'progress_bar', start: first.start, end: lastKeep.end, position: 'top' })

  const hook = ruleHook(spoken)
  return {
    keep,
    captions: { style: opts.style, words: captionWords },
    zooms,
    graphics,
    ...(hook ? { hook: { text: hook } } : {}),
    cta: { text: 'Follow for more' }
  }
}
