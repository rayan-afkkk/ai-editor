import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Pause, Play, SkipBack } from 'lucide-react'
import { Player, type PlayerRef } from '@remotion/player'
import type { Format } from '@shared/schemas/project'
import { outputToSource } from '@shared/timemap'
import { ReelComposition, REEL_FPS, reelDuration, type ReelProps } from '../../../../remotion/ReelComposition'
import { formatDuration } from '../../lib/format'
import { useElementSize } from '../../lib/useElementSize'
import { playback, useEditor, usePlan } from './editorStore'

const DIMENSIONS: Record<Format, { w: number; h: number }> = {
  '9:16': { w: 1080, h: 1920 },
  '1:1': { w: 1080, h: 1080 },
  '16:9': { w: 1920, h: 1080 }
}
const FRAME_PAD = 8 // phone bezel, matches .phone padding

/** Largest box with the given aspect ratio that fits in a container of the given size. */
function fit(aspect: number, cw: number, ch: number): { w: number; h: number } {
  const W = cw - FRAME_PAD * 2
  const H = Math.min(ch, 760) - FRAME_PAD * 2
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
  const playing = useEditor((s) => s.playing)
  const selection = useEditor((s) => s.selection)
  const outFrame = useEditor((s) => s.outFrame)
  const pv = usePlan()
  // Callback ref: the player mounts only once the frame has been measured.
  const [player, setPlayer] = useState<PlayerRef | null>(null)
  const format = project?.format ?? '9:16'
  const dims = DIMENSIONS[format]
  const [wrapRef, wrapSize] = useElementSize<HTMLDivElement>()
  const size = fit(dims.w / dims.h, wrapSize.width, wrapSize.height)

  const src = project ? (project.proxyUrl ?? (project.sourceMissing ? null : project.sourceUrl)) : null
  const selectedId = selection?.kind === 'graphic' ? selection.id : null

  const inputProps = useMemo<ReelProps | null>(() => {
    if (!src || !pv) return null
    return {
      src,
      plan: pv.plan,
      sourceDuration: pv.duration,
      interactive: { selectedId, onSelect: (id: string) => useEditor.getState().select({ kind: 'graphic', id }) }
    }
  }, [src, pv, selectedId])

  const durationInFrames = useMemo(() => (pv ? reelDuration(pv.plan, pv.duration) : 1), [pv])

  // Wire the player to the editor's playback controller and keep the playhead in sync.
  const mapRef = useRef(pv?.map)
  mapRef.current = pv?.map
  useEffect(() => {
    if (!player) return
    playback.attach(player, () => mapRef.current ?? null)
    const s = useEditor.getState()
    const onFrame = (e: { detail: { frame: number } }): void => {
      const map = mapRef.current
      useEditor.getState().setOutFrame(e.detail.frame)
      if (map) s.setTime(outputToSource(map, e.detail.frame / REEL_FPS))
    }
    const onPlay = (): void => s.setPlaying(true)
    const onPause = (): void => s.setPlaying(false)
    player.addEventListener('frameupdate', onFrame)
    player.addEventListener('seeked', onFrame)
    player.addEventListener('play', onPlay)
    player.addEventListener('pause', onPause)
    player.addEventListener('ended', onPause)
    return () => {
      player.removeEventListener('frameupdate', onFrame)
      player.removeEventListener('seeked', onFrame)
      player.removeEventListener('play', onPlay)
      player.removeEventListener('pause', onPause)
      player.removeEventListener('ended', onPause)
      playback.attach(null, () => null)
    }
  }, [player])

  if (!project) return <div className="ed-stage" />

  return (
    <div className="ed-stage" onClick={() => useEditor.getState().select(null)}>
      <div className="phone-wrap" ref={wrapRef}>
        <div
          className={`phone fmt-${format.replace(':', 'x')}`}
          style={{ width: size.w + FRAME_PAD * 2, height: size.h + FRAME_PAD * 2, maxWidth: 'none', maxHeight: 'none' }}
        >
          <div className="phone-screen" onClick={(e) => {
            e.stopPropagation()
            useEditor.getState().select(null)
            playback.toggle()
          }}>
            {inputProps && size.w > 0 ? (
              <Player
                ref={setPlayer}
                component={ReelComposition}
                inputProps={inputProps}
                durationInFrames={durationInFrames}
                compositionWidth={dims.w}
                compositionHeight={dims.h}
                fps={REEL_FPS}
                style={{ width: size.w, height: size.h }}
                clickToPlay={false}
                spaceKeyToPlayOrPause={false}
                doubleClickToFullscreen={false}
                acknowledgeRemotionLicense
              />
            ) : (
              <div className="phone-empty">{src ? 'Loading…' : 'Preview unavailable'}</div>
            )}
            {format === '9:16' ? <div className="phone-notch" /> : null}
          </div>
        </div>
      </div>

      <div className="transport" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-ghost btn-icon" title="Back to start" onClick={() => playback.seekOutput(0)}>
          <SkipBack />
        </button>
        <button className="btn btn-primary btn-icon play-btn" title="Play/Pause (Space)" onClick={() => playback.toggle()} disabled={!inputProps}>
          {playing ? <Pause /> : <Play />}
        </button>
        <span className="time mono">
          {formatDuration(outFrame / REEL_FPS)} / {formatDuration(durationInFrames / REEL_FPS)}
        </span>
      </div>
    </div>
  )
}
