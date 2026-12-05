import type { AppErrorPayload } from './errors'

export type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'cancelled' | 'skipped'
export type JobState = 'running' | 'done' | 'error' | 'cancelled'
export type JobKind = 'import' | 'analyze' | 'plan'

export interface JobStep {
  id: string
  label: string
  status: StepStatus
  /** 0..1, or null when progress is unknown (indeterminate). */
  progress: number | null
  detail?: string
}

/** Full snapshot of a job; the main process sends one on every change. */
export interface JobSnapshot {
  id: string
  kind: JobKind
  projectId: string
  state: JobState
  steps: JobStep[]
  error?: AppErrorPayload
  startedAt: string
  finishedAt?: string
}
