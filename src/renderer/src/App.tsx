import { useEffect, type ReactNode } from 'react'
import { Toasts } from './components/ui'
import { onEvent } from './lib/ipc'
import { useApp } from './store/app'
import { EditorScreen } from './screens/Editor/EditorScreen'
import { HomeScreen } from './screens/Home/HomeScreen'
import { ProcessingScreen } from './screens/Processing/ProcessingScreen'
import { SettingsScreen } from './screens/Settings/SettingsScreen'

export function App(): ReactNode {
  const screen = useApp((s) => s.screen)
  const upsertJob = useApp((s) => s.upsertJob)

  useEffect(() => onEvent('job:update', upsertJob), [upsertJob])

  let body: ReactNode
  switch (screen.name) {
    case 'home':
      body = <HomeScreen />
      break
    case 'processing':
      body = <ProcessingScreen key={screen.jobId} projectId={screen.projectId} jobId={screen.jobId} />
      break
    case 'editor':
      body = <EditorScreen key={screen.projectId} projectId={screen.projectId} />
      break
    case 'settings':
      body = <SettingsScreen back={screen.back} />
      break
  }

  return (
    <>
      {body}
      <Toasts />
    </>
  )
}
