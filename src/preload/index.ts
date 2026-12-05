import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { IpcChannel, IpcEnvelope, IpcEvent, IpcEvents, ReelcutApi } from '@shared/ipc-contract'
import { IPC_CHANNELS, IPC_EVENTS } from '@shared/ipc-channels'

const channels = new Set<string>(IPC_CHANNELS)
const events = new Set<string>(IPC_EVENTS)

// Errors lose their custom fields when crossing contextBridge, so invoke
// returns the { ok, data | error } envelope and the renderer unwraps it.
const api: ReelcutApi = {
  invoke(channel: IpcChannel, ...args: unknown[]) {
    if (!channels.has(channel)) {
      return Promise.resolve({
        ok: false,
        error: { code: 'INVALID_INPUT', message: `Blocked IPC channel: ${channel}` }
      } satisfies IpcEnvelope<never>)
    }
    return ipcRenderer.invoke(channel, ...args) as Promise<IpcEnvelope<never>>
  },
  on<E extends IpcEvent>(event: E, listener: (payload: IpcEvents[E]) => void) {
    if (!events.has(event)) throw new Error(`Blocked IPC event: ${event}`)
    const wrapped = (_e: Electron.IpcRendererEvent, payload: IpcEvents[E]): void => listener(payload)
    ipcRenderer.on(event, wrapped)
    return () => {
      ipcRenderer.removeListener(event, wrapped)
    }
  },
  getPathForFile(file: File) {
    return webUtils.getPathForFile(file)
  },
  platform: process.platform
}

contextBridge.exposeInMainWorld('reelcut', api)
