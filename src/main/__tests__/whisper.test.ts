import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => process.cwd() } }))

const { ffmpegPath } = await import('../ffmpeg/binaries')
const { extractAudio } = await import('../ffmpeg/audio')
const { detectSilence, parseSilenceLog } = await import('../ffmpeg/silence')
const { parseWhisperJson, parseWhisperProgress, parseWhisperFile } = await import('../whisper/parse')
const { whisperArgs, transcribeWav } = await import('../whisper/transcribe')
const { whisperCandidates } = await import('../whisper/binary')

const fixture = join(__dirname, 'fixtures', 'jfk.mp3')
let dir: string

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'reelcut-whisper-'))
})
afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

const seg = (from: number, to: number, text: string): { offsets: { from: number; to: number }; text: string } => ({
  offsets: { from, to },
  text
})

describe('parseWhisperJson', () => {
  it('turns word segments into words in seconds', () => {
    const r = parseWhisperJson({
      result: { language: 'en' },
      transcription: [seg(0, 320, ' And'), seg(320, 550, ' so'), seg(550, 600, ','), seg(700, 1100, ' my'), seg(1100, 1650, ' fellow')]
    })
    expect(r.language).toBe('en')
    expect(r.words).toEqual([
      { text: 'And', start: 0, end: 0.32 },
      { text: 'so,', start: 0.32, end: 0.6 },
      { text: 'my', start: 0.7, end: 1.1 },
      { text: 'fellow', start: 1.1, end: 1.65 }
    ])
  })

  it('glues word pieces without a leading space and drops non-speech markers', () => {
    const r = parseWhisperJson({
      transcription: [seg(0, 200, ' [BLANK_AUDIO]'), seg(200, 500, ' Ameri'), seg(500, 800, 'cans'), seg(800, 900, ' (music)'), seg(900, 1200, ' ♪'), seg(1200, 1500, ' ask')]
    })
    expect(r.language).toBeNull()
    expect(r.words.map((w) => w.text)).toEqual(['Americans', 'ask'])
    expect(r.words[0]).toMatchObject({ start: 0.2, end: 0.8 })
  })

  it('keeps times monotonic', () => {
    const r = parseWhisperJson({ transcription: [seg(0, 500, ' a'), seg(400, 300, ' b')] })
    expect(r.words[1]).toEqual({ text: 'b', start: 0.5, end: 0.5 })
  })

  it('rejects output that is not whisper JSON', () => {
    expect(() => parseWhisperJson({ foo: 1 })).toThrow()
  })

  it('tolerates control characters in the file', () => {
    expect(parseWhisperFile('{"transcription":[{"offsets":{"from":0,"to":1},"text":" hi\u0001"}]}')).toBeTruthy()
  })
})

describe('whisper progress and args', () => {
  it('parses progress lines', () => {
    expect(parseWhisperProgress('whisper_print_progress_callback: progress =  45%')).toBeCloseTo(0.45)
    expect(parseWhisperProgress('whisper_init_from_file: loading model')).toBeNull()
  })

  it('asks for word-level JSON output', () => {
    const a = whisperArgs({ model: 'm.bin', wav: 'a.wav', outBase: 'out', language: 'ur', threads: 4 })
    expect(a.join(' ')).toBe('-m m.bin -f a.wav -l ur -t 4 -ml 1 -sow -oj -of out -pp')
  })
})

describe('silence', () => {
  it('parses silencedetect lines', () => {
    const lines = [
      '[silencedetect @ 0x1] silence_start: -0.01',
      '[silencedetect @ 0x1] silence_end: 0.8 | silence_duration: 0.81',
      '[silencedetect @ 0x1] silence_start: 3.2',
      '[silencedetect @ 0x1] silence_end: 4.1 | silence_duration: 0.9',
      '[silencedetect @ 0x1] silence_start: 9.5'
    ]
    expect(parseSilenceLog(lines, 10)).toEqual([
      { start: 0, end: 0.8 },
      { start: 3.2, end: 4.1 },
      { start: 9.5, end: 10 }
    ])
  })

  it('extracts 16 kHz mono audio and finds the pause in a real clip', async () => {
    const clip = join(dir, 'gap.mp4')
    execFileSync(ffmpegPath(), [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'sine=frequency=300:sample_rate=48000:duration=1',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=1.5',
      '-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=48000:duration=1',
      '-filter_complex', '[0:a]aformat=channel_layouts=stereo[a0];[2:a]aformat=channel_layouts=stereo[a2];[a0][1:a][a2]concat=n=3:v=0:a=1[out]',
      '-map', '[out]', '-c:a', 'aac', clip
    ])
    const wav = join(dir, 'gap.wav')
    const seen: number[] = []
    await extractAudio(clip, wav, 3.5, (p) => seen.push(p))
    expect(existsSync(wav)).toBe(true)
    const silences = await detectSilence(wav, 3.5)
    expect(silences).toHaveLength(1)
    expect(silences[0]!.start).toBeGreaterThan(0.9)
    expect(silences[0]!.end).toBeLessThan(2.6)
  })
})

// A real transcription needs whisper-cli and a model. CI sets REELCUT_TEST_WHISPER_MODEL
// after `npm run fetch:whisper` and downloading ggml-tiny.en.bin.
const model = process.env['REELCUT_TEST_WHISPER_MODEL']
const haveCli = whisperCandidates().some((c) => existsSync(c))
if (process.env['REELCUT_REQUIRE_WHISPER_TEST'] && !(model && haveCli)) {
  throw new Error(`Real whisper test required but missing: model=${model ?? 'unset'}, cli=${whisperCandidates().join(', ')}`)
}
describe.runIf(Boolean(model) && haveCli)('whisper-cli (real model)', () => {
  it('transcribes the JFK sample with word timestamps', async () => {
    const wav = join(dir, 'jfk.wav')
    await extractAudio(fixture, wav, 11, () => undefined)
    const progress: number[] = []
    const r = await transcribeWav({
      model: model!,
      wav,
      outBase: join(dir, 'jfk'),
      language: 'en',
      onProgress: (p) => progress.push(p),
      signal: new AbortController().signal
    })
    const text = r.words.map((w) => w.text).join(' ').toLowerCase()
    expect(text).toContain('country')
    expect(r.words.length).toBeGreaterThan(15)
    for (let i = 1; i < r.words.length; i++) expect(r.words[i]!.start).toBeGreaterThanOrEqual(r.words[i - 1]!.end)
    expect(r.words.at(-1)!.end).toBeLessThanOrEqual(11.5)
  }, 180_000)
})
