import { useEffect, useState } from 'react'

/** Preserve a view's filters while another attendance tab is open. */
export function useAttendancePreference<T>(key: string, initial: T | (() => T)) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = sessionStorage.getItem(`tsm.attendance.${key}`)
      if (stored !== null) return JSON.parse(stored) as T
    } catch { /* Private browsing can disable storage. */ }
    return typeof initial === 'function' ? (initial as () => T)() : initial
  })
  useEffect(() => {
    try { sessionStorage.setItem(`tsm.attendance.${key}`, JSON.stringify(value)) }
    catch { /* The filter still works for this visit. */ }
  }, [key, value])
  return [value, setValue] as const
}
