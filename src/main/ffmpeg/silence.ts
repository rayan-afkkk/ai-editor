import type { Silence } from '@shared/schemas/transcript'
import { ffmpegPath } from './binaries'
import { runBinary } from './run'

export const SILENCE_DB = -35
export const SILENCE_MIN_SEC = 0.4

/** Parses ffmpeg silencedetect log lines into ranges. An open silence at the end runs to `duration`. */
export function parseSilenceLog(lines: string[], duration: number): Silence[] {
  const out: Silence[] = []
  let open: number | null = null
  for (const line of lines) {
    const s = /silence_start:\s*(-?[\d.]+)/.exec(line)
    if (s?.[1] !== undefined) {
      open = Math.max(0, Number(s[1]))
      continue
    }
    const e = /silence_end:\s*([\d.]+)/.exec(line)
    if (e?.[1] !== undefined && open !== null) {
      const end = Math.min(duration, Number(e[1]))
      if (end > open) out.push({ start: open, end })
      open = null
    }
  }
  if (open !== null && duration > open) out.push({ start: open, end: duration })
  return out
}

export async function detectSilence(wav: string, duration: number, signal?: AbortSignal): Promise<Silence[]> {
  const lines: string[] = []
  await runBinary(
    ffmpegPath(),
    ['-hide_banner', '-nostdin', '-i', wav, '-af', `silencedetect=noise=${SILENCE_DB}dB:d=${SILENCE_MIN_SEC}`, '-f', 'null', '-'],
    {
      ...(signal ? { signal } : {}),
      onStderrLine: (l) => {
        if (l.includes('silence_')) lines.push(l)
      }
    }
  )
  return parseSilenceLog(lines, duration)
}
