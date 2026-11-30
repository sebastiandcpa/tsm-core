// Preferencias de interfaz que se guardan en este navegador: animaciones y tamaño del texto.
// index.html las aplica antes de pintar para evitar saltos; estas funciones las cambian en vivo.

export type MotionPreference = 'on' | 'off'
export type TextSize = 'small' | 'normal' | 'large'

const MOTION_KEY = 'tsm.motion'
const TEXT_KEY = 'tsm.textSize'

export function getMotion(): MotionPreference {
  return document.documentElement.getAttribute('data-motion') === 'off' ? 'off' : 'on'
}

export function motionEnabled(): boolean {
  return typeof document === 'undefined' || getMotion() === 'on'
}

export function setMotion(value: MotionPreference): void {
  if (value === 'off') document.documentElement.setAttribute('data-motion', 'off')
  else document.documentElement.removeAttribute('data-motion')
  try { localStorage.setItem(MOTION_KEY, value) } catch { /* sin almacenamiento */ }
}

export function getTextSize(): TextSize {
  const value = document.documentElement.getAttribute('data-text-size')
  return value === 'small' || value === 'large' ? value : 'normal'
}

export function setTextSize(value: TextSize): void {
  if (value === 'normal') document.documentElement.removeAttribute('data-text-size')
  else document.documentElement.setAttribute('data-text-size', value)
  try { localStorage.setItem(TEXT_KEY, value) } catch { /* sin almacenamiento */ }
}
