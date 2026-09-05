/**
 * Tema de la aplicación.
 *
 * Claro por defecto: TSM Core se usa en planta y en oficina con luz de día.
 * El oscuro queda disponible para turno noche y se recuerda por navegador.
 *
 * El estampado inicial ocurre en `index.html`, antes de pintar, para que no
 * haya parpadeo; este módulo sólo lee y cambia el valor ya estampado.
 */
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
    // Modo privado: el tema vale para la sesión y no se recuerda.
  }
}

export function toggleTheme(): Theme {
  const next: Theme = getTheme() === 'dark' ? 'light' : 'dark'
  setTheme(next)
  return next
}
