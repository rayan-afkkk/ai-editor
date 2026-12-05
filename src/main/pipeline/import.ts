import { extname } from 'node:path'
import { AppError } from '@shared/errors'
import { SUPPORTED_VIDEO_EXTENSIONS, type Project } from '@shared/schemas/project'
import { formatDuration } from '@shared/timemap'
import { probeVideo } from '../ffmpeg/probe'
import { makeProxy, makeThumbnail } from '../ffmpeg/proxy'
import { exists } from '../fsutil'
import { projectFile } from '../paths'
import { createProject, deleteProject, loadProject, mutateProject } from '../projects'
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
export async function importVideo(sourcePath: string): Promise<{ project: Project; jobId: string }> {
  const ext = extname(sourcePath).slice(1).toLowerCase()
  if (!(SUPPORTED_VIDEO_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new AppError(
      'UNSUPPORTED_FILE',
      `“.${ext || '?'}” files aren’t supported. Import an MP4 or MOV video.`
    )
  }
  const info = await probeVideo(sourcePath)
  const project = await createProject(sourcePath, info)

  const job = createJob('import', project.id, [
    { id: 'probe', label: 'Reading video' },
    { id: 'thumbnail', label: 'Making thumbnail' },
    { id: 'proxy', label: 'Building preview proxy' }
  ])
  job.setStep('probe', 'done', 1, describe(project))

  runJob(
    job,
    (j) => buildMedia(j, project, true),
    async (err) => {
      if (err instanceof AppError && err.code === 'CANCELLED') {
        // A cancelled import leaves nothing worth keeping.
        await deleteProject(project.id)
        return
      }
      await mutateProject(project.id, (p) => ({
        ...p,
        status: err === undefined ? 'draft' : 'failed',
        error: err === undefined ? null : err instanceof Error ? err.message : String(err)
      }))
    }
  )
  return { project, jobId: job.snapshot.id }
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
    async (err) => {
      const cur = await loadProject(id).catch(() => null)
      if (!cur) return
      const cancelled = err instanceof AppError && err.code === 'CANCELLED'
      await mutateProject(id, (p) => ({
        ...p,
        status: err === undefined ? 'draft' : 'failed',
        error:
          err === undefined
            ? null
            : cancelled
              ? 'Preview build was cancelled.'
              : err instanceof Error
                ? err.message
                : String(err)
      }))
    }
  )
  return { jobId: job.snapshot.id }
}
