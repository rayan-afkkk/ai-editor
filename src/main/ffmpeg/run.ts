import { spawn } from 'node:child_process'
import { AppError, type AppErrorCode } from '@shared/errors'

export interface RunOptions {
  signal?: AbortSignal
  /** Called with each complete stdout line. */
  onStdoutLine?: (line: string) => void
  /** Called with each complete stderr line (ffmpeg filters and whisper log here). */
  onStderrLine?: (line: string) => void
  /** Max bytes of stdout to keep in the result (default 16 MB). */
  maxStdout?: number
  /** Error code for a non-zero exit (default FFMPEG_FAILED). */
  failCode?: AppErrorCode
  /** Human name for error messages (default FFmpeg). */
  label?: string
}

export interface RunResult {
  stdout: string
  stderr: string
}

const STDERR_TAIL = 8_000

/**
 * Runs a binary without a shell (arguments are never interpreted), collecting
 * output. Rejects with CANCELLED when the signal aborts, or FFMPEG_FAILED on a
 * non-zero exit (with the end of stderr as detail).
 */
export function runBinary(bin: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) {
      reject(new AppError('CANCELLED', 'Cancelled'))
      return
    }
    const child = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const maxStdout = opts.maxStdout ?? 16 * 1024 * 1024
    let stdout = ''
    let stderr = ''
    let lineBuf = ''
    let errBuf = ''
    let aborted = false

    const onAbort = (): void => {
      aborted = true
      child.kill('SIGKILL')
    }
    opts.signal?.addEventListener('abort', onAbort, { once: true })

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      if (stdout.length < maxStdout) stdout += chunk
      if (opts.onStdoutLine) {
        lineBuf += chunk
        let nl: number
        while ((nl = lineBuf.indexOf('\n')) >= 0) {
          opts.onStdoutLine(lineBuf.slice(0, nl).trimEnd())
          lineBuf = lineBuf.slice(nl + 1)
        }
      }
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-STDERR_TAIL)
      if (opts.onStderrLine) {
        errBuf += chunk
        let nl: number
        while ((nl = errBuf.search(/\r?\n|\r/)) >= 0) {
          const line = errBuf.slice(0, nl).trimEnd()
          errBuf = errBuf.slice(nl + 1).replace(/^\n/, '')
          if (line) opts.onStderrLine(line)
        }
      }
    })

    child.on('error', (err) => {
      opts.signal?.removeEventListener('abort', onAbort)
      reject(new AppError(opts.failCode === 'WHISPER_FAILED' ? 'WHISPER_MISSING' : 'FFMPEG_MISSING', `Could not start ${bin}: ${err.message}`))
    })
    child.on('close', (code) => {
      opts.signal?.removeEventListener('abort', onAbort)
      if (opts.onStderrLine && errBuf.trim()) opts.onStderrLine(errBuf.trimEnd())
      if (aborted) {
        reject(new AppError('CANCELLED', 'Cancelled'))
      } else if (code === 0) {
        resolve({ stdout, stderr })
      } else {
        const tail = stderr.trim().split('\n').slice(-6).join('\n')
        reject(new AppError(opts.failCode ?? 'FFMPEG_FAILED', `${opts.label ?? 'FFmpeg'} exited with code ${code}`, tail))
      }
    })
  })
}
