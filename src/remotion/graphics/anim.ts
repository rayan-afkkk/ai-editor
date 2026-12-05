import { interpolate, spring, Easing } from 'remotion'

/** Spring-in from the start of a graphic, and an eased exit over its last `exitFrames` frames. */
export function enterExit(
  frame: number,
  duration: number,
  fps: number,
  opts: { damping?: number; stiffness?: number; mass?: number; exitFrames?: number } = {}
): { enter: number; exit: number; visible: number } {
  const enter = spring({
    frame,
    fps,
    config: { damping: opts.damping ?? 14, stiffness: opts.stiffness ?? 180, mass: opts.mass ?? 0.8 }
  })
  const exitFrames = Math.min(opts.exitFrames ?? 8, Math.max(1, Math.floor(duration / 3)))
  const exit = interpolate(frame, [duration - exitFrames, duration], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.in(Easing.cubic)
  })
  return { enter, exit, visible: Math.max(0, Math.min(1, enter)) * (1 - exit) }
}

export function positionStyle(position: 'top' | 'center' | 'bottom' | undefined, fallback: 'top' | 'center' | 'bottom'): React.CSSProperties {
  const p = position ?? fallback
  if (p === 'top') return { top: '11%' }
  if (p === 'center') return { top: '40%' }
  return { bottom: '30%' }
}
