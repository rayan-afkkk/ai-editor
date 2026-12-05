import { useCallback, useEffect, useState } from 'react'

/**
 * Measures an element with ResizeObserver. Returns a callback ref, so it keeps
 * working when the element mounts later than the component (e.g. after data loads).
 */
export function useElementSize<T extends HTMLElement>(): [(el: T | null) => void, { width: number; height: number }, T | null] {
  const [el, setEl] = useState<T | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const ref = useCallback((node: T | null) => setEl(node), [])
  useEffect(() => {
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return [ref, size, el]
}
