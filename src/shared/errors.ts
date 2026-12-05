/** Error codes shared by main and renderer so the UI can show specific help. */
export type AppErrorCode =
  | 'FFMPEG_MISSING'
  | 'FFPROBE_FAILED'
  | 'FFMPEG_FAILED'
  | 'UNSUPPORTED_FILE'
  | 'NO_VIDEO_STREAM'
  | 'SOURCE_MISSING'
  | 'PROJECT_NOT_FOUND'
  | 'SECURE_STORAGE_UNAVAILABLE'
  | 'INVALID_INPUT'
  | 'DISK_FULL'
  | 'WHISPER_MISSING'
  | 'WHISPER_FAILED'
  | 'MODEL_DOWNLOAD_FAILED'
  | 'NETWORK'
  | 'INVALID_API_KEY'
  | 'NO_API_KEY'
  | 'RATE_LIMITED'
  | 'LLM_FAILED'
  | 'LLM_BAD_JSON'
  | 'OLLAMA_UNREACHABLE'
  | 'OLLAMA_MODEL_MISSING'
  | 'NO_SPEECH'
  | 'CANCELLED'
  | 'UNKNOWN'

export interface AppErrorPayload {
  code: AppErrorCode
  message: string
  /** Optional technical detail (e.g. the last lines of ffmpeg's stderr). */
  detail?: string
}

export class AppError extends Error {
  readonly code: AppErrorCode
  readonly detail: string | undefined

  constructor(code: AppErrorCode, message: string, detail?: string) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.detail = detail
  }

  toPayload(): AppErrorPayload {
    return this.detail === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, detail: this.detail }
  }
}

export function toErrorPayload(err: unknown): AppErrorPayload {
  if (err instanceof AppError) return err.toPayload()
  if (err instanceof Error) {
    const nodeCode = (err as Error & { code?: unknown }).code
    if (nodeCode === 'ENOSPC') {
      return { code: 'DISK_FULL', message: 'Your disk is full. Free up some space and try again.' }
    }
    return { code: 'UNKNOWN', message: err.message }
  }
  return { code: 'UNKNOWN', message: String(err) }
}
