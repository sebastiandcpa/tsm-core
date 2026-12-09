import { memo, useEffect, useRef, useState } from 'react'
import { ARCH_FIELDS, ARCH_NODES, type ArchNode } from './landingContent'
import { useActiveWhenVisible } from './useActiveWhenVisible'

export const ARCH_AUTO_MS = 2600

/**
 * Mapa de la arquitectura: los módulos del MES a la izquierda, los del ERP a
 * la derecha y la orden de trabajo al centro. Recorre los módulos solo
 * mientras está en pantalla; al pasar el puntero, enfocar o tocar un módulo,
 * se queda en ese módulo.
 */
export const ArchitectureMap = memo(function ArchitectureMap() {
  const sectionRef = useRef<HTMLElement>(null)
  const active = useActiveWhenVisible(sectionRef, 1 / 4)
  const [current, setCurrent] = useState(0)
  const [auto, setAuto] = useState(true)

  useEffect(() => {
    if (!auto || !active) return
    const timer = window.setTimeout(() => setCurrent((value) => (value + 1) % ARCH_NODES.length), ARCH_AUTO_MS)
    return () => window.clearTimeout(timer)
  }, [auto, active, current])

  const pick = (index: number) => { setCurrent(index); setAuto(false) }
  const node = ARCH_NODES[current]

  const column = (system: ArchNode['system']) => (
    <div className={`lp-arch__col lp-arch__col--${system.toLowerCase()}`}>
      <p className="lp-arch__sys">TSM Core <b>{system}</b></p>
      <ul>
        {ARCH_NODES.map((item, index) => item.system !== system ? null : (
          <li key={item.name} className={index === current ? 'is-on' : undefined}>
            <button
              type="button"
              className="lp-arch__node"
              aria-pressed={index === current}
              onPointerEnter={(event) => { if (event.pointerType === 'mouse') pick(index) }}
              onFocus={() => pick(index)}
              onClick={() => pick(index)}
            >
              <span className="lp-arch__led" aria-hidden="true" />{item.name}
            </button>
            <span className="lp-arch__wire" aria-hidden="true" />
          </li>
        ))}
      </ul>
    </div>
  )

  return (
    <section ref={sectionRef} id="arquitectura" className="lp-dark lp-arch-sec">
      <div className="lp-wrap lp-sec">
        <header className="lp-head lp-reveal">
          <p className="lp-eyebrow">Arquitectura</p>
          <h2 className="lp-h2">Dos sistemas, una misma orden de trabajo</h2>
          <p className="lp-lead">Elige un módulo y mira qué parte de la orden registra. El MES y el ERP tienen su propio acceso, sus usuarios y sus permisos; la OT es el dato que los dos comparten.</p>
        </header>
        <div className="lp-arch lp-reveal">
          {column('MES')}
          <div className="lp-arch__core lp-spot" data-spot="">
            <div className="lp-arch__core-head">
              <span>Orden de trabajo</span>
              <code>OT de ejemplo</code>
            </div>
            <ul className="lp-arch__fields">
              {ARCH_FIELDS.map((field) => (
                <li key={field} className={field === node.field ? 'is-on' : undefined}>
                  <span>{field}</span>
                  <i aria-hidden="true" />
                </li>
              ))}
            </ul>
            <div className="lp-arch__detail" aria-live="polite">
              <p className="lp-arch__who"><span className={`lp-arch__tag lp-arch__tag--${node.system.toLowerCase()}`}>{node.system}</span>{node.name}</p>
              <p key={node.name} className="lp-arch__text">{node.text}</p>
            </div>
          </div>
          {column('ERP')}
        </div>
        <p className="lp-arch__note">Hoy la OT viaja entre los dos sistemas como referencia; el enlace automático está en la hoja de ruta.</p>
      </div>
    </section>
  )
})
