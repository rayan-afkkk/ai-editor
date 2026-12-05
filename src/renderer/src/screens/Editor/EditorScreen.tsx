import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, CircleExclamationPoint, Download, RefreshCw, Settings, Sparkles } from 'lucide-react'
import { call, errorInfo } from '../../lib/ipc'
import { useApp } from '../../store/app'
import { useEditor } from './editorStore'
import { playback } from './editorStore'
import { Inspector } from './Inspector'
import { PhonePreview } from './PhonePreview'
import { Sidebar } from './Sidebar'
import { Timeline } from './Timeline'

function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

export function EditorScreen(props: { projectId: string }): ReactNode {
  const { navigate, toast, toastError } = useApp()
  const project = useEditor((s) => s.project)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [name, setName] = useState('')

  useEffect(() => {
    setLoadError(null)
    useEditor
      .getState()
      .load(props.projectId)
      .catch((err: unknown) => setLoadError(errorInfo(err).title))
    return () => useEditor.getState().reset()
  }, [props.projectId])

  useEffect(() => {
    if (project) setName(project.name)
  }, [project])

  // Keyboard: Space play/pause, Esc deselect, Delete removes the selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTyping(e)) return
      const s = useEditor.getState()
      if (e.code === 'Space') {
        e.preventDefault()
        playback.toggle()
      } else if (e.key === 'Escape') {
        s.select(null)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (s.selection?.kind === 'graphic') s.deleteGraphic(s.selection.id)
        else if (s.selection?.kind === 'zoom') s.deleteZoom(s.selection.index)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const commitName = (): void => {
    const trimmed = name.trim()
    if (!project) return
    if (!trimmed) setName(project.name)
    else if (trimmed !== project.name) void useEditor.getState().updateProject({ name: trimmed })
  }

  const rebuild = async (): Promise<void> => {
    if (!project) return
    try {
      const { jobId } = await call('projects:rebuildProxy', project.id)
      navigate({ name: 'processing', projectId: project.id, jobId })
    } catch (err) {
      toastError(err)
    }
  }

  if (loadError) {
    return (
      <div className="screen" style={{ alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <div className="banner error">
          <CircleExclamationPoint />
          {loadError}
        </div>
        <button className="btn" onClick={() => navigate({ name: 'home' })}>
          Back to home
        </button>
      </div>
    )
  }

  const needsProxy = project && !project.proxyUrl && project.status !== 'processing'

  return (
    <div className="editor">
      <header className="ed-top drag titlebar-pad titlebar-pad-left">
        <button className="btn btn-ghost btn-icon" title="Home" onClick={() => navigate({ name: 'home' })}>
          <ArrowLeft />
        </button>
        <input
          className="name-input"
          value={name}
          size={Math.max(8, name.length)}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              setName(project?.name ?? '')
              e.currentTarget.blur()
            }
          }}
          disabled={!project}
          spellCheck={false}
        />
        <span className="badge">Mock plan</span>
        <div className="spacer" />
        <button
          className="btn btn-ghost btn-icon"
          title="Settings"
          onClick={() => navigate({ name: 'settings', back: { name: 'editor', projectId: props.projectId } })}
        >
          <Settings />
        </button>
        <span className="divider" />
        <button className="btn" onClick={() => toast({ kind: 'info', title: 'AI planning arrives in Phase 4. You’re seeing a mock plan for now.' })}>
          <Sparkles /> Re-run AI
        </button>
        <button className="btn btn-primary" onClick={() => toast({ kind: 'info', title: 'Export arrives in Phase 7.' })}>
          <Download /> Export reel
        </button>
      </header>

      <Sidebar />

      <div style={{ gridArea: 'stage', position: 'relative', display: 'flex', minWidth: 0, minHeight: 0 }}>
        {project && (needsProxy || project.sourceMissing) ? (
          <div style={{ position: 'absolute', top: 14, left: 18, right: 18, zIndex: 5, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {needsProxy ? (
              <div className="banner warn">
                <CircleExclamationPoint />
                <span className="grow">{project.error ?? 'The preview proxy has not been built.'}</span>
                {!project.sourceMissing ? (
                  <button className="btn btn-sm" onClick={() => void rebuild()}>
                    <RefreshCw /> Rebuild preview
                  </button>
                ) : null}
              </div>
            ) : null}
            {project.sourceMissing ? (
              <div className="banner error">
                <CircleExclamationPoint />
                <span className="grow">
                  Original video not found at <code>{project.sourcePath}</code>. Move it back to export this project.
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
        <div style={{ flex: 1, display: 'flex', minWidth: 0 }}>
          <PhonePreview />
        </div>
      </div>

      <Inspector />
      <Timeline />
    </div>
  )
}
