import type { IpcChannel, IpcEvent } from './ipc-contract'

// Runtime allowlists used by the preload. `satisfies` keeps them in sync with the contract.
export const IPC_CHANNELS = [
  'projects:list',
  'projects:get',
  'projects:import',
  'projects:analyze',
  'projects:getPlan',
  'projects:savePlan',
  'projects:update',
  'projects:delete',
  'projects:rebuildProxy',
  'projects:revealSource',
  'jobs:get',
  'jobs:cancel',
  'dialog:openVideo',
  'dialog:chooseFolder',
  'settings:get',
  'settings:update',
  'settings:setGeminiKey',
  'settings:testLlm',
  'system:info'
] as const satisfies readonly IpcChannel[]

export const IPC_EVENTS = ['job:update'] as const satisfies readonly IpcEvent[]

// Compile-time check that every channel in the contract is listed above.
type Missing = Exclude<IpcChannel, (typeof IPC_CHANNELS)[number]>
const _exhaustive: Missing extends never ? true : Missing = true
void _exhaustive
