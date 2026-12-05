import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// `electron` resolves to a path string outside Electron; give the code a stand-in `app`.
vi.mock('electron', () => ({ app: { isPackaged: false } }))

const { ffmpegPath } = await import('../ffmpeg/binaries')
const { parseProbeOutput, probeVideo } = await import('../ffmpeg/probe')
const { makeProxy, makeThumbnail, parseProgressLine } = await import('../ffmpeg/proxy')

let dir: string
let landscape: string
let rotated: string
let silentClip: string

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'reelcut-test-'))
  const ff = ffmpegPath()
  landscape = join(dir, 'landscape.mp4')
  rotated = join(dir, 'rotated.mp4')
  silentClip = join(dir, 'silent.mov')
  const q = ['-hide_banner', '-loglevel', 'error', '-y']
  execFileSync(ff, [...q, '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=60', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
    '-t', '3', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', landscape])
  // Same clip, flagged as recorded in portrait (like a phone video).
  execFileSync(ff, [...q, '-display_rotation', '90', '-i', landscape, '-c', 'copy', rotated])
  execFileSync(ff, [...q, '-f', 'lavfi', '-i', 'testsrc2=size=640x480:rate=30000/1001', '-t', '2',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', silentClip])
})

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('probeVideo', () => {
  it('reads a landscape clip', async () => {
    const info = await probeVideo(landscape)
    expect(info.width).toBe(1280)
    expect(info.height).toBe(720)
    expect(info.displayWidth).toBe(1280)
    expect(info.rotation).toBe(0)
    expect(info.fps).toBe(60)
    expect(info.durationSec).toBeGreaterThan(2.9)
    expect(info.durationSec).toBeLessThan(3.2)
    expect(info.hasAudio).toBe(true)
    expect(info.videoCodec).toBe('h264')
  })

  it('applies rotation metadata to the display size', async () => {
    const info = await probeVideo(rotated)
    expect([90, 270]).toContain(info.rotation)
    expect(info.displayWidth).toBe(720)
    expect(info.displayHeight).toBe(1280)
  })

  it('reads a silent MOV with NTSC frame rate', async () => {
    const info = await probeVideo(silentClip)
    expect(info.hasAudio).toBe(false)
    expect(info.audioCodec).toBeNull()
    expect(info.fps).toBeCloseTo(29.97, 2)
  })

  it('fails clearly for missing and non-video files', async () => {
    await expect(probeVideo(join(dir, 'nope.mp4'))).rejects.toMatchObject({ code: 'SOURCE_MISSING' })
    const txt = join(dir, 'fake.mp4')
    execFileSync(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(txt)}, 'not a video')`])
    await expect(probeVideo(txt)).rejects.toMatchObject({ code: 'FFPROBE_FAILED' })
  })
})

describe('parseProbeOutput', () => {
  it('rejects files without a video stream', () => {
    expect(() =>
      parseProbeOutput({ streams: [{ codec_type: 'audio', codec_name: 'aac' }], format: { duration: '3' } }, 10)
    ).toThrow(/no video track/)
  })
  it('ignores cover-art pictures', () => {
    expect(() =>
      parseProbeOutput(
        { streams: [{ codec_type: 'video', width: 300, height: 300, disposition: { attached_pic: 1 } }], format: { duration: '3' } },
        10
      )
    ).toThrow(/no video track/)
  })
  it('reads legacy rotate tags', () => {
    const info = parseProbeOutput(
      { streams: [{ codec_type: 'video', width: 1920, height: 1080, avg_frame_rate: '30/1', tags: { rotate: '90' } }], format: { duration: '5' } },
      10
    )
    expect(info.displayWidth).toBe(1080)
    expect(info.displayHeight).toBe(1920)
  })
  it('falls back to 30 fps for nonsense rates', () => {
    const info = parseProbeOutput(
      { streams: [{ codec_type: 'video', width: 10, height: 10, avg_frame_rate: '0/0', r_frame_rate: '90000/1' }], format: { duration: '1' } },
      1
    )
    expect(info.fps).toBe(30)
  })
})

describe('parseProgressLine', () => {
  it('parses out_time_us', () => {
    expect(parseProgressLine('out_time_us=1500000')).toBe(1.5)
    expect(parseProgressLine('frame=12')).toBeNull()
    expect(parseProgressLine('out_time=00:00:01.500000')).toBeNull()
  })
})

describe('makeProxy / makeThumbnail', () => {
  it('builds an upright 540p proxy at <= 30 fps with progress', async () => {
    const info = await probeVideo(rotated)
    const out = join(dir, 'proxy.mp4')
    const progress: number[] = []
    await makeProxy(rotated, out, info, (f) => progress.push(f))
    const p = await probeVideo(out)
    expect(p.displayWidth).toBe(540)
    expect(p.displayHeight).toBe(960)
    expect(p.rotation).toBe(0)
    expect(p.fps).toBe(30)
    expect(p.hasAudio).toBe(true)
    expect(progress.at(-1)).toBe(1)
    expect(existsSync(`${out}.part`)).toBe(false)
  })

  it('builds a proxy for a silent clip', async () => {
    const info = await probeVideo(silentClip)
    const out = join(dir, 'proxy-silent.mp4')
    await makeProxy(silentClip, out, info, () => undefined)
    const p = await probeVideo(out)
    expect(p.displayHeight).toBe(540)
    expect(p.hasAudio).toBe(false)
  })

  it('cancels cleanly and leaves no partial file', async () => {
    const info = await probeVideo(landscape)
    const out = join(dir, 'proxy-cancel.mp4')
    const ac = new AbortController()
    const pending = makeProxy(landscape, out, info, () => ac.abort(), ac.signal)
    await expect(pending).rejects.toMatchObject({ code: 'CANCELLED' })
    expect(existsSync(out)).toBe(false)
    expect(existsSync(`${out}.part`)).toBe(false)
  })

  it('writes a thumbnail', async () => {
    const info = await probeVideo(landscape)
    const out = join(dir, 'thumb.jpg')
    await makeThumbnail(landscape, out, info)
    expect(existsSync(out)).toBe(true)
  })
})
