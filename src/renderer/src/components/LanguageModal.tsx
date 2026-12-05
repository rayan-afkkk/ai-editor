import { useEffect, useState, type ReactNode } from 'react'
import { Languages } from 'lucide-react'
import { LANGUAGE_LABEL, type SpokenLanguage } from '@shared/schemas/project'

const HINTS: Record<SpokenLanguage, string> = {
  en: 'Fastest and most accurate for English.',
  ur: 'Captions can be shown in Roman Urdu (needs Gemini or Ollama).',
  hi: 'Captions can be shown in Roman script (needs Gemini or Ollama).',
  auto: 'Whisper guesses the language. Use it for mixed or other languages.'
}

/** Asks which language is spoken in the video before importing it. */
export function LanguageModal(props: {
  fileName: string
  initial: SpokenLanguage
  confirmLabel?: string
  onConfirm: (language: SpokenLanguage) => void
  onCancel: () => void
}): ReactNode {
  const [lang, setLang] = useState<SpokenLanguage>(props.initial)
  const { onCancel } = props

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal panel" role="dialog" aria-modal="true" aria-labelledby="lang-title">
        <h2 id="lang-title">
          <Languages /> What language is spoken?
        </h2>
        <div className="faint modal-file" title={props.fileName}>
          {props.fileName}
        </div>
        <div className="lang-options">
          {(Object.keys(LANGUAGE_LABEL) as SpokenLanguage[]).map((l) => (
            <button key={l} className={`lang-option${lang === l ? ' active' : ''}`} onClick={() => setLang(l)} onDoubleClick={() => props.onConfirm(l)}>
              <span className="lang-name">{LANGUAGE_LABEL[l]}</span>
              <span className="lang-hint">{HINTS[l]}</span>
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" autoFocus onClick={() => props.onConfirm(lang)}>
            {props.confirmLabel ?? 'Import & edit'}
          </button>
        </div>
      </div>
    </div>
  )
}
