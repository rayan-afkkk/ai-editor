import { AppError } from '@shared/errors'
import { LANGUAGE_LABEL, type Project } from '@shared/schemas/project'
import { WHISPER_MODEL_INFO, type WhisperModel } from '@shared/schemas/settings'
import type { Transcript } from '@shared/schemas/transcript'
import { extractAudio } from '../ffmpeg/audio'
import { detectSilence } from '../ffmpeg/silence'
import { writeJsonAtomic } from '../fsutil'
import { generateEditPlan } from '../llm/planner'
import { providerFromSettings } from '../llm'
import { projectFile } from '../paths'
import { AUDIO_WAV, loadTranscript, TRANSCRIPT_JSON, writePlanFile } from '../plans'
import { mutateProject } from '../projects'
import { loadSettings } from '../settings'
import { ensureModel } from '../whisper/models'
import { transcribeWav } from '../whisper/transcribe'
import type { Job } from './jobs'

export type AnalyzeFrom = 'transcribe' | 'plan'

export function analyzeSteps(project: Pick<Project, 'language'>, from: AnalyzeFrom): { id: string; label: string }[] {
  const plan = { id: 'plan', label: 'AI edit plan' }
  if (from === 'plan') return [plan]
  return [
    { id: 'audio', label: 'Extracting audio' },
    { id: 'model', label: 'Speech model' },
    { id: 'transcribe', label: `Transcribing (${LANGUAGE_LABEL[project.language]})` },
    { id: 'silence', label: 'Finding pauses' },
    plan
  ]
}

/** The AI options used to GENERATE a plan: everything on. The project's toggles filter it when shown. */
const FULL_OPTIONS = { cutSilences: true, autoZoom: true, motionGraphics: true, brollEmojis: true }

/**
 * Transcribe (Whisper) -> find pauses (ffmpeg) -> edit plan (LLM or rules).
 * Writes transcript.json and editplan.json; never touches the source video.
 */
export async function runAnalysis(job: Job, project: Project, from: AnalyzeFrom): Promise<void> {
  const id = project.id
  const duration = project.video.durationSec
  const settings = await loadSettings()
  let transcript: Transcript | null = from === 'plan' ? await loadTranscript(id) : null

  if (!transcript) {
    if (!project.video.hasAudio) {
      throw new AppError('NO_SPEECH', 'This video has no audio track, so there is nothing to transcribe.')
    }
    const wav = projectFile(id, AUDIO_WAV)
    await job.step('audio', () => extractAudio(project.sourcePath, wav, duration, (f) => job.progress('audio', f), job.signal))

    const model: WhisperModel = project.language === 'en' ? settings.whisperModelEnglish : settings.whisperModelMulti
    const modelFile = await job.step('model', async () => {
      job.setStep('model', 'running', null, `${WHISPER_MODEL_INFO[model].label}`)
      const r = await ensureModel(model, (f, detail) => job.setStep('model', 'running', f, detail), job.signal)
      job.setStep('model', 'running', 1, r.downloaded ? `${WHISPER_MODEL_INFO[model].label} · downloaded` : WHISPER_MODEL_INFO[model].label)
      return r.path
    })

    const result = await job.step('transcribe', () =>
      transcribeWav({
        model: modelFile,
        wav,
        outBase: projectFile(id, 'whisper'),
        language: project.language,
        onProgress: (f) => job.progress('transcribe', f),
        signal: job.signal
      })
    )
    job.setStep('transcribe', 'done', 1, `${result.words.length} words${result.language ? ` · ${result.language}` : ''}`)

    const silences = await job.step('silence', () => detectSilence(wav, duration, job.signal))
    job.setStep('silence', 'done', 1, `${silences.length} pauses`)

    transcript = {
      version: 1,
      createdAt: new Date().toISOString(),
      requestedLanguage: project.language,
      language: result.language && result.language !== 'auto' ? result.language : project.language === 'auto' ? 'en' : project.language,
      model,
      durationSec: duration,
      words: result.words,
      silences
    }
    await writeJsonAtomic(projectFile(id, TRANSCRIPT_JSON), transcript)
  }

  const t = transcript
  await job.step('plan', async () => {
    job.setStep('plan', 'running', null)
    const { provider, reason } = await providerFromSettings(settings)
    const r = await generateEditPlan(
      t,
      duration,
      { ...FULL_OPTIONS, style: project.style, captionScript: project.captionScript, ...(reason ? { noProviderReason: reason } : {}) },
      provider,
      job.signal,
      (text) => job.setStep('plan', 'running', null, text)
    )
    const warnings = r.warnings
    const now = new Date().toISOString()
    await writePlanFile(id, { version: 1, createdAt: now, updatedAt: now, source: r.source, generatedBy: r.source, warnings, plan: r.plan })
    await mutateProject(id, (p) => ({ ...p, planSource: r.source, warnings }))
    const label = r.source === 'rules' ? 'Built-in rules' : r.source === 'gemini' ? 'Gemini' : 'Ollama'
    job.setStep('plan', 'done', 1, `${label} · ${r.plan.graphics.length - 1} graphics · ${r.plan.zooms.length} zooms`)
  })
}
