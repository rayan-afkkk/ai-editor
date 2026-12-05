import { randomBytes } from 'node:crypto'
import { readdir, rm } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { AppError } from '@shared/errors'
import {
  DEFAULT_AI_OPTIONS,
  ProjectSchema,
  type Project,
  type SpokenLanguage,
  type ProjectPatch,
  type ProjectSummary,
  type ProjectView,
  type VideoInfo
} from '@shared/schemas/project'
import { exists, readJson, writeJsonAtomic } from './fsutil'
import { ensureDir, projectDir, projectFile, projectsDir } from './paths'
import { projectMediaUrl, sourceMediaUrl } from './media-protocol'

const PROJECT_JSON = 'project.json'

function newId(): string {
  // 12 chars of [a-z0-9]; matches PROJECT_ID_RE.
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = randomBytes(12)
  let id = ''
  for (const b of bytes) id += alphabet[b % alphabet.length]
  return id
}

// Serialize writes per project so a job update and a UI edit never interleave.
const locks = new Map<string, Promise<unknown>>()
function withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve()
  const next = prev.then(fn, fn)
  locks.set(
    id,
    next.catch(() => undefined)
  )
  return next
}

export async function loadProject(id: string): Promise<Project> {
  const file = projectFile(id, PROJECT_JSON)
  if (!(await exists(file))) throw new AppError('PROJECT_NOT_FOUND', 'This project no longer exists.')
  return readJson(file, ProjectSchema)
}

async function save(project: Project): Promise<Project> {
  const next = { ...project, updatedAt: new Date().toISOString() }
  await writeJsonAtomic(projectFile(project.id, PROJECT_JSON), next)
  return next
}

export function mutateProject(id: string, fn: (p: Project) => Project): Promise<Project> {
  return withLock(id, async () => save(fn(await loadProject(id))))
}

export async function createProject(sourcePath: string, video: VideoInfo, language: SpokenLanguage = 'en'): Promise<Project> {
  const id = newId()
  await ensureDir(projectDir(id))
  const now = new Date().toISOString()
  const project: Project = {
    version: 1,
    id,
    name: basename(sourcePath, extname(sourcePath)).slice(0, 200) || 'Untitled',
    createdAt: now,
    updatedAt: now,
    sourcePath,
    video,
    proxyFile: null,
    thumbnailFile: null,
    status: 'processing',
    error: null,
    style: 'bold',
    format: '9:16',
    options: { ...DEFAULT_AI_OPTIONS },
    captionScript: 'auto',
    language,
    planSource: null,
    warnings: []
  }
  await writeJsonAtomic(projectFile(id, PROJECT_JSON), project)
  return project
}

export function updateProject(id: string, patch: ProjectPatch): Promise<Project> {
  return mutateProject(id, (p) => {
    const { options, ...rest } = patch
    const next: Project = { ...p }
    if (rest.name !== undefined) next.name = rest.name
    if (rest.style !== undefined) next.style = rest.style
    if (rest.format !== undefined) next.format = rest.format
    if (rest.captionScript !== undefined) next.captionScript = rest.captionScript
    if (rest.language !== undefined) next.language = rest.language
    if (options) next.options = { ...p.options, ...options }
    return next
  })
}

export async function deleteProject(id: string): Promise<void> {
  // Removes only reelcut's own folder. The original video is never touched.
  await withLock(id, () => rm(projectDir(id), { recursive: true, force: true }))
  locks.delete(id)
}

export async function toView(p: Project): Promise<ProjectView> {
  const sourceMissing = !(await exists(p.sourcePath))
  const proxyOk = p.proxyFile !== null && (await exists(projectFile(p.id, p.proxyFile)))
  const v = encodeURIComponent(p.updatedAt)
  return {
    ...p,
    proxyUrl: proxyOk && p.proxyFile ? projectMediaUrl(p.id, p.proxyFile, v) : null,
    sourceUrl: sourceMediaUrl(p.id),
    thumbnailUrl: p.thumbnailFile ? projectMediaUrl(p.id, p.thumbnailFile, v) : null,
    sourceMissing
  }
}

/**
 * Lists projects, newest first. `isActive` tells whether a job is running for a
 * project; projects stuck in "processing" without one (e.g. the app was closed
 * mid-import) are marked as failed so the user can retry.
 */
export async function listProjects(isActive: (id: string) => boolean): Promise<ProjectSummary[]> {
  const root = projectsDir()
  await ensureDir(root)
  const entries = await readdir(root, { withFileTypes: true })
  const out: ProjectSummary[] = []
  for (const e of entries) {
    if (!e.isDirectory()) continue
    let p: Project
    try {
      p = await loadProject(e.name)
    } catch {
      continue // not a project folder, or corrupt project.json
    }
    if (p.status === 'processing' && !isActive(p.id)) {
      p = await mutateProject(p.id, (cur) => ({
        ...cur,
        status: 'failed',
        error: 'Import was interrupted. Open the project to rebuild the preview.'
      }))
    }
    const view = await toView(p)
    out.push({
      id: p.id,
      name: p.name,
      updatedAt: p.updatedAt,
      durationSec: p.video.durationSec,
      style: p.style,
      status: p.status,
      thumbnailUrl: view.thumbnailUrl,
      sourceMissing: view.sourceMissing
    })
  }
  out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return out
}
