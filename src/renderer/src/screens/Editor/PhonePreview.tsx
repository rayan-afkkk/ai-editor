import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { Pause, Play, SkipBack } from 'lucide-react'
import type { Graphic } from '@shared/schemas/editplan'
import type { Format } from '@shared/schemas/project'
import { sourceToOutput, sourceToOutputClamped } from '@shared/timemap'
import { formatDuration } from '../../lib/format'
import { useElementSize } from '../../lib/useElementSize'
import { groupCaptionLines } from './captionLines'
import { playback, useEditor, usePlan } from './editorStore'

const ASPECT: Record<Format, number> = { '9:16': 9 / 16, '1:1': 1, '16:9': 16 / 9 }
const FRAME_PAD = 8 // phone bezel, matches .phone padding

/** Largest box with the given aspect ratio that fits in a container of the given size. */
function fit(aspect: number, cw: number, ch: number): { w: number; h: number } {
  const W = cw - FRAME_PAD * 2
  const H = Math.min(ch, 720) - FRAME_PAD * 2
  let w = W
  let h = W / aspect
  if (h > H) {
    h = H
    w = H * aspect
  }
  return { w: Math.max(0, Math.floor(w)), h: Math.max(0, Math.floor(h)) }
}

export function PhonePreview(): ReactNode {
  const project = useEditor((s) => s.project)
  const currentTime = useEditor((s) => s.currentTime)
  const playing = useEditor((s) => s.playing)
  const selection = useEditor((s) => s.selection)
  const { setTime, setPlaying, select } = useEditor.getState()
  const pv = usePlan()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const format = project?.format ?? '9:16'
  const [wrapRef, wrapSize] = useElementSize<HTMLDivElement>()
  const size = fit(ASPECT[format], wrapSize.width, wrapSize.height)

  const src = project ? (project.proxyUrl ?? (project.sourceMissing ? null : project.sourceUrl)) : null

  useEffect(() => {
    playback.attach(videoRef.current)
    return () => playback.attach(null)
  }, [src])

  // Smooth playhead + cut skipping while playing.
  const mapRef = useRef(pv?.map)
  mapRef.current = pv?.map
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = (): void => {
      const v = videoRef.current
      const map = mapRef.current
      if (v && map) {
        const t = v.currentTime
        if (sourceToOutput(map, t) === null) {
          // Inside a cut: jump to the next kept segment, or stop at the end.
          const next = map.segments.find((s) => s.start > t)
          if (next) v.currentTime = next.start
          else v.pause()
        }
        setTime(v.currentTime)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, setTime])

  const lines = useMemo(() => (pv ? groupCaptionLines(pv.plan.captions.words) : []), [pv])

  if (!project) return <div className="ed-stage" />

  const t = currentTime
  const outT = pv ? sourceToOutputClamped(pv.map, t) : t
  const outDur = pv?.map.outputDuration ?? project.video.durationSec
  const zoom = pv?.plan.zooms.find((z) => t >= z.at && t < z.at + z.duration)
  const line = lines.find((l) => t >= l.start && t < l.end + 0.25)
  const visible = (pv?.plan.graphics ?? []).filter((g) => t >= g.start && t < g.end)
  const isSel = (g: Graphic): boolean => selection?.kind === 'graphic' && selection.id === g.id
  const style = pv?.plan.captions.style ?? project.style

  const overlay = (g: Graphic): ReactNode => {
    const common = {
      key: g.id,
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation()
        select({ kind: 'graphic', id: g.id })
      }
    }
    const sel = `${isSel(g) ? ' selected' : ''}${g.position ? ` pos-${g.position}` : ''}`
    switch (g.type) {
      case 'progress_bar':
        return (
          <div {...common} className={`ov ov-progress${sel}`}>
            <div style={{ width: `${outDur > 0 ? (outT / outDur) * 100 : 0}%` }} />
          </div>
        )
      case 'label_tag':
        return <div {...common} className={`ov ov-tag${sel}`}>{g.text}</div>
      case 'emoji_pop':
        return <div {...common} className={`ov ov-emoji${sel}`}>{g.emoji}</div>
      case 'lower_third':
        return <div {...common} className={`ov ov-lower${sel}`}>{g.text}</div>
      case 'cta':
        return <div {...common} className={`ov ov-cta${sel}`}>{g.text}</div>
      case 'pop_caption':
        return <div {...common} className={`ov ov-tag${sel}`}>{g.text}</div>
    }
  }

  return (
    <div className="ed-stage" onClick={() => select(null)}>
      <div className="phone-wrap" ref={wrapRef}>
        <div
          className={`phone fmt-${format.replace(':', 'x')}`}
          style={{ width: size.w + FRAME_PAD * 2, height: size.h + FRAME_PAD * 2, maxWidth: 'none', maxHeight: 'none' }}
        >
          <div className="phone-screen">
            {src ? (
              <video
                ref={videoRef}
                src={src}
                playsInline
                preload="auto"
                style={{ transform: `scale(${zoom?.scale ?? 1})` }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onSeeked={(e) => setTime(e.currentTarget.currentTime)}
                onClick={(e) => {
                  e.stopPropagation()
                  playback.toggle()
                }}
              />
            ) : (
              <div className="phone-empty">Preview unavailable</div>
            )}
            {format === '9:16' ? <div className="phone-notch" /> : null}
            {pv?.plan.hook && outT < 2 ? <div className="ov ov-hook">{pv.plan.hook.text}</div> : null}
            {visible.map(overlay)}
            {line ? (
              <div className={`ov ov-caption cap-${style}`}>
                {line.words.map((w, i) => (
                  <span
                    key={`${w.start}-${i}`}
                    className={`${t >= w.start && t < w.end ? 'active' : ''}${w.highlight ? ' hl' : ''}`}
                  >
                    {w.text}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="transport" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-ghost btn-icon" title="Back to start" onClick={() => playback.seek(pv?.plan.keep[0]?.start ?? 0)}>
          <SkipBack />
        </button>
        <button className="btn btn-primary btn-icon play-btn" title="Play/Pause (Space)" onClick={() => playback.toggle()} disabled={!src}>
          {playing ? <Pause /> : <Play />}
        </button>
        <span className="time mono">
          {formatDuration(outT)} / {formatDuration(outDur)}
        </span>
      </div>
    </div>
  )
}
