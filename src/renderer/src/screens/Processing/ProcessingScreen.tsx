import { useEffect, useState, type ReactNode } from 'react'
import { Check, Circle, CircleDashed, CircleExclamationPoint, CircleX, LoaderCircle } from 'lucide-react'
import type { JobStep, StepStatus } from '@shared/jobs'
import type { ProjectView } from '@shared/schemas/project'
import { Logo, Progress } from '../../components/ui'
import { call } from '../../lib/ipc'
import { useApp } from '../../store/app'

/** Steps that later phases add to the pipeline, shown so the flow is visible now. */
const LATER_STEPS = [{ id: 'reframe', label: 'Face tracking & reframing', phase: 5 }]

const TITLES = {
  import: 'Preparing your video',
  analyze: 'Transcribing again',
  plan: 'Re-running the AI'
} as const

function StepIcon({ status }: { status: StepStatus | 'later' }): ReactNode {
  switch (status) {
    case 'running':
      return <LoaderCircle className="spin" />
    case 'done':
      return <Check strokeWidth={3} />
    case 'error':
      return <CircleExclamationPoint />
    case 'cancelled':
      return <CircleX />
    case 'later':
    case 'skipped':
      return <CircleDashed />
    default:
      return <Circle />
  }
}

function StepRow({ step }: { step: JobStep }): ReactNode {
  const pct = step.progress === null ? null : Math.round(step.progress * 100)
  return (
    <div className={`step ${step.status}`}>
      <span className="step-icon">
        <StepIcon status={step.status} />
      </span>
      <span className="step-label">{step.label}</span>
      <span className="step-pct mono">{step.status === 'running' && pct !== null ? `${pct}%` : ''}</span>
      {step.detail ? <span className="step-detail">{step.detail}</span> : null}
      {step.status === 'running' ? <Progress value={step.progress} /> : null}
    </div>
  )
}

export function ProcessingScreen(props: { projectId: string; jobId: string }): ReactNode {
  const { navigate, toastError, upsertJob } = useApp()
  const job = useApp((s) => s.jobs[props.jobId])
  const [project, setProject] = useState<ProjectView | null>(null)
  const [cancelling, setCancelling] = useState(false)

  // Fetch the snapshot once in case events were sent before this screen mounted.
  useEffect(() => {
    void call('jobs:get', props.jobId).then((j) => {
      if (j) upsertJob(j)
    })
    void call('projects:get', props.projectId)
      .then(setProject)
      .catch(() => undefined)
  }, [props.jobId, props.projectId, upsertJob])

  useEffect(() => {
    if (!job) return
    if (job.state === 'done') {
      const t = setTimeout(() => navigate({ name: 'editor', projectId: props.projectId }), 500)
      return () => clearTimeout(t)
    }
    if (job.state === 'cancelled' && job.kind === 'import') {
      navigate({ name: 'home' })
    }
    return undefined
  }, [job, navigate, props.projectId])

  const cancel = async (): Promise<void> => {
    setCancelling(true)
    try {
      await call('jobs:cancel', props.jobId)
    } catch (err) {
      toastError(err)
      setCancelling(false)
    }
  }

  const running = !job || job.state === 'running'

  return (
    <div className="screen">
      <header className="app-header drag titlebar-pad titlebar-pad-left">
        <Logo />
      </header>
      <div className="screen-body">
        <div className="processing">
          <h1>{running ? TITLES[job?.kind ?? 'import'] : job.state === 'error' ? 'Something went wrong' : job.state === 'cancelled' ? 'Cancelled' : 'Done'}</h1>
          <div className="sub">{project?.name ?? ' '}</div>

          <div className="panel steps">
            {job ? job.steps.map((s) => <StepRow key={s.id} step={s} />) : <StepRow step={{ id: 'x', label: 'Starting…', status: 'running', progress: null }} />}
            {(job?.kind ?? 'import') === 'import' && LATER_STEPS.map((s) => (
              <div key={s.id} className="step later">
                <span className="step-icon">
                  <StepIcon status="later" />
                </span>
                <span className="step-label">{s.label}</span>
                <span className="step-pct faint">Phase {s.phase}</span>
              </div>
            ))}
          </div>

          {job?.state === 'error' && job.error ? (
            <div className="banner error">
              <CircleExclamationPoint />
              <div className="grow">
                <div>{job.error.message}</div>
                {job.error.detail ? (
                  <div className="toast-detail" style={{ marginTop: 6 }}>
                    {job.error.detail}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="processing-actions">
            {running ? (
              <button className="btn" onClick={() => void cancel()} disabled={cancelling}>
                {cancelling ? 'Cancelling…' : 'Cancel'}
              </button>
            ) : (
              <>
                <button className="btn" onClick={() => navigate({ name: 'home' })}>
                  Back to home
                </button>
                <button className="btn btn-primary" onClick={() => navigate({ name: 'editor', projectId: props.projectId })}>
                  Open editor
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
