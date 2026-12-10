export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'tsm.theme'

// En <html> el sistema TSM Core usa data-theme="claro" | "oscuro"; la preferencia guardada sigue siendo light | dark.
const ATTRIBUTE: Record<Theme, string> = { light: 'claro', dark: 'oscuro' }

export function getTheme(): Theme {
  const stamped = document.documentElement.getAttribute('data-theme')
  return stamped === 'oscuro' || stamped === 'dark' ? 'dark' : 'light'
}

export function setTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', ATTRIBUTE[theme])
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
