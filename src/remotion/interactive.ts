import { createContext, useContext } from 'react'

/** Editor-only hooks into the composition (click to select). Absent when exporting. */
export interface Interactive {
  selectedId: string | null
  onSelect: (id: string) => void
}

export const InteractiveContext = createContext<Interactive | null>(null)

export function useInteractive(): Interactive | null {
  return useContext(InteractiveContext)
}
