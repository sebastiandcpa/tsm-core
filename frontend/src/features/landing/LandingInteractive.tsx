import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import './landing-interactive.css'

/* Piezas interactivas de la landing: niveles de la empresa, día sin/con MES y
   explorador de funciones. Todo el contenido es explicativo (disciplina MES);
   no se publican métricas, clientes ni pantallas del sistema. */

function useRovingTabs(count: number, onSelect: (index: number) => void, vertical = false) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  function onKeyDown(event: KeyboardEvent, index: number) {
    const next = vertical ? 'ArrowDown' : 'ArrowRight'
    const prev = vertical ? 'ArrowUp' : 'ArrowLeft'
    let target = -1
    if (event.key === next) target = (index + 1) % count
    else if (event.key === prev) target = (index - 1 + count) % count
    else if (event.key === 'Home') target = 0
    else if (event.key === 'End') target = count - 1
    if (target < 0) return
    event.preventDefault()
    onSelect(target)
    refs.current[target]?.focus()
  }
  return { refs, onKeyDown }
}

const LEVELS = [
  {
    key: 'erp',
    tier: 'Nivel 4',
    name: 'ERP',
    role: 'Planifica el negocio',
    text: 'Ventas, compras, contabilidad y el plan general. Decide qué se debe fabricar y para cuándo.',
    questions: ['¿Qué pidió el cliente?', '¿Cuándo debe entregarse?', '¿Qué materiales hay que comprar?'],
  },
  {
    key: 'mes',
    tier: 'Nivel 3',
    name: 'MES',
    role: 'Gestiona la ejecución',
    text: 'Convierte el plan en trabajo de planta y registra lo que realmente ocurre: qué se fabricó, en qué proceso está cada pieza y quién participó.',
    questions: ['¿Cuánto avanzó cada orden hoy?', '¿Qué componentes están en proceso?', '¿Qué incidencias frenan el trabajo?'],
  },
  {
    key: 'planta',
    tier: 'Niveles 0–2',
    name: 'Planta',
    role: 'Fabrica',
    text: 'Personas, máquinas y herramientas que cortan, arman, sueldan y galvanizan. Aquí nace cada dato de producción.',
    questions: ['¿Qué pieza toca ahora?', '¿Con qué plano se trabaja?', '¿A quién se avisa de un problema?'],
  },
] as const

export function MesLevels() {
  const [active, setActive] = useState(1)
  const id = useId()
  const { refs, onKeyDown } = useRovingTabs(LEVELS.length, setActive, true)
  const level = LEVELS[active]

  return (
    <div className="mes-levels" data-active={level.key}>
      <div className="mes-levels__stack" role="tablist" aria-orientation="vertical" aria-label="Niveles de información de una empresa industrial">
        {LEVELS.map((item, index) => (
          <button
            key={item.key}
            ref={(node) => { refs.current[index] = node }}
            type="button"
            role="tab"
            id={`${id}-tab-${item.key}`}
            aria-selected={index === active}
            aria-controls={`${id}-panel`}
            tabIndex={index === active ? 0 : -1}
            className={`mes-levels__plate mes-levels__plate--${item.key}`}
            onClick={() => setActive(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className="mes-levels__tier">{item.tier}</span>
            <strong>{item.name}</strong>
            <span className="mes-levels__role">{item.role}</span>
          </button>
        ))}
        <span className="mes-levels__signal" aria-hidden="true"><i /><i /></span>
      </div>
      <div className="mes-levels__panel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${level.key}`} key={level.key}>
        <h3>{level.name} · {level.role}</h3>
        <p>{level.text}</p>
        <ul aria-label={`Preguntas que responde ${level.name}`}>
          {level.questions.map((question, index) => <li key={question} style={{ '--i': index } as CSSProperties}>{question}</li>)}
        </ul>
        {level.key !== 'mes' && <button type="button" className="mes-levels__jump" onClick={() => { setActive(1); refs.current[1]?.focus() }}>
          Ver qué hace el MES
        </button>}
      </div>
    </div>
  )
}

const DAY = [
  {
    question: '¿En qué va la orden?',
    without: 'Se llama a planta y se espera a que alguien revise el avance en el taller.',
    with: 'Se abre la orden y se ve el avance de cada componente, por proceso.',
  },
  {
    question: '¿Qué piezas faltan?',
    without: 'Se cruzan hojas de cálculo con el Packing List impreso.',
    with: 'Los componentes pendientes aparecen separados de los terminados.',
  },
  {
    question: '¿Quién trabajó en esta pieza?',
    without: 'Depende de la memoria del encargado o de un cuaderno.',
    with: 'El registro guarda el personal asignado y la fecha de cada avance.',
  },
  {
    question: '¿Por qué se detuvo?',
    without: 'El problema se conoce tarde, cuando ya afectó la entrega.',
    with: 'La incidencia queda vinculada a la orden y al componente afectado.',
  },
] as const

export function MesCompare() {
  const [withMes, setWithMes] = useState(true)
  return (
    <div className={`mes-compare${withMes ? ' is-with' : ''}`}>
      <div className="mes-compare__switch" role="group" aria-label="Comparar un día de producción">
        <button type="button" aria-pressed={!withMes} onClick={() => setWithMes(false)}>Sin MES</button>
        <button type="button" aria-pressed={withMes} onClick={() => setWithMes(true)}>Con MES</button>
        <span className="mes-compare__thumb" aria-hidden="true" />
      </div>
      <ol className="mes-compare__list" aria-live="polite">
        {DAY.map((item, index) => (
          <li key={item.question} style={{ '--i': index } as CSSProperties}>
            <h3>{item.question}</h3>
            <p key={String(withMes)}>{withMes ? item.with : item.without}</p>
            <span className="mes-compare__mark" aria-hidden="true">
              <svg viewBox="0 0 24 24">{withMes ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M12 7v6M12 16.5v.5" />}</svg>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

type Capability = { name: string; text: string }

export function MesaExplorer({ groups }: { groups: { title: string; items: Capability[] }[] }) {
  const [group, setGroup] = useState(0)
  const [active, setActive] = useState(0)
  const id = useId()
  const items = groups[group].items
  const current = items[Math.min(active, items.length - 1)]
  const { refs, onKeyDown } = useRovingTabs(items.length, setActive, true)
  const listRef = useRef<HTMLDivElement>(null)
  const currentIndex = items.indexOf(current)

  // En el celular la lista es un riel horizontal: lleva la función elegida a la vista
  // moviendo sólo el riel, sin desplazar la página.
  useEffect(() => {
    const list = listRef.current
    const button = refs.current[currentIndex]
    if (!list || !button || list.scrollWidth <= list.clientWidth) return
    list.scrollTo({ left: button.offsetLeft - 16, behavior: 'smooth' })
  }, [group, currentIndex, refs])

  return (
    <div className="mesa">
      <div className="mesa__groups" role="group" aria-label="Grupo de funciones">
        {groups.map((item, index) => (
          <button key={item.title} type="button" aria-pressed={index === group}
            onClick={() => { setGroup(index); setActive(0) }}>
            {item.title}<small>{item.items.length}</small>
          </button>
        ))}
      </div>
      <div className="mesa__body">
        <div ref={listRef} className="mesa__list" role="tablist" aria-orientation="vertical" aria-label={groups[group].title}>
          {items.map((item, index) => (
            <button
              key={item.name}
              ref={(node) => { refs.current[index] = node }}
              type="button"
              role="tab"
              id={`${id}-tab-${index}`}
              aria-selected={item === current}
              aria-controls={`${id}-panel`}
              tabIndex={item === current ? 0 : -1}
              onClick={() => setActive(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <span className="mesa__index">{String(index + 1).padStart(2, '0')}</span>
              {item.name}
            </button>
          ))}
        </div>
        <div className="mesa__detail" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${items.indexOf(current)}`} key={`${group}-${current.name}`}>
          <span className="mesa__count" aria-hidden="true">{String(items.indexOf(current) + 1).padStart(2, '0')}<small>/{String(items.length).padStart(2, '0')}</small></span>
          <h3>{current.name}</h3>
          <p>{current.text}</p>
          <div className="mesa__nav">
            <button type="button" aria-label="Función anterior" onClick={() => setActive((items.indexOf(current) - 1 + items.length) % items.length)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button type="button" aria-label="Función siguiente" onClick={() => setActive((items.indexOf(current) + 1) % items.length)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
