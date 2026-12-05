import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, CircleCheck, CircleX, Cloud, Cpu, Download, FolderOpen, HardDrive, KeyRound, LoaderCircle, Mic, Sparkles, Zap } from 'lucide-react'
import type { SystemInfo } from '@shared/ipc-contract'
import { LANGUAGE_LABEL, type SpokenLanguage } from '@shared/schemas/project'
import {
  EnglishModelSchema,
  EXPORT_QUALITY_INFO,
  MultiModelSchema,
  WHISPER_MODEL_INFO,
  type EnglishModel,
  type ExportQuality,
  type MultiModel,
  type SettingsPatch,
  type SettingsView
} from '@shared/schemas/settings'
import { Field, Logo, Segmented } from '../../components/ui'
import { call, errorInfo } from '../../lib/ipc'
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

  const [testing, setTesting] = useState<{ state: 'idle' | 'running' | 'ok' | 'error'; message: string }>({ state: 'idle', message: '' })
  const testConnection = async (): Promise<void> => {
    setTesting({ state: 'running', message: 'Testing…' })
    try {
      setTesting({ state: 'ok', message: await call('settings:testLlm') })
    } catch (err) {
      const info = errorInfo(err)
      setTesting({ state: 'error', message: info.title })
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
              <div className="input-row" style={{ alignItems: 'center' }}>
                <button
                  className="btn"
                  disabled={testing.state === 'running' || (s.llmProvider === 'gemini' && !s.hasGeminiKey)}
                  onClick={() => void testConnection()}
                >
                  {testing.state === 'running' ? <LoaderCircle className="spin" /> : <Zap />} Test connection
                </button>
                {testing.state !== 'idle' && testing.state !== 'running' ? (
                  <span className={`key-status ${testing.state === 'ok' ? 'ok' : 'bad'}`}>
                    {testing.state === 'ok' ? <CircleCheck /> : <CircleX />}
                    {testing.message}
                  </span>
                ) : null}
              </div>
              <div className="faint" style={{ fontSize: 12 }}>
                Without a working provider, reelcut still edits your video with built-in rules (cuts, captions, zooms, emojis).
              </div>
            </section>

            <section className="panel settings-section">
              <h2>
                <Mic /> Transcription
              </h2>
              <Field label="Default language" hint="You can still pick the language for each video when you import it.">
                <select className="select" value={s.defaultLanguage} onChange={(e) => void save({ defaultLanguage: e.target.value as SpokenLanguage })}>
                  {(Object.keys(LANGUAGE_LABEL) as SpokenLanguage[]).map((l) => (
                    <option key={l} value={l}>
                      {LANGUAGE_LABEL[l]}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="settings-grid">
                <Field label="English model" hint={`${WHISPER_MODEL_INFO[s.whisperModelEnglish].note} Downloaded once on first use.`}>
                  <select className="select" value={s.whisperModelEnglish} onChange={(e) => void save({ whisperModelEnglish: e.target.value as EnglishModel })}>
                    {EnglishModelSchema.options.map((m) => (
                      <option key={m} value={m}>
                        {WHISPER_MODEL_INFO[m].label} · {WHISPER_MODEL_INFO[m].sizeMb} MB
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Urdu / Hindi / other model" hint={`${WHISPER_MODEL_INFO[s.whisperModelMulti].note} Downloaded once on first use.`}>
                  <select className="select" value={s.whisperModelMulti} onChange={(e) => void save({ whisperModelMulti: e.target.value as MultiModel })}>
                    {MultiModelSchema.options.map((m) => (
                      <option key={m} value={m}>
                        {WHISPER_MODEL_INFO[m].label} · {WHISPER_MODEL_INFO[m].sizeMb} MB
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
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
                  <SysRow ok={sys.whisper.ok} label="Whisper" value={sys.whisper.path ?? 'not found: reinstall reelcut'} />
                  <SysRow ok={sys.models.length > 0} label="Speech models" value={sys.models.length ? sys.models.join(', ') : 'none yet (downloaded on first import)'} />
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
