import { useEffect, useMemo, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { ZoomIn } from 'lucide-react'
import { formatDuration } from '../../lib/format'
import { useElementSize } from '../../lib/useElementSize'
import { playback, useEditor, usePlan } from './editorStore'

const TICK_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]
const MIN_TICK_PX = 64

export function Timeline(): ReactNode {
  const pv = usePlan()
  const currentTime = useEditor((s) => s.currentTime)
  const playing = useEditor((s) => s.playing)
  const selection = useEditor((s) => s.selection)
  const select = useEditor((s) => s.select)
  const [scrollRef, { width: viewW }, scrollEl] = useElementSize<HTMLDivElement>()
  const [zoom, setZoom] = useState(1)

  const duration = pv?.duration ?? 0
  const fitPx = duration > 0 && viewW > 0 ? (viewW - 48) / duration : 10
  const px = fitPx * zoom
  const contentW = Math.max(viewW - 2, duration * px + 48)

  const ticks = useMemo(() => {
    const step = TICK_STEPS.find((s) => s * px >= MIN_TICK_PX) ?? 600
    const out: number[] = []
    for (let t = 0; t <= duration; t += step) out.push(t)
    return { step, out }
  }, [px, duration])

  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = scrollEl
    if (!el || !playing) return
    const x = currentTime * px
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - 80)
  }, [currentTime, px, playing, scrollEl])

  if (!pv) return <section className="ed-timeline" />
  const { plan, map } = pv

  const timeAt = (clientX: number): number => {
    const el = scrollEl
    if (!el) return 0
    const x = clientX - el.getBoundingClientRect().left + el.scrollLeft
    return Math.max(0, Math.min(duration, x / px))
  }

  // Click or drag on the ruler/background scrubs the playhead.
  const scrub = (e: RPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    playback.pause()
    playback.seek(timeAt(e.clientX))
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent): void => playback.seek(timeAt(ev.clientX))
    const up = (): void => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  const clipStyle = (start: number, end: number): React.CSSProperties => ({
    left: start * px,
    width: Math.max(4, (end - start) * px)
  })

  return (
    <section className="ed-timeline">
      <div className="tl-head">
        <h4>Timeline</h4>
        <span className="lengths mono">
          Final <b>{formatDuration(map.outputDuration)}</b> · Original {formatDuration(duration)} · −{map.removed.toFixed(1)}s
        </span>
        <div className="spacer" />
        <label className="zoom" title="Timeline zoom">
          <ZoomIn />
          <input type="range" min={1} max={12} step={0.25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </label>
      </div>
      <div className="tl-body">
        <div className="tl-labels">
          <div className="tl-label">
            <i style={{ background: 'var(--accent)' }} /> Video
          </div>
          <div className="tl-label">
            <i style={{ background: 'var(--orange)' }} /> Graphics
          </div>
          <div className="tl-label">
            <i style={{ background: 'var(--violet)' }} /> Zooms
          </div>
        </div>
        <div className="tl-scroll" ref={scrollRef}>
          <div className="tl-content" style={{ width: contentW }}>
            <div className="tl-ruler" onPointerDown={scrub}>
              {ticks.out.map((t) => (
                <div key={t} className="tl-tick" style={{ left: t * px }}>
                  <span className="mono">{formatDuration(t)}</span>
                </div>
              ))}
            </div>

            <div className="tl-track video" onPointerDown={scrub}>
              {plan.keep.map((s, i) => (
                <div
                  key={`${s.start}`}
                  className={`tl-clip seg${selection?.kind === 'segment' && selection.index === i ? ' selected' : ''}`}
                  style={clipStyle(s.start, s.end)}
                  title={`Clip ${i + 1}: ${s.start.toFixed(1)}s to ${s.end.toFixed(1)}s`}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    select({ kind: 'segment', index: i })
                    playback.seek(s.start)
                  }}
                >
                  {(s.end - s.start) * px > 44 ? `${(s.end - s.start).toFixed(1)}s` : ''}
                </div>
              ))}
            </div>

            <div className="tl-track" onPointerDown={scrub}>
              {plan.graphics.map((g) => (
                <div
                  key={g.id}
                  className={`tl-clip gfx${selection?.kind === 'graphic' && selection.id === g.id ? ' selected' : ''}`}
                  style={{ ...clipStyle(g.start, g.end), ...(g.type === 'progress_bar' ? { top: 34, bottom: 4, opacity: 0.6 } : {}) }}
                  title={`${g.type}: ${g.text ?? g.emoji ?? ''}`}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    select({ kind: 'graphic', id: g.id })
                    // Seek a little in, past the entrance animation, so the graphic is visible.
                    if (g.type !== 'progress_bar') playback.seek(g.start + Math.min(0.5, (g.end - g.start) / 2))
                  }}
                >
                  {g.type === 'progress_bar' ? '' : (g.emoji ?? g.text ?? g.type)}
                </div>
              ))}
            </div>

            <div className="tl-track" onPointerDown={scrub}>
              {plan.zooms.map((z, i) => (
                <div
                  key={`${z.at}-${i}`}
                  className={`tl-clip zoom${selection?.kind === 'zoom' && selection.index === i ? ' selected' : ''}`}
                  style={clipStyle(z.at, z.at + z.duration)}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    select({ kind: 'zoom', index: i })
                    playback.seek(z.at + Math.min(0.4, z.duration / 2))
                  }}
                >
                  {z.duration * px > 36 ? `${z.scale.toFixed(2)}×` : ''}
                </div>
              ))}
            </div>

            <div className="tl-playhead" style={{ left: currentTime * px }} />
          </div>
        </div>
      </div>
    </section>
  )
}
