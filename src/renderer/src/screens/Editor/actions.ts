import { call } from '../../lib/ipc'
import { useApp } from '../../store/app'
import { useEditor } from './editorStore'

/**
 * Re-transcribes or re-plans the open project and shows the progress screen.
 * Asks first when that would replace manual edits.
 */
export async function rerun(from: 'transcribe' | 'plan', opts: { confirm?: boolean } = {}): Promise<void> {
  const { project, planMeta, flushSave } = useEditor.getState()
  const { navigate, toastError } = useApp.getState()
  if (!project) return
  if (opts.confirm !== false && planMeta?.source === 'user') {
    const ok = window.confirm(
      from === 'plan'
        ? 'Re-running the AI replaces the current edit, including your changes. Continue?'
        : 'Transcribing again replaces the current edit, including your changes. Continue?'
    )
    if (!ok) return
  }
  try {
    await flushSave()
    const { jobId } = await call('projects:analyze', project.id, from)
    navigate({ name: 'processing', projectId: project.id, jobId })
  } catch (err) {
    toastError(err)
  }
}
