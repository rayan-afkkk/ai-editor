import { rename, rm } from 'node:fs/promises'
import type { VideoInfo } from '@shared/schemas/project'
import { ffmpegPath } from './binaries'
import { runBinary } from './run'

export const PROXY_SHORT_SIDE = 540

/**
 * ffmpeg args for a lightweight preview proxy: shorter side 540 px, <= 30 fps,
 * a keyframe every second (fast seeking in the preview), faststart for instant
 * playback. ffmpeg applies rotation metadata automatically, so the proxy is
 * stored upright.
 */
export function proxyArgs(input: string, output: string, info: VideoInfo): string[] {
  const landscape = info.displayWidth >= info.displayHeight
  const scale = landscape ? `scale=-2:${PROXY_SHORT_SIDE}` : `scale=${PROXY_SHORT_SIDE}:-2`
  const filters = [scale]
  const fps = Math.min(30, Math.round(info.fps))
  if (info.fps > 30.5) filters.push('fps=30')
  const args = [
    '-hide_banner', '-nostdin', '-y',
    '-i', input,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', filters.join(','),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p',
    '-g', String(fps), '-keyint_min', String(fps), '-sc_threshold', '0',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    '-movflags', '+faststart',
    '-map_metadata', '-1',
    '-progress', 'pipe:1', '-nostats',
    // Always write MP4 regardless of the temp file's extension.
    '-f', 'mp4',
    output
  ]
  return args
}

/** Parses ffmpeg `-progress` lines; returns seconds encoded so far, if the line carries it. */
export function parseProgressLine(line: string): number | null {
  // out_time_us is correct; out_time_ms is (despite its name) also microseconds in ffmpeg.
  const m = /^out_time_(?:us|ms)=(\d+)$/.exec(line)
  if (!m || m[1] === undefined) return null
  return Number(m[1]) / 1_000_000
}

export async function makeProxy(
  input: string,
  output: string,
  info: VideoInfo,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal
): Promise<void> {
  const tmp = `${output}.part`
  try {
    await runBinary(ffmpegPath(), proxyArgs(input, tmp, info), {
      ...(signal ? { signal } : {}),
      onStdoutLine: (line) => {
        const t = parseProgressLine(line)
        if (t !== null) onProgress(Math.min(1, t / info.durationSec))
      }
    })
    await rename(tmp, output)
    onProgress(1)
  } finally {
    await rm(tmp, { force: true })
  }
}

export async function makeThumbnail(
  input: string,
  output: string,
  info: VideoInfo,
  signal?: AbortSignal
): Promise<void> {
  const at = Math.min(info.durationSec * 0.15, Math.max(0, info.durationSec - 0.1))
  const args = [
    '-hide_banner', '-nostdin', '-y',
    '-ss', at.toFixed(3),
    '-i', input,
    '-frames:v', '1',
    '-vf', 'scale=w=480:h=480:force_original_aspect_ratio=decrease',
    '-q:v', '4',
    '-f', 'image2',
    output
  ]
  await runBinary(ffmpegPath(), args, signal ? { signal } : {})
}
