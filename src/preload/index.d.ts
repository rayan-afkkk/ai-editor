import type { ReelcutApi } from '../shared/ipc-contract'

declare global {
  interface Window {
    reelcut: ReelcutApi
  }
}

export {}
