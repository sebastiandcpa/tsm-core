export function ProgressBar({
  value,
  label,
  showLabel = true,
  visualValue,
}: {
  value: number
  label: string
  showLabel?: boolean
  visualValue?: number
}) {
  const safeValue = Math.max(0, Math.min(value, 100))
  return (
    <div
      className="progress-cell"
      role="progressbar"
      aria-valuenow={Number(safeValue.toFixed(1))}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${safeValue.toFixed(1)}%`}
      aria-label={label}
    >
      {showLabel && <div className="progress-cell__label"><span>{label}</span><strong>{safeValue.toFixed(1)}%</strong></div>}
      {
}
      <div className="progress-track" aria-hidden="true">
        <span style={{ transform: `scaleX(${Math.max(0, Math.min(visualValue ?? value, 100)) / 100})`,
          transition: visualValue === undefined ? undefined : 'none' }} />
      </div>
    </div>
  )
}
