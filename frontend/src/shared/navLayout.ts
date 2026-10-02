/**
 * Dónde va el menú de módulos.
 *
 * Arriba por defecto: es la barra que todos conocen. Al costado es la segunda
 * forma (muestrario 2026-10-01): un riel de íconos a la izquierda y una barra
 * superior que sólo lleva la ruta, la búsqueda y las utilidades. Se recuerda
 * por navegador, igual que el tema.
 *
 * El estampado inicial ocurre en `index.html`, antes de pintar, para que la
 * página no salte de una forma a la otra al cargar.
 */
export type NavLayout = 'top' | 'rail'

const STORAGE_KEY = 'tsm.nav'

export function getNavLayout(): NavLayout {
  return document.documentElement.getAttribute('data-nav') === 'rail' ? 'rail' : 'top'
}

export function setNavLayout(layout: NavLayout): void {
  if (layout === 'rail') document.documentElement.setAttribute('data-nav', 'rail')
  else document.documentElement.removeAttribute('data-nav')
  try {
    localStorage.setItem(STORAGE_KEY, layout)
  } catch {
    // Modo privado: la elección vale para la sesión y no se recuerda.
  }
}
