import { z } from 'zod'

export const TranscriptWordSchema = z.object({
  text: z.string().min(1),
  start: z.number().nonnegative(),
  end: z.number().nonnegative()
})
export type TranscriptWord = z.infer<typeof TranscriptWordSchema>

export const SilenceSchema = z.object({ start: z.number().nonnegative(), end: z.number().nonnegative() })
export type Silence = z.infer<typeof SilenceSchema>

export const TranscriptSchema = z.object({
  version: z.literal(1),
  createdAt: z.string(),
  /** Language Whisper was asked for ('auto' = detect). */
  requestedLanguage: z.string(),
  /** Language Whisper reports (e.g. 'en', 'ur', 'hi'). */
  language: z.string(),
  model: z.string(),
  durationSec: z.number().positive(),
  words: z.array(TranscriptWordSchema),
  /** Dead air from ffmpeg silencedetect, in source seconds. */
  silences: z.array(SilenceSchema)
})
export type Transcript = z.infer<typeof TranscriptSchema>
