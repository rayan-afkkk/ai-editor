import { AppError } from '@shared/errors'
import type { EditPlan, CaptionStyle } from '@shared/schemas/editplan'
import type { AiOptions, CaptionScript } from '@shared/schemas/project'
import type { Transcript } from '@shared/schemas/transcript'
import {
  applyCaptionText,
  jsonSchemaFor,
  llmPlanToEditPlan,
  LlmPlanSchema,
  needsRomanCaptions,
  PLAN_SYSTEM_PROMPT,
  planUserPrompt,
  TRANSLITERATE_SYSTEM_PROMPT,
  TransliterationSchema
} from '@shared/plan/llm'
import { buildRulePlan } from '@shared/plan/rules'
import type { LlmProvider } from './providers'

export interface PlanOptions extends AiOptions {
  style: CaptionStyle
  captionScript: CaptionScript
  /** Warning shown when `provider` is null. */
  noProviderReason?: string
}

export interface PlanResult {
  plan: EditPlan
  source: 'gemini' | 'ollama' | 'rules'
  warnings: string[]
}

/** Errors that mean "fix your setup" rather than "the model had a bad day". */
const SETUP_ERRORS = new Set(['INVALID_API_KEY', 'NO_API_KEY', 'OLLAMA_UNREACHABLE', 'OLLAMA_MODEL_MISSING', 'NETWORK', 'RATE_LIMITED'])

/**
 * generateEditPlan(transcript, options) -> EditPlan.
 * Asks the LLM, validates, retries once with the validation errors, and falls
 * back to the rule-based plan (with a warning) if the LLM can't be used.
 */
export async function generateEditPlan(
  transcript: Transcript,
  duration: number,
  options: PlanOptions,
  provider: LlmProvider | null,
  signal?: AbortSignal,
  onStatus?: (text: string) => void
): Promise<PlanResult> {
  const fallback = (why: string): PlanResult => {
    const plan = buildRulePlan(transcript, duration, { style: options.style, cutSilences: options.cutSilences })
    return { plan, source: 'rules', warnings: [why] }
  }
  if (transcript.words.length === 0) return fallback('No speech was found, so captions are empty.')
  if (!provider) return fallback(options.noProviderReason ?? 'No AI provider set up: used the built-in rules. Add a free Gemini key in Settings for smarter edits.')

  const schema = jsonSchemaFor(LlmPlanSchema)
  const user = planUserPrompt(transcript, duration, options)
  let result: PlanResult | null = null
  try {
    onStatus?.(`Asking ${provider.label} for an edit plan`)
    let raw = await provider.generateJson({ system: PLAN_SYSTEM_PROMPT, user, schema, ...(signal ? { signal } : {}) })
    let converted = llmPlanToEditPlan(raw, transcript, duration, options)
    if (!converted.ok) {
      onStatus?.(`Fixing ${provider.label}'s plan`)
      const retryUser = `${user}\n\nYour previous answer was invalid:\n${converted.errors.slice(0, 15).map((e) => `- ${e}`).join('\n')}\nReturn a corrected plan.`
      raw = await provider.generateJson({ system: PLAN_SYSTEM_PROMPT, user: retryUser, schema, temperature: 0.2, ...(signal ? { signal } : {}) })
      converted = llmPlanToEditPlan(raw, transcript, duration, options)
    }
    if (!converted.ok) {
      return fallback(`${provider.label}'s plan was invalid twice, so the built-in rules were used. (${converted.errors[0] ?? ''})`)
    }
    result = { plan: converted.plan, source: provider.name, warnings: [] }
  } catch (err) {
    if (err instanceof AppError && err.code === 'CANCELLED') throw err
    if (signal?.aborted) throw new AppError('CANCELLED', 'Cancelled')
    const msg = err instanceof AppError ? err.message : `${provider.label} failed.`
    const prefix = err instanceof AppError && SETUP_ERRORS.has(err.code) ? '' : `${provider.label} failed: `
    return fallback(`${prefix}${msg} Used the built-in rules instead.`)
  }

  if (needsRomanCaptions(options.captionScript, transcript.language)) {
    try {
      onStatus?.('Writing captions in Roman Urdu')
      const texts = await transliterate(result.plan.captions.words.map((w) => w.text), provider, signal)
      result.plan = applyCaptionText(result.plan, texts)
    } catch (err) {
      if (err instanceof AppError && err.code === 'CANCELLED') throw err
      result.warnings.push('Could not convert the captions to Roman Urdu; they use the original script.')
    }
  }
  return result
}

const BATCH = 200

/** Transliterates words in batches; returns index -> new text. Batches that come back the wrong length are retried once, then skipped. */
export async function transliterate(words: readonly string[], provider: LlmProvider, signal?: AbortSignal): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  const schema = jsonSchemaFor(TransliterationSchema)
  let failed = 0
  for (let i = 0; i < words.length; i += BATCH) {
    const batch = words.slice(i, i + BATCH)
    let ok = false
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      const raw = await provider.generateJson({
        system: TRANSLITERATE_SYSTEM_PROMPT,
        user: `${batch.length} words:\n${JSON.stringify(batch)}`,
        schema,
        temperature: 0.1,
        ...(signal ? { signal } : {})
      })
      const parsed = TransliterationSchema.safeParse(raw)
      if (parsed.success && parsed.data.words.length === batch.length) {
        parsed.data.words.forEach((w, k) => out.set(i + k, w))
        ok = true
      }
    }
    if (!ok) failed++
  }
  if (failed > 0 && out.size === 0) throw new AppError('LLM_FAILED', 'Transliteration failed')
  return out
}
