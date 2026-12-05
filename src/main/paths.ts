import { app } from 'electron'
import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { PROJECT_ID_RE } from '@shared/schemas/project'
import { AppError } from '@shared/errors'

export function projectsDir(): string {
  return join(app.getPath('userData'), 'projects')
}

/** Folder of one project. Validates the id so it can never escape projectsDir. */
export function projectDir(id: string): string {
  if (!PROJECT_ID_RE.test(id)) throw new AppError('INVALID_INPUT', `Invalid project id: ${id}`)
  return join(projectsDir(), id)
}

export function projectFile(id: string, name: string): string {
  if (name.includes('/') || name.includes('\\') || name.startsWith('.')) {
    throw new AppError('INVALID_INPUT', `Invalid project file name: ${name}`)
  }
  return join(projectDir(id), name)
}

export function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

export function secretsFile(): string {
  return join(app.getPath('userData'), 'secrets.json')
}

export function defaultOutputDir(): string {
  return join(app.getPath('videos'), 'reelcut')
}

export async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true })
}
