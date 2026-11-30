import { useEffect, useRef, useState } from 'react'

export function useAnimatedNumber(value: number, duration = 750) {
  const [shown, setShown] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : value)
  const current = useRef(shown)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches || current.current === value) {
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
