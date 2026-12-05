import type { ReactNode } from 'react'
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { FONTS } from '../fonts'
import { LIME, INK } from '../themes'
import { enterExit, positionStyle } from './anim'
import { Selectable } from './Selectable'

/** Small rounded tag that slides in (e.g. "TOP 3 SCENTS"). */
export function LabelTag(props: { id: string; text: string; duration: number; position?: 'top' | 'center' | 'bottom' }): ReactNode {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const u = Math.min(width, height) / 1080
  const { enter, exit } = enterExit(frame, props.duration, fps, { damping: 13, stiffness: 170 })
  const y = interpolate(enter, [0, 1], [-60, 0]) + exit * -40
  const shine = interpolate(frame, [6, 26], [-120, 220], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return (
    <Selectable
      id={props.id}
      style={{
        position: 'absolute',
        left: '50%',
        ...positionStyle(props.position, 'top'),
        transform: `translateX(-50%) translateY(${y * u}px) scale(${interpolate(enter, [0, 1], [0.8, 1])})`,
        opacity: Math.min(1, enter * 1.5) * (1 - exit)
      }}
    >
      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          gap: 16 * u,
          padding: `${18 * u}px ${34 * u}px`,
          borderRadius: 999,
          background: LIME,
          color: INK,
          fontFamily: FONTS.grotesk,
          fontWeight: 700,
          fontSize: 46 * u,
          letterSpacing: 2 * u,
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
          boxShadow: `0 ${14 * u}px ${40 * u}px rgba(0,0,0,0.45)`
        }}
      >
        <span style={{ width: 16 * u, height: 16 * u, borderRadius: '50%', background: INK }} />
        {props.text}
        <span
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${shine}%`,
            width: '30%',
            background: 'linear-gradient(100deg, transparent, rgba(255,255,255,0.55), transparent)'
          }}
        />
      </div>
    </Selectable>
  )
}
