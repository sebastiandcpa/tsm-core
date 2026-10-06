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
