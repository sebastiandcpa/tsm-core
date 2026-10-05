import { AttendanceSelect } from './AttendanceSelect'
import { useEffect, useState, type FormEvent } from 'react'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { removeJustification, saveJustification } from '../api'
import {
  JUSTIFICATION_LABELS, WORKED_ELSEWHERE,
  type AttendanceJustification, type JustificationReason,
} from '../types'

/**
 * Cerrar una jornada con su motivo.
 *
 * Es la respuesta al caso que el terminal no puede ver: quien se fue a obra
 * trabajó, pero no marcó, y sin esto el módulo lo muestra como si hubiera
 * faltado. Lo que se guarda aquí **no toca ninguna marcación**: se escribe al
 * lado, con el nombre de quien lo registró.
 *
 * Las horas sólo aparecen cuando el motivo es trabajo fuera de planta. En unas
 * vacaciones no hay horas que cargar, y ofrecer el campo invitaría a inventar
 * las que el reporte después da por buenas.
 */

const REASONS = Object.keys(JUSTIFICATION_LABELS) as JustificationReason[]

/** `7:30` o `7.5` → minutos. Nadie escribe minutos en un parte de horas. */
export function parseHours(value: string): number | null {
  const clean = value.trim().replace(',', '.')
  if (!clean) return 0
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(clean)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(clean)) return null
  return Math.round(Number(clean) * 60)
}

const toHours = (minutes: number) => minutes ? String(minutes / 60).replace('.', ',') : ''

export function JustifyForm({ personId, personName, day, current, onDone }: {
  personId: number
  personName: string
  /** Día de jornada, `AAAA-MM-DD`. */
  day: string
  current?: AttendanceJustification
  onDone: (saved: AttendanceJustification | null) => void
}) {
  const [reason, setReason] = useState<JustificationReason>(current?.reason ?? 'OBRA')
  const [note, setNote] = useState(current?.note ?? '')
  const [jornal, setJornal] = useState(toHours(current?.jornalMinutes ?? 0))
  const [overtime, setOvertime] = useState(toHours(current?.overtimeMinutes ?? 0))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    setReason(current?.reason ?? 'OBRA')
    setNote(current?.note ?? '')
    setJornal(toHours(current?.jornalMinutes ?? 0))
    setOvertime(toHours(current?.overtimeMinutes ?? 0))
  }, [current, personId, day])

  const worked = WORKED_ELSEWHERE.includes(reason)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const jornalMinutes = worked ? parseHours(jornal) : 0
    const overtimeMinutes = worked ? parseHours(overtime) : 0
    if (jornalMinutes === null || overtimeMinutes === null) {
      setError(new Error('Escribe las horas como 7:30 o como 7,5.'))
      return
    }
    setBusy(true); setError(null)
    try {
      const saved = await saveJustification(personId, day, {
        reason, note: note.trim(), jornalMinutes, overtimeMinutes,
      })
      onDone(saved)
    } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }

  async function discard() {
    setBusy(true); setError(null)
    try {
      await removeJustification(personId, day)
      onDone(null)
    } catch (reason) { setError(reason as Error) } finally { setBusy(false) }
  }

  return (
    <form className="attendance-justify" onSubmit={submit} aria-label={`Justificar la jornada de ${personName}`}>
      <label>
        Motivo
        <AttendanceSelect label="Motivo" value={reason} onChange={(value) => setReason(value as JustificationReason)}>
          {REASONS.map((key) => <option key={key} value={key}>{JUSTIFICATION_LABELS[key]}</option>)}
        </AttendanceSelect>
      </label>

      {worked && (
        <div className="attendance-justify__hours">
          <label>
            Jornal
            <input value={jornal} placeholder="7:30" inputMode="decimal"
              onChange={(event) => setJornal(event.target.value)} />
          </label>
          <label>
            Horas extras
            <input value={overtime} placeholder="0" inputMode="decimal"
              onChange={(event) => setOvertime(event.target.value)} />
          </label>
          <p>Horas cargadas a mano: el reporte las mostrará como tales, separadas de lo que entregó el terminal.</p>
        </div>
      )}

      <label>
        Nota
        <textarea value={note} rows={2} maxLength={500}
          placeholder="Qué pasó ese día. Lo lee quien revisa el reporte."
          onChange={(event) => setNote(event.target.value)} />
      </label>

      {error && <ApiErrorNotice error={error} />}

      <div className="attendance-justify__actions">
        <button className="button button--primary" disabled={busy}>
          {busy ? 'Guardando…' : current ? 'Actualizar' : 'Justificar jornada'}
        </button>
        {current && (
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => void discard()}>
            Quitar
          </button>
        )}
      </div>
    </form>
  )
}
