export function ProgressBar({ value, label }: { value: number; label: string }) {
  const safeValue = Math.max(0, Math.min(value, 100))
  return (
    <div className="progress-cell" aria-label={`${label}: ${safeValue.toFixed(1)}%`}>
      <div className="progress-cell__label"><span>{label}</span><strong>{safeValue.toFixed(1)}%</strong></div>
      {/* scaleX rather than width: the fill animates on the compositor instead
          of forcing layout on every data refresh. */}
      <div className="progress-track" aria-hidden="true">
        <span style={{ transform: `scaleX(${safeValue / 100})` }} />
      </div>
    </div>
  )
}
