import type { EditPlan } from '@shared/schemas/editplan'
import { validateEditPlan } from '@shared/schemas/editplan'
import { PlanFileSchema, type PlanFile } from '@shared/schemas/planfile'
import { TranscriptSchema, type Transcript } from '@shared/schemas/transcript'
import { AppError } from '@shared/errors'
import { exists, readJson, writeJsonAtomic } from './fsutil'
import { projectFile } from './paths'
import { loadProject } from './projects'

export const PLAN_JSON = 'editplan.json'
export const TRANSCRIPT_JSON = 'transcript.json'
export const AUDIO_WAV = 'audio.wav'

export async function loadPlanFile(id: string): Promise<PlanFile | null> {
  const file = projectFile(id, PLAN_JSON)
  if (!(await exists(file))) return null
  return readJson(file, PlanFileSchema)
}

export async function writePlanFile(id: string, data: PlanFile): Promise<void> {
  await writeJsonAtomic(projectFile(id, PLAN_JSON), data)
}

/** Saves a plan edited in the editor (validated against the source length). */
export async function saveEditedPlan(id: string, plan: EditPlan): Promise<PlanFile> {
  const project = await loadProject(id)
  const v = validateEditPlan(plan, project.video.durationSec)
  if (!v.ok) throw new AppError('INVALID_INPUT', 'The edit could not be saved.', v.errors.join('\n'))
  const prev = await loadPlanFile(id)
  const now = new Date().toISOString()
  const next: PlanFile = {
    version: 1,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    source: 'user',
    generatedBy: prev?.generatedBy ?? 'rules',
    warnings: prev?.warnings ?? [],
    plan: v.plan
  }
  await writePlanFile(id, next)
  return next
}

export async function loadTranscript(id: string): Promise<Transcript | null> {
  const file = projectFile(id, TRANSCRIPT_JSON)
  if (!(await exists(file))) return null
  return readJson(file, TranscriptSchema)
}
