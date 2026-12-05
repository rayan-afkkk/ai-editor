import type { ReactNode } from 'react'
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { ZoomFrames } from '../timing'

/** Punch-in zooms on the video layer: springs in, holds, eases back out. */
export function ZoomWrapper(props: { zooms: ZoomFrames[]; children: ReactNode }): ReactNode {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  let scale = 1
  for (const z of props.zooms) {
    if (frame < z.startFrame || frame >= z.endFrame + 10) continue
    const inP = spring({ frame: frame - z.startFrame, fps, config: { damping: 18, stiffness: 220, mass: 0.7 } })
    const outP = interpolate(frame, [z.endFrame - 2, z.endFrame + 10], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.inOut(Easing.cubic)
    })
    scale = Math.max(scale, 1 + (z.scale - 1) * inP * (1 - outP))
  }
  return (
    <AbsoluteFill style={{ transform: `scale(${scale})`, transformOrigin: '50% 38%' }}>{props.children}</AbsoluteFill>
  )
}
