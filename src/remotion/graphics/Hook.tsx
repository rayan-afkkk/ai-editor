import type { ReactNode } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { FONTS } from '../fonts'
import { INK, LIME } from '../themes'

/** Big hook text in the first seconds; words pop in one after another on a lime highlight. */
export function Hook(props: { text: string; duration: number }): ReactNode {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const u = Math.min(width, height) / 1080
  const words = props.text.split(/\s+/).filter(Boolean)
  const exit = interpolate(frame, [props.duration - 8, props.duration], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute',
          top: '13%',
          left: 70 * u,
          right: 70 * u,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: `${10 * u}px ${18 * u}px`,
          opacity: 1 - exit,
          transform: `translateY(${exit * -40 * u}px)`
        }}
      >
        {words.map((w, i) => {
          const s = spring({ frame: frame - i * 3, fps, config: { damping: 11, stiffness: 220, mass: 0.6 } })
          const emoji = /\p{Extended_Pictographic}/u.test(w)
          return (
            <span
              key={i}
              style={{
                display: 'inline-block',
                transform: `scale(${s}) rotate(${interpolate(s, [0, 1], [-8, 0])}deg)`,
                padding: emoji ? 0 : `${4 * u}px ${18 * u}px`,
                borderRadius: 14 * u,
                background: emoji ? 'transparent' : i % 3 === 1 ? LIME : '#FFFFFF',
                color: INK,
                fontFamily: FONTS.montserrat,
                fontWeight: 900,
                fontSize: 78 * u,
                lineHeight: 1.15,
                textTransform: 'uppercase',
                boxShadow: emoji ? 'none' : `0 ${10 * u}px ${30 * u}px rgba(0,0,0,0.4)`
              }}
            >
              {w}
            </span>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}
