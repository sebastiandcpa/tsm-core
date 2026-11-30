import { useEffect, useRef, useState } from 'react'
import { motionEnabled } from '../uiPreferences'

export function useAnimatedNumber(value: number, duration = 750) {
  const [shown, setShown] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && motionEnabled() ? 0 : value)
  const current = useRef(shown)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function' || current.current === value || !motionEnabled()) {
      current.current = value
      setShown(value)
      return
    }
    let frame = 0
    const origin = current.current
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      current.current = origin + (value - origin) * (1 - (1 - t) ** 3)
      setShown(current.current)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return shown
}

export function AnimatedNumber({ value, format = Math.round, duration }: {
  value: number
  duration?: number
  format?: (value: number) => string | number
}) {
  return <>{format(useAnimatedNumber(value, duration))}</>
}
