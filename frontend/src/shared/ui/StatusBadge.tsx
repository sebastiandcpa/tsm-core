export type StatusTone =
  | 'idle'
  | 'progress'
  | 'positive'
  | 'paused'
  | 'warning'
  | 'danger'
  | 'closed'
  | 'cancelled'
  | 'neutral'

const TONE_PATTERNS: ReadonlyArray<readonly [StatusTone, RegExp]> = [
  ['cancelled', /cancelad|anulad|inactiv|descartad/],
  ['danger', /vencid|atrasad|fuera de fecha|rechazad|bloquead/],
  ['paused', /pausad|en pausa|standby|detenid/],
  ['warning', /observ|por vencer|incomplet|revisi/],
  ['idle', /no empezad|no iniciad|sin iniciar|pendient|borrador|preparaci|asignad|no comprado/],
  ['closed', /cerrad/],
  ['positive', /termin|complet|activo|liberad|conform|aprobad|despachad|entregad/],
  ['progress', /proceso|progreso|fabricand|ejecuci|finaliz|en curso|en compra|comprado|en almac/],
]

export function resolveStatusTone(status: string | null): StatusTone {
  const value = (status || '').toLocaleLowerCase('es')
  if (!value) return 'neutral'
  for (const [tone, pattern] of TONE_PATTERNS) {
    if (pattern.test(value)) return tone
  }
  return 'neutral'
}

export function StatusBadge({ status }: { status: string | null }) {
  const tone = resolveStatusTone(status)
  return <span className={`status-badge status-badge--${tone}`}>{status || 'Sin estado'}</span>
}
