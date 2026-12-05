import type { AppErrorCode } from '@shared/errors'
import type { IpcArgs, IpcChannel, IpcEvent, IpcEvents, IpcReturn } from '@shared/ipc-contract'

export class IpcError extends Error {
  readonly code: AppErrorCode
  readonly detail: string | undefined
  constructor(code: AppErrorCode, message: string, detail?: string) {
    super(message)
    this.name = 'IpcError'
    this.code = code
    this.detail = detail
  }
}

/** Calls the main process and unwraps the result, throwing IpcError on failure. */
export async function call<C extends IpcChannel>(channel: C, ...args: IpcArgs<C>): Promise<IpcReturn<C>> {
  const env = await window.reelcut.invoke(channel, ...args)
  if (env.ok) return env.data
  throw new IpcError(env.error.code, env.error.message, env.error.detail)
}

export function onEvent<E extends IpcEvent>(event: E, listener: (payload: IpcEvents[E]) => void): () => void {
  return window.reelcut.on(event, listener)
}

export function errorInfo(err: unknown): { title: string; detail?: string; code?: AppErrorCode } {
  if (err instanceof IpcError) {
    return err.detail === undefined
      ? { title: err.message, code: err.code }
      : { title: err.message, detail: err.detail, code: err.code }
  }
  if (err instanceof Error) return { title: err.message }
  return { title: String(err) }
}
