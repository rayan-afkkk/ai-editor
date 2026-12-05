import { z } from 'zod'
import { EditPlanSchema } from './editplan'

export const PlanSourceSchema = z.enum(['gemini', 'ollama', 'rules', 'user'])
export type PlanSource = z.infer<typeof PlanSourceSchema>

/**
 * editplan.json. `plan` is the full plan; the project's AI toggles (cut
 * silences, zooms, graphics, emojis) are applied on top when previewing and
 * exporting, so switching one off and on never loses anything.
 */
export const PlanFileSchema = z.object({
  version: z.literal(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Who made the plan; becomes 'user' after a manual edit. */
  source: PlanSourceSchema,
  /** Who made the original plan. */
  generatedBy: z.enum(['gemini', 'ollama', 'rules']),
  warnings: z.array(z.string()),
  plan: EditPlanSchema
})
export type PlanFile = z.infer<typeof PlanFileSchema>
