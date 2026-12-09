import { useEffect, useRef, useState } from 'react'
import { DEMO_COUNT_DELAY_MS, DEMO_COUNT_MS, DEMO_CYCLE, DEMO_MIX_MS, DEMO_TICK_MS, demoFrame, type DemoEvent } from './demoTimeline'
import { useActiveWhenVisible } from './useActiveWhenVisible'
import { CHECK_PATH } from './landingIcons'
import emblem from './media/emblema-104.webp'

const NAV = ['Dashboard', 'Órdenes', 'Producción', 'Planeamiento', 'Almacén', 'Reportes']

const EVENT_ICONS: Record<DemoEvent['kind'], string> = {
  check: CHECK_PATH,
  box: 'M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7',
  photo: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7',
}

function EventRow({ event, fresh }: { event: DemoEvent; fresh?: boolean }) {
  return (
    <div className={`lp-event${fresh ? ' lp-toast' : ''}`}>
      <span className={`lp-event__icon lp-event__icon--${event.kind}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={EVENT_ICONS[event.kind]} /></svg>
      </span>
      <span className="lp-event__text"><strong>{event.title}</strong><span>{event.detail}</span></span>
    </div>
  )
}

/**
 * Las tres ventanas de la portada. Sólo este componente se vuelve a pintar
 * con la animación; el resto de la página queda quieto.
 */
export function HeroDemo() {
  const figureRef = useRef<HTMLElement>(null)
  const active = useActiveWhenVisible(figureRef)
  const [tick, setTick] = useState(0)
  const [progress, setProgress] = useState({ count: 0, mix: 1 })
  const cycleStart = useRef(0)
  const tickStart = useRef(0)

  useEffect(() => {
    const now = performance.now()
    cycleStart.current = now
    tickStart.current = now - DEMO_MIX_MS
  }, [])

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => {
      tickStart.current = performance.now()
      setTick((value) => {
        const next = value + 1
        if (next % DEMO_CYCLE === 0) cycleStart.current = tickStart.current
        return next
      })
    }, DEMO_TICK_MS)
    return () => window.clearInterval(timer)
  }, [active])

  // Los números se interpolan sólo mientras cambian: al terminar, el bucle se apaga.
  useEffect(() => {
    if (!active) return
    if (typeof window.requestAnimationFrame !== 'function') {
      setProgress({ count: 1, mix: 1 })
      return
    }
    let frame = 0
    const step = () => {
      const now = performance.now()
      // En escalones de 1/24: los números se ven igual de fluidos y React
      // vuelve a pintar el demo unas 15–25 veces por segundo, no en cada cuadro.
      const count = Math.round(Math.min(1, Math.max(0, (now - cycleStart.current - DEMO_COUNT_DELAY_MS) / DEMO_COUNT_MS)) * 24) / 24
      const mix = Math.round(Math.min(1, Math.max(0, (now - tickStart.current) / DEMO_MIX_MS)) * 24) / 24
      setProgress((last) => (last.count === count && last.mix === mix ? last : { count, mix }))
      if (count < 1 || mix < 1) frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [active, tick])

  const view = demoFrame(tick, progress.count, progress.mix)

  return (
    <figure ref={figureRef} className="lp-demo lp-rise lp-d3" aria-label="Pantallas de TSM Core con datos de ejemplo">
      <div className="lp-demo__glow" aria-hidden="true" />
      <div className="lp-demo__app lp-bob">
        <div className="lp-win__bar"><i /><i /><i /><span className="lp-win__url">mes.tsmcore.com</span></div>
        <div className="lp-demo__body">
          <div className="lp-demo__side">
            <img src={emblem} alt="" width="28" height="28" />
            {NAV.map((item) => <span key={item} className={item === 'Producción' ? 'is-on' : undefined}>{item}</span>)}
          </div>
          <div className="lp-demo__main">
            <div className="lp-demo__title"><strong>OT de ejemplo · Torre ventada</strong><span className="lp-chip lp-chip--run">En producción</span></div>
            <table className="lp-demo__table">
              <thead><tr><th>Componente</th><th>Corte</th><th>Soldadura</th><th>Galv.</th><th>Total</th></tr></thead>
              <tbody>
                {view.rows.map((row) => (
                  <tr key={row.name} className={row.hot ? 'is-hot' : undefined}>
                    <td className="lp-demo__name">{row.name}</td>
                    {row.cells.map((cell, j) => (
                      <td key={j}><span className={`lp-demo__cell lp-demo__cell--${cell.tone}${cell.hot ? ' lp-flash' : ''}`}>{cell.value}</span></td>
                    ))}
                    <td><span className="lp-demo__total"><span className="lp-track"><span className="lp-bar" style={{ width: row.width }} /></span><strong>{row.total}</strong></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="lp-demo__card lp-demo__live lp-bob">
        <div className="lp-demo__head"><span className="lp-live" aria-hidden="true" /><span className="lp-demo__label">Registros en vivo</span><span className="lp-demo__today">Hoy <strong>{view.today}</strong></span></div>
        <div className="lp-demo__events" aria-live="off">
          <EventRow key={tick} event={view.current} fresh />
          <EventRow event={view.previous} />
        </div>
      </div>
      <div className="lp-demo__card lp-demo__procs lp-bob">
        <div className="lp-demo__head"><span className="lp-demo__label">Avance por proceso</span><span className="lp-demo__sample">Ejemplo</span></div>
        <div className="lp-demo__grid">
          {view.processes.map((process) => (
            <div key={process.name} className="lp-demo__proc">
              <div><span>{process.name}</span><strong className={process.hot ? 'lp-flash' : undefined}>{process.value}</strong></div>
              <span className="lp-track lp-track--wide"><span className="lp-bar" style={{ width: process.width, background: process.color }} /></span>
            </div>
          ))}
        </div>
      </div>
    </figure>
  )
}

const BENEFITS = [
  ['Avance real, registrado en planta', 'Informes por OT sin armarlos a mano', 'Trazabilidad de cada pieza'],
  ['Facturas con IGV y detracción', 'Cartera por cobrar al día', 'Cada operación con su responsable'],
]

/** Franja inferior de la portada: dos juegos de beneficios que se alternan. */
export function BenefitStrip() {
  const stripRef = useRef<HTMLDivElement>(null)
  const active = useActiveWhenVisible(stripRef)
  const [set, setSet] = useState(0)

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setSet((value) => (value + 1) % BENEFITS.length), DEMO_TICK_MS)
    return () => window.clearInterval(timer)
  }, [active])

  return (
    <div ref={stripRef} className="lp-strip">
      <div className="lp-wrap lp-strip__inner">
        <span className="lp-strip__label">{set === 0 ? 'En la planta' : 'En la oficina'}</span>
        <ul key={set} className="lp-strip__list lp-fade">
          {BENEFITS[set].map((benefit) => (
            <li key={benefit}>
              <span className="lp-strip__check"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={CHECK_PATH} /></svg></span>
              {benefit}
            </li>
          ))}
        </ul>
        <span className="lp-strip__dots" aria-hidden="true">
          {BENEFITS.map((_, i) => <span key={i} className={i === set ? 'is-on' : undefined} />)}
        </span>
      </div>
    </div>
  )
}
