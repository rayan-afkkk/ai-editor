import { stat } from 'node:fs/promises'
import { z } from 'zod'
import { AppError } from '@shared/errors'
import type { VideoInfo } from '@shared/schemas/project'
import { ffprobePath } from './binaries'
import { runBinary } from './run'

// Only the parts of ffprobe's JSON we use. Everything is optional because
// ffprobe omits fields freely depending on version and container.
const SideDataSchema = z.object({ rotation: z.union([z.number(), z.string()]).optional() }).loose()
const StreamSchema = z
  .object({
    codec_type: z.string().optional(),
    codec_name: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    r_frame_rate: z.string().optional(),
    avg_frame_rate: z.string().optional(),
    duration: z.string().optional(),
    tags: z.record(z.string(), z.string()).optional(),
    side_data_list: z.array(SideDataSchema).optional(),
    disposition: z.object({ attached_pic: z.number().optional() }).loose().optional()
  })
  .loose()
const ProbeSchema = z
  .object({
    streams: z.array(StreamSchema).default([]),
    format: z
      .object({
        format_name: z.string().optional(),
        duration: z.string().optional(),
        size: z.string().optional()
      })
      .loose()
      .optional()
  })
  .loose()

export type ProbeJson = z.infer<typeof ProbeSchema>

function parseRate(rate: string | undefined): number | null {
  if (!rate) return null
  const [n, d] = rate.split('/').map(Number)
  if (n === undefined || !Number.isFinite(n) || n <= 0) return null
  const den = d === undefined ? 1 : d
  if (!Number.isFinite(den) || den <= 0) return null
  const fps = n / den
  // Some files report absurd rates like 90000/1; treat those as unknown.
  return fps > 0 && fps <= 240 ? fps : null
}

function normalizeRotation(raw: number): number {
  // ffprobe reports display-matrix rotation as e.g. -90 (meaning 90° clockwise).
  const r = ((Math.round(raw / 90) * 90) % 360 + 360) % 360
  return r
}

/** Pure parser for `ffprobe -show_format -show_streams -print_format json` output. */
export function parseProbeOutput(json: unknown, sizeBytes: number): VideoInfo {
  const parsed = ProbeSchema.safeParse(json)
  if (!parsed.success) {
    throw new AppError('FFPROBE_FAILED', 'Could not read this video’s information.', parsed.error.message)
  }
  const { streams, format } = parsed.data
  const video = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1)
  if (!video || !video.width || !video.height) {
    throw new AppError('NO_VIDEO_STREAM', 'This file has no video track.')
  }
  const audio = streams.find((s) => s.codec_type === 'audio')

  const durationCandidates = [format?.duration, video.duration].map((d) => (d ? Number(d) : NaN))
  const durationSec = durationCandidates.find((d) => Number.isFinite(d) && d > 0)
  if (durationSec === undefined) {
    throw new AppError('FFPROBE_FAILED', 'Could not determine the length of this video.')
  }

  let rotationRaw = 0
  const sd = video.side_data_list?.find((s) => s.rotation !== undefined)
  if (sd?.rotation !== undefined) rotationRaw = Number(sd.rotation)
  else if (video.tags?.['rotate']) rotationRaw = -Number(video.tags['rotate'])
  const rotation = Number.isFinite(rotationRaw) ? normalizeRotation(rotationRaw) : 0
  const swap = rotation === 90 || rotation === 270

  const fps = parseRate(video.avg_frame_rate) ?? parseRate(video.r_frame_rate) ?? 30

  return {
    durationSec,
    width: video.width,
    height: video.height,
    displayWidth: swap ? video.height : video.width,
    displayHeight: swap ? video.width : video.height,
    rotation,
    fps: Math.round(fps * 1000) / 1000,
    videoCodec: video.codec_name ?? 'unknown',
    hasAudio: audio !== undefined,
    audioCodec: audio?.codec_name ?? null,
    sizeBytes: Number(format?.size) || sizeBytes,
    container: format?.format_name ?? 'unknown'
  }
}

export async function probeVideo(path: string, signal?: AbortSignal): Promise<VideoInfo> {
  let size: number
  try {
    size = (await stat(path)).size
  } catch {
    throw new AppError('SOURCE_MISSING', `The video file could not be found: ${path}`)
  }
  const args = ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path]
  let stdout: string
  try {
    stdout = (await runBinary(ffprobePath(), args, signal ? { signal } : {})).stdout
  } catch (err) {
    if (err instanceof AppError && err.code === 'FFMPEG_FAILED') {
      throw new AppError(
        'FFPROBE_FAILED',
        'FFprobe could not read this file. It may be damaged or in an unsupported format.',
        err.detail
      )
    }
    throw err
  }
  let json: unknown
  try {
    json = JSON.parse(stdout)
  } catch {
    throw new AppError('FFPROBE_FAILED', 'FFprobe returned unreadable output.')
  }
  return parseProbeOutput(json, size)
}
