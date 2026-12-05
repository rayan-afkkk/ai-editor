import { BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { AppError, toErrorPayload } from '@shared/errors'
import type { JobKind, JobSnapshot, JobStep, StepStatus } from '@shared/jobs'

const BROADCAST_INTERVAL_MS = 100
const KEEP_FINISHED_MS = 10 * 60 * 1000

/** A running job. Steps report progress; the snapshot is broadcast to all windows (throttled). */
export class Job {
  readonly snapshot: JobSnapshot
  private readonly controller = new AbortController()
  private timer: NodeJS.Timeout | null = null

  constructor(kind: JobKind, projectId: string, steps: { id: string; label: string }[]) {
    this.snapshot = {
      id: randomUUID(),
      kind,
      projectId,
      state: 'running',
      steps: steps.map((s) => ({ ...s, status: 'pending', progress: 0 })),
      startedAt: new Date().toISOString()
    }
  }

  get signal(): AbortSignal {
    return this.controller.signal
  }

  cancel(): void {
    this.controller.abort()
  }

  throwIfCancelled(): void {
    if (this.controller.signal.aborted) throw new AppError('CANCELLED', 'Cancelled')
  }

  private find(id: string): JobStep {
    const s = this.snapshot.steps.find((x) => x.id === id)
    if (!s) throw new Error(`Unknown job step: ${id}`)
    return s
  }

  setStep(id: string, status: StepStatus, progress?: number | null, detail?: string): void {
    const s = this.find(id)
    s.status = status
    if (progress !== undefined) s.progress = progress
    if (detail !== undefined) s.detail = detail
    this.emit(status !== 'running')
  }

  progress(id: string, fraction: number, detail?: string): void {
    const s = this.find(id)
    s.progress = Math.max(0, Math.min(1, fraction))
    if (detail !== undefined) s.detail = detail
    this.emit(false)
  }

  /** Runs one step: marks it running, then done, or error/cancelled if it throws. */
  async step<T>(id: string, fn: () => Promise<T>): Promise<T> {
    this.throwIfCancelled()
    this.setStep(id, 'running', 0)
    try {
      const r = await fn()
      this.setStep(id, 'done', 1)
      return r
    } catch (err) {
      const cancelled = err instanceof AppError && err.code === 'CANCELLED'
      this.setStep(id, cancelled ? 'cancelled' : 'error')
      throw err
    }
  }

  finish(err?: unknown): void {
    if (err === undefined) {
      this.snapshot.state = 'done'
    } else {
      const payload = toErrorPayload(err)
      this.snapshot.state = payload.code === 'CANCELLED' ? 'cancelled' : 'error'
      if (payload.code !== 'CANCELLED') this.snapshot.error = payload
      for (const s of this.snapshot.steps) {
        if (s.status === 'pending') s.status = this.snapshot.state === 'cancelled' ? 'cancelled' : 'skipped'
      }
    }
    this.snapshot.finishedAt = new Date().toISOString()
    this.emit(true)
  }

  private emit(immediate: boolean): void {
    if (immediate) {
      if (this.timer) clearTimeout(this.timer)
      this.timer = null
      broadcast(this.snapshot)
    } else if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null
        broadcast(this.snapshot)
      }, BROADCAST_INTERVAL_MS)
    }
  }
}

function broadcast(snapshot: JobSnapshot): void {
  const copy = structuredClone(snapshot)
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('job:update', copy)
  }
}

const jobs = new Map<string, Job>()

export function createJob(kind: JobKind, projectId: string, steps: { id: string; label: string }[]): Job {
  const job = new Job(kind, projectId, steps)
  jobs.set(job.snapshot.id, job)
  return job
}

/** Runs the job body in the background and records its outcome. */
export function runJob(job: Job, body: (job: Job) => Promise<void>, onSettled?: (err?: unknown) => Promise<void>): void {
  void (async () => {
    let error: unknown
    try {
      await body(job)
    } catch (err) {
      error = err
      if (!(err instanceof AppError && err.code === 'CANCELLED')) console.error(`[job ${job.snapshot.id}]`, err)
    }
    try {
      await onSettled?.(error)
    } catch (err) {
      console.error('[job onSettled]', err)
    }
    job.finish(error)
    setTimeout(() => jobs.delete(job.snapshot.id), KEEP_FINISHED_MS).unref()
  })()
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id)
}

export function isProjectBusy(projectId: string): boolean {
  for (const j of jobs.values()) {
    if (j.snapshot.projectId === projectId && j.snapshot.state === 'running') return true
  }
  return false
}

export function cancelProjectJobs(projectId: string): void {
  for (const j of jobs.values()) {
    if (j.snapshot.projectId === projectId && j.snapshot.state === 'running') j.cancel()
  }
}

export function cancelAllJobs(): void {
  for (const j of jobs.values()) j.cancel()
}
