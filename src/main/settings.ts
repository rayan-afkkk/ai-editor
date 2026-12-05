import { safeStorage } from 'electron'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { AppError } from '@shared/errors'
import {
  DEFAULT_SETTINGS,
  SettingsSchema,
  type Settings,
  type SettingsPatch,
  type SettingsView
} from '@shared/schemas/settings'
import { exists, writeJsonAtomic } from './fsutil'
import { defaultOutputDir, secretsFile, settingsFile } from './paths'

let current: Settings | null = null

export async function loadSettings(): Promise<Settings> {
  if (current) return current
  let loaded: Settings = { ...DEFAULT_SETTINGS }
  if (await exists(settingsFile())) {
    try {
      const raw: unknown = JSON.parse(await readFile(settingsFile(), 'utf8'))
      // Merge over defaults so new settings added in later versions get default values.
      const merged = SettingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...(raw as object), version: 1 })
      if (merged.success) loaded = merged.data
    } catch {
      // Corrupt settings file: fall back to defaults rather than refusing to start.
    }
  }
  current = loaded
  return loaded
}

export async function updateSettings(patch: SettingsPatch): Promise<Settings> {
  const next = SettingsSchema.parse({ ...(await loadSettings()), ...patch })
  await writeJsonAtomic(settingsFile(), next)
  current = next
  return next
}

// ---- secrets (encrypted with the OS keychain via safeStorage) ----

const SecretsSchema = z.object({ geminiKey: z.string().optional() })
type Secrets = z.infer<typeof SecretsSchema>

export function secureStorageAvailable(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false
  // On Linux without a keyring Electron falls back to a hard-coded password; treat that as unavailable.
  if (process.platform === 'linux') {
    const backend = safeStorage.getSelectedStorageBackend()
    if (backend === 'basic_text' || backend === 'unknown') return false
  }
  return true
}

async function readSecrets(): Promise<Secrets> {
  if (!(await exists(secretsFile()))) return {}
  try {
    return SecretsSchema.parse(JSON.parse(await readFile(secretsFile(), 'utf8')))
  } catch {
    return {}
  }
}

export async function setGeminiKey(key: string | null): Promise<void> {
  const secrets = await readSecrets()
  if (key === null || key.trim() === '') {
    delete secrets.geminiKey
  } else {
    if (!secureStorageAvailable()) {
      throw new AppError(
        'SECURE_STORAGE_UNAVAILABLE',
        'Your system has no secure key storage, so the API key cannot be saved safely.'
      )
    }
    secrets.geminiKey = safeStorage.encryptString(key.trim()).toString('base64')
  }
  await writeJsonAtomic(secretsFile(), secrets)
}

/** Main-process only. Never send the result to the renderer. */
export async function getGeminiKey(): Promise<string | null> {
  const enc = (await readSecrets()).geminiKey
  if (!enc || !secureStorageAvailable()) return null
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'))
  } catch {
    return null
  }
}

export async function getSettingsView(): Promise<SettingsView> {
  const s = await loadSettings()
  return {
    ...s,
    hasGeminiKey: (await readSecrets()).geminiKey !== undefined,
    secureStorageAvailable: secureStorageAvailable(),
    resolvedOutputDir: s.outputDir || defaultOutputDir()
  }
}
