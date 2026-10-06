export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'tsm.theme'

export function getTheme(): Theme {
  const stamped = document.documentElement.getAttribute('data-theme')
  return stamped === 'dark' ? 'dark' : 'light'
}

export function setTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme)
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
  }
}

export function toggleTheme(): Theme {
  const next: Theme = getTheme() === 'dark' ? 'light' : 'dark'
  setTheme(next)
  return next
}
