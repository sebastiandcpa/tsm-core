import { useEffect, useRef, useState } from 'react'

export function useAnimatedNumber(value: number) {
  const [shown, setShown] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? 0 : value)
  const current = useRef(shown)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function' || current.current === value) {
      current.current = value
      setShown(value)
      return
    }
    let frame = 0
    const origin = current.current
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 750))
      current.current = origin + (value - origin) * (1 - (1 - t) ** 3)
      setShown(current.current)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value])

  return shown
}

export function AnimatedNumber({ value, format = Math.round }: {
  value: number
  format?: (value: number) => string | number
}) {
  return <>{format(useAnimatedNumber(value))}</>
}
