import { net } from 'electron'
import type { Settings } from '@shared/schemas/settings'
import { getGeminiKey } from '../settings'
import { geminiProvider, ollamaProvider, type FetchLike, type LlmProvider } from './providers'

const electronFetch: FetchLike = (url, init) => net.fetch(url, init)

/** The provider chosen in Settings, or null (with the reason) when it isn't set up. */
export async function providerFromSettings(s: Settings): Promise<{ provider: LlmProvider | null; reason: string | null }> {
  if (s.llmProvider === 'ollama') {
    return { provider: ollamaProvider({ url: s.ollamaUrl, model: s.ollamaModel, fetch: electronFetch }), reason: null }
  }
  const key = await getGeminiKey()
  if (!key) {
    return { provider: null, reason: 'No Gemini API key yet: used the built-in rules. Add a free key in Settings, then press "Re-run AI".' }
  }
  return { provider: geminiProvider({ apiKey: key, model: s.geminiModel, fetch: electronFetch }), reason: null }
}

/** Quick round trip used by Settings → "Test connection". */
export async function testProvider(s: Settings): Promise<string> {
  const { provider, reason } = await providerFromSettings(s)
  if (!provider) throw new Error(reason ?? 'No provider')
  const r = await provider.generateJson({
    system: 'Reply with JSON only.',
    user: 'Return {"ok": true}.',
    schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    signal: AbortSignal.timeout(30_000)
  })
  if (!r || typeof r !== 'object') throw new Error('Unexpected answer')
  return s.llmProvider === 'ollama' ? `Ollama is working (${s.ollamaModel}).` : `Gemini is working (${s.geminiModel}).`
}
