import type { ReactNode } from 'react'
import { FolderOpen, MousePointerClick, Trash } from 'lucide-react'
import type { GraphicPosition, GraphicType } from '@shared/schemas/editplan'
import { LANGUAGE_LABEL, type CaptionScript, type SpokenLanguage } from '@shared/schemas/project'
import { rerun } from './actions'
import { Field } from '../../components/ui'
import { call } from '../../lib/ipc'
import { formatBytes, formatDuration, formatPrecise } from '../../lib/format'
import { useApp } from '../../store/app'
import { useEditor, usePlan } from './editorStore'

const TYPE_LABEL: Record<GraphicType, string> = {
  pop_caption: 'Pop caption',
  label_tag: 'Label tag',
  emoji_pop: 'Emoji pop',
  lower_third: 'Lower third',
  progress_bar: 'Progress bar',
  cta: 'Call to action'
}

function NumberField(props: { label: string; value: number; step?: number; min?: number; max?: number; onChange: (v: number) => void }): ReactNode {
  return (
    <Field label={props.label}>
      <input
        className="input mono"
        type="number"
        step={props.step ?? 0.1}
        min={props.min}
        max={props.max}
        value={Number(props.value.toFixed(2))}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (Number.isFinite(v)) props.onChange(v)
        }}
      />
    </Field>
  )
}

export function Inspector(): ReactNode {
  const selection = useEditor((s) => s.selection)
  const project = useEditor((s) => s.project)
  const { updateGraphic, deleteGraphic, updateZoom, deleteZoom, updateProject } = useEditor.getState()
  const pv = usePlan()
  const toastError = useApp((s) => s.toastError)
  if (!project || !pv) return <aside className="ed-inspect" />
  const dur = pv.duration

  if (selection?.kind === 'graphic') {
    const g = pv.plan.graphics.find((x) => x.id === selection.id)
    if (g) {
      const hasText = g.type !== 'emoji_pop' && g.type !== 'progress_bar'
      return (
        <aside className="ed-inspect">
          <div className="inspect-head">
            <h3>
              <span className="type-chip">{TYPE_LABEL[g.type]}</span>
            </h3>
            <button className="btn btn-sm btn-icon btn-danger" title="Delete graphic (Del)" onClick={() => deleteGraphic(g.id)}>
              <Trash />
            </button>
          </div>
          {hasText ? (
            <Field label="Text">
              <input className="input" value={g.text ?? ''} onChange={(e) => updateGraphic(g.id, { text: e.target.value })} />
            </Field>
          ) : null}
          {g.type === 'emoji_pop' ? (
            <Field label="Emoji">
              <input className="input" value={g.emoji ?? ''} maxLength={8} onChange={(e) => updateGraphic(g.id, { emoji: e.target.value })} />
            </Field>
          ) : null}
          <div className="two-col">
            <NumberField label="Start (s)" value={g.start} min={0} max={dur} onChange={(v) => updateGraphic(g.id, { start: Math.max(0, Math.min(v, dur)) })} />
            <NumberField label="End (s)" value={g.end} min={0} max={dur} onChange={(v) => updateGraphic(g.id, { end: Math.max(0, Math.min(v, dur)) })} />
          </div>
          {g.type !== 'progress_bar' ? (
            <Field label="Position">
              <select className="select" value={g.position ?? 'center'} onChange={(e) => updateGraphic(g.id, { position: e.target.value as GraphicPosition })}>
                <option value="top">Top</option>
                <option value="center">Center</option>
                <option value="bottom">Bottom</option>
              </select>
            </Field>
          ) : null}
          <div className="faint" style={{ fontSize: 12 }}>
            Visible {formatPrecise(g.start)} to {formatPrecise(g.end)} (source time). Edits are kept in memory until saving arrives in Phase 6.
          </div>
        </aside>
      )
    }
  }

  if (selection?.kind === 'zoom') {
    const z = pv.plan.zooms[selection.index]
    if (z) {
      return (
        <aside className="ed-inspect">
          <div className="inspect-head">
            <h3>
              <span className="type-chip violet">Zoom</span>
            </h3>
            <button className="btn btn-sm btn-icon btn-danger" title="Delete zoom (Del)" onClick={() => deleteZoom(selection.index)}>
              <Trash />
            </button>
          </div>
          <div className="two-col">
            <NumberField label="At (s)" value={z.at} min={0} max={dur} onChange={(v) => updateZoom(selection.index, { at: Math.max(0, Math.min(v, dur)) })} />
            <NumberField label="Duration (s)" value={z.duration} min={0.2} max={10} onChange={(v) => updateZoom(selection.index, { duration: Math.max(0.2, Math.min(v, 10)) })} />
          </div>
          <NumberField label="Scale" value={z.scale} step={0.05} min={1} max={1.6} onChange={(v) => updateZoom(selection.index, { scale: Math.max(1, Math.min(v, 1.6)) })} />
        </aside>
      )
    }
  }

  if (selection?.kind === 'segment') {
    const s = pv.plan.keep[selection.index]
    if (s) {
      return (
        <aside className="ed-inspect">
          <div className="inspect-head">
            <h3>
              <span className="type-chip lime">Clip {selection.index + 1}</span>
            </h3>
          </div>
          <dl className="kv">
            <dt>Source in</dt>
            <dd className="mono">{formatPrecise(s.start)}</dd>
            <dt>Source out</dt>
            <dd className="mono">{formatPrecise(s.end)}</dd>
            <dt>Length</dt>
            <dd className="mono">{(s.end - s.start).toFixed(1)}s</dd>
          </dl>
          <div className="faint" style={{ fontSize: 12 }}>Dragging clip edges arrives in Phase 6.</div>
        </aside>
      )
    }
  }

  const v = project.video
  return (
    <aside className="ed-inspect">
      <div className="inspect-empty">
        <MousePointerClick />
        Click a graphic in the preview or timeline to edit it.
      </div>
      <section>
        <div className="section-title">Source video</div>
        <dl className="kv">
          <dt>Resolution</dt>
          <dd className="mono">
            {v.displayWidth}×{v.displayHeight}
          </dd>
          <dt>Frame rate</dt>
          <dd className="mono">{Math.round(v.fps * 100) / 100} fps</dd>
          <dt>Length</dt>
          <dd className="mono">{formatDuration(v.durationSec)}</dd>
          <dt>Size</dt>
          <dd className="mono">{formatBytes(v.sizeBytes)}</dd>
          <dt>Codec</dt>
          <dd>
            {v.videoCodec}
            {v.audioCodec ? ` / ${v.audioCodec}` : ' / no audio'}
          </dd>
          <dt>File</dt>
          <dd title={project.sourcePath}>{project.sourcePath.split(/[\\/]/).pop()}</dd>
        </dl>
        <button
          className="btn btn-sm"
          style={{ marginTop: 12 }}
          disabled={project.sourceMissing}
          onClick={() => void call('projects:revealSource', project.id).catch(toastError)}
        >
          <FolderOpen /> Show original
        </button>
      </section>
      <section>
        <div className="section-title">Captions</div>
        <Field label="Spoken language" hint="Changing it transcribes the video again.">
          <select
            className="select"
            value={project.language}
            onChange={(e) => {
              const language = e.target.value as SpokenLanguage
              void updateProject({ language }).then(() => rerun('transcribe'))
            }}
          >
            {(Object.keys(LANGUAGE_LABEL) as SpokenLanguage[]).map((l) => (
              <option key={l} value={l}>
                {LANGUAGE_LABEL[l]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Script for Urdu / Hindi" hint="Roman: “yeh bohat acha hai”. Changing it re-runs the AI.">
          <select
            className="select"
            value={project.captionScript}
            disabled={project.language === 'en'}
            onChange={(e) => {
              const captionScript = e.target.value as CaptionScript
              void updateProject({ captionScript }).then(() => rerun('plan'))
            }}
          >
            <option value="auto">Auto (as transcribed)</option>
            <option value="roman">Roman Urdu / Hinglish</option>
            <option value="native">Native script (اردو / हिंदी)</option>
          </select>
        </Field>
      </section>
    </aside>
  )
}
