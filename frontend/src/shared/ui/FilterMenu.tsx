import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { Icon } from './Icon'

export interface FilterMenuOption {
  value: string
  label: string
}

interface FilterMenuProps {
  label: string
  ariaLabel?: string
  value: string
  options: FilterMenuOption[]
  onChange: (value: string) => void
  className?: string
}

/**
 * Filtro compacto con el mismo lenguaje del Dashboard.
 *
 * Se reserva para filtros cortos y frecuentes. Los formularios que guardan
 * datos siguen usando <select> nativo; las listas largas necesitan búsqueda,
 * no un listbox interminable.
 */
export function FilterMenu({
  label,
  ariaLabel = label,
  value,
  options,
  onChange,
  className = '',
}: FilterMenuProps) {
  const [open, setOpen] = useState(false)
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value))
  const [activeIndex, setActiveIndex] = useState(selectedIndex)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const labelId = useId()
  const valueId = useId()
  const typeahead = useRef({ value: '', at: 0 })
  const selected = options[selectedIndex]

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  useEffect(() => {
    if (!open) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex, open])

  function choose(nextValue: string) {
    onChange(nextValue)
    setOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((current) => {
        if (!open) return selectedIndex
        if (event.key === 'Home') return 0
        if (event.key === 'End') return options.length - 1
        const delta = event.key === 'ArrowDown' ? 1 : -1
        return Math.min(options.length - 1, Math.max(0, current + delta))
      })
      return
    }
    if (open && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      choose(options[activeIndex]?.value ?? value)
      return
    }
    if (event.key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const now = Date.now()
      const prefix = now - typeahead.current.at > 600 ? '' : typeahead.current.value
      const query = `${prefix}${event.key}`.toLocaleLowerCase('es')
      typeahead.current = { value: query, at: now }
      const match = options.findIndex((option) => option.label.toLocaleLowerCase('es').startsWith(query))
      if (match >= 0) {
        event.preventDefault()
        setOpen(true)
        setActiveIndex(match)
      }
    }
  }

  return <div
    className={`filter-menu${className ? ` ${className}` : ''}`}
    ref={rootRef}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
    }}
  >
    <span className="filter-menu__label" id={labelId}>{label}</span>
    <button
      ref={triggerRef}
      type="button"
      className="filter-menu__trigger"
      role="combobox"
      aria-label={ariaLabel === label ? undefined : `${ariaLabel}: ${selected?.label ?? ''}`}
      aria-labelledby={ariaLabel === label ? `${labelId} ${valueId}` : undefined}
      aria-controls={listId}
      aria-expanded={open}
      aria-haspopup="listbox"
      aria-autocomplete="none"
      aria-activedescendant={open ? `${listId}-option-${activeIndex}` : undefined}
      onClick={() => {
        setActiveIndex(selectedIndex)
        setOpen((current) => !current)
      }}
      onKeyDown={handleKeyDown}
    >
      <span className="filter-menu__value" id={valueId}>{selected?.label ?? ''}</span>
      <Icon name="chevronDown" />
    </button>
    {open && <div
      className="filter-menu__popover"
      id={listId}
      role="listbox"
      aria-label={`Opciones de ${ariaLabel}`}
      ref={listRef}
    >
      {options.map((option, index) => <button
        type="button"
        className={`filter-menu__option${index === activeIndex ? ' is-active' : ''}`}
        id={`${listId}-option-${index}`}
        role="option"
        tabIndex={-1}
        aria-selected={option.value === value}
        data-option-index={index}
        key={option.value || 'all'}
        onMouseEnter={() => setActiveIndex(index)}
        onClick={() => choose(option.value)}
      >{option.label}</button>)}
    </div>}
  </div>
}
