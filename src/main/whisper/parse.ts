import { z } from 'zod'
import type { TranscriptWord } from '@shared/schemas/transcript'

const WhisperJsonSchema = z.object({
  result: z.object({ language: z.string().optional() }).loose().optional(),
  transcription: z.array(
    z
      .object({
        offsets: z.object({ from: z.number(), to: z.number() }),
        text: z.string()
      })
      .loose()
  )
})

/** Non-speech markers whisper emits, e.g. [BLANK_AUDIO], (music), ♪. */
const NON_SPEECH = /^(\[.*\]|\(.*\)|♪+|\*.*\*)$/
const PUNCT_ONLY = /^[\p{P}\p{S}]+$/u

/**
 * Turns whisper-cli `-oj -ml 1 -sow` output (one segment per word) into
 * clean words: drops non-speech markers, glues punctuation and word pieces
 * (segments that don't start with a space) onto the previous word.
 */
export function parseWhisperJson(raw: unknown): { language: string | null; words: TranscriptWord[] } {
  const data = WhisperJsonSchema.parse(raw)
  const words: TranscriptWord[] = []
  for (const seg of data.transcription) {
    const text = seg.text.replace(/\s+/g, ' ')
    const trimmed = text.trim()
    if (!trimmed || NON_SPEECH.test(trimmed)) continue
    const start = Math.max(0, seg.offsets.from / 1000)
    const end = Math.max(start, seg.offsets.to / 1000)
    const prev = words[words.length - 1]
    const continuation = !text.startsWith(' ') || PUNCT_ONLY.test(trimmed)
    if (prev && continuation && start - prev.end < 0.3) {
      prev.text += trimmed
      prev.end = Math.max(prev.end, end)
      continue
    }
    words.push({ text: trimmed, start, end })
  }
  // Whisper sometimes gives a zero-length or overlapping word; keep times monotonic.
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!
    const prev = words[i - 1]
    if (prev && w.start < prev.end) w.start = prev.end
    if (w.end < w.start) w.end = w.start
  }
  return { language: data.result?.language ?? null, words }
}

/** Parses "whisper_print_progress_callback: progress =  45%". */
export function parseWhisperProgress(line: string): number | null {
  const m = /progress\s*=\s*(\d+)%/.exec(line)
  return m?.[1] ? Number(m[1]) / 100 : null
}

/** JSON text whisper-cli wrote; tolerates stray control characters. */
export function parseWhisperFile(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    // eslint-disable-next-line no-control-regex
    return JSON.parse(text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' '))
  }
}
