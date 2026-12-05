import { useMemo } from 'react'
import { create } from 'zustand'
import type { EditPlan, Graphic, Zoom } from '@shared/schemas/editplan'
import type { AiOptions, ProjectPatch, ProjectView } from '@shared/schemas/project'
import { mockEditPlan } from '@shared/mock/mockPlan'
import { buildTimeMap, type TimeMap } from '@shared/timemap'
import { call } from '../../lib/ipc'
import { useApp } from '../../store/app'

export type Selection =
  | { kind: 'graphic'; id: string }
  | { kind: 'zoom'; index: number }
  | { kind: 'segment'; index: number }
  | null

/**
 * Phase 1: the plan is mock data generated from the video's duration. The
 * sidebar's AI toggles filter it so their effect is visible. Later phases load
 * editplan.json instead.
 */
export function applyOptions(plan: EditPlan, o: AiOptions, duration: number): EditPlan {
  return {
    ...plan,
    keep: o.cutSilences ? plan.keep : [{ start: 0, end: duration }],
    zooms: o.autoZoom ? plan.zooms : [],
    graphics: plan.graphics.filter((g) => {
      if (g.type === 'emoji_pop') return o.brollEmojis && o.motionGraphics
      if (g.type === 'progress_bar' || g.type === 'cta') return true
      return o.motionGraphics
    })
  }
}

interface EditorState {
  project: ProjectView | null
  basePlan: EditPlan | null
  /** Source seconds. */
  currentTime: number
  playing: boolean
  selection: Selection
  load: (id: string) => Promise<void>
  reset: () => void
  setProject: (p: ProjectView) => void
  updateProject: (patch: ProjectPatch) => Promise<void>
  setTime: (t: number) => void
  setPlaying: (p: boolean) => void
  select: (s: Selection) => void
  updateGraphic: (id: string, patch: Partial<Omit<Graphic, 'id'>>) => void
  deleteGraphic: (id: string) => void
  updateZoom: (index: number, patch: Partial<Zoom>) => void
  deleteZoom: (index: number) => void
}

export const useEditor = create<EditorState>((set, get) => ({
  project: null,
  basePlan: null,
  currentTime: 0,
  playing: false,
  selection: null,

  load: async (id) => {
    const project = await call('projects:get', id)
    set({
      project,
      basePlan: mockEditPlan(project.video.durationSec, project.style),
      currentTime: 0,
      playing: false,
      selection: null
    })
  },

  reset: () => set({ project: null, basePlan: null, currentTime: 0, playing: false, selection: null }),

  setProject: (project) => set({ project }),

  updateProject: async (patch) => {
    const prev = get().project
    if (!prev) return
    // Optimistic update, reverted if saving fails.
    const optimistic: ProjectView = {
      ...prev,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.style !== undefined ? { style: patch.style } : {}),
      ...(patch.format !== undefined ? { format: patch.format } : {}),
      ...(patch.captionScript !== undefined ? { captionScript: patch.captionScript } : {}),
      options: { ...prev.options, ...patch.options }
    }
    set({ project: optimistic })
    if (patch.style !== undefined) {
      const bp = get().basePlan
      if (bp) set({ basePlan: { ...bp, captions: { ...bp.captions, style: patch.style } } })
    }
    try {
      set({ project: await call('projects:update', prev.id, patch) })
    } catch (err) {
      set({ project: prev })
      useApp.getState().toastError(err)
    }
  },

  setTime: (currentTime) => set({ currentTime }),
  setPlaying: (playing) => set({ playing }),
  select: (selection) => set({ selection }),

  updateGraphic: (id, patch) => {
    const bp = get().basePlan
    if (!bp) return
    set({
      basePlan: {
        ...bp,
        graphics: bp.graphics.map((g) => {
          if (g.id !== id) return g
          const next = { ...g, ...patch }
          if (next.end <= next.start) next.end = next.start + 0.1
          return next
        })
      }
    })
  },

  deleteGraphic: (id) => {
    const bp = get().basePlan
    if (!bp) return
    set({ basePlan: { ...bp, graphics: bp.graphics.filter((g) => g.id !== id) }, selection: null })
  },

  updateZoom: (index, patch) => {
    const bp = get().basePlan
    if (!bp) return
    set({ basePlan: { ...bp, zooms: bp.zooms.map((z, i) => (i === index ? { ...z, ...patch } : z)) } })
  },

  deleteZoom: (index) => {
    const bp = get().basePlan
    if (!bp) return
    set({ basePlan: { ...bp, zooms: bp.zooms.filter((_, i) => i !== index) }, selection: null })
  }
}))

export interface PlanView {
  plan: EditPlan
  map: TimeMap
  duration: number
}

/** The plan as currently shown (base plan filtered by the AI toggles). */
export function usePlan(): PlanView | null {
  const project = useEditor((s) => s.project)
  const basePlan = useEditor((s) => s.basePlan)
  return useMemo(() => {
    if (!project || !basePlan) return null
    const duration = project.video.durationSec
    const plan = applyOptions(basePlan, project.options, duration)
    return { plan, map: buildTimeMap(plan.keep, duration), duration }
  }, [project, basePlan])
}

// ---- playback controller (the <video> element lives in PhonePreview) ----

let video: HTMLVideoElement | null = null

export const playback = {
  attach(el: HTMLVideoElement | null): void {
    video = el
  },
  seek(t: number): void {
    const s = useEditor.getState()
    const max = s.project?.video.durationSec ?? 0
    const clamped = Math.max(0, Math.min(max, t))
    if (video) video.currentTime = clamped
    s.setTime(clamped)
  },
  toggle(): void {
    if (!video) return
    if (video.paused) void video.play().catch(() => undefined)
    else video.pause()
  },
  pause(): void {
    video?.pause()
  }
}
