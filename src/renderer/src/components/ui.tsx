import type { ReactNode } from 'react'
import { CircleCheck, CircleExclamationPoint, Info, X } from 'lucide-react'
import { useApp } from '../store/app'

export function Logo(): ReactNode {
  return (
    <span className="logo">
      <span className="logo-mark" aria-hidden />
      reelcut
    </span>
  )
}

export function Toggle(props: {
  label: string
  icon?: ReactNode
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}): ReactNode {
  return (
    <label className="toggle-row" style={props.disabled ? { opacity: 0.5, cursor: 'default' } : undefined}>
      <span className="label">
        {props.icon}
        {props.label}
      </span>
      <input
        type="checkbox"
        hidden
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span className={`toggle${props.checked ? ' on' : ''}`} role="switch" aria-checked={props.checked} />
    </label>
  )
}

export function Field(props: { label: string; hint?: ReactNode; children: ReactNode }): ReactNode {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint ? <span className="hint">{props.hint}</span> : null}
    </label>
  )
}

export function Segmented<T extends string>(props: {
  value: T
  options: { value: T; label: string; icon?: ReactNode }[]
  onChange: (v: T) => void
}): ReactNode {
  return (
    <div className="segmented" role="radiogroup">
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === props.value}
          className={o.value === props.value ? 'active' : ''}
          onClick={() => props.onChange(o.value)}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Progress(props: { value: number | null }): ReactNode {
  const indeterminate = props.value === null
  return (
    <div className={`progress${indeterminate ? ' indeterminate' : ''}`}>
      <div style={{ width: `${Math.round((props.value ?? 0) * 100)}%` }} />
    </div>
  )
}

export function Toasts(): ReactNode {
  const toasts = useApp((s) => s.toasts)
  const dismiss = useApp((s) => s.dismissToast)
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.kind === 'error' ? <CircleExclamationPoint /> : t.title.startsWith('✓') ? <CircleCheck /> : <Info />}
          <div className="toast-body">
            <div className="toast-title">{t.title}</div>
            {t.detail ? <div className="toast-detail">{t.detail}</div> : null}
          </div>
          <button className="toast-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}
