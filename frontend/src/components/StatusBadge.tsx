export function StatusBadge({ status }: { status: string | null }) {
  const normalized = (status || '').toLocaleLowerCase('es')
  const tone = normalized.includes('termin')
    ? 'positive'
    : normalized.includes('proceso')
      ? 'active'
      : 'neutral'
  return <span className={`status-badge status-badge--${tone}`}>{status || 'Sin estado'}</span>
}
