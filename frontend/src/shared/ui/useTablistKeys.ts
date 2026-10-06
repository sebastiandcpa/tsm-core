import { useCallback } from 'react'

export function useTablistKeys() {
  return useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(event.key)) return
    const list = event.currentTarget
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'))
    if (tabs.length === 0) return
    const current = tabs.indexOf(document.activeElement as HTMLElement)
    if (current === -1) return
    event.preventDefault()
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown'
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : forward
          ? (current + 1) % tabs.length
          : (current <= 0 ? tabs.length - 1 : current - 1)
    tabs[next]?.focus()
    tabs[next]?.click()
  }, [])
}

export function tabStop(selected: boolean): 0 | -1 {
  return selected ? 0 : -1
}
