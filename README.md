# reelcut

A desktop AI reel editor. Import a talking-head or vlog video and reelcut turns it into a vertical reel (9:16) with jump cuts, animated captions, zooms and motion graphics, then exports an MP4. Everything runs locally on your PC (Windows first, macOS later).

## ⬇️ Download

**Windows:** [**Download the latest installer (.exe)**](https://github.com/rayan-afkkk/ai-editor/releases/latest). Get `reelcut-x.y.z-setup.exe` from the release's Assets and run it.

The installer isn't code-signed yet, so Windows SmartScreen will warn you. Click **More info**, then **Run anyway**.

> **Status: Phase 1 of 7.** The app shell, import (ffprobe + preview proxy), project storage and settings are real. The edit plan in the editor is **mock data** until the transcription and AI phases land.

| Phase | What | Status |
|---|---|---|
| 1 | Skeleton: UI shell, Home/Editor/Processing/Settings, video import with ffprobe + proxy | ✅ |
| 2 | Whisper transcription + Remotion Player with word-by-word captions | ⏳ |
| 3 | Silence detection, rule-based cuts, time mapping, cut preview | ⏳ |
| 4 | AI edit plan (Gemini, then Ollama), zooms, graphics, hook, CTA | ⏳ |
| 5 | Face-tracked 9:16 reframing | ⏳ |
| 6 | Timeline editing (drag cuts/graphics, edit text, Re-run AI) | ⏳ |
| 7 | Export with Remotion `renderMedia`, installers | ⏳ |

## Requirements

- **Node.js 22.12 or newer** (https://nodejs.org, LTS installer)
- **Git**
- Windows 10/11 (x64) or macOS. Linux works for development.

FFmpeg and FFprobe are bundled through `ffmpeg-static` / `ffprobe-static`. There's nothing to install separately.

## Setup

```bash
git clone <this repo>
cd ai-editor
npm install
```

`npm install` downloads Electron and the FFmpeg binary for **your** OS, so run it on the machine you develop on (don't copy `node_modules` between Windows and macOS).

## Run

```bash
npm run dev
```

This starts the app with hot reload. Drag an MP4/MOV onto the home screen (or click **Browse files**).

Other scripts:

| Command | What it does |
|---|---|
| `npm test` | Unit + integration tests (Vitest). The ffmpeg tests generate small clips on the fly. |
| `npm run typecheck` | Strict TypeScript check for main/preload/shared and the renderer |
| `npm run build` | Production build into `out/` |
| `npm run preview` | Run the production build |

## Build an installer

Installers are built with [electron-builder](https://www.electron.build) (config in `electron-builder.yml`). **Build each platform on that platform**, because the bundled FFmpeg binary comes from the machine that ran `npm install`.

```bash
npm run dist:win     # on Windows → release/<version>/reelcut-<version>-setup.exe (NSIS)
npm run dist:mac     # on macOS  → release/<version>/reelcut-<version>-<arch>.dmg
npm run dist:dir     # unpacked app folder, quick packaging test on any OS
```

The installer is unsigned, so Windows SmartScreen will warn on first launch ("More info" → "Run anyway"). Code signing can be added later.

### Automatic release builds

`.github/workflows/release.yml` publishes a new GitHub Release with the Windows installer whenever the `version` in `package.json` on the default branch has no release yet. To ship a new version, bump `version`, update `.github/release-notes.md` and push. GitHub builds the `.exe` on a Windows machine (typecheck and tests run first), and it shows up under **Releases** about 10 minutes later.

## Where your data lives

reelcut **never modifies your original video**. It only reads it. Each project is a folder in the app's user data directory:

- Windows: `%APPDATA%\reelcut\projects\<id>\`
- macOS: `~/Library/Application Support/reelcut/projects/<id>/`

```
project.json      name, source path, video info, style, format, options
proxy.mp4         540p preview copy (small, for smooth playback)
thumb.jpg         thumbnail
transcript.json   (Phase 2)
editplan.json     (Phase 4)
```

Deleting a project removes only this folder. The original video stays where it was. If you move or rename the original, the project shows "Original missing". The preview still works from the proxy, but export will need the original back.

Settings live in `settings.json` next to `projects/`. The Gemini API key is encrypted with the OS keychain (Electron `safeStorage`: DPAPI on Windows, Keychain on macOS) in `secrets.json`, and it is never sent to the UI.

## Project structure

```
src/main/        Electron main: project store, ffmpeg/ffprobe, jobs, IPC, media protocol
src/preload/     typed IPC bridge (contextIsolation on, sandboxed, no nodeIntegration)
src/renderer/    React UI (Home, Processing, Editor, Settings)
src/remotion/    compositions, graphics, caption themes (Phase 2+)
src/shared/      zod schemas, IPC contract, time mapping, mock plan
```

How the pieces talk:

- **IPC.** Every call is listed in `src/shared/ipc-contract.ts`. The preload exposes only those channels. The main process validates every argument with zod and returns `{ ok, data | error }`, so error codes (e.g. `FFMPEG_MISSING`) reach the UI intact.
- **Media.** The renderer has no file system access. Video and thumbnails are served via `reelcut-media://project/<id>/<file>` and `reelcut-media://source/<id>` (with byte ranges, for seeking).
- **Jobs.** Heavy work (ffmpeg) runs as child processes from the main process. Progress is broadcast as `job:update` events, and every job can be cancelled.
- **Time.** All EditPlan times are in source seconds. `src/shared/timemap.ts` converts between source and output time after cuts, and is covered by tests.

## Troubleshooting

- **"FFmpeg could not be found"**: run `npm install` again (it re-downloads the binary). Behind a proxy, set `HTTPS_PROXY` first. You can also point reelcut at your own build with the `REELCUT_FFMPEG` / `REELCUT_FFPROBE` environment variables.
- **"Secure storage is not available"** (Linux only): install and unlock a keyring (GNOME Keyring / KWallet). Windows and macOS always have one.
- **A video won't preview**: reelcut previews a 540p H.264 proxy, so most formats work, including iPhone HEVC. If a proxy failed, open the project and click **Rebuild preview**.

## Licences

Remotion (used from Phase 2) is free for individuals and companies with up to 3 people. Larger companies need a [company licence](https://www.remotion.dev/license). The bundled FFmpeg builds are GPL.
