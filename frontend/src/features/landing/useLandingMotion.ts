import { useLayoutEffect, type RefObject } from 'react'

export function useLandingMotion(rootRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return

    const reveals = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'))
    let observer: IntersectionObserver | null = null
    const scrubs = Array.from(root.querySelectorAll<HTMLElement>('[data-scrub]'))
    const progressBar = root.querySelector<HTMLElement>('.landing__progress')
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
    const compactViewport = () => window.innerWidth <= 860

    const setStep = (index: number) => {
      if (!story || index === currentStep) return
      currentStep = index
      steps.forEach((step, k) => step.classList.toggle('is-active', k === index))
      dots.forEach((dot, k) => dot.classList.toggle('is-active', k <= index))
      for (let k = 1; k < steps.length; k++) story.classList.toggle(`is-step-${k}`, index >= k)
    }

    const spy = (found: string | null) => {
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
      if (compactViewport()) {
        storyMotion = false
        root.classList.remove('landing--story-motion')
        setStep(steps.length - 1)
        return
      }
      root.classList.add('landing--story-motion')
      const top = parseFloat(getComputedStyle(root).getPropertyValue('--landing-sticky-top')) || 0
      storyMotion = !!storyGrid
        && storyGrid.getBoundingClientRect().height + top + 24 <= window.innerHeight
      root.classList.toggle('landing--story-motion', storyMotion)
      if (!storyMotion) setStep(steps.length - 1)
    }

    const configureMotion = () => {
      const enabled = 'IntersectionObserver' in window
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
      const scrollY = window.scrollY
      const max = document.documentElement.scrollHeight - viewport
      const measurements = []
      for (const element of compactViewport() ? [] : scrubs) {
        if (element === story && !storyMotion) continue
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
        measurements.push({ element, progress })
      }
      let found: string | null = null
      for (const link of navs[0]?.links ?? []) {
        const target = document.getElementById(link.hash.slice(1))
        if (target && target.getBoundingClientRect().top < viewport * 0.4) found = link.hash
      }
      for (const { element, progress } of measurements) {
        element.style.setProperty('--p', progress.toFixed(4))
        if (element === story) setStep(Math.min(steps.length - 1, Math.floor(progress * steps.length)))
      }
      progressBar?.style.setProperty('--landing-progress', max > 0 ? (scrollY / max).toFixed(4) : '0')
      root.classList.toggle('landing--scrolled', scrollY > 24)
      spy(found)
    }
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    const relayout = () => {
      if (disposed) return
      fitStory()
      currentSection = undefined
      schedule()
    }

    setStep(0)
    configureMotion()
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', relayout)
    void document.fonts?.ready.then(relayout)
    return () => {
      disposed = true
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', relayout)
      if (frame) window.cancelAnimationFrame(frame)
      observer?.disconnect()
      root.classList.remove('landing--motion', 'landing--story-motion', 'landing--scrolled')
    }
  }, [rootRef])
}
