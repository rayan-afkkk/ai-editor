import type { ReactNode } from 'react'
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { enterExit, positionStyle } from './anim'
import { Selectable } from './Selectable'

/** An emoji that bounces in, wiggles, floats up and fades out. */
export function EmojiPop(props: { id: string; emoji: string; duration: number; position?: 'top' | 'center' | 'bottom' }): ReactNode {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const u = Math.min(width, height) / 1080
  const { exit } = enterExit(frame, props.duration, fps, { exitFrames: 10 })
  const bounce = spring({ frame, fps, config: { damping: 7, stiffness: 220, mass: 0.6 } })
  const wiggle = Math.sin(frame / 3) * 8 * Math.max(0, 1 - frame / (fps * 1.2))
  const floatY = interpolate(frame, [0, props.duration], [0, -50])
  return (
    <Selectable
      id={props.id}
      style={{
        position: 'absolute',
        left: '50%',
        ...positionStyle(props.position, 'center'),
        transform: `translateX(-50%) translateY(${floatY * u}px) scale(${bounce * (1 + exit * 0.4)}) rotate(${wiggle}deg)`,
        opacity: 1 - exit,
        fontSize: 220 * u,
        lineHeight: 1,
        filter: `drop-shadow(0 ${12 * u}px ${24 * u}px rgba(0,0,0,0.45))`
      }}
    >
      {props.emoji}
    </Selectable>
  )
}
