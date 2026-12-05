import { app } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { AppError } from '@shared/errors'

const EXE = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'

/**
 * Where whisper-cli lives:
 *  1. REELCUT_WHISPER env var (dev override)
 *  2. packaged app: <resources>/whisper/ (electron-builder extraResources)
 *  3. dev checkout: vendor/whisper/<platform>-<arch>/ (made by `npm run fetch:whisper`)
 *  4. `whisper-cli` on PATH (e.g. `brew install whisper-cpp` on macOS)
 */
export function whisperCandidates(): string[] {
  const list: string[] = []
  const env = process.env['REELCUT_WHISPER']
  if (env) list.push(env)
  if (app?.isPackaged) list.push(join(process.resourcesPath, 'whisper', EXE))
  const root = app?.getAppPath?.() ?? process.cwd()
  list.push(join(root, 'vendor', 'whisper', `${process.platform}-${process.arch}`, EXE))
  list.push(join(process.cwd(), 'vendor', 'whisper', `${process.platform}-${process.arch}`, EXE))
  return list
}

export function whisperPath(): string {
  for (const c of whisperCandidates()) if (existsSync(c)) return c
  // Last resort: rely on PATH; runBinary reports WHISPER_MISSING if it isn't there.
  if (process.platform !== 'win32') return 'whisper-cli'
  throw new AppError(
    'WHISPER_MISSING',
    'The transcription engine (whisper-cli) is missing. Reinstall reelcut, or run "npm run fetch:whisper" if you are developing.'
  )
}
