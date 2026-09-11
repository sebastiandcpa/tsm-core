type StatusTone = 'active' | 'positive' | 'warning' | 'danger' | 'neutral'

// The API exposes OT/user state as free Spanish text (no enum), so tone
// resolution stays keyword-based. Order matters: more specific/negative
// patterns are tested first so e.g. "Inactivo" doesn't match "activo".
const DANGER = /vencid|atrasad|cancelad|anulad|rechazad|inactiv/i
const WARNING = /pendient|observ|por vencer|incomplet|revisi/i
const POSITIVE = /termin|complet|activo|liberad|conform|aprobad|despachad|entregad/i
const ACTIVE = /proceso|progreso|fabricand|ejecuci/i

function resolveTone(status: string | null): StatusTone {
  const value = (status || '').toLocaleLowerCase('es')
  if (!value) return 'neutral'
  if (DANGER.test(value)) return 'danger'
  if (WARNING.test(value)) return 'warning'
  if (POSITIVE.test(value)) return 'positive'
  if (ACTIVE.test(value)) return 'active'
  return 'neutral'
}

export function StatusBadge({ status }: { status: string | null }) {
  const tone = resolveTone(status)
  return <span className={`status-badge status-badge--${tone}`}>{status || 'Sin estado'}</span>
}
