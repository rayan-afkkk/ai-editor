import { z } from 'zod'

export const LlmProviderSchema = z.enum(['gemini', 'ollama'])
export type LlmProvider = z.infer<typeof LlmProviderSchema>

/** whisper.cpp ggml models (quantized). `.en` models are English-only and faster. */
export const EnglishModelSchema = z.enum(['base.en', 'small.en'])
export const MultiModelSchema = z.enum(['base', 'small', 'medium'])
export const WhisperModelSchema = z.union([EnglishModelSchema, MultiModelSchema])
export type EnglishModel = z.infer<typeof EnglishModelSchema>
export type MultiModel = z.infer<typeof MultiModelSchema>
export type WhisperModel = z.infer<typeof WhisperModelSchema>

export const ExportQualitySchema = z.enum(['draft', 'standard', 'high'])
export type ExportQuality = z.infer<typeof ExportQualitySchema>

export const SettingsSchema = z.object({
  version: z.literal(1),
  llmProvider: LlmProviderSchema,
  geminiModel: z.string().min(1),
  ollamaUrl: z.string().url(),
  ollamaModel: z.string().min(1),
  /** Model for English videos. */
  whisperModelEnglish: EnglishModelSchema,
  /** Model for Urdu/Hinglish/Hindi/auto videos. */
  whisperModelMulti: MultiModelSchema,
  /** Language preselected when importing. */
  defaultLanguage: z.enum(['en', 'ur', 'hi', 'auto']),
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
  // Alias that always points at Google's newest Flash model.
  geminiModel: 'gemini-flash-latest',
  ollamaUrl: 'http://127.0.0.1:11434',
  // 3B runs acceptably on a CPU-only laptop; 8B is better but slow without a GPU.
  ollamaModel: 'llama3.2:3b',
  whisperModelEnglish: 'base.en',
  whisperModelMulti: 'small',
  defaultLanguage: 'en',
  exportQuality: 'standard',
  outputDir: ''
}

export const WHISPER_MODEL_INFO: Record<WhisperModel, { label: string; file: string; sizeMb: number; note: string }> = {
  'base.en': { label: 'Base (English)', file: 'ggml-base.en-q5_1.bin', sizeMb: 57, note: 'Fast and accurate for clear English. Default.' },
  'small.en': { label: 'Small (English)', file: 'ggml-small.en-q5_1.bin', sizeMb: 181, note: 'More accurate, about 3× slower.' },
  base: { label: 'Base (Multilingual)', file: 'ggml-base-q5_1.bin', sizeMb: 57, note: 'Fast but weak on Urdu.' },
  small: { label: 'Small (Multilingual)', file: 'ggml-small-q5_1.bin', sizeMb: 181, note: 'Good for Urdu/Hinglish. Default.' },
  medium: { label: 'Medium (Multilingual)', file: 'ggml-medium-q5_0.bin', sizeMb: 514, note: 'Best for Urdu, but slow on a laptop CPU (about the video length or more).' }
}

export const WHISPER_MODEL_BASE_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/'

export const EXPORT_QUALITY_INFO: Record<ExportQuality, { label: string; crf: number }> = {
  draft: { label: 'Draft (fast, smaller file)', crf: 28 },
  standard: { label: 'Standard', crf: 20 },
  high: { label: 'High (slow, larger file)', crf: 16 }
}
