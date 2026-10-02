import { forwardRef, useId } from 'react'

/** Accept clock notation or digits from a phone's numeric keyboard. */
export function normalizeClock(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/)
  let hour: number
  let minute: number
  if (match) {
    hour = Number(match[1]); minute = Number(match[2])
  } else if (/^\d{1,4}$/.test(value.trim())) {
    const digits = value.trim()
    hour = Number(digits.length <= 2 ? digits : digits.slice(0, -2))
    minute = digits.length <= 2 ? 0 : Number(digits.slice(-2))
  } else return null
  if (hour > 23 || minute > 59) return null
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function readableClock(clock: string): string {
  const [hour, minute] = clock.split(':').map(Number)
  const period = hour < 6 ? 'de la madrugada' : hour < 12 ? 'de la mañana' : hour < 19 ? 'de la tarde' : 'de la noche'
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${period}`
}

export const ClockField = forwardRef<HTMLInputElement, {
  label: string; ariaLabel?: string; value: string; placeholder?: string; onChange: (value: string) => void
}>(function ClockField({ label, ariaLabel, value, placeholder = '07:00', onChange }, ref) {
  const hintId = useId()
  const normalized = normalizeClock(value)
  const invalid = Boolean(value && !normalized)
  return <label className="labor-clock-field">
    {label}
    <input ref={ref} type="text" inputMode="numeric" autoComplete="off" maxLength={5}
      aria-label={ariaLabel || label} aria-describedby={hintId} aria-invalid={invalid || undefined}
      placeholder={placeholder} value={value}
      onChange={(event) => {
        const next = event.target.value
        if (/^[\d:]*$/.test(next)) onChange(!next.includes(':') && next.length === 4 ? normalizeClock(next) || next : next)
      }}
      onBlur={() => { if (normalized && normalized !== value) onChange(normalized) }} />
    <small id={hintId} className={invalid ? 'is-error' : undefined}>
      {normalized ? readableClock(normalized) : invalid ? 'Usa una hora de 00:00 a 23:59' : `Ejemplo: ${placeholder}`}
    </small>
  </label>
})
