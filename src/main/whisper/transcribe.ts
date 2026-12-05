import { cpus } from 'node:os'
import { readFile, rm } from 'node:fs/promises'
import { AppError } from '@shared/errors'
import type { TranscriptWord } from '@shared/schemas/transcript'
import { runBinary } from '../ffmpeg/run'
import { whisperPath } from './binary'
import { parseWhisperFile, parseWhisperJson, parseWhisperProgress } from './parse'

export function whisperThreads(): number {
  // Physical cores are what matter; logical/2 is a good guess on Intel laptops.
  return Math.max(2, Math.min(8, Math.round(cpus().length / 2)))
}

export function whisperArgs(opts: { model: string; wav: string; outBase: string; language: string; threads: number }): string[] {
  return [
    '-m', opts.model,
    '-f', opts.wav,
    '-l', opts.language,
    '-t', String(opts.threads),
    '-ml', '1', '-sow', // one segment per word -> word timestamps
    '-oj', '-of', opts.outBase,
    '-pp'
  ]
}

export async function transcribeWav(opts: {
  model: string
  wav: string
  outBase: string
  language: string
  onProgress: (fraction: number) => void
  signal: AbortSignal
}): Promise<{ language: string | null; words: TranscriptWord[] }> {
  const args = whisperArgs({ ...opts, threads: whisperThreads() })
  try {
    await runBinary(whisperPath(), args, {
      signal: opts.signal,
      failCode: 'WHISPER_FAILED',
      label: 'Whisper',
      onStderrLine: (line) => {
        const p = parseWhisperProgress(line)
        if (p !== null) opts.onProgress(p)
      }
    })
  } catch (err) {
    if (err instanceof AppError && err.code === 'WHISPER_FAILED') {
      throw new AppError('WHISPER_FAILED', 'Transcription failed. The speech model may be damaged; try again to re-download it.', err.detail)
    }
    throw err
  }
  const jsonPath = `${opts.outBase}.json`
  try {
    return parseWhisperJson(parseWhisperFile(await readFile(jsonPath, 'utf8')))
  } catch (err) {
    throw new AppError('WHISPER_FAILED', 'Could not read the transcription result.', err instanceof Error ? err.message : String(err))
  } finally {
    await rm(jsonPath, { force: true })
  }
}
