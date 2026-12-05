import { z } from 'zod'

/**
 * The EditPlan is the single description of an edit. Every time in it is in
 * SOURCE seconds (the original video's timeline); use `timemap.ts` to convert
 * to output time after the cuts.
 */

const seconds = z.number().finite().nonnegative()

export const CaptionStyleSchema = z.enum(['bold', 'clean', 'hype', 'podcast'])
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>

export const RangeSchema = z
  .object({ start: seconds, end: seconds })
  .refine((r) => r.end > r.start, { message: 'end must be greater than start' })
export type Range = z.infer<typeof RangeSchema>

export const CaptionWordSchema = z
  .object({
    text: z.string().min(1),
    start: seconds,
    end: seconds,
    highlight: z.boolean().optional()
  })
  .refine((w) => w.end >= w.start, { message: 'word end must not be before its start' })
export type CaptionWord = z.infer<typeof CaptionWordSchema>

export const ZoomSchema = z.object({
  at: seconds,
  duration: z.number().finite().positive().max(10),
  scale: z.number().finite().min(1).max(1.6)
})
export type Zoom = z.infer<typeof ZoomSchema>

export const GraphicTypeSchema = z.enum([
  'pop_caption',
  'label_tag',
  'emoji_pop',
  'lower_third',
  'progress_bar',
  'cta'
])
export type GraphicType = z.infer<typeof GraphicTypeSchema>

export const GraphicPositionSchema = z.enum(['top', 'center', 'bottom'])
export type GraphicPosition = z.infer<typeof GraphicPositionSchema>

export const GraphicSchema = z
  .object({
    id: z.string().min(1),
    type: GraphicTypeSchema,
    start: seconds,
    end: seconds,
    text: z.string().optional(),
    emoji: z.string().optional(),
    position: GraphicPositionSchema.optional()
  })
  .refine((g) => g.end > g.start, { message: 'graphic end must be greater than start' })
export type Graphic = z.infer<typeof GraphicSchema>

export const EditPlanSchema = z.object({
  keep: z.array(RangeSchema).min(1, 'keep must contain at least one segment'),
  captions: z.object({
    style: CaptionStyleSchema,
    words: z.array(CaptionWordSchema)
  }),
  zooms: z.array(ZoomSchema),
  graphics: z.array(GraphicSchema),
  hook: z.object({ text: z.string().min(1) }).optional(),
  cta: z.object({ text: z.string().min(1) }).optional()
})
export type EditPlan = z.infer<typeof EditPlanSchema>

export type ValidateResult =
  | { ok: true; plan: EditPlan; warnings: string[] }
  | { ok: false; errors: string[] }

const EPS = 1e-6

/**
 * Parses an unknown value (e.g. LLM output) into a clean EditPlan.
 *
 * Structural problems (missing fields, wrong types, end <= start) are errors.
 * Fixable problems are repaired and reported as warnings:
 *  - keep segments are sorted, merged when overlapping/touching and clamped to the source duration
 *  - words, zooms and graphics outside the source duration are dropped or clamped
 *  - duplicate graphic ids are renamed
 */
export function validateEditPlan(raw: unknown, sourceDuration: number): ValidateResult {
  const parsed = EditPlanSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    }
  }
  if (!(sourceDuration > 0)) {
    return { ok: false, errors: ['source duration must be greater than 0'] }
  }

  const plan = parsed.data
  const warnings: string[] = []

  // keep: clamp, sort, merge
  const clamped = plan.keep
    .map((r) => ({ start: Math.max(0, r.start), end: Math.min(sourceDuration, r.end) }))
    .filter((r) => r.end - r.start > EPS)
  if (clamped.length !== plan.keep.length) warnings.push('dropped keep segments outside the video')
  clamped.sort((a, b) => a.start - b.start)
  const keep: Range[] = []
  for (const r of clamped) {
    const last = keep[keep.length - 1]
    if (last && r.start <= last.end + EPS) {
      if (r.end > last.end) last.end = r.end
      warnings.push(`merged overlapping keep segments near ${r.start.toFixed(2)}s`)
    } else {
      keep.push({ ...r })
    }
  }
  if (keep.length === 0) {
    return { ok: false, errors: ['keep: no segment lies inside the video duration'] }
  }

  const words = plan.captions.words.filter((w) => w.start < sourceDuration)
  if (words.length !== plan.captions.words.length) warnings.push('dropped caption words past the end')
  for (const w of words) w.end = Math.min(w.end, sourceDuration)
  words.sort((a, b) => a.start - b.start)

  const zooms = plan.zooms.filter((z) => z.at < sourceDuration).sort((a, b) => a.at - b.at)
  if (zooms.length !== plan.zooms.length) warnings.push('dropped zooms past the end')

  const seen = new Set<string>()
  const graphics = plan.graphics
    .filter((g) => g.start < sourceDuration)
    .map((g) => {
      let id = g.id
      let n = 2
      while (seen.has(id)) id = `${g.id}-${n++}`
      if (id !== g.id) warnings.push(`renamed duplicate graphic id "${g.id}" to "${id}"`)
      seen.add(id)
      return { ...g, id, end: Math.min(g.end, sourceDuration) }
    })
    .sort((a, b) => a.start - b.start)
  if (graphics.length !== plan.graphics.length) warnings.push('dropped graphics past the end')

  return {
    ok: true,
    plan: { ...plan, keep, captions: { ...plan.captions, words }, zooms, graphics },
    warnings
  }
}
