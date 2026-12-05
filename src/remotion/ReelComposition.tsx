import { useMemo, type ReactNode } from 'react'
import { AbsoluteFill, OffthreadVideo, Sequence } from 'remotion'
import type { EditPlan, Graphic } from '@shared/schemas/editplan'
import { BigText } from './graphics/BigText'
import { CTA } from './graphics/CTA'
import { EmojiPop } from './graphics/EmojiPop'
import { Hook } from './graphics/Hook'
import { LabelTag } from './graphics/LabelTag'
import { LowerThird } from './graphics/LowerThird'
import { PopCaption } from './graphics/PopCaption'
import { ProgressBar } from './graphics/ProgressBar'
import { ZoomWrapper } from './graphics/ZoomWrapper'
import { InteractiveContext, type Interactive } from './interactive'
import { CAPTION_THEMES } from './themes'
import { buildTiming } from './timing'

export const REEL_FPS = 30

export type ReelProps = {
  /** Video URL (the proxy in the editor, the original when exporting). */
  src: string
  plan: EditPlan
  sourceDuration: number
  /** Editor only: click-to-select support. */
  interactive?: Interactive | null
}

function renderGraphic(g: Graphic, duration: number): ReactNode {
  switch (g.type) {
    case 'label_tag':
      return <LabelTag id={g.id} text={g.text ?? ''} duration={duration} position={g.position} />
    case 'emoji_pop':
      return <EmojiPop id={g.id} emoji={g.emoji ?? '🔥'} duration={duration} position={g.position} />
    case 'lower_third':
      return <LowerThird id={g.id} text={g.text ?? ''} duration={duration} position={g.position} />
    case 'cta':
      return <CTA id={g.id} text={g.text ?? 'LINK IN BIO'} duration={duration} />
    case 'pop_caption':
      return <BigText id={g.id} text={g.text ?? ''} duration={duration} position={g.position} />
    case 'progress_bar':
      return <ProgressBar id={g.id} />
  }
}

export function ReelComposition(props: ReelProps): ReactNode {
  const theme = CAPTION_THEMES[props.plan.captions.style]
  const timing = useMemo(
    () => buildTiming(props.plan, props.sourceDuration, REEL_FPS, theme.maxWordsPerLine),
    [props.plan, props.sourceDuration, theme.maxWordsPerLine]
  )

  return (
    <InteractiveContext.Provider value={props.interactive ?? null}>
      <AbsoluteFill style={{ background: '#000' }}>
        <ZoomWrapper zooms={timing.zooms}>
          {timing.segments.map((s) => (
            <Sequence key={`${s.from}-${s.trimBefore}`} from={s.from} durationInFrames={s.durationInFrames} premountFor={REEL_FPS}>
              <OffthreadVideo
                src={props.src}
                trimBefore={s.trimBefore}
                pauseWhenBuffering
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </Sequence>
          ))}
        </ZoomWrapper>

        <PopCaption lines={timing.lines} theme={theme} />

        {timing.graphics.map(({ graphic, startFrame, endFrame }) => (
          <Sequence key={graphic.id} from={startFrame} durationInFrames={endFrame - startFrame} layout="none">
            {renderGraphic(graphic, endFrame - startFrame)}
          </Sequence>
        ))}

        {timing.hook ? (
          <Sequence from={0} durationInFrames={timing.hook.endFrame} layout="none">
            <Hook text={timing.hook.text} duration={timing.hook.endFrame} />
          </Sequence>
        ) : null}

        {timing.cta ? (
          <Sequence from={timing.cta.startFrame} durationInFrames={timing.cta.endFrame - timing.cta.startFrame} layout="none">
            <CTA id="__cta" text={timing.cta.text} duration={timing.cta.endFrame - timing.cta.startFrame} />
          </Sequence>
        ) : null}
      </AbsoluteFill>
    </InteractiveContext.Provider>
  )
}

export function reelDuration(plan: EditPlan, sourceDuration: number): number {
  return buildTiming(plan, sourceDuration, REEL_FPS, 3).durationInFrames
}
