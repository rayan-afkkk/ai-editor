import { app, net } from 'electron'
import { join } from 'node:path'
import { WHISPER_MODEL_BASE_URL, WHISPER_MODEL_INFO, type WhisperModel } from '@shared/schemas/settings'
import { exists } from '../fsutil'
import { ensureDir } from '../paths'
import { downloadFile } from './download'

export function modelsDir(): string {
  return join(app.getPath('userData'), 'models')
}

export function modelPath(model: WhisperModel): string {
  return join(modelsDir(), WHISPER_MODEL_INFO[model].file)
}

/** Downloads the model once (first use). Uses Chromium's network stack, so system proxies work. */
export async function ensureModel(
  model: WhisperModel,
  onProgress: (fraction: number | null, detail: string) => void,
  signal: AbortSignal
): Promise<{ path: string; downloaded: boolean }> {
  const path = modelPath(model)
  if (await exists(path)) return { path, downloaded: false }
  await ensureDir(modelsDir())
  const info = WHISPER_MODEL_INFO[model]
  const mb = (n: number): string => `${Math.round(n / 1024 / 1024)} MB`
  await downloadFile(WHISPER_MODEL_BASE_URL + info.file, path, {
    fetch: (url, init) => net.fetch(url, init),
    signal,
    onProgress: (got, total) =>
      onProgress(total ? got / total : null, `Downloading ${info.label} model · ${mb(got)}${total ? ` of ${mb(total)}` : ''}`)
  })
  return { path, downloaded: true }
}
