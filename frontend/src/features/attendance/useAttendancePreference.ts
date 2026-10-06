import { useEffect, useState } from 'react'

export function useAttendancePreference<T>(key: string, initial: T | (() => T)) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = sessionStorage.getItem(`tsm.attendance.${key}`)
      if (stored !== null) return JSON.parse(stored) as T
    } catch {   }
    return typeof initial === 'function' ? (initial as () => T)() : initial
  })
  useEffect(() => {
    try { sessionStorage.setItem(`tsm.attendance.${key}`, JSON.stringify(value)) }
    catch {   }
  }, [key, value])
  return [value, setValue] as const
}
