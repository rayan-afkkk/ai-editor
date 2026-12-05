import type { CSSProperties, ReactNode } from 'react'
import { useInteractive } from '../interactive'

/** Lets the editor select a graphic by clicking it in the preview. No-op when rendering. */
export function Selectable(props: { id: string; style?: CSSProperties; children: ReactNode }): ReactNode {
  const interactive = useInteractive()
  const selected = interactive?.selectedId === props.id
  return (
    <div
      style={{
        ...props.style,
        cursor: interactive ? 'pointer' : undefined,
        outline: selected ? '6px dashed #C6F432' : undefined,
        outlineOffset: selected ? 14 : undefined,
        borderRadius: selected ? 18 : undefined
      }}
      onClick={
        interactive
          ? (e) => {
              e.stopPropagation()
              interactive.onSelect(props.id)
            }
          : undefined
      }
    >
      {props.children}
    </div>
  )
}
