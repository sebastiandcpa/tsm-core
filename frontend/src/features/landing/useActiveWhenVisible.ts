import { useEffect, useState, type RefObject } from 'react'

/**
 * `true` mientras el elemento está en pantalla y la pestaña está visible.
 *
 * Las animaciones con temporizador de la landing se detienen cuando nadie las
 * ve: así no gastan batería ni procesador en una pestaña de fondo o con la
 * sección fuera de la pantalla. Sin `IntersectionObserver` (navegadores
 * antiguos, jsdom) se considera siempre visible.
 */
/**
 * `minRatio`: fracción del elemento que debe verse para contar como «en
 * pantalla». Con 0 basta un píxel (y un margen de 120 px para arrancar antes).
 */
export function useActiveWhenVisible(ref: RefObject<Element | null>, minRatio = 0): boolean {
  const [onScreen, setOnScreen] = useState(true)
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden')

  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = minRatio > 0
      ? new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting && entry.intersectionRatio >= minRatio), { threshold: [0, minRatio] })
      : new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { rootMargin: '120px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, minRatio])

  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  return onScreen && pageVisible
}
