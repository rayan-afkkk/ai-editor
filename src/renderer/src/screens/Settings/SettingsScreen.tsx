import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, CircleCheck, CircleX, Cloud, Cpu, Download, FolderOpen, HardDrive, KeyRound, Mic, Sparkles } from 'lucide-react'
import type { SystemInfo } from '@shared/ipc-contract'
import {
  EXPORT_QUALITY_INFO,
  WHISPER_MODEL_INFO,
  type ExportQuality,
  type SettingsPatch,
  type SettingsView,
  type WhisperModel
} from '@shared/schemas/settings'
import { Field, Logo, Segmented } from '../../components/ui'
import { call } from '../../lib/ipc'
import { useApp, type Screen } from '../../store/app'

export function SettingsScreen(props: { back: Exclude<Screen, { name: 'settings' }> }): ReactNode {
  const { navigate, toastError, toast } = useApp()
  const [s, setS] = useState<SettingsView | null>(null)
  const [sys, setSys] = useState<SystemInfo | null>(null)
  const [keyDraft, setKeyDraft] = useState('')
  // Local drafts for text fields; saved on blur.
  const [drafts, setDrafts] = useState({ geminiModel: '', ollamaUrl: '', ollamaModel: '' })

  useEffect(() => {
    void call('settings:get')
      .then((v) => {
        setS(v)
        setDrafts({ geminiModel: v.geminiModel, ollamaUrl: v.ollamaUrl, ollamaModel: v.ollamaModel })
      })
      .catch(toastError)
    void call('system:info').then(setSys).catch(toastError)
  }, [toastError])

  const save = async (patch: SettingsPatch): Promise<void> => {
    try {
      setS(await call('settings:update', patch))
    } catch (err) {
      toastError(err)
    }
  }

  const saveDraft = (key: keyof typeof drafts): void => {
    if (!s || drafts[key].trim() === s[key]) return
    void save({ [key]: drafts[key].trim() })
  }

  const saveKey = async (key: string | null): Promise<void> => {
    try {
      setS(await call('settings:setGeminiKey', key))
      setKeyDraft('')
      toast({ kind: 'info', title: key ? '✓ API key saved securely' : 'API key removed' })
    } catch (err) {
      toastError(err)
    }
  }

  const chooseFolder = async (): Promise<void> => {
    const dir = await call('dialog:chooseFolder').catch((e: unknown) => {
      toastError(e)
      return null
    })
    if (dir) await save({ outputDir: dir })
  }

  return (
    <div className="screen">
      <header className="app-header drag titlebar-pad titlebar-pad-left">
        <button className="btn btn-ghost btn-icon" title="Back" onClick={() => navigate(props.back)}>
          <ArrowLeft />
        </button>
        <Logo />
      </header>
      <div className="screen-body">
        {!s ? null : (
          <div className="settings">
            <h1>Settings</h1>

            <section className="panel settings-section">
              <h2>
                <Sparkles /> AI edit plan
              </h2>
              <Field label="Provider">
                <div>
                  <Segmented
                    value={s.llmProvider}
                    onChange={(v) => void save({ llmProvider: v })}
                    options={[
                      { value: 'gemini', label: 'Gemini (cloud, free tier)', icon: <Cloud /> },
                      { value: 'ollama', label: 'Ollama (offline)', icon: <Cpu /> }
                    ]}
                  />
                </div>
              </Field>

              {s.llmProvider === 'gemini' ? (
                <>
                  <Field
                    label="Gemini API key"
                    hint={
                      s.secureStorageAvailable
                        ? 'Encrypted with your OS keychain. Get a free key at aistudio.google.com.'
                        : 'Secure storage is not available on this system, so keys cannot be saved.'
                    }
                  >
                    <div className="input-row">
                      <input
                        className="input"
                        type="password"
                        placeholder={s.hasGeminiKey ? '•••••••••••••••• (saved)' : 'Paste your API key'}
                        value={keyDraft}
                        onChange={(e) => setKeyDraft(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <button
                        className="btn btn-primary"
                        disabled={!keyDraft.trim() || !s.secureStorageAvailable}
                        onClick={() => void saveKey(keyDraft)}
                      >
                        <KeyRound /> Save
                      </button>
                      {s.hasGeminiKey ? (
                        <button className="btn btn-danger" onClick={() => void saveKey(null)}>
                          Remove
                        </button>
                      ) : null}
                    </div>
                  </Field>
                  <div className={`key-status${s.hasGeminiKey ? ' ok' : ' muted'}`}>
                    {s.hasGeminiKey ? <CircleCheck /> : <CircleX />}
                    {s.hasGeminiKey ? 'Key saved' : 'No key saved'}
                  </div>
                  <Field label="Model">
                    <input
                      className="input"
                      value={drafts.geminiModel}
                      onChange={(e) => setDrafts({ ...drafts, geminiModel: e.target.value })}
                      onBlur={() => saveDraft('geminiModel')}
                    />
                  </Field>
                </>
              ) : (
                <div className="settings-grid">
                  <Field label="Ollama URL" hint="Install Ollama from ollama.com, then run it.">
                    <input
                      className="input"
                      value={drafts.ollamaUrl}
                      onChange={(e) => setDrafts({ ...drafts, ollamaUrl: e.target.value })}
                      onBlur={() => saveDraft('ollamaUrl')}
                    />
                  </Field>
                  <Field label="Model" hint="llama3.2:3b suits CPU-only laptops; llama3.1:8b is better but slow.">
                    <input
                      className="input"
                      value={drafts.ollamaModel}
                      onChange={(e) => setDrafts({ ...drafts, ollamaModel: e.target.value })}
                      onBlur={() => saveDraft('ollamaModel')}
                    />
                  </Field>
                </div>
              )}
            </section>

            <section className="panel settings-section">
              <h2>
                <Mic /> Transcription
              </h2>
              <Field label="Whisper model" hint={`${WHISPER_MODEL_INFO[s.whisperModel].note} Downloaded once (~${WHISPER_MODEL_INFO[s.whisperModel].sizeMb} MB) on first use.`}>
                <select
                  className="select"
                  value={s.whisperModel}
                  onChange={(e) => void save({ whisperModel: e.target.value as WhisperModel })}
                >
                  {(Object.keys(WHISPER_MODEL_INFO) as WhisperModel[]).map((m) => (
                    <option key={m} value={m}>
                      {WHISPER_MODEL_INFO[m].label} · {WHISPER_MODEL_INFO[m].sizeMb} MB
                    </option>
                  ))}
                </select>
              </Field>
            </section>

            <section className="panel settings-section">
              <h2>
                <Download /> Export
              </h2>
              <div className="settings-grid">
                <Field label="Quality" hint="1080×1920 · 30 fps · H.264 MP4">
                  <select
                    className="select"
                    value={s.exportQuality}
                    onChange={(e) => void save({ exportQuality: e.target.value as ExportQuality })}
                  >
                    {(Object.keys(EXPORT_QUALITY_INFO) as ExportQuality[]).map((q) => (
                      <option key={q} value={q}>
                        {EXPORT_QUALITY_INFO[q].label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Output folder" hint={s.outputDir ? undefined : 'Default folder'}>
                  <div className="input-row">
                    <input className="input" readOnly value={s.resolvedOutputDir} title={s.resolvedOutputDir} />
                    <button className="btn btn-icon" title="Choose folder" onClick={() => void chooseFolder()}>
                      <FolderOpen />
                    </button>
                  </div>
                </Field>
              </div>
            </section>

            <section className="panel settings-section">
              <h2>
                <HardDrive /> System
              </h2>
              {sys ? (
                <>
                  <SysRow ok={sys.ffmpeg.ok} label="FFmpeg" value={sys.ffmpeg.version ?? 'not found'} />
                  <SysRow ok={sys.ffprobe.ok} label="FFprobe" value={sys.ffprobe.version ?? 'not found'} />
                  <SysRow ok label="Projects folder" value={sys.projectsDir} />
                  <div className="faint" style={{ fontSize: 12 }}>
                    reelcut {sys.appVersion} · {sys.platform}
                  </div>
                </>
              ) : null}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

function SysRow(props: { ok: boolean; label: string; value: string }): ReactNode {
  return (
    <div className="sys-row">
      {props.ok ? <CircleCheck className="ok" /> : <CircleX className="bad" />}
      <span style={{ width: 120, flex: 'none' }}>{props.label}</span>
      <code title={props.value}>{props.value}</code>
    </div>
  )
}
