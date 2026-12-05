import type { EditPlan } from '../schemas/editplan'
import type { AiOptions } from '../schemas/project'

/**
 * Applies the project's AI toggles to the stored plan. The stored plan keeps
 * everything, so switching a toggle off and on again loses nothing. Used by
 * the preview and by export.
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

/** A plan for a video that has no edit plan yet (e.g. transcription failed): the whole video, no captions. */
export function emptyPlan(duration: number, style: EditPlan['captions']['style']): EditPlan {
  return { keep: [{ start: 0, end: duration }], captions: { style, words: [] }, zooms: [], graphics: [] }
}
