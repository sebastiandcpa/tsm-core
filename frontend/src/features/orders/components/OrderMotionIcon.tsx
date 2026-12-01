import { useEffect, useRef } from 'react'
import { Icon, type IconName } from '../../../shared/ui/Icon'
import { LINE_MD_ICONS, type LineMdIconName } from './lineMdIcons'
import { motionEnabled } from '../../../shared/uiPreferences'
import './orderMotionIcon.css'

// Equivalencias de los iconos de TSM Core con Material Line Icons (line-md).
const LINE_MD_FOR: Partial<Record<IconName, LineMdIconName | 'clock'>> = {
  search: 'search',
  edit: 'edit',
  message: 'chat',
  external: 'external-link',
  info: 'clipboard-list',
  activity: 'check-list-3',
  image: 'image',
  people: 'account',
  timer: 'clock',
  ruler: 'document',
  folder: 'folder',
  warning: 'alert',
  dashboard: 'speedometer',
  history: 'backup-restore',
  chevronDown: 'chevron-down',
  add: 'plus',
  subtract: 'minus',
  close: 'close',
  bell: 'bell',
  calendar: 'calendar',
  download: 'download',
  menu: 'menu',
  logout: 'logout',
  help: 'question-circle',
  preferences: 'cog',
  settings: 'cog',
  chevron: 'chevron-right',
  chevronUp: 'chevron-up',
}

// Flecha larga de «Volver al catálogo», dibujada al estilo line-md (trazo y luego punta).
const LOCAL_ICONS = {
  'arrow-left-long': {
    viewBox: '0 0 30 20',
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6">'
      + '<path stroke-dasharray="26" d="M27 10H3"><animate fill="freeze" attributeName="stroke-dashoffset" dur="0.35s" values="26;0"/></path>'
      + '<path stroke-dasharray="10" stroke-dashoffset="10" d="M3 10l6 -6M3 10l6 6"><animate fill="freeze" attributeName="stroke-dashoffset" begin="0.35s" dur="0.2s" to="0"/></path></g>',
  },
  // Reloj al estilo line-md: se dibuja el contorno y luego giran las agujas a su lugar.
  'clock': {
    viewBox: '0 0 24 24',
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">'
      + '<path stroke-dasharray="64" stroke-dashoffset="64" d="M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z"><animate fill="freeze" attributeName="stroke-dashoffset" dur="0.6s" values="64;0"/></path>'
      + '<path stroke-dasharray="6" stroke-dashoffset="6" d="M12 12V7"><animate fill="freeze" attributeName="stroke-dashoffset" begin="0.6s" dur="0.2s" to="0"/>'
      + '<animateTransform attributeName="transform" begin="0.6s" dur="0.6s" type="rotate" values="-180 12 12;0 12 12" fill="freeze"/></path>'
      + '<path stroke-dasharray="5" stroke-dashoffset="5" d="M12 12l3.5 2"><animate fill="freeze" attributeName="stroke-dashoffset" begin="0.8s" dur="0.2s" to="0"/></path></g>',
  },
} as const

export type MotionIconName = IconName | LineMdIconName | keyof typeof LOCAL_ICONS

const TRIGGER = 'button, a, summary, label, [role="tab"], .ot-progress__search'

function resolve(name: MotionIconName): { viewBox: string; body: string } | undefined {
  if (name in LOCAL_ICONS) return LOCAL_ICONS[name as keyof typeof LOCAL_ICONS]
  const lineMd = name in LINE_MD_ICONS ? name as LineMdIconName : LINE_MD_FOR[name as IconName]
  if (lineMd && lineMd in LOCAL_ICONS) return LOCAL_ICONS[lineMd as keyof typeof LOCAL_ICONS]
  return lineMd ? { viewBox: '0 0 24 24', body: LINE_MD_ICONS[lineMd as LineMdIconName] } : undefined
}

const settle = (svg: SVGSVGElement) => { try { svg.setCurrentTime(60); svg.pauseAnimations() } catch { /* sin SMIL */ } }

/**
 * Icono animado de line-md: se dibuja al aparecer y repite su animación original
 * (SMIL) cada vez que se pasa el cursor o se enfoca el control que lo contiene.
 * Con `once` sólo se dibuja al entrar y luego queda quieto (sin repetir ni girar).
 */
export function OrderMotionIcon({ name, once = false }: { name: MotionIconName; once?: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  const icon = resolve(name)

  useEffect(() => {
    const svg = ref.current
    if (svg && !motionEnabled()) {
      // Animaciones desactivadas en Preferencias: el icono se muestra ya dibujado.
      settle(svg)
      return
    }
    if (svg && once) {
      const timer = window.setTimeout(() => settle(svg), 1600)
      return () => window.clearTimeout(timer)
    }
    const trigger = svg?.closest<HTMLElement>(TRIGGER)
    if (!svg || !trigger) return
    const replay = () => {
      if (!motionEnabled()) return
      try { svg.setCurrentTime(0); svg.unpauseAnimations() } catch { /* sin SMIL */ }
    }
    trigger.addEventListener('pointerenter', replay)
    trigger.addEventListener('focusin', replay)
    return () => {
      trigger.removeEventListener('pointerenter', replay)
      trigger.removeEventListener('focusin', replay)
    }
  }, [icon, once])

  if (!icon) return <Icon name={name as IconName} />
  return <svg ref={ref} className="icon ot-motion-icon" viewBox={icon.viewBox} aria-hidden="true" focusable="false"
    dangerouslySetInnerHTML={{ __html: icon.body }} />
}
