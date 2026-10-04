import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon, type IconName } from '../../../shared/ui/Icon'

export interface OrderReaderItem {
  id: string | number
  label: string
  meta?: ReactNode
  icon?: IconName
  content: ReactNode
}

/** Índice y lectura de un único registro; la selección nunca altera el dato. */
export function OrderReader({ items, label, className = '', keepMounted = false }: {
  items: OrderReaderItem[]
  label: string
  className?: string
  /** Conserva filtros y selección en apartados operativos al cambiar de lectura. */
  keepMounted?: boolean
}) {
  const panelId = useId()
  const reader = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<string | number | null>(null)
  const current = items.find((item) => item.id === selected) ?? items[0]
  if (!current) return null

  function select(id: string | number) {
    if (id === current.id) return
    const element = reader.current
    if (element) {
      // Un apartado más corto puede reducir el documento por debajo del final
      // del viewport y hacer que el navegador recorte scrollY. Reserva sólo
      // lo necesario para la posición actual, antes de cambiar el contenido.
      if (window.scrollY <= 0) element.style.minHeight = ''
      else {
        const rect = element.getBoundingClientRect()
        const after = Math.max(0, document.documentElement.scrollHeight - rect.bottom - window.scrollY)
        // La altura calculada conserva decimales; offsetHeight redondea y
        // podría perder un píxel justo en el límite inferior del documento.
        const height = Number.parseFloat(getComputedStyle(element).height) || element.offsetHeight
        const scale = height > 0 ? rect.height / height : 1
        if (scale > 0) {
          const needed = Math.max(0, window.innerHeight - rect.top - after) / scale
          element.style.minHeight = `${needed > 0 ? Math.ceil(needed) + 1 : 0}px`
        }
      }
    }
    setSelected(id)
  }

  return <div ref={reader} className={`ot-reader ${className}`}>
    <nav className="ot-reader__index" aria-label={label}>
      {items.map((item) => <button type="button" key={item.id}
        className={`ot-reader__item${current.id === item.id ? ' is-selected' : ''}`}
        aria-pressed={current.id === item.id} aria-controls={panelId}
        onClick={() => select(item.id)}>
        {item.icon && <Icon name={item.icon} />}
        <span><strong>{item.label}</strong>{item.meta && <small>{item.meta}</small>}</span>
        <Icon name="chevron" size={14} />
      </button>)}
    </nav>
    <div className="ot-reader__content" id={panelId}>
      {keepMounted ? items.map((item) => <div key={item.id} className="ot-reader__page" hidden={item.id !== current.id}>{item.content}</div>)
        : <div key={current.id} className="ot-reader__page">{current.content}</div>}
    </div>
  </div>
}

/** Capítulo nativo con expansión interrumpible; todo sigue disponible sin WAAPI. */
export function OrderChapter({ title, meta, children, defaultOpen = false, className = '' }: {
  title: ReactNode
  meta?: ReactNode
  children: ReactNode
  defaultOpen?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const animation = useRef<Animation | null>(null)
  const target = useRef(defaultOpen)
  const [open, setOpen] = useState(defaultOpen)
  useEffect(() => () => animation.current?.cancel(), [])

  function toggle() {
    const detail = ref.current
    const content = body.current
    if (!detail || !content) return
    const wasOpen = detail.open
    const start = wasOpen ? content.getBoundingClientRect().height : 0
    target.current = !target.current
    animation.current?.cancel()
    setOpen(true)
    detail.open = true
    const next = target.current
    if (!content.animate) { setOpen(next); return }
    const effect = content.animate([
      { height: `${start}px`, opacity: wasOpen ? 1 : 0.7 },
      { height: `${next ? content.scrollHeight : 0}px`, opacity: next ? 1 : 0.7 },
    ], { duration: next ? 300 : 200, easing: 'cubic-bezier(.16,1,.3,1)' })
    animation.current = effect
    effect.onfinish = () => { setOpen(next); animation.current = null }
  }

  return <details ref={ref} open={open} className={`ot-chapter ${className}`}>
    <summary onClick={(event) => { event.preventDefault(); toggle() }}>
      <span className="ot-chapter__title">{title}</span>
      {meta && <span className="ot-chapter__meta">{meta}</span>}
      <Icon name="chevron" size={16} />
    </summary>
    <div className="ot-chapter__body" ref={body}>{children}</div>
  </details>
}
