import type { CaptionStyle } from '@shared/schemas/editplan'

/** Everything that defines how one caption style looks and moves. Sizes are px on a 1080-wide canvas. */
export interface CaptionTheme {
  id: CaptionStyle
  fontFamily: string
  fontWeight: number
  fontSize: number
  letterSpacing: number
  lineHeight: number
  uppercase: boolean
  /** Base text colour. */
  color: string
  /** Colour of key words the plan marks with `highlight`. */
  highlightColor: string
  /** Colour of the word being spoken right now (null = keep its colour). */
  activeColor: string | null
  /** Outline drawn behind the fill (paint-order stroke). */
  stroke: { width: number; color: string } | null
  shadow: string
  /** Max words shown together. */
  maxWordsPerLine: number
  /** Vertical centre of the caption, as a fraction of height from the top. */
  y: number
  /** How a new line enters. */
  entrance: 'pop' | 'fade-up'
  /** Scale of the active word. */
  activeScale: number
  /** Extra scale for highlighted words. */
  highlightScale: number
  /** Opacity of words not yet spoken (1 = all visible at once). */
  upcomingOpacity: number
  /** Rounded box behind the active word (podcast style). */
  activeBox: { color: string; textColor: string; radius: number; padX: number; padY: number } | null
  /** Shake + flash when a highlighted word is spoken (hype style). */
  hype: { shakePx: number; flashOpacity: number; tiltDeg: number } | null
}
