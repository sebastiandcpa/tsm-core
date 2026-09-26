import type { IconName } from '../../shared/ui/Icon'
import type { SupportReportState, SupportReportType } from './types'

/** Los cuatro botones del formulario, en su orden. */
export const REPORT_TYPES: { id: SupportReportType; label: string; hint: string; icon: IconName }[] = [
  { id: 'PROBLEMA', label: 'Algo no funciona', hint: 'Un error, un dato que no cuadra o un botón que no responde.', icon: 'bug' },
  { id: 'LENTITUD', label: 'Está lento o no carga', hint: 'Una pantalla que tarda, se queda cargando o no abre.', icon: 'clock' },
  { id: 'MEJORA', label: 'Tengo una idea de mejora', hint: 'Algo que te ahorraría tiempo o haría más claro tu trabajo.', icon: 'idea' },
  { id: 'DUDA', label: 'Tengo una duda', hint: 'No sabes cómo hacer algo en el sistema.', icon: 'help' },
]

export const TYPE_LABELS: Record<SupportReportType, string> = {
  PROBLEMA: 'Algo no funciona',
  LENTITUD: 'Lento o no carga',
  MEJORA: 'Idea de mejora',
  DUDA: 'Duda',
}

export const STATE_LABELS: Record<SupportReportState, string> = {
  NUEVO: 'Nuevo',
  EN_REVISION: 'En revisión',
  RESUELTO: 'Resuelto',
  DESCARTADO: 'Descartado',
}

/** Qué pedir en el texto según lo que se reporta. */
export const DESCRIPTION_PROMPTS: Record<SupportReportType, { label: string; placeholder: string }> = {
  PROBLEMA: { label: '¿Qué pasó?', placeholder: 'Qué estabas haciendo, qué esperabas y qué ocurrió.' },
  LENTITUD: { label: '¿Qué está lento?', placeholder: 'Qué pantalla o acción tarda, y desde cuándo lo notas.' },
  MEJORA: { label: '¿Qué propones?', placeholder: 'Qué cambiarías y en qué te ayudaría.' },
  DUDA: { label: '¿Cuál es tu duda?', placeholder: 'Qué quieres hacer y dónde te quedaste.' },
}
