import type { ReactNode } from 'react'
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { FONTS } from '../fonts'
import { ORANGE } from '../themes'
import { enterExit } from './anim'
import { Selectable } from './Selectable'

/** Name/title bar: an accent block wipes in, then the text reveals. */
export function LowerThird(props: { id: string; text: string; duration: number; position?: 'top' | 'center' | 'bottom' }): ReactNode {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const u = Math.min(width, height) / 1080
  const { exit } = enterExit(frame, props.duration, fps, { exitFrames: 10 })
  const bar = spring({ frame, fps, config: { damping: 16, stiffness: 160 } })
  const text = spring({ frame: frame - 5, fps, config: { damping: 16, stiffness: 140 } })
  const [title, ...rest] = props.text.split('·').map((s) => s.trim())
  const subtitle = rest.join(' · ')
  const top = props.position === 'top' ? '14%' : props.position === 'center' ? '45%' : undefined
  return (
    <Selectable
      id={props.id}
      style={{
        position: 'absolute',
        left: 60 * u,
        ...(top ? { top } : { bottom: '27%' }),
        transform: `translateX(${exit * -120 * u}px)`,
        opacity: 1 - exit
      }}
    >
      <div style={{ display: 'flex', alignItems: 'stretch' }}>
        <div style={{ width: 14 * u, background: ORANGE, borderRadius: 4 * u, transform: `scaleY(${bar})` }} />
        <div
          style={{
            overflow: 'hidden',
            background: 'rgba(14,15,18,0.86)',
            borderRadius: `0 ${16 * u}px ${16 * u}px 0`,
            clipPath: `inset(0 ${interpolate(bar, [0, 1], [100, 0])}% 0 0)`,
            padding: `${18 * u}px ${30 * u}px`
          }}
        >
          <div
            style={{
              transform: `translateY(${interpolate(text, [0, 1], [40, 0]) * u}px)`,
              opacity: text,
              fontFamily: FONTS.grotesk,
              fontWeight: 700,
              fontSize: 48 * u,
              color: '#fff',
              whiteSpace: 'nowrap'
            }}
          >
            {title}
          </div>
          {subtitle ? (
            <div
              style={{
                transform: `translateY(${interpolate(text, [0, 1], [40, 0]) * u}px)`,
                opacity: text * 0.8,
                fontFamily: FONTS.inter,
                fontWeight: 500,
                fontSize: 32 * u,
                color: ORANGE,
                whiteSpace: 'nowrap',
                marginTop: 4 * u
              }}
            >
              {subtitle}
            </div>
          ) : null}
        </div>
      </div>
    </Selectable>
  )
}
