import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { DEFAULT_AI_OPTIONS } from '@shared/schemas/project'
import type { Transcript } from '@shared/schemas/transcript'
import { generateEditPlan, transliterate } from '../llm/planner'
import { geminiProvider, ollamaProvider, type FetchLike, type LlmProvider } from '../llm/providers'

const words = 'Hello everyone today I will show you how to grow on Instagram fast. First, post every day.'
  .split(' ')
  .map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.3 }))
const transcript: Transcript = { version: 1, createdAt: '2026-01-01T00:00:00Z', requestedLanguage: 'en', language: 'en', model: 'base.en', durationSec: 8, words, silences: [] }
const options = { ...DEFAULT_AI_OPTIONS, style: 'bold' as const, captionScript: 'auto' as const }
const plan = { keep: [{ from: 0, to: words.length - 1 }], highlights: [9], zooms: [], graphics: [], hook: 'Grow fast on Instagram', cta: 'Follow for more' }

function fake(answers: unknown[]): LlmProvider & { calls: string[] } {
  const calls: string[] = []
  return {
    name: 'gemini',
    label: 'Gemini',
    calls,
    async generateJson(req) {
      calls.push(req.user)
      const a = answers.shift()
      if (a instanceof Error) throw a
      return a
    }
  }
}

describe('generateEditPlan', () => {
  it('uses the model plan', async () => {
    const r = await generateEditPlan(transcript, 8, options, fake([plan]))
    expect(r.source).toBe('gemini')
    expect(r.plan.hook?.text).toBe('Grow fast on Instagram')
  })

  it('retries once with the errors, then succeeds', async () => {
    const p = fake([{ keep: [] }, plan])
    const r = await generateEditPlan(transcript, 8, options, p)
    expect(r.source).toBe('gemini')
    expect(p.calls[1]).toContain('Your previous answer was invalid')
  })

  it('falls back to rules after two bad answers', async () => {
    const r = await generateEditPlan(transcript, 8, options, fake([{}, {}]))
    expect(r.source).toBe('rules')
    expect(r.warnings[0]).toContain('invalid twice')
    expect(r.plan.captions.words.length).toBeGreaterThan(0)
  })

  it('falls back with the setup message when the key is wrong', async () => {
    const r = await generateEditPlan(transcript, 8, options, fake([new AppError('INVALID_API_KEY', 'Gemini rejected the API key.')]))
    expect(r.source).toBe('rules')
    expect(r.warnings[0]).toBe('Gemini rejected the API key. Used the built-in rules instead.')
  })

  it('uses rules without a provider', async () => {
    const r = await generateEditPlan(transcript, 8, options, null)
    expect(r.source).toBe('rules')
  })

  it('re-throws cancellation', async () => {
    await expect(generateEditPlan(transcript, 8, options, fake([new AppError('CANCELLED', 'Cancelled')]))).rejects.toThrow('Cancelled')
  })

  it('writes Roman Urdu captions for Urdu videos', async () => {
    const ur: Transcript = { ...transcript, language: 'ur', words: [{ text: 'کیا', start: 0, end: 0.3 }, { text: 'حال', start: 0.4, end: 0.7 }, { text: 'ہے', start: 0.8, end: 1 }] }
    const p = fake([{ ...plan, keep: [{ from: 0, to: 2 }], highlights: [1] }, { words: ['kya', 'haal', 'hai'] }])
    const r = await generateEditPlan(ur, 2, options, p)
    expect(r.plan.captions.words.map((w) => w.text)).toEqual(['kya', 'haal', 'hai'])
    expect(r.plan.captions.words[1]!.highlight).toBe(true)
  })
})

describe('transliterate', () => {
  it('batches and skips batches that come back the wrong length', async () => {
    const input = Array.from({ length: 250 }, (_, i) => `w${i}`)
    const p = fake([{ words: input.slice(0, 200).map((w) => w.toUpperCase()) }, { words: ['x'] }, { words: ['y'] }])
    const out = await transliterate(input, p)
    expect(out.size).toBe(200)
    expect(out.get(199)).toBe('W199')
  })
})

function fetchReturning(status: number, body: unknown, seen?: { url?: string; init?: Parameters<FetchLike>[1] }): FetchLike {
  return async (url, init) => {
    if (seen) {
      seen.url = url
      seen.init = init
    }
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  }
}

describe('geminiProvider', () => {
  const req = { system: 's', user: 'u', schema: { type: 'object' } }
  it('sends a structured-output request and parses the answer', async () => {
    const seen: { url?: string; init?: Parameters<FetchLike>[1] } = {}
    const g = geminiProvider({ apiKey: 'k', model: 'gemini-flash-latest', fetch: fetchReturning(200, { candidates: [{ content: { parts: [{ text: '{"a":1}' }] }, finishReason: 'STOP' }] }, seen) })
    expect(await g.generateJson(req)).toEqual({ a: 1 })
    expect(seen.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent')
    expect(seen.init?.headers['x-goog-api-key']).toBe('k')
    const body = JSON.parse(seen.init!.body) as { generationConfig: { responseMimeType: string; responseJsonSchema: unknown } }
    expect(body.generationConfig.responseMimeType).toBe('application/json')
    expect(body.generationConfig.responseJsonSchema).toEqual({ type: 'object' })
  })

  it('maps HTTP errors to clear messages', async () => {
    const err = (status: number, body: string): Promise<unknown> =>
      geminiProvider({ apiKey: 'k', model: 'm', fetch: fetchReturning(status, body) }).generateJson(req)
    await expect(err(400, '{"error":{"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}')).rejects.toMatchObject({ code: 'INVALID_API_KEY' })
    await expect(err(429, 'quota')).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    await expect(err(404, 'not found')).rejects.toMatchObject({ code: 'LLM_FAILED' })
  })

  it('retries without structured output when the model rejects the schema', async () => {
    const bodies: string[] = []
    let n = 0
    const g = geminiProvider({
      apiKey: 'k',
      model: 'm',
      fetch: async (_url, init) => {
        bodies.push(init.body)
        return n++ === 0
          ? new Response('{"error":{"message":"Invalid JSON payload received. Unknown name \\"responseJsonSchema\\""}}', { status: 400 })
          : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"a":2}' }] } }] }), { status: 200 })
      }
    })
    expect(await g.generateJson(req)).toEqual({ a: 2 })
    expect(bodies[1]).not.toContain('responseJsonSchema')
    expect(bodies[1]).toContain('JSON schema')
  })

  it('reports network failures', async () => {
    const g = geminiProvider({ apiKey: 'k', model: 'm', fetch: async () => { throw new TypeError('fetch failed') } })
    await expect(g.generateJson(req)).rejects.toMatchObject({ code: 'NETWORK' })
  })
})

describe('ollamaProvider', () => {
  const req = { system: 's', user: 'u', schema: { type: 'object' } }
  it('calls /api/chat with a format schema', async () => {
    const seen: { url?: string; init?: Parameters<FetchLike>[1] } = {}
    const o = ollamaProvider({ url: 'http://127.0.0.1:11434/', model: 'llama3.2:3b', fetch: fetchReturning(200, { message: { content: '{"ok":true}' } }, seen) })
    expect(await o.generateJson(req)).toEqual({ ok: true })
    expect(seen.url).toBe('http://127.0.0.1:11434/api/chat')
    expect((JSON.parse(seen.init!.body) as { format: unknown }).format).toEqual({ type: 'object' })
  })

  it('explains a missing model and an unreachable server', async () => {
    const missing = ollamaProvider({ url: 'http://x', model: 'm', fetch: fetchReturning(404, '{"error":"model \\"m\\" not found, try pulling it first"}') })
    await expect(missing.generateJson(req)).rejects.toMatchObject({ code: 'OLLAMA_MODEL_MISSING' })
    const down = ollamaProvider({ url: 'http://x', model: 'm', fetch: async () => { throw new TypeError('ECONNREFUSED') } })
    await expect(down.generateJson(req)).rejects.toMatchObject({ code: 'OLLAMA_UNREACHABLE' })
  })
})
