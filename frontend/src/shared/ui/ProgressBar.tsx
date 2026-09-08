export function ProgressBar({
  value,
  label,
  showLabel = true,
}: {
  value: number
  label: string
  /**
   * False where the caller already prints the name and the figure above the
   * track. The label stays in `aria-label` either way, so hiding it removes a
   * duplicate reading rather than the information.
   */
  showLabel?: boolean
}) {
  const safeValue = Math.max(0, Math.min(value, 100))
  return (
    <div className="progress-cell" aria-label={`${label}: ${safeValue.toFixed(1)}%`}>
      {showLabel && <div className="progress-cell__label"><span>{label}</span><strong>{safeValue.toFixed(1)}%</strong></div>}
      {/* scaleX rather than width: the fill animates on the compositor instead
          of forcing layout on every data refresh. */}
      <div className="progress-track" aria-hidden="true">
        <span style={{ transform: `scaleX(${safeValue / 100})` }} />
      </div>
    </div>
  )
}
