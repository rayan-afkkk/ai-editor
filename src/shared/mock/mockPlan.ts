import type { CaptionStyle, EditPlan, Graphic } from '../schemas/editplan'

/**
 * Deterministic fake EditPlan for any duration. Used by the editor UI until
 * the real pipeline (transcribe -> silence -> LLM) exists in later phases.
 */

const SCRIPT =
  'okay so here are the three things nobody tells you about starting a channel ' +
  'first consistency beats talent every single time second your hook is everything ' +
  'you have two seconds to stop the scroll and third just ship it done is better than perfect ' +
  'I posted every day for ninety days and this is what actually happened'

const HIGHLIGHT = new Set(['three', 'nobody', 'consistency', 'hook', 'everything', 'ship', 'perfect', 'ninety'])

function rng(seed: number): () => number {
  let s = Math.floor(seed * 1000) % 2147483647 || 1
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

const round = (n: number): number => Math.round(n * 1000) / 1000

export function mockEditPlan(durationSec: number, style: CaptionStyle = 'bold'): EditPlan {
  const rand = rng(durationSec)
  const keep: { start: number; end: number }[] = []
  let t = Math.min(0.4, durationSec * 0.05)
  while (t < durationSec - 0.5) {
    const len = 3 + rand() * 6
    const end = Math.min(durationSec - 0.2, t + len)
    if (end - t > 0.5) keep.push({ start: round(t), end: round(end) })
    t = end + 0.3 + rand() * 0.9 // the gap is a "cut" silence
  }
  if (keep.length === 0) keep.push({ start: 0, end: round(durationSec) })

  const vocab = SCRIPT.split(' ')
  const words: EditPlan['captions']['words'] = []
  let wi = 0
  for (const seg of keep) {
    let w = seg.start + 0.05
    while (w + 0.25 < seg.end) {
      const text = vocab[wi % vocab.length] ?? 'word'
      const len = 0.18 + Math.min(0.4, text.length * 0.035)
      const end = Math.min(seg.end, w + len)
      words.push({ text, start: round(w), end: round(end), ...(HIGHLIGHT.has(text) ? { highlight: true } : {}) })
      w = end + 0.04
      wi++
    }
  }

  const zooms: EditPlan['zooms'] = []
  for (let z = 2.5; z < durationSec - 1; z += 4 + rand() * 4) {
    zooms.push({ at: round(z), duration: round(1 + rand() * 1.2), scale: round(1.15 + rand() * 0.15) })
  }

  const graphics: Graphic[] = [
    { id: 'g-progress', type: 'progress_bar', start: 0, end: round(durationSec) }
  ]
  const kinds: Pick<Graphic, 'type' | 'text' | 'emoji' | 'position'>[] = [
    { type: 'label_tag', text: 'TOP 3 TIPS', position: 'top' },
    { type: 'emoji_pop', emoji: '🔥', position: 'center' },
    { type: 'lower_third', text: 'Your Name · Creator', position: 'bottom' },
    { type: 'emoji_pop', emoji: '💡', position: 'center' },
    { type: 'label_tag', text: 'TIP #2', position: 'top' }
  ]
  let gi = 0
  for (let g = 3; g < durationSec - 4; g += 6 + rand() * 4) {
    const k = kinds[gi % kinds.length]!
    graphics.push({ id: `g-${gi + 1}`, ...k, start: round(g), end: round(g + 1.5 + rand() * 1.5) })
    gi++
  }
  if (durationSec > 4) {
    graphics.push({ id: 'g-cta', type: 'cta', text: 'LINK IN BIO', start: round(durationSec - 3), end: round(durationSec) })
  }

  return {
    keep,
    captions: { style, words },
    zooms,
    graphics,
    hook: { text: 'Nobody tells you this 👇' },
    cta: { text: 'LINK IN BIO' }
  }
}
