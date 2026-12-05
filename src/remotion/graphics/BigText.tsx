import type { ReactNode } from 'react'
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { FONTS } from '../fonts'
import { LIME } from '../themes'
import { enterExit, positionStyle } from './anim'
import { Selectable } from './Selectable'

/** `pop_caption` graphic: one big emphasis word/number that slams in (e.g. "100%"). */
export function BigText(props: { id: string; text: string; duration: number; position?: 'top' | 'center' | 'bottom' }): ReactNode {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const u = Math.min(width, height) / 1080
  const { exit } = enterExit(frame, props.duration, fps)
  const slam = spring({ frame, fps, config: { damping: 9, stiffness: 240, mass: 0.7 } })
  return (
    <Selectable
      id={props.id}
      style={{
        position: 'absolute',
        left: '50%',
        ...positionStyle(props.position, 'center'),
        transform: `translateX(-50%) scale(${interpolate(slam, [0, 1], [2.4, 1]) * (1 - exit * 0.3)}) rotate(-4deg)`,
        opacity: Math.min(1, slam * 2) * (1 - exit),
        fontFamily: FONTS.anton,
        fontSize: 170 * u,
        color: LIME,
        WebkitTextStroke: `${14 * u}px #000`,
        paintOrder: 'stroke fill',
        textTransform: 'uppercase',
        whiteSpace: 'nowrap',
        textShadow: `0 ${14 * u}px 0 rgba(0,0,0,0.4)`
      }}
    >
      {props.text}
    </Selectable>
  )
}
