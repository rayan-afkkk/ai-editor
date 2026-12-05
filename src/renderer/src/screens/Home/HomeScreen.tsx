import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Film, FolderOpen, Settings, Trash, Upload } from 'lucide-react'
import type { ProjectSummary, SpokenLanguage } from '@shared/schemas/project'
import { LanguageModal } from '../../components/LanguageModal'
import { SUPPORTED_VIDEO_EXTENSIONS } from '@shared/schemas/project'
import { Logo } from '../../components/ui'
import { call } from '../../lib/ipc'
import { formatDuration, relativeTime, STYLE_LABEL } from '../../lib/format'
import { useApp } from '../../store/app'

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes('Files')
}

export function HomeScreen(): ReactNode {
  const { projects, projectsLoaded, refreshProjects, navigate, toastError, jobs } = useApp()
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [defaultLang, setDefaultLang] = useState<SpokenLanguage>('en')
  const dragDepth = useRef(0)

  useEffect(() => {
    void call('settings:get')
      .then((s) => setDefaultLang(s.defaultLanguage))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    void refreshProjects()
  }, [refreshProjects])

  /** Asks for the spoken language first; the import starts from the modal. */
  const startImport = useCallback(async (path: string) => setPending(path), [])

  const confirmImport = useCallback(
    async (path: string, language: SpokenLanguage) => {
      setPending(null)
      setBusy(true)
      try {
        const { project, jobId } = await call('projects:import', path, language)
        navigate({ name: 'processing', projectId: project.id, jobId })
      } catch (err) {
        toastError(err)
      } finally {
        setBusy(false)
      }
    },
    [navigate, toastError]
  )

  const browse = async (): Promise<void> => {
    if (busy) return
    try {
      const path = await call('dialog:openVideo')
      if (path) await startImport(path)
    } catch (err) {
      toastError(err)
    }
  }

  const onDrop = (e: DragEvent): void => {
    e.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (busy) return
    const file = e.dataTransfer.files[0]
    if (!file) return
    const path = window.reelcut.getPathForFile(file)
    if (!path) {
      toastError(new Error('Could not read the dropped file’s location. Try “Browse files” instead.'))
      return
    }
    void startImport(path)
  }

  const openProject = (p: ProjectSummary): void => {
    const running = Object.values(jobs).find((j) => j.projectId === p.id && j.state === 'running')
    if (running) navigate({ name: 'processing', projectId: p.id, jobId: running.id })
    else navigate({ name: 'editor', projectId: p.id })
  }

  const deleteProject = async (p: ProjectSummary): Promise<void> => {
    const ok = window.confirm(
      `Delete “${p.name}”?\n\nThis removes reelcut’s project files (preview, transcript, edit plan). Your original video is not touched.`
    )
    if (!ok) return
    try {
      await call('projects:delete', p.id)
      await refreshProjects()
    } catch (err) {
      toastError(err)
    }
  }

  return (
    <div
      className="screen"
      onDragEnter={(e) => {
        if (!hasFiles(e)) return
        dragDepth.current++
        setDragging(true)
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDragging(false)
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault()
      }}
      onDrop={onDrop}
    >
      {pending ? (
        <LanguageModal
          fileName={pending.split(/[\\/]/).pop() ?? pending}
          initial={defaultLang}
          onCancel={() => setPending(null)}
          onConfirm={(l) => void confirmImport(pending, l)}
        />
      ) : null}
      <header className="app-header drag titlebar-pad titlebar-pad-left">
        <Logo />
        <div className="spacer" />
        <button
          className="btn btn-ghost btn-icon"
          title="Settings"
          onClick={() => navigate({ name: 'settings', back: { name: 'home' } })}
        >
          <Settings />
        </button>
      </header>

      <div className="screen-body">
        <div className="home">
          <div className="home-hero">
            <h1>
              Talking head in. <em>Reel out.</em>
            </h1>
            <p>Drop a video and reelcut cuts the silences, adds captions, zooms and motion graphics, all on your PC.</p>
          </div>

          <div
            className={`import-zone${dragging ? ' dragging' : ''}${busy ? ' busy' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => void browse()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') void browse()
            }}
          >
            <div className="import-icon">
              <Upload />
            </div>
            <h2>{busy ? 'Reading video…' : dragging ? 'Drop to import' : 'Drop a video here'}</h2>
            <p>Talking-head or vlog footage · we never modify your original file</p>
            <div className="import-meta">
              {SUPPORTED_VIDEO_EXTENSIONS.map((x) => (
                <span key={x} className="badge">
                  .{x}
                </span>
              ))}
            </div>
            <button
              className="btn btn-sm"
              onClick={(e) => {
                e.stopPropagation()
                void browse()
              }}
              disabled={busy}
            >
              <FolderOpen /> Browse files
            </button>
          </div>

          <div className="recent-header">
            <h3>Recent projects</h3>
            {projects.length > 0 ? <span className="muted">{projects.length} total</span> : null}
          </div>

          {projectsLoaded && projects.length === 0 ? (
            <div className="empty">No projects yet. Your imported videos will show up here.</div>
          ) : (
            <div className="project-grid">
              {projects.map((p) => (
                <ProjectCard key={p.id} p={p} onOpen={() => openProject(p)} onDelete={() => void deleteProject(p)} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

const STATUS_LABEL: Record<ProjectSummary['status'], string> = {
  ready: 'Ready',
  draft: 'Draft',
  processing: 'Processing',
  failed: 'Needs attention'
}

function ProjectCard(props: { p: ProjectSummary; onOpen: () => void; onDelete: () => void }): ReactNode {
  const { p } = props
  return (
    <div
      className="project-card"
      role="button"
      tabIndex={0}
      onClick={props.onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter') props.onOpen()
      }}
    >
      <div className="project-thumb">
        {p.thumbnailUrl ? <img src={p.thumbnailUrl} alt="" draggable={false} /> : <Film className="placeholder" />}
        <span className={`badge badge-dot status badge-${p.status}`}>{STATUS_LABEL[p.status]}</span>
        <span className="duration mono">{formatDuration(p.durationSec)}</span>
      </div>
      <div className="project-info">
        <div className="project-name" title={p.name}>
          {p.name}
        </div>
        <div className="project-meta">
          <span>{STYLE_LABEL[p.style]}</span>
          <span className="dot" />
          <span>{relativeTime(p.updatedAt)}</span>
          {p.sourceMissing ? (
            <>
              <span className="dot" />
              <span style={{ color: 'var(--orange)' }}>Original missing</span>
            </>
          ) : null}
        </div>
      </div>
      <div className="card-actions">
        <button
          className="btn btn-sm btn-icon btn-danger"
          title="Delete project"
          onClick={(e) => {
            e.stopPropagation()
            props.onDelete()
          }}
        >
          <Trash />
        </button>
      </div>
    </div>
  )
}
