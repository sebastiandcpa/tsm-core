export function ProgressBar({ value, label }: { value: number; label: string }) {
  const safeValue = Math.max(0, Math.min(value, 100))
  return (
    <div className="progress-cell" aria-label={`${label}: ${safeValue.toFixed(1)}%`}>
      <div className="progress-cell__label"><span>{label}</span><strong>{safeValue.toFixed(1)}%</strong></div>
      <div className="progress-track" aria-hidden="true">
        <span style={{ width: `${safeValue}%` }} />
      </div>
    </div>
  )
}
