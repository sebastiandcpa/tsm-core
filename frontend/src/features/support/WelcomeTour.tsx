import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useDialogChrome } from '../../shared/ui/Modal'
import type { TourStep } from './tour'

type Outcome = 'completed' | 'skipped'

interface Spot {
  top: number
  left: number
  width: number
  height: number
}

const SPOT_PADDING = 6
const CARD_GAP = 14
const EDGE = 12

/** Visible de verdad: con tamaño, dentro de la ventana y sin `visibility: hidden`. */
function isShown(element: Element): boolean {
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false
  if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= window.innerWidth || rect.top >= window.innerHeight) return false
  return window.getComputedStyle(element).visibility !== 'hidden'
}

function firstShown(selectors: string[] | undefined): Element | null {
  for (const selector of selectors || []) {
    const element = document.querySelector(selector)
    if (element && isShown(element)) return element
  }
  return null
}

function resolve(step: TourStep): { element: Element | null; usedFallback: boolean } {
  const element = firstShown(step.targets)
  if (element) return { element, usedFallback: false }
  const fallback = firstShown(step.fallbackTargets)
  return { element: fallback, usedFallback: Boolean(fallback) }
}

function spotOf(element: Element | null): Spot | null {
  if (!element) return null
  const rect = element.getBoundingClientRect()
  return {
    top: rect.top - SPOT_PADDING,
    left: rect.left - SPOT_PADDING,
    width: rect.width + SPOT_PADDING * 2,
    height: rect.height + SPOT_PADDING * 2,
  }
}

/**
 * Recorrido de bienvenida: una tarjeta por paso que señala el elemento real
 * de la barra. No inventa datos ni pantallas de ejemplo: si un elemento no
 * está a la vista —el menú plegado en un teléfono— señala el botón del menú
 * y lo dice. Escape u «Omitir» lo cierran; las flechas avanzan y retroceden.
 */
export function WelcomeTour({ steps, onFinish }: { steps: TourStep[]; onFinish: (outcome: Outcome) => void }) {
  const [index, setIndex] = useState(0)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [usedFallback, setUsedFallback] = useState(false)
  const [cardHeight, setCardHeight] = useState(0)
  const cardRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const bodyId = useId()
  const step = steps[Math.min(index, steps.length - 1)]!
  const last = index >= steps.length - 1

  const skip = useCallback(() => onFinish('skipped'), [onFinish])
  useDialogChrome(cardRef, { onClose: skip })

  const measure = useCallback(() => {
    const { element, usedFallback: fallback } = resolve(step)
    setSpot(spotOf(element))
    setUsedFallback(fallback)
    if (cardRef.current) setCardHeight(cardRef.current.offsetHeight)
  }, [step])

  useLayoutEffect(() => { measure() }, [measure])

  useEffect(() => {
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [measure])

  // Cada paso nuevo se anuncia: el foco va a su título.
  useEffect(() => {
    if (index > 0) titleRef.current?.focus({ preventScroll: true })
  }, [index])

  const next = useCallback(() => {
    if (last) onFinish('completed')
    else setIndex((current) => current + 1)
  }, [last, onFinish])
  const previous = useCallback(() => setIndex((current) => Math.max(0, current - 1)), [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'ArrowRight') { event.preventDefault(); next() }
      if (event.key === 'ArrowLeft') { event.preventDefault(); previous() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [next, previous])

  const width = Math.min(360, window.innerWidth - EDGE * 2)
  let cardStyle: CSSProperties | undefined
  let caretLeft: number | null = null
  if (spot) {
    const centre = spot.left + spot.width / 2
    const left = Math.min(Math.max(centre - width / 2, EDGE), window.innerWidth - width - EDGE)
    const below = spot.top + spot.height + CARD_GAP
    const fitsBelow = below + cardHeight <= window.innerHeight - EDGE
    const top = fitsBelow ? below : Math.max(EDGE, spot.top - CARD_GAP - cardHeight)
    cardStyle = { top, left, width }
    caretLeft = fitsBelow ? Math.min(Math.max(centre - left, 18), width - 18) : null
  }

  return (
    <div className="tour" role="presentation">
      <div className={`tour__backdrop${spot ? ' is-clear' : ''}`} aria-hidden="true" />
      {spot && <div
        className="tour__spot"
        aria-hidden="true"
        style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
      />}
      <div
        ref={cardRef}
        className={`tour__card${spot ? '' : ' is-centred'}`}
        style={cardStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
      >
        {caretLeft !== null && <span className="tour__caret" aria-hidden="true" style={{ left: caretLeft }} />}
        <p className="tour__progress">Paso {index + 1} de {steps.length}</p>
        <h2 ref={titleRef} id={titleId} tabIndex={-1}>{step.title}</h2>
        <div id={bodyId} className="tour__body">
          <p>{step.body}</p>
          {step.can && <p className="tour__can">{step.can}</p>}
          {step.modules && <ul className="tour__modules">
            {step.modules.map((module) => <li key={module.label}>
              <strong>{module.label}</strong>
              <span>{module.can || module.description}</span>
            </li>)}
          </ul>}
          {usedFallback && step.fallbackNote && <p className="tour__note">{step.fallbackNote}</p>}
        </div>
        <footer className="tour__actions">
          {!last && <button type="button" className="tour__skip" onClick={skip}>Omitir recorrido</button>}
          <span className="tour__nav">
            {index > 0 && <button type="button" className="button button--secondary" onClick={previous}>Anterior</button>}
            <button type="button" className="button button--primary" onClick={next}>
              {index === 0 ? 'Empezar' : last ? 'Terminar' : 'Siguiente'}
            </button>
          </span>
        </footer>
      </div>
    </div>
  )
}
