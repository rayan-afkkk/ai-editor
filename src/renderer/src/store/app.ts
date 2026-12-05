import { create } from 'zustand'
import type { JobSnapshot } from '@shared/jobs'
import type { ProjectSummary } from '@shared/schemas/project'
import { call, errorInfo } from '../lib/ipc'

export type Screen =
  | { name: 'home' }
  | { name: 'processing'; projectId: string; jobId: string }
  | { name: 'editor'; projectId: string }
  | { name: 'settings'; back: Exclude<Screen, { name: 'settings' }> }

export interface Toast {
  id: number
  kind: 'error' | 'info'
  title: string
  detail?: string
}

interface AppState {
  screen: Screen
  projects: ProjectSummary[]
  projectsLoaded: boolean
  jobs: Record<string, JobSnapshot>
  toasts: Toast[]
  navigate: (s: Screen) => void
  refreshProjects: () => Promise<void>
  upsertJob: (j: JobSnapshot) => void
  toast: (t: Omit<Toast, 'id'>) => void
  toastError: (err: unknown) => void
  dismissToast: (id: number) => void
}

let toastSeq = 0

export const useApp = create<AppState>((set, get) => ({
  screen: { name: 'home' },
  projects: [],
  projectsLoaded: false,
  jobs: {},
  toasts: [],

  navigate: (screen) => set({ screen }),

  refreshProjects: async () => {
    try {
      const projects = await call('projects:list')
      set({ projects, projectsLoaded: true })
    } catch (err) {
      set({ projectsLoaded: true })
      get().toastError(err)
    }
  },

  upsertJob: (j) => set((s) => ({ jobs: { ...s.jobs, [j.id]: j } })),

  toast: (t) => {
    const id = ++toastSeq
    set((s) => ({ toasts: [...s.toasts, { ...t, id }].slice(-4) }))
    setTimeout(() => get().dismissToast(id), t.kind === 'error' ? 9000 : 4000)
  },

  toastError: (err) => {
    const info = errorInfo(err)
    get().toast(
      info.detail === undefined
        ? { kind: 'error', title: info.title }
        : { kind: 'error', title: info.title, detail: info.detail }
    )
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}))
