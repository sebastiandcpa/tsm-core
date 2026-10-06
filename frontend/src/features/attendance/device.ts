
import type { AttendanceDevice } from './types'

export const TERMINAL_BRAND = 'Hikvision'

export function deviceLabel(device: AttendanceDevice): string {
  const model = (device.model || '').trim()
  if (!model) return TERMINAL_BRAND
  return model.toUpperCase().startsWith(TERMINAL_BRAND.toUpperCase())
    ? model
    : `${TERMINAL_BRAND} ${model}`
}

export function deviceWhere(device: AttendanceDevice): string {
  return [device.name, device.location].filter(Boolean).join(' · ')
}

export function sinceLabel(from: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(from).getTime()) / 60000))
  if (minutes < 1) return 'hace menos de un minuto'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.round(hours / 24)
  return days === 1 ? 'hace 1 día' : `hace ${days} días`
}

export interface DeviceOutage {
  summary: string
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
      detail: 'El agente nunca se ha conectado desde el equipo en planta. Revisa que esté '
        + 'instalado y corriendo con el token de este equipo.',
    }
  }
  const last = new Date(device.lastSeenAt)
  const clock = `${String(last.getHours()).padStart(2, '0')}:${String(last.getMinutes()).padStart(2, '0')}`
  return {
    summary: sinceLabel(device.lastSeenAt, now),
    detail: `Último contacto a las ${clock}, ${sinceLabel(device.lastSeenAt, now)}. `
      + 'Las marcaciones no se pierden: el terminal las guarda y entran solas cuando el '
      + 'agente vuelva. Revisa el equipo de planta.',
  }
}
