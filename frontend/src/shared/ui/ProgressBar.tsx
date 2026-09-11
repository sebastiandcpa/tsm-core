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
    // aria-label sobre un <div> genérico se descarta en la mayoría de lectores
    // de pantalla, así que el avance —la cifra más importante de un MES— no se
    // anunciaba. Con role="progressbar" el valor sí forma parte del árbol.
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
      {/* scaleX rather than width: the fill animates on the compositor instead
          of forcing layout on every data refresh. */}
      <div className="progress-track" aria-hidden="true">
        <span style={{ transform: `scaleX(${safeValue / 100})` }} />
      </div>
    </div>
  )
}
