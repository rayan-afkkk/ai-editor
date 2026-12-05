import { useMemo } from 'react'
import { create } from 'zustand'
import type { EditPlan, Graphic, Zoom } from '@shared/schemas/editplan'
import type { ProjectPatch, ProjectView } from '@shared/schemas/project'
import type { PlanFile } from '@shared/schemas/planfile'
import { applyOptions, emptyPlan } from '@shared/plan/options'
import { buildTimeMap, sourceToOutputClamped, type TimeMap } from '@shared/timemap'
import { REEL_FPS } from '../../../../remotion/ReelComposition'
import { call } from '../../lib/ipc'
import { useApp } from '../../store/app'

export type Selection =
  | { kind: 'graphic'; id: string }
  | { kind: 'zoom'; index: number }
  | { kind: 'segment'; index: number }
  | null

export { applyOptions }

export type PlanMeta = Pick<PlanFile, 'source' | 'generatedBy' | 'warnings' | 'updatedAt'>

type SaveState = 'saved' | 'saving' | 'unsaved' | 'error'

interface EditorState {
  project: ProjectView | null
  /** The full stored plan (editplan.json); the AI toggles filter it for display. */
  basePlan: EditPlan | null
  /** null = this project has no edit plan yet. */
  planMeta: PlanMeta | null
  saveState: SaveState
  /** Source seconds (drives the timeline playhead). */
  currentTime: number
  /** Output frame shown in the preview. */
  outFrame: number
  playing: boolean
  selection: Selection
  load: (id: string) => Promise<void>
  /** Reloads editplan.json and the project after a re-run. */
  reloadPlan: () => Promise<void>
  reset: () => void
  /** Replaces the plan and saves it (debounced). */
  commitPlan: (plan: EditPlan) => void
  flushSave: () => Promise<void>
  setProject: (p: ProjectView) => void
  updateProject: (patch: ProjectPatch) => Promise<void>
  setTime: (t: number) => void
  setOutFrame: (f: number) => void
  setPlaying: (p: boolean) => void
  select: (s: Selection) => void
  updateGraphic: (id: string, patch: Partial<Omit<Graphic, 'id'>>) => void
  deleteGraphic: (id: string) => void
  updateZoom: (index: number, patch: Partial<Zoom>) => void
  deleteZoom: (index: number) => void
}

const SAVE_DELAY_MS = 600
let saveTimer: ReturnType<typeof setTimeout> | null = null
let saveChain: Promise<void> = Promise.resolve()

export const useEditor = create<EditorState>((set, get) => ({
  project: null,
  basePlan: null,
  planMeta: null,
  saveState: 'saved',
  currentTime: 0,
  outFrame: 0,
  playing: false,
  selection: null,

  load: async (id) => {
    await get().flushSave()
    const [project, file] = await Promise.all([call('projects:get', id), call('projects:getPlan', id)])
    set({
      project,
      basePlan: file ? { ...file.plan, captions: { ...file.plan.captions, style: project.style } } : emptyPlan(project.video.durationSec, project.style),
      planMeta: file ? { source: file.source, generatedBy: file.generatedBy, warnings: file.warnings, updatedAt: file.updatedAt } : null,
      saveState: 'saved',
      currentTime: 0,
      playing: false,
      selection: null
    })
  },

  reloadPlan: async () => {
    const id = get().project?.id
    if (!id) return
    const [project, file] = await Promise.all([call('projects:get', id), call('projects:getPlan', id)])
    if (get().project?.id !== id) return
    set({
      project,
      ...(file
        ? {
            basePlan: { ...file.plan, captions: { ...file.plan.captions, style: project.style } },
            planMeta: { source: file.source, generatedBy: file.generatedBy, warnings: file.warnings, updatedAt: file.updatedAt }
          }
        : {}),
      saveState: 'saved',
      selection: null
    })
  },

  reset: () => {
    void get().flushSave()
    set({ project: null, basePlan: null, planMeta: null, saveState: 'saved', currentTime: 0, outFrame: 0, playing: false, selection: null })
  },

  commitPlan: (plan) => {
    set({ basePlan: plan, saveState: 'unsaved' })
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void get().flushSave(), SAVE_DELAY_MS)
  },

  flushSave: async () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    const { project, basePlan, saveState } = get()
    if (!project || !basePlan || saveState !== 'unsaved') return saveChain
    const id = project.id
    set({ saveState: 'saving' })
    saveChain = saveChain.then(async () => {
      try {
        const file = await call('projects:savePlan', id, basePlan)
        if (get().project?.id === id && get().basePlan === basePlan) {
          set({ saveState: 'saved', planMeta: { source: file.source, generatedBy: file.generatedBy, warnings: file.warnings, updatedAt: file.updatedAt } })
        }
      } catch (err) {
        if (get().project?.id === id) set({ saveState: 'error' })
        useApp.getState().toastError(err)
      }
    })
    return saveChain
  },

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
      ...(patch.language !== undefined ? { language: patch.language } : {}),
      options: { ...prev.options, ...patch.options }
    }
    set({ project: optimistic })
    if (patch.style !== undefined) {
      const bp = get().basePlan
      if (bp && get().planMeta) get().commitPlan({ ...bp, captions: { ...bp.captions, style: patch.style } })
      else if (bp) set({ basePlan: { ...bp, captions: { ...bp.captions, style: patch.style } } })
    }
    try {
      set({ project: await call('projects:update', prev.id, patch) })
    } catch (err) {
      set({ project: prev })
      useApp.getState().toastError(err)
    }
  },

  setTime: (currentTime) => set({ currentTime }),
  setOutFrame: (outFrame) => set({ outFrame }),
  setPlaying: (playing) => set({ playing }),
  select: (selection) => set({ selection }),

  updateGraphic: (id, patch) => {
    const bp = get().basePlan
    if (!bp) return
    get().commitPlan({
      ...bp,
      graphics: bp.graphics.map((g) => {
        if (g.id !== id) return g
        const next = { ...g, ...patch }
        if (next.end <= next.start) next.end = next.start + 0.1
        return next
      })
    })
  },

  deleteGraphic: (id) => {
    const bp = get().basePlan
    if (!bp) return
    set({ selection: null })
    get().commitPlan({ ...bp, graphics: bp.graphics.filter((g) => g.id !== id) })
  },

  updateZoom: (index, patch) => {
    const bp = get().basePlan
    if (!bp) return
    get().commitPlan({ ...bp, zooms: bp.zooms.map((z, i) => (i === index ? { ...z, ...patch } : z)) })
  },

  deleteZoom: (index) => {
    const bp = get().basePlan
    if (!bp) return
    set({ selection: null })
    get().commitPlan({ ...bp, zooms: bp.zooms.filter((_, i) => i !== index) })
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

// ---- playback controller (the Remotion Player lives in PhonePreview) ----

interface PlayerLike {
  play(): void
  pause(): void
  toggle(): void
  seekTo(frame: number): void
  isPlaying(): boolean
}

let player: PlayerLike | null = null
let getMap: () => TimeMap | null = () => null

export const playback = {
  attach(p: PlayerLike | null, mapGetter: () => TimeMap | null): void {
    player = p
    getMap = mapGetter
  },
  /** Seek to a SOURCE time; cut moments snap forward to the next kept clip. */
  seek(t: number): void {
    const s = useEditor.getState()
    const max = s.project?.video.durationSec ?? 0
    const clamped = Math.max(0, Math.min(max, t))
    const map = getMap()
    s.setTime(clamped)
    if (player && map) {
      const frame = Math.round(sourceToOutputClamped(map, clamped) * REEL_FPS)
      player.seekTo(Math.min(frame, Math.max(0, Math.round(map.outputDuration * REEL_FPS) - 1)))
    }
  },
  seekOutput(frame: number): void {
    player?.seekTo(frame)
  },
  toggle(): void {
    player?.toggle()
  },
  pause(): void {
    player?.pause()
  }
}
