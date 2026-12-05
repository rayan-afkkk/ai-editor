import { rename, rm } from 'node:fs/promises'
import { ffmpegPath } from './binaries'
import { parseProgressLine } from './proxy'
import { runBinary } from './run'

/** 16 kHz mono 16-bit WAV: what whisper.cpp expects. */
export async function extractAudio(
  input: string,
  output: string,
  durationSec: number,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal
): Promise<void> {
  const tmp = `${output}.part`
  const args = [
    '-hide_banner', '-nostdin', '-y',
    '-i', input,
    '-vn', '-map', '0:a:0',
    '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
    '-progress', 'pipe:1', '-nostats',
    '-f', 'wav', tmp
  ]
  try {
    await runBinary(ffmpegPath(), args, {
      ...(signal ? { signal } : {}),
      onStdoutLine: (line) => {
        const t = parseProgressLine(line)
        if (t !== null) onProgress(Math.min(1, t / durationSec))
      }
    })
    await rename(tmp, output)
  } finally {
    await rm(tmp, { force: true })
  }
}
