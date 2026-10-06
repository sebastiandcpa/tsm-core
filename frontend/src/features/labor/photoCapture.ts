import type { InboxPhoto } from './photoApi'

export function captureLabel(photo: Pick<InboxPhoto, 'captura' | 'origen_captura'>) {
  if (!photo.captura) return 'Hora sin confirmar'
  if (photo.origen_captura === 'manual') return 'Hora confirmada'
  if (photo.origen_captura === 'timestamp') return 'Hora del nombre del archivo'
  if (photo.origen_captura.startsWith('exif')) return 'Hora de la cámara'
  return 'Hora sin procedencia verificada'
}

export function repeatedFilenameClock(photos: InboxPhoto[]) {
  const counts = new Map<string, number>()
  for (const photo of photos) {
    if (!photo.captura || photo.origen_captura !== 'timestamp') continue
    const instant = new Date(photo.captura).getTime()
    if (!Number.isFinite(instant)) continue
    const key = String(Math.floor(instant / 60000))
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return [...counts.values()].some(count => count >= 3)
}
