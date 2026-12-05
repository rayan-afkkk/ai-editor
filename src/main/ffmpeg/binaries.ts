import { app } from 'electron'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import ffmpegStatic from 'ffmpeg-static'
import { path as ffprobeStatic } from 'ffprobe-static'
import { AppError } from '@shared/errors'

/**
 * In a packaged app the binaries live in app.asar.unpacked (see asarUnpack in
 * electron-builder.yml), because executables cannot run from inside an asar.
 */
function unpacked(p: string): string {
  // `app` is undefined outside Electron (e.g. in Vitest).
  return app?.isPackaged ? p.replace(`app.asar`, `app.asar.unpacked`) : p
}

function works(bin: string): string | null {
  const r = spawnSync(bin, ['-version'], { encoding: 'utf8', windowsHide: true, timeout: 10_000 })
  if (r.status !== 0 || typeof r.stdout !== 'string') return null
  return r.stdout.split('\n')[0]?.trim() ?? null
}

interface Resolved {
  path: string
  version: string
}

let cache: { ffmpeg: Resolved | null; ffprobe: Resolved | null } | null = null

function resolveOne(bundled: string | null, name: 'ffmpeg' | 'ffprobe'): Resolved | null {
  const candidates: string[] = []
  const envOverride = process.env[name === 'ffmpeg' ? 'REELCUT_FFMPEG' : 'REELCUT_FFPROBE']
  if (envOverride) candidates.push(envOverride)
  if (bundled) candidates.push(unpacked(bundled))
  candidates.push(name) // fall back to one on PATH
  for (const c of candidates) {
    if (c !== name && !existsSync(c)) continue
    const version = works(c)
    if (version) return { path: c, version }
  }
  return null
}

export function resolveBinaries(): { ffmpeg: Resolved | null; ffprobe: Resolved | null } {
  if (!cache) {
    cache = {
      ffmpeg: resolveOne(ffmpegStatic, 'ffmpeg'),
      ffprobe: resolveOne(ffprobeStatic, 'ffprobe')
    }
  }
  return cache
}

export function ffmpegPath(): string {
  const r = resolveBinaries().ffmpeg
  if (!r) {
    throw new AppError(
      'FFMPEG_MISSING',
      'FFmpeg could not be found or does not run. Reinstall reelcut, or run "npm install" again if you are developing.'
    )
  }
  return r.path
}

export function ffprobePath(): string {
  const r = resolveBinaries().ffprobe
  if (!r) {
    throw new AppError(
      'FFMPEG_MISSING',
      'FFprobe could not be found or does not run. Reinstall reelcut, or run "npm install" again if you are developing.'
    )
  }
  return r.path
}
