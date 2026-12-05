import { extname } from 'node:path'
import { AppError } from '@shared/errors'
import { SUPPORTED_VIDEO_EXTENSIONS, type Project, type SpokenLanguage } from '@shared/schemas/project'
import { formatDuration } from '@shared/timemap'
import { probeVideo } from '../ffmpeg/probe'
import { makeProxy, makeThumbnail } from '../ffmpeg/proxy'
import { exists } from '../fsutil'
import { projectFile } from '../paths'
import { createProject, deleteProject, loadProject, mutateProject } from '../projects'
import { loadTranscript } from '../plans'
import { analyzeSteps, runAnalysis, type AnalyzeFrom } from './analyze'
import { createJob, isProjectBusy, runJob, type Job } from './jobs'

const PROXY_FILE = 'proxy.mp4'
const THUMB_FILE = 'thumb.jpg'

function describe(p: Project): string {
  const v = p.video
  return `${v.displayWidth}×${v.displayHeight} · ${Math.round(v.fps)} fps · ${formatDuration(v.durationSec)}`
}

async function buildMedia(job: Job, project: Project, withThumb: boolean): Promise<void> {
  const id = project.id
  if (!(await exists(project.sourcePath))) {
    throw new AppError('SOURCE_MISSING', `The original video was moved or deleted: ${project.sourcePath}`)
  }
  if (withThumb) {
    await job.step('thumbnail', async () => {
      await makeThumbnail(project.sourcePath, projectFile(id, THUMB_FILE), project.video, job.signal)
      await mutateProject(id, (p) => ({ ...p, thumbnailFile: THUMB_FILE }))
    })
  }
  await job.step('proxy', async () => {
    await makeProxy(
      project.sourcePath,
      projectFile(id, PROXY_FILE),
      project.video,
      (f) => job.progress('proxy', f),
      job.signal
    )
    await mutateProject(id, (p) => ({ ...p, proxyFile: PROXY_FILE }))
  })
}

/**
 * Imports a video: probes it (synchronously, so a bad file fails right away),
 * creates the project and starts a background job that makes the thumbnail
 * and the preview proxy. The original file is only ever read.
 */
export async function importVideo(sourcePath: string, language: SpokenLanguage): Promise<{ project: Project; jobId: string }> {
  const ext = extname(sourcePath).slice(1).toLowerCase()
  if (!(SUPPORTED_VIDEO_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new AppError(
      'UNSUPPORTED_FILE',
      `“.${ext || '?'}” files aren’t supported. Import an MP4 or MOV video.`
    )
  }
  const info = await probeVideo(sourcePath)
  const project = await createProject(sourcePath, info, language)

  const job = createJob('import', project.id, [
    { id: 'probe', label: 'Reading video' },
    { id: 'thumbnail', label: 'Making thumbnail' },
    { id: 'proxy', label: 'Building preview proxy' },
    ...analyzeSteps(project, 'transcribe')
  ])
  job.setStep('probe', 'done', 1, describe(project))

  runJob(
    job,
    async (j) => {
      await buildMedia(j, project, true)
      await runAnalysis(j, project, 'transcribe')
    },
    async (err) => {
      if (err instanceof AppError && err.code === 'CANCELLED') {
        // A cancelled import leaves nothing worth keeping.
        await deleteProject(project.id)
        return
      }
      await settle(project.id, err)
    }
  )
  return { project, jobId: job.snapshot.id }
}

/**
 * Final project state after a job. A project whose preview exists stays
 * openable (status draft) even if transcription or planning failed; the
 * editor shows the error with a retry button.
 */
async function settle(id: string, err: unknown, cancelledMessage?: string): Promise<void> {
  const cur = await loadProject(id).catch(() => null)
  if (!cur) return
  const cancelled = err instanceof AppError && err.code === 'CANCELLED'
  const message = err === undefined ? null : cancelled ? (cancelledMessage ?? 'Cancelled.') : err instanceof Error ? err.message : String(err)
  await mutateProject(id, (p) => ({
    ...p,
    status: p.proxyFile === null && err !== undefined ? 'failed' : 'draft',
    error: message
  }))
}

/** Re-transcribes (e.g. after a language change) or re-plans an existing project. */
export async function analyzeProject(id: string, from: AnalyzeFrom): Promise<{ jobId: string }> {
  if (isProjectBusy(id)) throw new AppError('INVALID_INPUT', 'This project is already being processed.')
  const current = await loadProject(id)
  if (!(await exists(current.sourcePath))) {
    throw new AppError('SOURCE_MISSING', `The original video was moved or deleted: ${current.sourcePath}`)
  }
  // Re-planning needs a transcript; without one (transcription failed earlier) start from the audio.
  if (from === 'plan' && (await loadTranscript(id)) === null) from = 'transcribe'
  const project = await mutateProject(id, (p) => ({ ...p, status: 'processing', error: null }))
  const job = createJob(from === 'plan' ? 'plan' : 'analyze', id, analyzeSteps(project, from))
  runJob(
    job,
    (j) => runAnalysis(j, project, from),
    (err) => settle(id, err, from === 'plan' ? 'AI re-run was cancelled; the previous edit is kept.' : 'Transcription was cancelled; the previous edit is kept.')
  )
  return { jobId: job.snapshot.id }
}

/** Rebuilds the thumbnail (if missing) and proxy of an existing project. */
export async function rebuildProxy(id: string): Promise<{ jobId: string }> {
  if (isProjectBusy(id)) throw new AppError('INVALID_INPUT', 'This project is already being processed.')
  const project = await mutateProject(id, (p) => ({ ...p, status: 'processing', error: null }))
  const needThumb = project.thumbnailFile === null
  const steps = [
    ...(needThumb ? [{ id: 'thumbnail', label: 'Making thumbnail' }] : []),
    { id: 'proxy', label: 'Building preview proxy' }
  ]
  const job = createJob('import', id, steps)
  runJob(
    job,
    (j) => buildMedia(j, project, needThumb),
    (err) => settle(id, err, 'Preview build was cancelled.')
  )
  return { jobId: job.snapshot.id }
}
