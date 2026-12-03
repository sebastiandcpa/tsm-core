import { useEffect, type RefObject } from 'react'

/*
 * Enlaces internos de la landing (#funciona, #soluciones…): bajan con un
 * desplazamiento propio, más pausado que el `smooth` del navegador, y sin
 * escribir el `#sección` en la barra de direcciones.
 *
 * El `href` se conserva para que el enlace siga siendo un enlace (teclado,
 * lectores de pantalla, abrir en otra pestaña); sólo se intercepta el clic.
 */

/** Alto del encabezado fijo de la landing, que tapa la parte de arriba. */
function stickyHeaderHeight() {
  return document.querySelector<HTMLElement>('.lp-top')?.offsetHeight ?? 0
}

/** Aire entre el encabezado fijo y el título de la sección. */
const TITLE_GAP = 40

/** Medidas de la sección, en coordenadas de la página. */
export interface SectionBox {
  /** Borde superior de la sección. */
  top: number
  /** Borde inferior de la sección. */
  bottom: number
  /** Comienzo del contenido (sin el relleno superior). */
  contentTop: number
}

/**
 * Dónde dejar la sección: su título a `TITLE_GAP` del encabezado, pero sin
 * subir tanto que asome la sección siguiente por abajo ni bajar tanto que
 * asome la anterior por arriba. Si la sección no llega a llenar la pantalla,
 * manda el borde superior: queda pegada al encabezado.
 */
export function frameSection(box: SectionBox, viewportHeight: number, headerHeight: number) {
  const edge = box.top - headerHeight
  const title = box.contentTop - headerHeight - TITLE_GAP
  const lastBeforeNext = box.bottom - viewportHeight
  // Sin redondear: con medidas fraccionarias, redondear deja asomar 1 px de otra sección.
  return Math.max(0, Math.max(edge, Math.min(title, lastBeforeNext)))
}

/**
 * Algunas secciones llevan el relleno en un bloque interior `.lp-sec` (p. ej.
 * «Cómo funciona», de fondo oscuro a todo el ancho): se mide ese bloque.
 */
function sectionTarget(target: HTMLElement, scrollY: number) {
  const padded = target.matches('.lp-sec') ? target : target.querySelector<HTMLElement>(':scope > .lp-sec') ?? target
  const rect = target.getBoundingClientRect()
  const padTop = parseFloat(window.getComputedStyle(padded).paddingTop) || 0
  const contentTop = padded.getBoundingClientRect().top + scrollY + padTop
  return frameSection({ top: rect.top + scrollY, bottom: rect.bottom + scrollY, contentTop }, window.innerHeight, stickyHeaderHeight())
}

/** Más distancia, más tiempo; siempre entre 0,7 y 1,6 segundos. */
export function scrollDuration(distance: number) {
  return Math.round(Math.min(1600, Math.max(700, 550 + Math.abs(distance) * 0.35)))
}

/** Arranca y frena suave: no salta ni se detiene de golpe. */
export function easeInOutCubic(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

let cancelCurrent: (() => void) | null = null

export function scrollToSection(target: HTMLElement) {
  cancelCurrent?.()
  const start = window.scrollY
  // El destino se vuelve a medir en cada cuadro: si algo de arriba cambia de
  // alto durante el viaje (una imagen que carga, un bloque que cambia), se
  // llega igual al lugar correcto, sin un salto al final.
  const destination = () => (target.id === 'inicio' ? 0 : sectionTarget(target, window.scrollY))
  const end = destination()
  const distance = end - start
  const settle = () => {
    // El foco pasa a la sección para que el teclado siga desde ahí, sin otro salto.
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
    target.focus({ preventScroll: true })
  }
  if (Math.abs(distance) < 2 || typeof window.requestAnimationFrame !== 'function') {
    window.scrollTo(0, end)
    settle()
    return
  }

  const duration = scrollDuration(distance)
  const startedAt = performance.now()
  let frame = 0
  // La rueda, el toque o una tecla del usuario mandan: la animación se suelta.
  const stop = () => {
    window.cancelAnimationFrame(frame)
    window.removeEventListener('wheel', stop)
    window.removeEventListener('touchstart', stop)
    window.removeEventListener('keydown', stop)
    if (cancelCurrent === stop) cancelCurrent = null
  }
  const step = (now: number) => {
    const progress = Math.min(1, (now - startedAt) / duration)
    window.scrollTo(0, start + (destination() - start) * easeInOutCubic(progress))
    if (progress < 1) frame = window.requestAnimationFrame(step)
    else { stop(); settle() }
  }
  window.addEventListener('wheel', stop, { passive: true })
  window.addEventListener('touchstart', stop, { passive: true })
  window.addEventListener('keydown', stop)
  cancelCurrent = stop
  frame = window.requestAnimationFrame(step)
}

/** Intercepta los clics en enlaces `#…` dentro de la landing. */
export function useInPageLinks(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest?.('a[href^="#"]')
      const id = link?.getAttribute('href')?.slice(1)
      const target = id ? document.getElementById(id) : null
      if (!target) return
      event.preventDefault()
      scrollToSection(target)
    }
    root.addEventListener('click', onClick)
    return () => {
      root.removeEventListener('click', onClick)
      cancelCurrent?.()
    }
  }, [rootRef])
}
