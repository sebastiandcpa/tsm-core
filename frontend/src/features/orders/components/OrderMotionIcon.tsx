import { useEffect, useRef } from 'react'
import { Icon, type IconName } from '../../../shared/ui/Icon'
import { LINE_MD_ICONS, type LineMdIconName } from './lineMdIcons'
import { motionEnabled } from '../../../shared/uiPreferences'
import './orderMotionIcon.css'

// Equivalencias de los iconos de TSM Core con Material Line Icons (line-md).
const LINE_MD_FOR: Partial<Record<IconName, LineMdIconName>> = {
  search: 'search',
  edit: 'edit',
  message: 'chat',
  external: 'external-link',
  info: 'clipboard-list',
  activity: 'check-list-3',
  image: 'image',
  people: 'account',
  timer: 'watch',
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
} as const

type MotionIconName = IconName | LineMdIconName | keyof typeof LOCAL_ICONS

const TRIGGER = 'button, a, summary, label, [role="tab"], .ot-progress__search'

function resolve(name: MotionIconName): { viewBox: string; body: string } | undefined {
  if (name in LOCAL_ICONS) return LOCAL_ICONS[name as keyof typeof LOCAL_ICONS]
  const lineMd = name in LINE_MD_ICONS ? name as LineMdIconName : LINE_MD_FOR[name as IconName]
  return lineMd ? { viewBox: '0 0 24 24', body: LINE_MD_ICONS[lineMd] } : undefined
}

/**
 * Icono animado de line-md: se dibuja al aparecer y repite su animación original
 * (SMIL) cada vez que se pasa el cursor o se enfoca el control que lo contiene.
 */
export function OrderMotionIcon({ name }: { name: MotionIconName }) {
  const ref = useRef<SVGSVGElement>(null)
  const icon = resolve(name)

  useEffect(() => {
    const svg = ref.current
    if (svg && !motionEnabled()) {
      // Animaciones desactivadas en Preferencias: el icono se muestra ya dibujado.
      try { svg.setCurrentTime(60); svg.pauseAnimations() } catch { /* sin SMIL */ }
      return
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
  }, [icon])

  if (!icon) return <Icon name={name as IconName} />
  return <svg ref={ref} className="icon ot-motion-icon" viewBox={icon.viewBox} aria-hidden="true" focusable="false"
    dangerouslySetInnerHTML={{ __html: icon.body }} />
}
