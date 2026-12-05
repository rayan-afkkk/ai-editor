import type { CaptionStyle } from '@shared/schemas/editplan'
import { FONTS } from '../fonts'
import type { CaptionTheme } from './types'

export const LIME = '#C6F432'
export const ORANGE = '#FF8A3D'
export const YELLOW = '#FFE14D'
export const INK = '#0E0F12'

/** Bold pop: heavy uppercase, 3 words at a time, the spoken word pops in lime. The default. */
export const boldTheme: CaptionTheme = {
  id: 'bold',
  fontFamily: FONTS.montserrat,
  fontWeight: 900,
  fontSize: 92,
  letterSpacing: -1,
  lineHeight: 1.08,
  uppercase: true,
  color: '#FFFFFF',
  highlightColor: YELLOW,
  activeColor: LIME,
  stroke: { width: 14, color: '#000000' },
  shadow: '0 10px 0 rgba(0,0,0,0.35), 0 16px 40px rgba(0,0,0,0.45)',
  maxWordsPerLine: 3,
  y: 0.7,
  entrance: 'pop',
  activeScale: 1.14,
  highlightScale: 1.1,
  upcomingOpacity: 1,
  activeBox: null,
  hype: null
}

/** Clean: sentence case, karaoke-style reveal, calm fade-up. */
export const cleanTheme: CaptionTheme = {
  id: 'clean',
  fontFamily: FONTS.inter,
  fontWeight: 800,
  fontSize: 68,
  letterSpacing: -1.5,
  lineHeight: 1.15,
  uppercase: false,
  color: '#FFFFFF',
  highlightColor: LIME,
  activeColor: null,
  stroke: null,
  shadow: '0 4px 24px rgba(0,0,0,0.65), 0 2px 4px rgba(0,0,0,0.5)',
  maxWordsPerLine: 5,
  y: 0.72,
  entrance: 'fade-up',
  activeScale: 1,
  highlightScale: 1,
  upcomingOpacity: 0.4,
  activeBox: null,
  hype: null
}

/** Hype: huge Anton, 2 words, orange key words with shake + flash. */
export const hypeTheme: CaptionTheme = {
  id: 'hype',
  fontFamily: FONTS.anton,
  fontWeight: 400,
  fontSize: 132,
  letterSpacing: 1,
  lineHeight: 1,
  uppercase: true,
  color: '#FFFFFF',
  highlightColor: ORANGE,
  activeColor: YELLOW,
  stroke: { width: 16, color: '#000000' },
  shadow: '0 12px 0 rgba(0,0,0,0.4)',
  maxWordsPerLine: 2,
  y: 0.66,
  entrance: 'pop',
  activeScale: 1.18,
  highlightScale: 1.15,
  upcomingOpacity: 1,
  activeBox: null,
  hype: { shakePx: 9, flashOpacity: 0.28, tiltDeg: 4 }
}

/** Podcast: readable sentence case with a lime box that follows the spoken word. */
export const podcastTheme: CaptionTheme = {
  id: 'podcast',
  fontFamily: FONTS.inter,
  fontWeight: 800,
  fontSize: 62,
  letterSpacing: -1,
  lineHeight: 1.3,
  uppercase: false,
  color: '#FFFFFF',
  highlightColor: YELLOW,
  activeColor: INK,
  stroke: null,
  shadow: '0 3px 16px rgba(0,0,0,0.7)',
  maxWordsPerLine: 4,
  y: 0.74,
  entrance: 'fade-up',
  activeScale: 1.04,
  highlightScale: 1,
  upcomingOpacity: 1,
  activeBox: { color: LIME, textColor: INK, radius: 14, padX: 14, padY: 4 },
  hype: null
}

export const CAPTION_THEMES: Record<CaptionStyle, CaptionTheme> = {
  bold: boldTheme,
  clean: cleanTheme,
  hype: hypeTheme,
  podcast: podcastTheme
}

export type { CaptionTheme }
