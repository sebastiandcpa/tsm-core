import { useLayoutEffect, type RefObject } from 'react'

/**
 * Movimiento de la landing, todo en un solo efecto y sin estado de React.
 *
 * El scroll dispara decenas de eventos por segundo; pasarlos por `setState`
 * volvería a pintar la página entera en cada uno. Aquí sólo se escriben clases
 * y variables CSS sobre el DOM ya montado, y CSS hace el resto.
 *
 * Cuatro piezas:
 *
 * - `[data-reveal]`: el bloque entra cuando aparece en pantalla. Sólo se oculta
 *   si hay movimiento; sin JS o con movimiento reducido todo queda visible.
 * - `[data-scrub]`: recibe `--p`, de 0 a 1, según cuánto ha recorrido la
 *   pantalla sobre él. Con `data-scrub="pin"` el recorrido es el de una
 *   sección alta con un hijo `sticky`.
 * - `[data-story]`: la sección fija de «Cómo funciona». Marca el paso activo
 *   y acumula `is-step-1…3` para que la OT de ejemplo se arme por etapas.
 *   Con movimiento reducido o si el contenido no cabe en el viewport, muestra
 *   el esquema completo en el flujo normal de la página.
 * - Cabecera: `landing--scrolled`, `--landing-progress` y el subrayado de la
 *   sección visible en la navegación.
 */
export function useLandingMotion(rootRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const reveals = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'))
    let observer: IntersectionObserver | null = null
    const scrubs = Array.from(root.querySelectorAll<HTMLElement>('[data-scrub]'))
    const story = root.querySelector<HTMLElement>('[data-story]')
    const storyGrid = story?.querySelector<HTMLElement>('.landing__story-grid')
    const steps = story ? Array.from(story.querySelectorAll<HTMLElement>('[data-step]')) : []
    const dots = story ? Array.from(story.querySelectorAll<HTMLElement>('[data-step-dot]')) : []
    const navs = Array.from(root.querySelectorAll<HTMLElement>('[data-spy-nav]')).map((nav) => ({
      nav,
      links: Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')),
      ink: nav.querySelector<HTMLElement>('[data-spy-ink]'),
    }))
    let currentStep = -1
    let currentSection: string | null | undefined
    let storyMotion = false
    let disposed = false

    const setStep = (index: number) => {
      if (!story || index === currentStep) return
      currentStep = index
      steps.forEach((step, k) => step.classList.toggle('is-active', k === index))
      dots.forEach((dot, k) => dot.classList.toggle('is-active', k <= index))
      for (let k = 1; k < steps.length; k++) story.classList.toggle(`is-step-${k}`, index >= k)
    }

    const spy = () => {
      let found: string | null = null
      for (const link of navs[0]?.links ?? []) {
        const target = document.getElementById(link.hash.slice(1))
        if (target && target.getBoundingClientRect().top < window.innerHeight * 0.4) found = link.hash
      }
      if (found === currentSection) return
      currentSection = found
      for (const { nav, links, ink } of navs) {
        const active = links.find((link) => link.hash === found)
        for (const link of links) {
          link.classList.toggle('is-current', link === active)
          if (link === active) link.setAttribute('aria-current', 'location')
          else link.removeAttribute('aria-current')
        }
        if (!ink || nav.offsetParent === null) continue
        ink.style.opacity = active ? '1' : '0'
        if (!active) continue
        ink.style.width = `${active.offsetWidth}px`
        ink.style.transform = `translateX(${active.offsetLeft}px)`
      }
    }

    const fitStory = () => {
      // Medir la composición fija antes de activarla evita recortes también
      // con zoom, fuentes de respaldo y teléfonos en horizontal.
      root.classList.toggle('landing--story-motion', !motionPreference.matches)
      const top = parseFloat(getComputedStyle(root).getPropertyValue('--landing-sticky-top')) || 0
      storyMotion = !motionPreference.matches && !!storyGrid
        && storyGrid.getBoundingClientRect().height + top + 24 <= window.innerHeight
      root.classList.toggle('landing--story-motion', storyMotion)
      if (!storyMotion) setStep(steps.length - 1)
    }

    const configureMotion = () => {
      observer?.disconnect()
      observer = null
      const enabled = !motionPreference.matches && 'IntersectionObserver' in window
      root.classList.toggle('landing--motion', enabled)
      if (enabled) {
        observer = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            entry.target.classList.add('is-in')
            observer?.unobserve(entry.target)
          }
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.01 })
        reveals.filter((element) => !element.classList.contains('is-in')).forEach((element) => observer?.observe(element))
      }
      fitStory()
    }

    let frame = 0
    const update = () => {
      frame = 0
      const viewport = window.innerHeight
      for (const element of scrubs) {
        if (element === story && !storyMotion) continue
        if (element !== story && motionPreference.matches) continue
        const rect = element.getBoundingClientRect()
        if (rect.bottom < -viewport || rect.top > viewport * 2) continue
        let progress: number
        if (element.dataset.scrub === 'pin') {
          const travel = rect.height - viewport
          progress = travel > 0 ? -rect.top / travel : 0
        } else {
          progress = (viewport - rect.top) / (viewport + rect.height)
        }
        progress = Math.min(1, Math.max(0, progress))
        element.style.setProperty('--p', progress.toFixed(4))
        if (element === story) setStep(Math.min(steps.length - 1, Math.floor(progress * steps.length)))
      }
      const max = document.documentElement.scrollHeight - viewport
      root.style.setProperty('--landing-progress', max > 0 ? (window.scrollY / max).toFixed(4) : '0')
      root.classList.toggle('landing--scrolled', window.scrollY > 24)
      spy()
    }
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    const relayout = () => {
      if (disposed) return
      fitStory()
      currentSection = undefined
      schedule()
    }
    const preferenceChanged = () => { configureMotion(); relayout() }

    setStep(0)
    configureMotion()
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', relayout)
    motionPreference.addEventListener('change', preferenceChanged)
    void document.fonts?.ready.then(relayout)
    return () => {
      disposed = true
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', relayout)
      motionPreference.removeEventListener('change', preferenceChanged)
      if (frame) window.cancelAnimationFrame(frame)
      observer?.disconnect()
      root.classList.remove('landing--motion', 'landing--story-motion', 'landing--scrolled')
    }
  }, [rootRef])
}
