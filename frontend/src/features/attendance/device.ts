/**
 * Terminal de asistencia: cómo se nombra y por qué dejó de entregar.
 *
 * El equipo de la puerta se identifica por su marca y modelo —«Hikvision
 * DS-K1T342EX-PE»— y no por el nombre con el que se dio de alta: quien mira la
 * pantalla necesita saber qué aparato es, y «Puerta principal» no lo dice. El
 * nombre y la ubicación siguen ahí, como contexto.
 */

import type { AttendanceDevice } from './types'

/** Único fabricante soportado hoy. Ver `docs/ATTENDANCE_HIKVISION_INTEGRATION.md`. */
export const TERMINAL_BRAND = 'Hikvision'

export function deviceLabel(device: AttendanceDevice): string {
  const model = (device.model || '').trim()
  if (!model) return TERMINAL_BRAND
  return model.toUpperCase().startsWith(TERMINAL_BRAND.toUpperCase())
    ? model
    : `${TERMINAL_BRAND} ${model}`
}

/** Dónde está: el nombre del alta y, si se declaró, la ubicación. */
export function deviceWhere(device: AttendanceDevice): string {
  return [device.name, device.location].filter(Boolean).join(' · ')
}

/** «hace 4 min», «hace 2 h», «hace 3 días». */
export function sinceLabel(from: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(from).getTime()) / 60000))
  if (minutes < 1) return 'hace menos de un minuto'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.round(hours / 24)
  return days === 1 ? 'hace 1 día' : `hace ${days} días`
}

/**
 * Por qué el terminal figura sin conexión.
 *
 * Lo que el servidor sabe con certeza es cuándo tuvo el último contacto.
 * Distinguir «la PC está apagada» de «se cayó la red» no
 * se puede desde la nube, y fingir ese diagnóstico sería peor que no darlo.
 * Así que se informa el hecho —desde cuándo— y qué mirar, sin inventar causa.
 *
 * Lo que sí se distingue son los dos estados que no dependen de la red: un
 * equipo que todavía no tiene token y otro que lo tiene pero nunca reportó.
 */
export interface DeviceOutage {
  /** Una línea, para la franja de resumen. */
  summary: string
  /** El detalle del aviso: qué pasó y qué hacer. */
  detail: string
}

export function offlineCause(device: AttendanceDevice, now: Date): DeviceOutage {
  if (!device.paired) {
    return {
      summary: 'falta emparejarlo',
      detail: 'El equipo está dado de alta pero todavía no tiene token de agente, '
        + 'así que nadie puede entregar sus marcaciones.',
    }
  }
  if (!device.lastSeenAt) {
    return {
      summary: 'nunca reportó',
      detail: 'El agente todavía no se ha conectado ni una vez desde la PC de planta. '
        + 'Revisa que esté instalado y corriendo con el token de este equipo.',
    }
  }
  const last = new Date(device.lastSeenAt)
  const clock = `${String(last.getHours()).padStart(2, '0')}:${String(last.getMinutes()).padStart(2, '0')}`
  return {
    summary: `sin comunicación desde las ${clock}, ${sinceLabel(device.lastSeenAt, now)}`,
    detail: `El último contacto fue a las ${clock} (${sinceLabel(device.lastSeenAt, now)}). `
      + 'No se puede saber desde aquí si falló la PC, el agente o la red. Revisa que '
      + 'la PC de planta esté encendida, que el agente siga activo y que pueda '
      + 'acceder al terminal. Si el agente recupera la conexión, leerá las marcaciones pendientes.',
  }
}
