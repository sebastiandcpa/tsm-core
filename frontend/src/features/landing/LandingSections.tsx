import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { LandingPhoto } from './LandingPhoto'
import { REASONS } from './landingContent'
import { useActiveWhenVisible } from './useActiveWhenVisible'
import { Meter } from './StepWindows'
import emblem from './media/emblema-104.webp'
import miniChispas from './media/mini-chispas-160.webp?no-inline'
import miniSoldadura from './media/mini-soldadura-160.webp?no-inline'
import miniBarras from './media/mini-barras-160.webp?no-inline'

/** «Por qué TSM Core»: pestañas con una foto y una ficha flotante. */
export function WhyTabs() {
  const [tab, setTab] = useState(0)
  const base = useId()
  const reason = REASONS[tab]

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const next = (tab + (event.key === 'ArrowRight' ? 1 : REASONS.length - 1)) % REASONS.length
    setTab(next)
    document.getElementById(`${base}-tab-${next}`)?.focus()
  }

  return (
    <section id="porque" className="lp-sec">
      <div className="lp-wrap lp-stack">
        <header className="lp-head lp-head--tight lp-reveal">
          <p className="lp-eyebrow">Por qué TSM Core</p>
          <h2 className="lp-h2">¿Por qué TSM Core?</h2>
        </header>
        <div role="tablist" aria-label="Razones" className="lp-tabs" onKeyDown={onKey}>
          {REASONS.map((item, i) => (
            <button
              key={item.name}
              id={`${base}-tab-${i}`}
              type="button"
              role="tab"
              aria-selected={i === tab}
              aria-controls={`${base}-panel`}
              tabIndex={i === tab ? 0 : -1}
              className="lp-tabs__tab"
              onClick={() => setTab(i)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div key={tab} id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${tab}`} className="lp-why lp-fade">
          <div className="lp-why__copy">
            <h3>{reason.name}</h3>
            <p className="lp-why__claim">{reason.claim}</p>
            <p className="lp-why__text">{reason.text}</p>
            <a className="lp-btn lp-btn--ink" href="#soluciones">Ver los dos sistemas</a>
          </div>
          <div className="lp-why__visual">
            <LandingPhoto
              className="lp-why__photo"
              src={reason.image}
              srcSet={`${reason.imageSmall} 520w, ${reason.image} 860w`}
              sizes="(max-width: 640px) 92vw, 430px"
              alt={reason.alt}
              loading="lazy"
              decoding="async"
            />
            <div className="lp-why__card lp-float">
              <span className="lp-why__card-title">{reason.card}</span>
              {reason.rows.map((row) => (
                <div key={row.label} className="lp-why__row"><span>{row.label}</span><strong className={`lp-ink--${row.tone}`}>{row.state}</strong></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

const SHEET: (string | [string, 'bad'])[][] = [
  ['', 'A', 'B', 'C', 'D'],
  ['1', 'Pieza', 'Corte', 'Sold.', 'Obs.'],
  ['2', 'M-01', '100', ['¿60?', 'bad'], 'ver correo'],
  ['3', 'D-07', '100', '', ['falta', 'bad']],
  ['4', 'PB-01', ['#REF!', 'bad'], '100', ['¿?', 'bad']],
  ['5', 'A-12', '50', '', ''],
]

const SIDE = ['Dashboard', 'Órdenes', 'Producción', 'Planeamiento', 'Tareo', 'Reportes']

/**
 * «Antes y después»: la barra se arrastra con el dedo o el ratón y también
 * con el teclado (un deslizador accesible, invisible, lleva el valor).
 * Hasta que alguien la toca, la barra va y viene sola con CSS, sin JavaScript.
 * `touch-action: pan-y` deja que en el celular se siga desplazando la página
 * en vertical por encima del comparador.
 */
export function CompareSlider() {
  const stageRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState(50)
  const [touched, setTouched] = useState(false)
  const dragging = useRef(false)
  // El vaivén automático sólo corre con el comparador en pantalla.
  const visible = useActiveWhenVisible(stageRef)

  const moveTo = (clientX: number) => {
    const stage = stageRef.current
    if (!stage) return
    const box = stage.getBoundingClientRect()
    if (box.width <= 0) return
    const value = Math.round(Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100)))
    setPosition(value)
    setTouched(true)
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = true
    event.currentTarget.setPointerCapture?.(event.pointerId)
    moveTo(event.clientX)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => { if (dragging.current) moveTo(event.clientX) }
  const stop = () => { dragging.current = false }

  const sweep = touched || !visible ? '' : ' lp-sweep'

  return (
    <section id="comparar" className="lp-sec lp-soft">
      <div className="lp-wrap lp-stack">
        <header className="lp-head lp-head--tight lp-reveal">
          <p className="lp-eyebrow">Antes y después</p>
          <h2 className="lp-h2">Lo que cambia en tu planta</h2>
          <p className="lp-lead">Arrastra la barra para comparar el trabajo con hojas sueltas y con TSM Core.</p>
        </header>
        <div
          ref={stageRef}
          className="lp-cmp lp-reveal"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={stop}
          onPointerCancel={stop}
        >
          <div className="lp-cmp__before" aria-hidden="true">
            <span className="lp-cmp__tag lp-cmp__tag--before">Sin TSM Core</span>
            <div className="lp-cmp__sheet">
              <div className="lp-cmp__sheet-bar"><span>avance_torre_FINAL_v3 (2).xlsx</span><span>Solo lectura</span></div>
              <div className="lp-cmp__cells">
                {SHEET.flatMap((row, r) => row.map((cell, c) => {
                  const bad = Array.isArray(cell)
                  const text = bad ? cell[0] : cell
                  const head = r === 0 || c === 0
                  return <span key={`${r}-${c}`} className={head ? 'is-head' : r === 1 ? 'is-title' : bad ? 'is-bad' : undefined}>{text}</span>
                }))}
              </div>
            </div>
            <div className="lp-cmp__note">Falta soldar M-01<br />¿confirmar con planta?</div>
            <div className="lp-cmp__chat">
              <div className="lp-cmp__chat-title">Grupo · Planta</div>
              <div className="lp-cmp__chat-body">
                <span>[foto] 10:31</span>
                <span>¿De qué OT es esta foto?</span>
                <span className="is-mine">Creo que la del plegado</span>
                <span>¿Y cuántas piezas van?</span>
              </div>
            </div>
            <div className="lp-cmp__paper"><strong>Tareo semana</strong><br />Operario 1 … ¿8 h?<br />Operario 2 … ver cuaderno<br />Total: ¿?</div>
          </div>
          <div className={`lp-cmp__after${sweep}`} style={{ clipPath: `inset(0 0 0 ${position}%)` }} aria-hidden="true">
            <span className="lp-cmp__tag lp-cmp__tag--after">Con TSM Core</span>
            <div className="lp-cmp__app">
              <div className="lp-cmp__side">
                <img src={emblem} alt="" width="24" height="24" loading="lazy" decoding="async" />
                {SIDE.map((item) => <span key={item} className={item === 'Producción' ? 'is-on' : undefined}>{item}</span>)}
              </div>
              <div className="lp-cmp__main">
                <div className="lp-cmp__title"><strong>OT de ejemplo · Torre ventada</strong><span><span className="lp-chip lp-chip--ok">Al día</span><span className="lp-chip lp-chip--mute">Datos de ejemplo</span></span></div>
                <div className="lp-tbl">
                  <table>
                    <thead><tr><th>Proceso</th><th>Avance</th><th>Actualizado</th></tr></thead>
                    <tbody>
                      <tr><td>Corte</td><td><Meter value={96} color="#16a36a" /></td><td>09:15</td></tr>
                      <tr><td>Soldadura</td><td><Meter value={64} color="#1e4fa3" /></td><td>10:42</td></tr>
                      <tr><td>Galvanizado</td><td><Meter value={31} color="#3aa8f0" /></td><td>ayer</td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="lp-cmp__aside">
                  <div className="lp-cmp__box"><span className="lp-cmp__box-title">Fotos de la OT</span><div className="lp-cmp__thumbs">{[miniChispas, miniSoldadura, miniBarras].map((src) => <img key={src} src={src} alt="" loading="lazy" decoding="async" />)}</div></div>
                  <div className="lp-cmp__box lp-cmp__box--row"><span><strong>Tareo</strong> · 4 personas</span><strong>31.5 h</strong></div>
                  <div className="lp-cmp__ready"><span>Informe de la OT</span><span>Listo</span></div>
                </div>
              </div>
            </div>
          </div>
          <div className={`lp-cmp__rail${sweep}`} style={{ transform: `translateX(${position}%)` }} aria-hidden="true">
            <div className="lp-cmp__line" />
            <div className="lp-cmp__handle">
              <svg width="10" height="18" viewBox="0 0 10 18" aria-hidden="true"><path d="M3 2v14M7 2v14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </div>
          </div>
          <input
            className="lp-sr-only"
            type="range"
            min={0}
            max={100}
            step={1}
            value={position}
            aria-label="Comparar la planta sin TSM Core y con TSM Core"
            aria-valuetext={`${position}% del ancho muestra la planta sin TSM Core`}
            onChange={(event) => { setPosition(Number(event.target.value)); setTouched(true) }}
          />
        </div>
      </div>
    </section>
  )
}
