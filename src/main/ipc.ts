import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { AppError, toErrorPayload } from '@shared/errors'
import type { IpcArgs, IpcChannel, IpcEnvelope, IpcReturn } from '@shared/ipc-contract'
import { ProjectIdSchema, ProjectPatchSchema, SUPPORTED_VIDEO_EXTENSIONS } from '@shared/schemas/project'
import { SettingsPatchSchema } from '@shared/schemas/settings'
import { resolveBinaries } from './ffmpeg/binaries'
import { projectsDir } from './paths'
import { deleteProject, listProjects, loadProject, toView, updateProject } from './projects'
import { getSettingsView, setGeminiKey, updateSettings } from './settings'
import { cancelProjectJobs, getJob, isProjectBusy } from './pipeline/jobs'
import { importVideo, rebuildProxy } from './pipeline/import'

/** Only accept IPC from our own app pages, never from a navigated-away or embedded frame. */
function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? ''
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  return url.startsWith('file://') || (devUrl !== undefined && url.startsWith(devUrl))
}

/**
 * Registers a handler whose arguments are validated with a zod tuple at
 * runtime (the renderer is untrusted) and whose result is wrapped in an
 * envelope so AppError codes survive the IPC boundary.
 */
function handle<C extends IpcChannel>(
  channel: C,
  argsSchema: z.ZodType<IpcArgs<C>>,
  fn: (args: IpcArgs<C>, event: IpcMainInvokeEvent) => Promise<IpcReturn<C>>
): void {
  ipcMain.handle(channel, async (event, ...raw: unknown[]): Promise<IpcEnvelope<IpcReturn<C>>> => {
    try {
      if (!isTrustedSender(event)) throw new AppError('INVALID_INPUT', 'Untrusted sender')
      const parsed = argsSchema.safeParse(raw)
      if (!parsed.success) {
        throw new AppError('INVALID_INPUT', `Invalid arguments for ${channel}`, parsed.error.message)
      }
      return { ok: true, data: await fn(parsed.data, event) }
    } catch (err) {
      const payload = toErrorPayload(err)
      if (payload.code === 'UNKNOWN') console.error(`[ipc ${channel}]`, err)
      return { ok: false, error: payload }
    }
  })
}

export function registerIpc(): void {
  handle('projects:list', z.tuple([]), async () => listProjects(isProjectBusy))

  handle('projects:get', z.tuple([ProjectIdSchema]), async ([id]) => toView(await loadProject(id)))

  handle('projects:import', z.tuple([z.string().min(1)]), async ([path]) => {
    const { project, jobId } = await importVideo(path)
    return { project: await toView(project), jobId }
  })

  handle('projects:update', z.tuple([ProjectIdSchema, ProjectPatchSchema]), async ([id, patch]) =>
    toView(await updateProject(id, patch))
  )

  handle('projects:delete', z.tuple([ProjectIdSchema]), async ([id]) => {
    cancelProjectJobs(id)
    await deleteProject(id)
  })

  handle('projects:rebuildProxy', z.tuple([ProjectIdSchema]), async ([id]) => rebuildProxy(id))

  handle('projects:revealSource', z.tuple([ProjectIdSchema]), async ([id]) => {
    shell.showItemInFolder((await loadProject(id)).sourcePath)
  })

  handle('jobs:get', z.tuple([z.string()]), async ([id]) => {
    const job = getJob(id)
    return job ? structuredClone(job.snapshot) : null
  })

  handle('jobs:cancel', z.tuple([z.string()]), async ([id]) => {
    getJob(id)?.cancel()
  })

  handle('dialog:openVideo', z.tuple([]), async (_args, event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const opts: Electron.OpenDialogOptions = {
      title: 'Import a video',
      properties: ['openFile'],
      filters: [{ name: 'Videos', extensions: [...SUPPORTED_VIDEO_EXTENSIONS] }]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })

  handle('dialog:chooseFolder', z.tuple([]), async (_args, event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const opts: Electron.OpenDialogOptions = {
      title: 'Choose output folder',
      properties: ['openDirectory', 'createDirectory']
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })

  handle('settings:get', z.tuple([]), async () => getSettingsView())

  handle('settings:update', z.tuple([SettingsPatchSchema]), async ([patch]) => {
    await updateSettings(patch)
    return getSettingsView()
  })

  handle('settings:setGeminiKey', z.tuple([z.string().max(500).nullable()]), async ([key]) => {
    await setGeminiKey(key)
    return getSettingsView()
  })

  handle('system:info', z.tuple([]), async () => {
    const b = resolveBinaries()
    return {
      platform: process.platform,
      appVersion: app.getVersion(),
      ffmpeg: { ok: b.ffmpeg !== null, path: b.ffmpeg?.path ?? null, version: b.ffmpeg?.version ?? null },
      ffprobe: { ok: b.ffprobe !== null, path: b.ffprobe?.path ?? null, version: b.ffprobe?.version ?? null },
      projectsDir: projectsDir()
    }
  })
}
