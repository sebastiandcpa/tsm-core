import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Icon } from '../../shared/ui/Icon'

/**
 * Elegir entre muchos, de pie y con una mano.
 *
 * El desplegable nativo del teléfono abre una lista a pantalla completa con
 * los cincuenta nombres y obliga a desplazarse hasta encontrar el correcto.
 * En planta eso se hace cincuenta veces seguidas, así que el costo no es la
 * incomodidad: es que el tareo deje de llenarse.
 *
 * Aquí se escribe en vez de buscar. Dos o tres letras —o el código que la
 * planta ya usa en el papel— dejan la lista en uno o dos candidatos. La lista
 * se abre dentro del formulario, no encima de la página, para que nunca tape
 * lo que el dedo necesita ver.
 */

export interface PickerOption {
  value: string
  /** Lo que se lee primero; corto a propósito. */
  label: string
  /** El código o el cliente: lo que desambigua sin alargar el nombre. */
  hint?: string | null
  /** El nombre completo, para buscar por él aunque no se muestre entero. */
  search?: string
  group: string
}

/** Sin tildes y en minúsculas: nadie escribe "Muñoz" con tilde a las cuatro. */
function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function matches(option: PickerOption, terms: string[]): boolean {
  const haystack = fold(`${option.label} ${option.hint || ''} ${option.search || ''}`)
  return terms.every((term) => haystack.includes(term))
}

interface Props {
  id: string
  /** Número de paso del formulario, a la vista como insignia. */
  step?: string
  label: string
  placeholder: string
  searchLabel: string
  emptyLabel: string
  value: string
  options: PickerOption[]
  onChange: (value: string) => void
  compact?: boolean
  ariaLabel?: string
  disabled?: boolean
  /** Touch flow: ignore outside taps and focus changes. */
  persistent?: boolean
  closeOnSelect?: boolean
  expanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
}

export const SearchablePicker = forwardRef<HTMLButtonElement, Props>(function SearchablePicker({
  id, step, label, placeholder, searchLabel, emptyLabel, value, options, onChange, compact = false, ariaLabel, disabled = false, persistent = false, closeOnSelect = !persistent, expanded, onExpandedChange,
}: Props, triggerRef) {
  const fullLabel = step ? `${step} · ${label}` : label
  const [localOpen, setLocalOpen] = useState(false)
  const open = expanded ?? localOpen
  function setOpen(next: boolean) {
    setLocalOpen(next)
    onExpandedChange?.(next)
  }
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  useImperativeHandle(triggerRef, () => buttonRef.current!, [])

  const selected = options.find((option) => option.value === value) || null

  useEffect(() => {
    // Compact touch pickers stay visible without summoning the phone keyboard.
    if (open && !compact) searchRef.current?.focus()
    if (!open) return
    if (persistent) {
      rootRef.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' })
      return
    }
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) { setOpen(false); setQuery('') }
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open, compact, persistent])
  useEffect(() => { if (disabled) { setOpen(false); setQuery('') } }, [disabled])

  const groups = useMemo(() => {
    const terms = fold(query).split(/\s+/).filter(Boolean)
    const visible = terms.length === 0
      ? options
      : options.filter((option) => matches(option, terms))
    const ordered: { name: string; items: PickerOption[] }[] = []
    for (const option of visible) {
      const last = ordered[ordered.length - 1]
      if (last && last.name === option.group) last.items.push(option)
      else ordered.push({ name: option.group, items: [option] })
    }
    return ordered
  }, [options, query])

  function choose(option: PickerOption) {
    onChange(option.value)
    if (closeOnSelect) {
      setQuery('')
      setOpen(false)
      buttonRef.current?.focus()
    }
  }

  return <div ref={rootRef} className={`labor-picker${compact ? ' labor-picker--compact' : ''}${persistent ? ' labor-picker--persistent' : ''}`}
    onBlur={(event) => { if (!persistent && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setQuery('') } }}
    onKeyDown={(event) => {
      if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); setQuery(''); buttonRef.current?.focus() }
      if (open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault()
        const buttons = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') || [])
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
        const next = current < 0 ? (event.key === 'ArrowDown' ? 0 : buttons.length - 1) : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        buttons[next]?.focus()
      }
    }}>
    <span className={compact ? 'sr-only' : 'labor-picker__label labor-step-label'} id={`${id}-label`}>
      {step && <><b className="labor-step">{step}</b><span className="sr-only"> · </span></>}{label}
    </span>
    <button
      ref={buttonRef}
      type="button"
      id={id}
      className={`labor-picker__trigger ${selected ? 'is-filled' : ''}`}
      // Etiqueta explícita: apuntar al título y al propio botón dejaba el
      // control sin nombre en el árbol de accesibilidad del navegador.
      aria-label={ariaLabel || `${fullLabel}: ${selected ? selected.label : placeholder}`}
      aria-expanded={open}
      aria-haspopup="listbox"
      aria-controls={open ? `${id}-options` : undefined}
      disabled={disabled}
      value={value}
      onKeyDown={(event) => { if (!open && event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } }}
      onClick={() => { setOpen(!open); if (open) setQuery('') }}
    >
      <span className="labor-picker__value">
        {selected ? selected.label : placeholder}
        {selected?.hint && <small>{selected.hint}</small>}
      </span>
      <Icon name={open ? 'chevronUp' : 'chevronDown'} />
    </button>

    {open && <div className="labor-picker__panel">
      <input
        ref={searchRef}
        type="search"
        className="labor-picker__search"
        placeholder={searchLabel}
        aria-label={searchLabel}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          // Un solo candidato y Enter: no hace falta levantar el dedo.
          if (event.key === 'Enter') {
            event.preventDefault()
            const only = groups.flatMap((group) => group.items)
            if (only.length === 1) choose(only[0])
          }
        }}
      />
      <ul id={`${id}-options`} className="labor-picker__list" role="listbox" aria-labelledby={`${id}-label`}>
        {groups.length === 0 && <li className="labor-picker__empty">{emptyLabel}</li>}
        {groups.map((group) => <li key={group.name}>
          <p className="labor-picker__group">{group.name}</p>
          <ul>
            {group.items.map((option) => <li key={option.value}>
              <button
                type="button"
                role="option"
                value={option.value}
                aria-selected={option.value === value}
                className={`labor-picker__option ${option.value === value ? 'is-active' : ''}`}
                onClick={() => choose(option)}
              >
                <span>{option.label}</span>
                {option.hint && <small>{option.hint}</small>}
              </button>
            </li>)}
          </ul>
        </li>)}
      </ul>
    </div>}
  </div>
})
