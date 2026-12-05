import { z } from 'zod'
import { CaptionStyleSchema } from './editplan'

export const PROJECT_ID_RE = /^[a-z0-9]{8,32}$/
export const ProjectIdSchema = z.string().regex(PROJECT_ID_RE, 'invalid project id')

export const VideoInfoSchema = z.object({
  durationSec: z.number().positive(),
  /** Coded size of the video stream. */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Size as displayed, after applying rotation metadata (phone videos). */
  displayWidth: z.number().int().positive(),
  displayHeight: z.number().int().positive(),
  rotation: z.number().int(),
  fps: z.number().positive(),
  videoCodec: z.string(),
  hasAudio: z.boolean(),
  audioCodec: z.string().nullable(),
  sizeBytes: z.number().int().nonnegative(),
  container: z.string()
})
export type VideoInfo = z.infer<typeof VideoInfoSchema>

export const FormatSchema = z.enum(['9:16', '1:1', '16:9'])
export type Format = z.infer<typeof FormatSchema>

/** Script used for captions of non-English speech (e.g. Urdu/Hinglish). */
export const CaptionScriptSchema = z.enum(['auto', 'roman', 'native'])
export type CaptionScript = z.infer<typeof CaptionScriptSchema>

/** Spoken language, chosen per project. 'ur' covers Urdu and Hinglish. */
export const SpokenLanguageSchema = z.enum(['en', 'ur', 'hi', 'auto'])
export type SpokenLanguage = z.infer<typeof SpokenLanguageSchema>

export const LANGUAGE_LABEL: Record<SpokenLanguage, string> = {
  en: 'English',
  ur: 'Urdu / Hinglish',
  hi: 'Hindi',
  auto: 'Auto-detect'
}

export const AiOptionsSchema = z.object({
  cutSilences: z.boolean(),
  autoZoom: z.boolean(),
  motionGraphics: z.boolean(),
  brollEmojis: z.boolean()
})
export type AiOptions = z.infer<typeof AiOptionsSchema>

export const ProjectStatusSchema = z.enum(['processing', 'draft', 'ready', 'failed'])
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>

export const ProjectSchema = z.object({
  version: z.literal(1),
  id: ProjectIdSchema,
  name: z.string().min(1).max(200),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Absolute path of the original video. Only ever read, never written. */
  sourcePath: z.string(),
  video: VideoInfoSchema,
  /** File names inside the project folder (null until generated). */
  proxyFile: z.string().nullable(),
  thumbnailFile: z.string().nullable(),
  status: ProjectStatusSchema,
  error: z.string().nullable(),
  style: CaptionStyleSchema,
  format: FormatSchema,
  options: AiOptionsSchema,
  captionScript: CaptionScriptSchema,
  language: SpokenLanguageSchema.default('en'),
  /** Where the current edit plan came from (null = no plan yet). */
  planSource: z.enum(['gemini', 'ollama', 'rules']).nullable().default(null),
  /** Non-fatal problems from the last processing run (shown in the editor). */
  warnings: z.array(z.string()).default([])
})
export type Project = z.infer<typeof ProjectSchema>

/** What the home screen needs; includes derived, non-persisted fields. */
export interface ProjectSummary {
  id: string
  name: string
  updatedAt: string
  durationSec: number
  style: Project['style']
  status: ProjectStatus
  thumbnailUrl: string | null
  sourceMissing: boolean
}

/** A project as sent to the renderer: persisted data plus media URLs. */
export interface ProjectView extends Project {
  proxyUrl: string | null
  sourceUrl: string
  thumbnailUrl: string | null
  sourceMissing: boolean
}

export const ProjectPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    style: CaptionStyleSchema,
    format: FormatSchema,
    options: AiOptionsSchema.partial(),
    captionScript: CaptionScriptSchema,
    language: SpokenLanguageSchema
  })
  .partial()
export type ProjectPatch = z.infer<typeof ProjectPatchSchema>

export const DEFAULT_AI_OPTIONS: AiOptions = {
  cutSilences: true,
  autoZoom: true,
  motionGraphics: true,
  brollEmojis: true
}

export const SUPPORTED_VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v'] as const
