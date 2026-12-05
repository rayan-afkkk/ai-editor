import type { ReactNode } from 'react'
import { Scissors, Shapes, Sparkles, ZoomIn } from 'lucide-react'
import type { CaptionStyle } from '@shared/schemas/editplan'
import type { AiOptions, Format } from '@shared/schemas/project'
import { Toggle } from '../../components/ui'
import { STYLE_LABEL } from '../../lib/format'
import { useEditor, usePlan } from './editorStore'

const STYLES: { id: CaptionStyle; sample: ReactNode }[] = [
  { id: 'bold', sample: <><b>BIG</b> WORDS</> },
  { id: 'clean', sample: 'Clean' },
  { id: 'hype', sample: 'HYPE!' },
  { id: 'podcast', sample: 'podcast' }
]

const TOGGLES: { key: keyof AiOptions; label: string; icon: ReactNode }[] = [
  { key: 'cutSilences', label: 'Cut silences & fillers', icon: <Scissors /> },
  { key: 'autoZoom', label: 'Auto zoom', icon: <ZoomIn /> },
  { key: 'motionGraphics', label: 'Motion graphics', icon: <Shapes /> },
  { key: 'brollEmojis', label: 'B-roll & emojis', icon: <Sparkles /> }
]

export function Sidebar(): ReactNode {
  const project = useEditor((s) => s.project)
  const planMeta = useEditor((s) => s.planMeta)
  const updateProject = useEditor((s) => s.updateProject)
  const pv = usePlan()
  if (!project || !pv) return <aside className="ed-side" />

  const { plan, map, duration } = pv
  let cuts = Math.max(0, plan.keep.length - 1)
  const first = plan.keep[0]
  const last = plan.keep[plan.keep.length - 1]
  if (first && first.start > 0.01) cuts++
  if (last && last.end < duration - 0.01) cuts++
  const graphics = plan.graphics.filter((g) => g.type !== 'progress_bar').length

  return (
    <aside className="ed-side">
      <section>
        <div className="section-title">Caption style</div>
        <div className="style-grid">
          {STYLES.map((s) => (
            <button
              key={s.id}
              className={`style-card${project.style === s.id ? ' active' : ''}`}
              onClick={() => void updateProject({ style: s.id })}
            >
              <span className={`sample ${s.id}`}>{s.sample}</span>
              <span className="name">{STYLE_LABEL[s.id]}</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="section-title">AI options</div>
        {TOGGLES.map((t) => (
          <Toggle
            key={t.key}
            label={t.label}
            icon={t.icon}
            checked={project.options[t.key]}
            onChange={(v) => void updateProject({ options: { [t.key]: v } })}
          />
        ))}
      </section>

      <section>
        <div className="section-title">Format</div>
        <select
          className="select"
          value={project.format}
          onChange={(e) => void updateProject({ format: e.target.value as Format })}
        >
          <option value="9:16">9:16 · Reels, Shorts, TikTok</option>
          <option value="1:1">1:1 · Square feed post</option>
          <option value="16:9">16:9 · Landscape</option>
        </select>
      </section>

      <section>
        <div className="section-title">AI edit plan</div>
        <div className="plan-stats">
          <div className="stat lime">
            <div className="v mono">{cuts}</div>
            <div className="k">cuts</div>
          </div>
          <div className="stat lime">
            <div className="v mono">{map.removed.toFixed(1)}s</div>
            <div className="k">removed</div>
          </div>
          <div className="stat violet">
            <div className="v mono">{plan.zooms.length}</div>
            <div className="k">zooms</div>
          </div>
          <div className="stat orange">
            <div className="v mono">{graphics}</div>
            <div className="k">graphics</div>
          </div>
        </div>
        <div className="mock-note">
          {!planMeta
            ? 'No edit plan yet: the video plays uncut.'
            : `${planMeta.generatedBy === 'rules' ? 'Made with the built-in rules' : `Planned by ${planMeta.generatedBy === 'gemini' ? 'Gemini' : 'Ollama'}`}${planMeta.source === 'user' ? ', then edited by you' : ''}. Toggles above hide parts without losing them.`}
        </div>
      </section>
    </aside>
  )
}
