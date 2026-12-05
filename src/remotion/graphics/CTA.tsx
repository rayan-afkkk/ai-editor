import type { ReactNode } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { FONTS } from '../fonts'
import { INK, LIME } from '../themes'
import { Selectable } from './Selectable'

/** "LINK IN BIO"-style end card: dims the video, card springs up, arrow bounces. */
export function CTA(props: { id: string; text: string; duration: number }): ReactNode {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const u = Math.min(width, height) / 1080
  const enter = spring({ frame, fps, config: { damping: 12, stiffness: 150, mass: 0.8 } })
  const pulse = 1 + Math.sin((frame / fps) * Math.PI * 2.2) * 0.03 * enter
  const arrow = Math.abs(Math.sin((frame / fps) * Math.PI * 2)) * 22
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0) 30%, rgba(0,0,0,0.65) 100%)', opacity: enter }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: '16%', display: 'flex', justifyContent: 'center', pointerEvents: 'auto' }}>
        <Selectable
          id={props.id}
          style={{
            transform: `translateY(${interpolate(enter, [0, 1], [260, 0]) * u}px) scale(${pulse})`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18 * u
          }}
        >
          <div
            style={{
              padding: `${30 * u}px ${56 * u}px`,
              borderRadius: 32 * u,
              background: LIME,
              color: INK,
              fontFamily: FONTS.montserrat,
              fontWeight: 900,
              fontSize: 72 * u,
              letterSpacing: -1 * u,
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
              boxShadow: `0 ${20 * u}px ${60 * u}px rgba(198,244,50,0.35)`
            }}
          >
            {props.text}
          </div>
          <div style={{ fontSize: 72 * u, transform: `translateY(${arrow * u}px)`, filter: 'drop-shadow(0 6px 12px rgba(0,0,0,0.5))' }}>👇</div>
        </Selectable>
      </div>
    </AbsoluteFill>
  )
}
