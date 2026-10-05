import { Children, isValidElement, useRef, useState, type ReactNode } from 'react'
import { FilterMenu, type FilterMenuOption } from '../../../shared/ui/FilterMenu'

interface AttendanceSelectProps {
  label: string
  value: string | number
  onChange: (value: string) => void
  children: ReactNode
  required?: boolean
}

/** Opciones del módulo con el mismo desplegable de Grupo de Jornada. */
export function AttendanceSelect({ label, value, onChange, children, required = false }: AttendanceSelectProps) {
  const root = useRef<HTMLDivElement>(null)
  const [invalid, setInvalid] = useState(false)
  const options: FilterMenuOption[] = []
  Children.forEach(children, child => {
    if (!isValidElement<{ value?: string | number; children?: ReactNode }>(child)) return
    options.push({ value: String(child.props.value ?? ''), label: Children.toArray(child.props.children).join('') })
  })
  return <div className="attendance-select-field" ref={root}>
    <FilterMenu label={label} ariaLabel={label} className="attendance-select" value={String(value)} options={options}
      onChange={next => { setInvalid(false); onChange(next) }} />
    {required && <input className="sr-only" type="text" tabIndex={-1} aria-hidden="true" required value={String(value)} onChange={() => {}}
      onInvalid={event => { event.preventDefault(); setInvalid(true); root.current?.querySelector<HTMLButtonElement>('[role="combobox"]')?.focus() }} />}
    {invalid && <small role="alert">Selecciona una opción.</small>}
  </div>
}
