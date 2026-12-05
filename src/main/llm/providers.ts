import { AppError } from '@shared/errors'

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<Response>

export interface JsonRequest {
  system: string
  user: string
  schema: Record<string, unknown>
  temperature?: number
  signal?: AbortSignal
}

/** A model that answers with JSON matching a schema. */
export interface LlmProvider {
  readonly name: 'gemini' | 'ollama'
  readonly label: string
  generateJson(req: JsonRequest): Promise<unknown>
}

function parseJsonText(text: string, label: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    return JSON.parse(cleaned)
  } catch {
    throw new AppError('LLM_BAD_JSON', `${label} did not return valid JSON.`, cleaned.slice(0, 300))
  }
}

async function send(fetchFn: FetchLike, url: string, init: Parameters<FetchLike>[1], onNetworkError: () => AppError): Promise<Response> {
  try {
    return await fetchFn(url, init)
  } catch (err) {
    if (init.signal?.aborted) throw new AppError('CANCELLED', 'Cancelled')
    const e = onNetworkError()
    throw new AppError(e.code, e.message, err instanceof Error ? err.message : String(err))
  }
}

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new AppError('CANCELLED', 'Cancelled'))
    })
  })

// ---------------- Gemini ----------------

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta'

export function geminiErrorFor(status: number, body: string): AppError {
  const detail = body.slice(0, 400)
  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(body)) {
    return new AppError('INVALID_API_KEY', 'Gemini rejected the API key. Check it in Settings (get a free key at aistudio.google.com).', detail)
  }
  if (status === 401 || status === 403) {
    return new AppError('INVALID_API_KEY', 'Gemini refused the API key (no permission). Check it in Settings.', detail)
  }
  if (status === 429) {
    return new AppError('RATE_LIMITED', 'Gemini free-tier limit reached. Wait a minute and press "Re-run AI", or switch model in Settings.', detail)
  }
  if (status === 404) {
    return new AppError('LLM_FAILED', 'That Gemini model does not exist. Pick another model in Settings.', detail)
  }
  if (status >= 500) return new AppError('LLM_FAILED', 'Gemini is having problems right now. Try again in a minute.', detail)
  return new AppError('LLM_FAILED', `Gemini request failed (HTTP ${status}).`, detail)
}

export function geminiProvider(opts: { apiKey: string; model: string; fetch: FetchLike }): LlmProvider {
  return {
    name: 'gemini',
    label: 'Gemini',
    async generateJson(req) {
      const url = `${GEMINI_BASE}/models/${encodeURIComponent(opts.model)}:generateContent`
      const makeBody = (structured: boolean): string =>
        JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [
            {
              role: 'user',
              parts: [{ text: structured ? req.user : `${req.user}\n\nAnswer with JSON matching this JSON schema:\n${JSON.stringify(req.schema)}` }]
            }
          ],
          generationConfig: {
            temperature: req.temperature ?? 0.4,
            responseMimeType: 'application/json',
            ...(structured ? { responseJsonSchema: req.schema } : {})
          }
        })
      let structured = true
      let body = makeBody(structured)
      for (let attempt = 0; ; attempt++) {
        const res = await send(
          opts.fetch,
          url,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
            body,
            ...(req.signal ? { signal: req.signal } : {})
          },
          () => new AppError('NETWORK', 'Could not reach Gemini. Check your internet connection.')
        )
        const text = await res.text()
        if (!res.ok) {
          // Some models reject structured output; ask again with the schema in the prompt.
          if (res.status === 400 && structured && /responseJsonSchema|response_json_schema|Unknown name|JSON schema/i.test(text)) {
            structured = false
            body = makeBody(false)
            continue
          }
          // 503 "model overloaded" is common on the free tier and usually clears quickly.
          if ((res.status === 503 || res.status === 500) && attempt < 2) {
            await sleep(2000 * (attempt + 1), req.signal)
            continue
          }
          throw geminiErrorFor(res.status, text)
        }
        const data = parseJsonText(text, 'Gemini') as {
          candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]
          promptFeedback?: { blockReason?: string }
        }
        const cand = data.candidates?.[0]
        const out = cand?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
        if (!out) {
          const why = data.promptFeedback?.blockReason ?? cand?.finishReason ?? 'empty answer'
          throw new AppError('LLM_FAILED', `Gemini returned no plan (${why}).`)
        }
        if (cand?.finishReason === 'MAX_TOKENS') throw new AppError('LLM_BAD_JSON', 'Gemini’s answer was cut off (video too long for one request).')
        return parseJsonText(out, 'Gemini')
      }
    }
  }
}

// ---------------- Ollama ----------------

export function ollamaProvider(opts: { url: string; model: string; fetch: FetchLike }): LlmProvider {
  const base = opts.url.replace(/\/+$/, '')
  return {
    name: 'ollama',
    label: 'Ollama',
    async generateJson(req) {
      const res = await send(
        opts.fetch,
        `${base}/api/chat`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: opts.model,
            stream: false,
            format: req.schema,
            options: { temperature: req.temperature ?? 0.3, num_ctx: 16384 },
            messages: [
              { role: 'system', content: req.system },
              { role: 'user', content: req.user }
            ]
          }),
          ...(req.signal ? { signal: req.signal } : {})
        },
        () => new AppError('OLLAMA_UNREACHABLE', `Could not reach Ollama at ${base}. Is Ollama running?`)
      )
      const text = await res.text()
      if (!res.ok) {
        if (res.status === 404 && /not found/i.test(text)) {
          throw new AppError('OLLAMA_MODEL_MISSING', `Ollama does not have the model "${opts.model}". Run: ollama pull ${opts.model}`, text.slice(0, 300))
        }
        throw new AppError('LLM_FAILED', `Ollama request failed (HTTP ${res.status}).`, text.slice(0, 300))
      }
      const data = parseJsonText(text, 'Ollama') as { message?: { content?: string } }
      const out = data.message?.content ?? ''
      if (!out) throw new AppError('LLM_FAILED', 'Ollama returned an empty answer.')
      return parseJsonText(out, 'Ollama')
    }
  }
}
