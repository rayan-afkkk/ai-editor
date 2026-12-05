# reelcut

A desktop AI reel editor. Import a talking-head or vlog video and reelcut turns it into a vertical reel (9:16) with jump cuts, animated captions, zooms and motion graphics, then exports an MP4. Everything runs locally on your PC (Windows first, macOS later).

## ⬇️ Download

**Windows:** [**Download the latest installer (.exe)**](https://github.com/rayan-afkkk/ai-editor/releases/latest). Get `reelcut-x.y.z-setup.exe` from the release's Assets and run it.

The installer isn't code-signed yet, so Windows SmartScreen will warn you. Click **More info**, then **Run anyway**.

> **Status: phases 1–4 of 7.** Import, Whisper transcription, silence/filler cuts, the AI edit plan (Gemini or Ollama, with a built-in fallback) and the animated preview all work. Reframing and MP4 export come next.

| Phase | What | Status |
|---|---|---|
| 1 | Skeleton: UI shell, Home/Editor/Processing/Settings, video import with ffprobe + proxy | ✅ |
| 2 | Whisper transcription + Remotion Player with word-by-word captions | ✅ |
| 3 | Silence detection, rule-based cuts, time mapping, cut preview | ✅ |
| 4 | AI edit plan (Gemini, then Ollama), zooms, graphics, hook, CTA, Roman Urdu captions | ✅ |
| 5 | Face-tracked 9:16 reframing | ⏳ |
| 6 | Timeline editing (drag cuts/graphics, edit text). Re-run AI is already there | ◐ |
| 7 | Export with Remotion `renderMedia`, installers | ⏳ |

## How it works

1. **Import.** Pick the spoken language (English, Urdu, Hindi or auto-detect). reelcut reads the video with ffprobe and makes a 540p preview copy. Your original is never changed.
2. **Transcribe.** [whisper.cpp](https://github.com/ggml-org/whisper.cpp) runs on your CPU and gives a timestamp for every word. The speech model downloads once on first use: *Base (English)* is 57 MB; *Small (multilingual)*, used for Urdu/Hindi, is 181 MB.
3. **Find pauses.** ffmpeg `silencedetect` (−35 dB, 0.4 s) finds dead air.
4. **Plan the edit.** The AI gets the numbered transcript and returns which words to keep, which words to highlight, and where to put zooms, graphics, the hook and the CTA. reelcut checks the answer (zod). If it's invalid, reelcut sends the errors back to the AI once. If that also fails, or there is no key, the **built-in rules** make the plan instead (they cut fillers and pauses, add highlights, zooms every ~6 s, emoji pops and list labels).
5. **Preview & tweak.** The editor plays the reel with Remotion. Turning a toggle off hides cuts, zooms, graphics or emojis without deleting them. Edits are saved to `editplan.json` automatically.

### Set up the AI (free)

- **Gemini (recommended):** get a free API key at [aistudio.google.com](https://aistudio.google.com/apikey), then paste it into **Settings → AI edit plan** and click **Test connection**. The key is encrypted with Windows DPAPI / macOS Keychain. The default model `gemini-flash-latest` is on the free tier.
- **Ollama (offline):** install [Ollama](https://ollama.com), run `ollama pull llama3.2:3b`, then choose Ollama in Settings. It's slower on a laptop CPU and not as good as Gemini.
- **Roman Urdu captions:** for Urdu/Hindi videos, set **Script** to *Roman* (or leave it on *Auto*). The AI rewrites the captions as "yeh bohat acha hai". This needs Gemini or Ollama.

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

Then get the whisper.cpp engine (`whisper-cli`):

```bash
npm run fetch:whisper
```

On Windows this downloads the official prebuilt CPU build into `vendor/whisper/win32-x64/`. On macOS/Linux, build whisper.cpp yourself and point the script at it (`WHISPER_SRC=/path/to/whisper.cpp npm run fetch:whisper`), or install it on your PATH (macOS: `brew install whisper-cpp`). You can also point reelcut at any binary with the `REELCUT_WHISPER` environment variable.

## Run

```bash
npm run dev
```

This starts the app with hot reload. Drag an MP4/MOV onto the home screen (or click **Browse files**).

Other scripts:

| Command | What it does |
|---|---|
| `npm test` | Unit + integration tests (Vitest). The ffmpeg tests generate small clips on the fly. Set `REELCUT_TEST_WHISPER_MODEL=/path/to/ggml-tiny.en-q5_1.bin` to also run a real transcription (CI does). |
| `npm run fetch:whisper` | Put `whisper-cli` in `vendor/whisper/` (bundled into installers) |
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

`.github/workflows/release.yml` publishes a new GitHub Release with the Windows installer whenever the `version` in `package.json` on the default branch has no release yet. To ship a new version, bump `version`, update `.github/release-notes.md` and push. GitHub builds the `.exe` on a Windows machine, and it shows up under **Releases** about 10 minutes later. Before building, the workflow fetches whisper.cpp, runs the typecheck and tests (including a real transcription with the tiny model), and checks that `whisper-cli.exe` is bundled.

## Where your data lives

reelcut **never modifies your original video**. It only reads it. Each project is a folder in the app's user data directory:

- Windows: `%APPDATA%\reelcut\projects\<id>\`
- macOS: `~/Library/Application Support/reelcut/projects/<id>/`

```
project.json      name, source path, video info, style, format, options
proxy.mp4         540p preview copy (small, for smooth playback)
thumb.jpg         thumbnail
audio.wav         16 kHz mono audio for Whisper
transcript.json   words with timestamps, detected language, pauses
editplan.json     the edit: kept ranges, captions, zooms, graphics, hook, CTA (source seconds)
```

Deleting a project removes only this folder. The original video stays where it was. If you move or rename the original, the project shows "Original missing". The preview still works from the proxy, but export will need the original back.

Speech models are in `models/` and settings in `settings.json`, both next to `projects/`. The Gemini API key is encrypted with the OS keychain (Electron `safeStorage`: DPAPI on Windows, Keychain on macOS) in `secrets.json`, and it is never sent to the UI.

## Project structure

```
src/main/        Electron main: project store, ffmpeg/ffprobe, whisper, LLM providers, jobs, IPC, media protocol
src/preload/     typed IPC bridge (contextIsolation on, sandboxed, no nodeIntegration)
src/renderer/    React UI (Home, Processing, Editor, Settings)
src/remotion/    reel composition, motion graphics, caption themes
src/shared/      zod schemas, IPC contract, time mapping, cut/plan logic (rules + LLM conversion)
scripts/         fetch-whisper.mjs
```

How the pieces talk:

- **IPC.** Every call is listed in `src/shared/ipc-contract.ts`. The preload exposes only those channels. The main process validates every argument with zod and returns `{ ok, data | error }`, so error codes (e.g. `FFMPEG_MISSING`) reach the UI intact.
- **Media.** The renderer has no file system access. Video and thumbnails are served via `reelcut-media://project/<id>/<file>` and `reelcut-media://source/<id>` (with byte ranges, for seeking).
- **Jobs.** Heavy work (ffmpeg) runs as child processes from the main process. Progress is broadcast as `job:update` events, and every job can be cancelled.
- **Time.** All EditPlan times are in source seconds. `src/shared/timemap.ts` converts between source and output time after cuts, and is covered by tests.

## Troubleshooting

- **"FFmpeg could not be found"**: run `npm install` again (it re-downloads the binary). Behind a proxy, set `HTTPS_PROXY` first. You can also point reelcut at your own build with the `REELCUT_FFMPEG` / `REELCUT_FFPROBE` environment variables.
- **"Secure storage is not available"** (Linux only): install and unlock a keyring (GNOME Keyring / KWallet). Windows and macOS always have one.
- **"Gemini rejected the API key"**: paste the key again in Settings and click **Test connection**. Free-tier limits ("limit reached") reset after a minute; press **Re-run AI** then.
- **"Could not reach Ollama"**: start Ollama, check the URL in Settings, and `ollama pull` the model named there.
- **The speech model download fails**: it comes from huggingface.co. Check your connection or proxy and import again. A half-finished download is never used.
- **Transcription is slow**: Whisper runs on the CPU. Base takes roughly a third to a half of the video's length on a 4-core laptop. Small (multilingual) is about 3× slower.
- **A video won't preview**: reelcut previews a 540p H.264 proxy, so most formats work, including iPhone HEVC. If a proxy failed, open the project and click **Rebuild preview**.

## Licences

Remotion is free for individuals and companies with up to 3 people. Larger companies need a [company licence](https://www.remotion.dev/license). The bundled FFmpeg builds are GPL. whisper.cpp and its models are MIT licensed. `src/main/__tests__/fixtures/jfk.mp3` is the whisper.cpp sample (a public-domain speech).
