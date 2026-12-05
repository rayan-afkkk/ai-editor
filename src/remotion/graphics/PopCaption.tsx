import type { CSSProperties, ReactNode } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { CaptionTheme } from '../themes/types'
import type { CaptionLineFrames } from '../timing'

/** Word-by-word captions: the active word scales up, highlighted words get the accent colour. */
export function PopCaption(props: { lines: CaptionLineFrames[]; theme: CaptionTheme }): ReactNode {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const line = props.lines.find((l) => frame >= l.startFrame && frame < l.endFrame)
  if (!line) return null
  const t = props.theme
  const u = Math.min(width, height) / 1080
  const local = frame - line.startFrame

  const enter = spring({ frame: local, fps, config: { damping: 12, stiffness: 200, mass: 0.6 } })
  const lineStyle: CSSProperties =
    t.entrance === 'pop'
      ? { transform: `scale(${interpolate(enter, [0, 1], [0.72, 1])}) translateY(${interpolate(enter, [0, 1], [24, 0]) * u}px)` }
      : { opacity: interpolate(enter, [0, 1], [0, 1]), transform: `translateY(${interpolate(enter, [0, 1], [30, 0]) * u}px)` }

  // Hype: shake while a highlighted word is being spoken, plus a quick white flash at its start.
  let shakeX = 0
  let shakeY = 0
  let flash = 0
  let tilt = 0
  if (t.hype) {
    const activeHl = line.words.find((w) => w.highlight && frame >= w.startFrame && frame < w.endFrame)
    if (activeHl) {
      const k = frame - activeHl.startFrame
      const decay = Math.max(0, 1 - k / (fps * 0.4))
      shakeX = Math.sin(frame * 2.7) * t.hype.shakePx * decay * u
      shakeY = Math.cos(frame * 3.3) * t.hype.shakePx * 0.6 * decay * u
      flash = interpolate(k, [0, 2, 5], [t.hype.flashOpacity, t.hype.flashOpacity, 0], { extrapolateRight: 'clamp' })
    }
    tilt = (line.index % 2 === 0 ? -1 : 1) * t.hype.tiltDeg
  }

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {flash > 0 ? <AbsoluteFill style={{ background: '#fff', opacity: flash }} /> : null}
      <div
        style={{
          position: 'absolute',
          left: 60 * u,
          right: 60 * u,
          top: `${t.y * 100}%`,
          transform: `translateY(-50%) translate(${shakeX}px, ${shakeY}px) rotate(${tilt}deg)`,
          display: 'flex',
          justifyContent: 'center'
        }}
      >
        <div
          style={{
            ...lineStyle,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            columnGap: 0.26 * t.fontSize * u,
            rowGap: 0.04 * t.fontSize * u,
            fontFamily: t.fontFamily,
            fontWeight: t.fontWeight,
            fontSize: t.fontSize * u,
            lineHeight: t.lineHeight,
            letterSpacing: t.letterSpacing * u,
            textTransform: t.uppercase ? 'uppercase' : 'none',
            textAlign: 'center'
          }}
        >
          {line.words.map((w, i) => {
            const active = frame >= w.startFrame && frame < w.endFrame
            const spoken = frame >= w.startFrame
            const wordPop = spring({ frame: frame - w.startFrame, fps, config: { damping: 10, stiffness: 260, mass: 0.5 } })
            const activeK = active ? wordPop : 0
            const scale = (w.highlight ? t.highlightScale : 1) * (1 + (t.activeScale - 1) * activeK)
            const color = active && t.activeColor && !t.activeBox ? t.activeColor : w.highlight ? t.highlightColor : t.color
            const box = t.activeBox && active
            // Scaling is a transform (no reflow), so reserve room for the word's maximum
            // growth; otherwise a popped word would overlap its neighbours.
            const maxScale = (w.highlight ? t.highlightScale : 1) * t.activeScale
            const estWidth = w.text.length * t.fontSize * u * (t.uppercase ? 0.6 : 0.5)
            const reserve = ((maxScale - 1) / 2) * estWidth + (t.stroke ? t.stroke.width * u * 0.4 : 0)
            return (
              <span
                key={`${w.startFrame}-${i}`}
                style={{
                  display: 'inline-block',
                  position: 'relative',
                  margin: `0 ${reserve}px`,
                  transform: `scale(${scale}) translateY(${active && t.entrance === 'pop' ? -6 * activeK * u : 0}px)`,
                  color: box ? t.activeBox!.textColor : color,
                  opacity: spoken ? 1 : t.upcomingOpacity,
                  WebkitTextStroke: t.stroke ? `${t.stroke.width * u}px ${t.stroke.color}` : undefined,
                  paintOrder: 'stroke fill',
                  textShadow: box ? 'none' : t.shadow,
                  padding: t.activeBox ? `${t.activeBox.padY * u}px ${t.activeBox.padX * u}px` : undefined,
                  borderRadius: t.activeBox ? t.activeBox.radius * u : undefined,
                  background: box ? t.activeBox!.color : 'transparent',
                  transition: 'none'
                }}
              >
                {w.text}
              </span>
            )
          })}
        </div>
      </div>
    </AbsoluteFill>
  )
}
