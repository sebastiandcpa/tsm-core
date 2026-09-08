/**
 * The one waiting cue the media surfaces use.
 *
 * Three dots rising in sequence: small enough to sit inside a button, quiet
 * enough to sit over a photograph, and honest — it says work is in progress
 * without inventing a percentage the transfer never reported.
 */
export function MediaWave({
  label,
  compact = false,
  className = '',
}: {
  label: string
  compact?: boolean
  className?: string
}) {
  return <span
    className={`cascade-loader ${compact ? 'cascade-loader--compact' : ''} ${className}`.trim()}
    role="status"
    aria-live="polite"
    aria-label={label}
  >
    <i aria-hidden="true" />
    <i aria-hidden="true" />
    <i aria-hidden="true" />
    <span className="sr-only">{label}</span>
  </span>
}
