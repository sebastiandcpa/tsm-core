export const CHECK_PATH = 'M5 12.5l4.5 4.5L19 7.5'

/** Visto dentro de un cuadrado de esquinas suaves (sin círculos). */
export function CheckBox({ size = 18, icon = 12, className = '' }: { size?: number; icon?: number; className?: string }) {
  return (
    <span className={`lp-checkbox ${className}`} style={{ width: size, height: size }}>
      <svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={CHECK_PATH} /></svg>
    </span>
  )
}

export function ArrowRight({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
  )
}
