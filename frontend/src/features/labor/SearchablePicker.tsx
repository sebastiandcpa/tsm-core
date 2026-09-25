import { forwardRef, useEffect, useMemo, useRef, useState } from 'react'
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
}

export const SearchablePicker = forwardRef<HTMLButtonElement, Props>(function SearchablePicker({
  id, step, label, placeholder, searchLabel, emptyLabel, value, options, onChange,
}: Props, triggerRef) {
  const fullLabel = step ? `${step} · ${label}` : label
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  const selected = options.find((option) => option.value === value) || null

  useEffect(() => {
    if (open) searchRef.current?.focus()
  }, [open])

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
    setQuery('')
    setOpen(false)
  }

  return <div className="labor-picker">
    <span className="labor-picker__label labor-step-label" id={`${id}-label`}>
      {step && <><b className="labor-step">{step}</b><span className="sr-only"> · </span></>}{label}
    </span>
    <button
      ref={triggerRef}
      type="button"
      id={id}
      className={`labor-picker__trigger ${selected ? 'is-filled' : ''}`}
      // Etiqueta explícita: apuntar al título y al propio botón dejaba el
      // control sin nombre en el árbol de accesibilidad del navegador.
      aria-label={`${fullLabel}: ${selected ? selected.label : placeholder}`}
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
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
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') { setOpen(false); setQuery('') }
          // Un solo candidato y Enter: no hace falta levantar el dedo.
          if (event.key === 'Enter') {
            event.preventDefault()
            const only = groups.flatMap((group) => group.items)
            if (only.length === 1) choose(only[0])
          }
        }}
      />
      <ul className="labor-picker__list" role="listbox" aria-labelledby={`${id}-label`}>
        {groups.length === 0 && <li className="labor-picker__empty">{emptyLabel}</li>}
        {groups.map((group) => <li key={group.name}>
          <p className="labor-picker__group">{group.name}</p>
          <ul>
            {group.items.map((option) => <li key={option.value}>
              <button
                type="button"
                role="option"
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
