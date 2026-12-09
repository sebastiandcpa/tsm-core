import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { CHECK_PATH } from './landingIcons'
import { STEPS } from './landingContent'
import { STEP_WINDOWS } from './StepWindows'
import { useActiveWhenVisible } from './useActiveWhenVisible'

export const STEP_AUTO_MS = 6500

export type StepControl = (index: number) => void

/**
 * «Cómo funciona»: pasos en columna y la ventana del paso activo.
 * Avanza sola cada seis segundos y medio mientras está en pantalla; en cuanto la
 * persona elige un paso (aquí o desde «¿Qué necesitas resolver?») se queda
 * quieta en ese paso.
 */
export function HowItWorks({ controlRef }: { controlRef: RefObject<StepControl | null> }) {
  const sectionRef = useRef<HTMLElement>(null)
  // Cada paso mide distinto: si avanzara con la sección apenas asomando
  // (p. ej. detrás del encabezado al mirar la sección siguiente), su cambio
  // de alto movería lo que se está leyendo. Sólo avanza con un tercio a la vista.
  const active = useActiveWhenVisible(sectionRef, 1 / 3)
  const [step, setStep] = useState(0)
  const [auto, setAuto] = useState(true)

  const select = useCallback((index: number) => {
    setStep(index)
    setAuto(false)
  }, [])

  useEffect(() => {
    controlRef.current = select
    return () => { controlRef.current = null }
  }, [controlRef, select])

  useEffect(() => {
    if (!auto || !active) return
    const timer = window.setTimeout(() => setStep((value) => (value + 1) % STEPS.length), STEP_AUTO_MS)
    return () => window.clearTimeout(timer)
  }, [auto, active, step])

  const Window = STEP_WINDOWS[step]

  return (
    <section ref={sectionRef} id="funciona" className="lp-dark lp-how-sec">
      <div className="lp-wrap lp-sec lp-how-sec__inner">
        <header className="lp-head lp-head--tight lp-reveal">
          <p className="lp-eyebrow">Cómo funciona</p>
          <h2 className="lp-h2">Una orden de trabajo, de principio a fin</h2>
          <p className="lp-lead">Así recorre una orden los dos sistemas de TSM Core: se crea, se importa y se fabrica en el MES; se compra, se factura y se cobra en el ERP.</p>
        </header>
        <div className="lp-how">
          <ol className="lp-how__list">
            {STEPS.map((item, i) => {
              const on = i === step
              const state = on ? 'is-on' : i < step ? 'is-done' : ''
              return (
                <li key={item.name} className={state}>
                  <button type="button" className="lp-how__btn" aria-pressed={on} aria-controls="lp-how-window" onClick={() => select(i)}>
                    <span className="lp-how__node">
                      {i < step
                        ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" strokeLinejoin="miter" aria-label="hecho"><path d={CHECK_PATH} /></svg>
                        : <span>{i + 1}</span>}
                    </span>
                    <span className="lp-how__name">{item.name}</span>
                    <span className={`lp-how__sys lp-how__sys--${item.system.toLowerCase()}`}>{item.system}</span>
                  </button>
                  {on && (
                    <div className="lp-how__detail lp-fade">
                      <p>{item.text}</p>
                      <ul>
                        {item.bullets.map((bullet) => <li key={bullet}><span className="lp-how__mark" aria-hidden="true" />{bullet}</li>)}
                      </ul>
                      {auto && (
                        <span className="lp-how__timer" aria-hidden="true">
                          <span key={`${step}-${active}`} className={`lp-fill${active ? '' : ' is-paused'}`} />
                        </span>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
          <div id="lp-how-window" className="lp-how__window" role="region" aria-label={`Paso ${step + 1}: ${STEPS[step].name}`}>
            <Window key={step} />
          </div>
        </div>
      </div>
    </section>
  )
}
