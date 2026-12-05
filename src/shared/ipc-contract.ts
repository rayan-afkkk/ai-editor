import type { AppErrorPayload } from './errors'
import type { JobSnapshot } from './jobs'
import type { EditPlan } from './schemas/editplan'
import type { PlanFile } from './schemas/planfile'
import type { ProjectPatch, ProjectSummary, ProjectView, SpokenLanguage } from './schemas/project'
import type { SettingsPatch, SettingsView } from './schemas/settings'

/**
 * Every renderer -> main call. The preload exposes exactly these channels and
 * the main process registers exactly these handlers.
 */
export interface IpcChannels {
  'projects:list': { args: []; result: ProjectSummary[] }
  'projects:get': { args: [id: string]; result: ProjectView }
  'projects:import': { args: [filePath: string, language: SpokenLanguage]; result: { project: ProjectView; jobId: string } }
  /** Re-transcribe ('transcribe', e.g. after a language change) or re-run the AI plan ('plan'). */
  'projects:analyze': { args: [id: string, from: 'transcribe' | 'plan']; result: { jobId: string } }
  'projects:getPlan': { args: [id: string]; result: PlanFile | null }
  'projects:savePlan': { args: [id: string, plan: EditPlan]; result: PlanFile }
  'projects:update': { args: [id: string, patch: ProjectPatch]; result: ProjectView }
  'projects:delete': { args: [id: string]; result: void }
  'projects:rebuildProxy': { args: [id: string]; result: { jobId: string } }
  'projects:revealSource': { args: [id: string]; result: void }
  'jobs:get': { args: [jobId: string]; result: JobSnapshot | null }
  'jobs:cancel': { args: [jobId: string]; result: void }
  'dialog:openVideo': { args: []; result: string | null }
  'dialog:chooseFolder': { args: []; result: string | null }
  'settings:get': { args: []; result: SettingsView }
  'settings:update': { args: [patch: SettingsPatch]; result: SettingsView }
  'settings:setGeminiKey': { args: [key: string | null]; result: SettingsView }
  /** Sends a tiny request to the chosen AI provider; resolves with a success message. */
  'settings:testLlm': { args: []; result: string }
  'system:info': { args: []; result: SystemInfo }
}

export type IpcChannel = keyof IpcChannels
export type IpcArgs<C extends IpcChannel> = IpcChannels[C]['args']
export type IpcReturn<C extends IpcChannel> = IpcChannels[C]['result']

/** Every main -> renderer event. */
export interface IpcEvents {
  'job:update': JobSnapshot
}
export type IpcEvent = keyof IpcEvents

export type Platform = 'aix' | 'android' | 'darwin' | 'freebsd' | 'haiku' | 'linux' | 'openbsd' | 'sunos' | 'win32' | 'cygwin' | 'netbsd'

/** Handlers return this envelope so typed errors survive the IPC boundary. */
export type IpcEnvelope<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload }

export interface SystemInfo {
  platform: Platform
  appVersion: string
  ffmpeg: { ok: boolean; path: string | null; version: string | null }
  ffprobe: { ok: boolean; path: string | null; version: string | null }
  whisper: { ok: boolean; path: string | null }
  /** Whisper models already downloaded. */
  models: string[]
  projectsDir: string
}

/** The API exposed on `window.reelcut` by the preload script. */
export interface ReelcutApi {
  /** Raw call; returns the envelope. Renderer code should use `call()` from lib/ipc instead. */
  invoke<C extends IpcChannel>(channel: C, ...args: IpcArgs<C>): Promise<IpcEnvelope<IpcReturn<C>>>
  on<E extends IpcEvent>(event: E, listener: (payload: IpcEvents[E]) => void): () => void
  /** Absolute path of a dropped File (Electron removed File.path). */
  getPathForFile(file: File): string
  platform: Platform
}
