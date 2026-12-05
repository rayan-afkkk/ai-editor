#!/usr/bin/env node
// Puts a whisper-cli binary in vendor/whisper/<platform>-<arch>/ so the app
// (and electron-builder's extraResources) can find it.
//
//   Windows: downloads the official prebuilt CPU build from the whisper.cpp
//            GitHub releases (MIT licence).
//            Tries the latest release, then known-good versions; WHISPER_VERSION=1.8.2 pins one.
//   Other:   copies a binary you built yourself: WHISPER_SRC=/path/to/whisper.cpp
//            (expects build/bin/whisper-cli), or WHISPER_BIN=/path/to/whisper-cli.
//
// Usage: node scripts/fetch-whisper.mjs [--force]
import { spawnSync } from 'node:child_process'
import { copyFileSync, chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const target = join(root, 'vendor', 'whisper', `${process.platform}-${process.arch}`)
const exe = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'
const force = process.argv.includes('--force')
const VERSIONS = ['1.8.2', '1.8.1', '1.8.0', '1.7.6']

if (!force && existsSync(join(target, exe))) {
  console.log(`whisper-cli already in ${target}`)
  process.exit(0)
}

function findFile(dir, name) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) {
      const hit = findFile(p, name)
      if (hit) return hit
    } else if (entry.toLowerCase() === name.toLowerCase()) return p
  }
  return null
}

function install(binDir) {
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  // Copy the exe and the DLLs next to it (whisper.dll, ggml*.dll, SDL2.dll ...).
  for (const f of readdirSync(binDir)) {
    const lower = f.toLowerCase()
    if (lower === exe || lower.endsWith('.dll') || lower.endsWith('.so') || lower.endsWith('.dylib')) {
      copyFileSync(join(binDir, f), join(target, f))
    }
  }
  if (process.platform !== 'win32') chmodSync(join(target, exe), 0o755)
  console.log(`whisper-cli installed in ${target}`)
}

/** The newest release's tag, if the GitHub API answers (uses GITHUB_TOKEN in CI to avoid rate limits). */
async function latestVersion() {
  try {
    const headers = { accept: 'application/vnd.github+json' }
    if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`
    const res = await fetch('https://api.github.com/repos/ggml-org/whisper.cpp/releases/latest', { headers })
    if (!res.ok) return null
    const data = await res.json()
    const ok = (data.assets ?? []).some((a) => a.name === 'whisper-bin-x64.zip')
    return ok && typeof data.tag_name === 'string' ? data.tag_name.replace(/^v/, '') : null
  } catch {
    return null
  }
}

/** Windows 10+ ships bsdtar (System32\\tar.exe), which reads zip files. PowerShell is the fallback. */
function extractZip(zip, out) {
  mkdirSync(out, { recursive: true })
  const sysTar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
  const tar = spawnSync(existsSync(sysTar) ? sysTar : 'tar', ['-xf', zip, '-C', out], { stdio: 'inherit' })
  if (tar.status === 0) return
  // Clear PSModulePath so Windows PowerShell 5.1 doesn't load PowerShell 7's Archive module.
  const env = { ...process.env }
  delete env.PSModulePath
  const ps = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath '${zip}' -DestinationPath '${out}' -Force`],
    { stdio: 'inherit', env }
  )
  if (ps.status !== 0) throw new Error('Could not extract the zip')
}

async function windows() {
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  if (arch !== 'x64') throw new Error('Only x64 Windows builds are published by whisper.cpp')
  let lastErr
  const pinned = process.env.WHISPER_VERSION ? [process.env.WHISPER_VERSION] : []
  const latest = pinned.length ? null : await latestVersion()
  const versions = [...new Set([...pinned, ...(latest ? [latest] : []), ...VERSIONS])]
  for (const v of versions) {
    const url = `https://github.com/ggml-org/whisper.cpp/releases/download/v${v}/whisper-bin-x64.zip`
    try {
      console.log(`Downloading ${url}`)
      const res = await fetch(url, { redirect: 'follow' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const work = join(tmpdir(), `reelcut-whisper-${Date.now()}`)
      mkdirSync(work, { recursive: true })
      const zip = join(work, 'whisper.zip')
      writeFileSync(zip, Buffer.from(await res.arrayBuffer()))
      const out = join(work, 'x')
      extractZip(zip, out)
      const found = findFile(out, exe)
      if (!found) throw new Error(`${exe} not in the archive`)
      install(dirname(found))
      writeFileSync(join(target, 'VERSION'), `whisper.cpp v${v}\n`)
      rmSync(work, { recursive: true, force: true })
      return
    } catch (err) {
      lastErr = err
      console.warn(`  v${v} failed: ${err.message}`)
    }
  }
  throw lastErr
}

function fromLocal() {
  const bin = process.env.WHISPER_BIN ?? (process.env.WHISPER_SRC ? join(process.env.WHISPER_SRC, 'build', 'bin', exe) : null)
  if (!bin || !existsSync(bin)) {
    throw new Error(
      'No prebuilt whisper-cli for this platform. Build whisper.cpp (https://github.com/ggml-org/whisper.cpp) and run:\n' +
        '  WHISPER_SRC=/path/to/whisper.cpp npm run fetch:whisper\n' +
        'or install it on PATH (macOS: brew install whisper-cpp).'
    )
  }
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  copyFileSync(bin, join(target, exe))
  chmodSync(join(target, exe), 0o755)
  console.log(`whisper-cli copied to ${target}`)
}

try {
  if (process.platform === 'win32' && !process.env.WHISPER_BIN && !process.env.WHISPER_SRC) await windows()
  else fromLocal()
} catch (err) {
  console.error(`fetch-whisper: ${err.message}`)
  process.exit(1)
}
