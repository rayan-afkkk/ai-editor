import { createWriteStream } from 'node:fs'
import { rename, rm, stat } from 'node:fs/promises'
import { AppError } from '@shared/errors'

export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

/**
 * Streams a URL to `dest` (via a .part file, renamed when complete) and
 * reports progress. Verifies the size against Content-Length.
 */
export async function downloadFile(
  url: string,
  dest: string,
  opts: { fetch: FetchLike; onProgress?: (received: number, total: number | null) => void; signal?: AbortSignal }
): Promise<void> {
  const part = `${dest}.part`
  let res: Response
  try {
    res = await opts.fetch(url, opts.signal ? { signal: opts.signal } : {})
  } catch (err) {
    if (opts.signal?.aborted) throw new AppError('CANCELLED', 'Cancelled')
    throw new AppError(
      'MODEL_DOWNLOAD_FAILED',
      'Could not download the speech model. Check your internet connection and try again.',
      err instanceof Error ? err.message : String(err)
    )
  }
  if (!res.ok || !res.body) {
    throw new AppError('MODEL_DOWNLOAD_FAILED', `The speech model download failed (HTTP ${res.status}). Try again later.`, url)
  }
  const total = Number(res.headers.get('content-length')) || null
  const out = createWriteStream(part)
  let received = 0
  let lastReport = 0
  try {
    const reader = res.body.getReader()
    for (;;) {
      if (opts.signal?.aborted) throw new AppError('CANCELLED', 'Cancelled')
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()))
      const now = Date.now()
      if (now - lastReport > 100) {
        lastReport = now
        opts.onProgress?.(received, total)
      }
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))
    const size = (await stat(part)).size
    if (total !== null && size !== total) {
      throw new AppError('MODEL_DOWNLOAD_FAILED', 'The speech model download was incomplete. Try again.', `${size} of ${total} bytes`)
    }
    await rename(part, dest)
    opts.onProgress?.(received, total)
  } catch (err) {
    out.destroy()
    await rm(part, { force: true })
    if (opts.signal?.aborted) throw new AppError('CANCELLED', 'Cancelled')
    if (err instanceof AppError) throw err
    throw new AppError(
      'MODEL_DOWNLOAD_FAILED',
      'The speech model download was interrupted. Check your connection and try again.',
      err instanceof Error ? err.message : String(err)
    )
  }
}
