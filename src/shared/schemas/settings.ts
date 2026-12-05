import { z } from 'zod'

export const LlmProviderSchema = z.enum(['gemini', 'ollama'])
export type LlmProvider = z.infer<typeof LlmProviderSchema>

/** whisper.cpp ggml models. `.en` models are English-only and faster. */
export const WhisperModelSchema = z.enum(['base.en', 'small.en', 'base', 'small'])
export type WhisperModel = z.infer<typeof WhisperModelSchema>

export const ExportQualitySchema = z.enum(['draft', 'standard', 'high'])
export type ExportQuality = z.infer<typeof ExportQualitySchema>

export const SettingsSchema = z.object({
  version: z.literal(1),
  llmProvider: LlmProviderSchema,
  geminiModel: z.string().min(1),
  ollamaUrl: z.string().url(),
  ollamaModel: z.string().min(1),
  whisperModel: WhisperModelSchema,
  exportQuality: ExportQualitySchema,
  /** Empty string means "use the default (Videos/reelcut)". */
  outputDir: z.string()
})
export type Settings = z.infer<typeof SettingsSchema>

export const SettingsPatchSchema = SettingsSchema.omit({ version: true }).partial()
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>

/** Settings as the renderer sees them. Secrets are never sent, only whether one exists. */
export interface SettingsView extends Settings {
  hasGeminiKey: boolean
  /** False when the OS keychain is unavailable (then keys cannot be stored). */
  secureStorageAvailable: boolean
  resolvedOutputDir: string
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  llmProvider: 'gemini',
  geminiModel: 'gemini-2.5-flash',
  ollamaUrl: 'http://127.0.0.1:11434',
  // 3B runs acceptably on a CPU-only laptop; 8B is better but slow without a GPU.
  ollamaModel: 'llama3.2:3b',
  whisperModel: 'base.en',
  exportQuality: 'standard',
  outputDir: ''
}

export const WHISPER_MODEL_INFO: Record<WhisperModel, { label: string; sizeMb: number; note: string }> = {
  'base.en': { label: 'Base (English)', sizeMb: 148, note: 'Fast, English only. Default.' },
  'small.en': { label: 'Small (English)', sizeMb: 488, note: 'More accurate, ~3x slower.' },
  base: { label: 'Base (Multilingual)', sizeMb: 148, note: 'Urdu, Hindi, Hinglish and 90+ languages.' },
  small: { label: 'Small (Multilingual)', sizeMb: 488, note: 'Best for Urdu/Hinglish. Slower on CPU.' }
}

export const EXPORT_QUALITY_INFO: Record<ExportQuality, { label: string; crf: number }> = {
  draft: { label: 'Draft (fast, smaller file)', crf: 28 },
  standard: { label: 'Standard', crf: 20 },
  high: { label: 'High (slow, larger file)', crf: 16 }
}
