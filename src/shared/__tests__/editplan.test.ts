import { describe, expect, it } from 'vitest'
import { EditPlanSchema, validateEditPlan, type EditPlan } from '../schemas/editplan'
import { mockEditPlan } from '../mock/mockPlan'

const base: EditPlan = {
  keep: [{ start: 0, end: 5 }],
  captions: { style: 'bold', words: [{ text: 'hi', start: 0.1, end: 0.4 }] },
  zooms: [{ at: 1, duration: 1, scale: 1.2 }],
  graphics: [{ id: 'a', type: 'emoji_pop', start: 1, end: 2, emoji: '🔥' }],
  hook: { text: 'Hook' },
  cta: { text: 'LINK IN BIO' }
}

const clone = (): EditPlan => structuredClone(base)

describe('EditPlanSchema', () => {
  it('accepts a valid plan', () => {
    expect(EditPlanSchema.safeParse(base).success).toBe(true)
  })

  it('accepts a plan without hook and cta', () => {
    const p: Partial<EditPlan> = clone()
    delete p.hook
    delete p.cta
    expect(EditPlanSchema.safeParse(p).success).toBe(true)
  })

  it.each([
    ['missing keep', (p: Record<string, unknown>) => delete p['keep']],
    ['empty keep', (p: Record<string, unknown>) => (p['keep'] = [])],
    ['keep end before start', (p: Record<string, unknown>) => (p['keep'] = [{ start: 3, end: 1 }])],
    ['negative time', (p: Record<string, unknown>) => (p['keep'] = [{ start: -1, end: 1 }])],
    ['string time', (p: Record<string, unknown>) => (p['keep'] = [{ start: '0', end: 1 }])],
    ['NaN time', (p: Record<string, unknown>) => (p['keep'] = [{ start: NaN, end: 1 }])],
    ['unknown caption style', (p: Record<string, unknown>) => ((p['captions'] as { style: string }).style = 'fancy')],
    ['unknown graphic type', (p: Record<string, unknown>) => ((p['graphics'] as { type: string }[])[0]!.type = 'sticker')],
    ['zoom scale too big', (p: Record<string, unknown>) => ((p['zooms'] as { scale: number }[])[0]!.scale = 3)],
    ['zoom scale below 1', (p: Record<string, unknown>) => ((p['zooms'] as { scale: number }[])[0]!.scale = 0.8)],
    ['zero zoom duration', (p: Record<string, unknown>) => ((p['zooms'] as { duration: number }[])[0]!.duration = 0)],
    ['empty hook text', (p: Record<string, unknown>) => (p['hook'] = { text: '' })],
    ['graphic without id', (p: Record<string, unknown>) => ((p['graphics'] as { id: string }[])[0]!.id = '')],
    ['bad position', (p: Record<string, unknown>) => ((p['graphics'] as { position: string }[])[0]!.position = 'left')]
  ])('rejects %s', (_name, mutate) => {
    const p = clone() as unknown as Record<string, unknown>
    mutate(p)
    expect(EditPlanSchema.safeParse(p).success).toBe(false)
  })

  it('rejects non-objects', () => {
    expect(EditPlanSchema.safeParse(null).success).toBe(false)
    expect(EditPlanSchema.safeParse('{"keep":[]}').success).toBe(false)
  })
})

describe('validateEditPlan', () => {
  it('returns readable errors with paths for invalid plans', () => {
    const r = validateEditPlan({ ...clone(), keep: [{ start: 2, end: 1 }] }, 10)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/keep\.0: end must be greater than start/)
  })

  it('sorts and merges overlapping keep segments', () => {
    const r = validateEditPlan(
      { ...clone(), keep: [{ start: 6, end: 8 }, { start: 0, end: 2 }, { start: 1.5, end: 3 }, { start: 3, end: 4 }] },
      10
    )
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.plan.keep).toEqual([{ start: 0, end: 4 }, { start: 6, end: 8 }])
      expect(r.warnings.length).toBeGreaterThan(0)
    }
  })

  it('clamps keep segments to the source duration', () => {
    const r = validateEditPlan({ ...clone(), keep: [{ start: 2, end: 50 }, { start: 60, end: 70 }] }, 10)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.plan.keep).toEqual([{ start: 2, end: 10 }])
  })

  it('fails when no keep segment lies inside the video', () => {
    const r = validateEditPlan({ ...clone(), keep: [{ start: 20, end: 30 }] }, 10)
    expect(r.ok).toBe(false)
  })

  it('drops items past the end and renames duplicate graphic ids', () => {
    const p = clone()
    p.graphics = [
      { id: 'x', type: 'label_tag', start: 1, end: 2, text: 'A' },
      { id: 'x', type: 'label_tag', start: 3, end: 20, text: 'B' },
      { id: 'y', type: 'label_tag', start: 15, end: 16, text: 'C' }
    ]
    p.zooms = [{ at: 12, duration: 1, scale: 1.2 }]
    const r = validateEditPlan(p, 10)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.plan.graphics.map((g) => g.id)).toEqual(['x', 'x-2'])
      expect(r.plan.graphics[1]!.end).toBe(10)
      expect(r.plan.zooms).toEqual([])
    }
  })

  it('does not mutate its input', () => {
    const input = { ...clone(), keep: [{ start: 4, end: 5 }, { start: 0, end: 1 }] }
    const snapshot = structuredClone(input)
    validateEditPlan(input, 10)
    expect(input).toEqual(snapshot)
  })

  it('rejects a non-positive source duration', () => {
    expect(validateEditPlan(clone(), 0).ok).toBe(false)
  })
})

describe('mockEditPlan', () => {
  it.each([3, 12.5, 47, 95.3, 600])('produces a valid plan for %ss', (d) => {
    const r = validateEditPlan(mockEditPlan(d), d)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.warnings).toEqual([])
  })
})
