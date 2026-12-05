import type { ReactNode } from 'react'
import { useCurrentFrame, useVideoConfig } from 'remotion'
import { LIME } from '../themes'
import { Selectable } from './Selectable'

/** Thin bar at the top that fills over the whole reel. */
export function ProgressBar(props: { id: string }): ReactNode {
  const frame = useCurrentFrame()
  const { durationInFrames, width, height } = useVideoConfig()
  const u = Math.min(width, height) / 1080
  const p = durationInFrames > 1 ? frame / (durationInFrames - 1) : 1
  return (
    <Selectable id={props.id} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 12 * u, background: 'rgba(255,255,255,0.18)' }}>
      <div style={{ height: '100%', width: `${p * 100}%`, background: LIME, boxShadow: `0 0 ${18 * u}px ${LIME}` }} />
    </Selectable>
  )
}
