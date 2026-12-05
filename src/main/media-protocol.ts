import { protocol } from 'electron'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'
import { PROJECT_ID_RE, ProjectSchema } from '@shared/schemas/project'
import { readJson } from './fsutil'
import { projectFile } from './paths'

/**
 * reelcut-media:// serves project media to the renderer without giving it
 * file system access. Only two URL shapes exist, so arbitrary paths can never
 * be requested:
 *   reelcut-media://project/<id>/<file>   a file inside the project folder
 *   reelcut-media://source/<id>           the project's original video (read-only)
 * Byte ranges are supported, which <video> needs for seeking.
 */
export const MEDIA_SCHEME = 'reelcut-media'

export function projectMediaUrl(id: string, file: string, version?: string): string {
  const q = version ? `?v=${version}` : ''
  return `${MEDIA_SCHEME}://project/${id}/${encodeURIComponent(file)}${q}`
}

export function sourceMediaUrl(id: string): string {
  return `${MEDIA_SCHEME}://source/${id}`
}

/** Must run before app `ready`. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
    }
  ])
}

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  // Chromium plays H.264 .mov files when told they are MP4.
  '.mov': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.json': 'application/json'
}

async function resolvePath(url: URL): Promise<string | null> {
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  if (url.host === 'project' && parts.length === 2) {
    const [id, file] = parts as [string, string]
    if (!PROJECT_ID_RE.test(id)) return null
    return projectFile(id, file) // validates the file name
  }
  if (url.host === 'source' && parts.length === 1) {
    const id = parts[0]!
    if (!PROJECT_ID_RE.test(id)) return null
    const project = await readJson(projectFile(id, 'project.json'), ProjectSchema)
    return project.sourcePath
  }
  return null
}

function parseRange(header: string | null, size: number): { start: number; end: number } | null {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m) return null
  const [, a = '', b = ''] = m
  let start: number
  let end: number
  if (a === '') {
    // suffix range: last N bytes
    const n = Number(b)
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number(a)
    end = b === '' ? size - 1 : Math.min(Number(b), size - 1)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null
  return { start, end }
}

function toWebStream(path: string, start?: number, end?: number): ReadableStream<Uint8Array> {
  const opts = start === undefined ? {} : { start, end }
  return Readable.toWeb(createReadStream(path, opts)) as unknown as ReadableStream<Uint8Array>
}

export function handleMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, async (req) => {
    let path: string | null
    try {
      path = await resolvePath(new URL(req.url))
    } catch {
      path = null
    }
    if (!path) return new Response('Not found', { status: 404 })

    let size: number
    try {
      size = (await stat(path)).size
    } catch {
      return new Response('Not found', { status: 404 })
    }
    const type = MIME[extname(path).toLowerCase()] ?? 'application/octet-stream'
    const range = parseRange(req.headers.get('range'), size)
    if (req.headers.get('range') && !range) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    }
    if (range) {
      return new Response(toWebStream(path, range.start, range.end), {
        status: 206,
        headers: {
          'Content-Type': type,
          'Content-Length': String(range.end - range.start + 1),
          'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
          'Accept-Ranges': 'bytes'
        }
      })
    }
    return new Response(toWebStream(path), {
      status: 200,
      headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' }
    })
  })
}
