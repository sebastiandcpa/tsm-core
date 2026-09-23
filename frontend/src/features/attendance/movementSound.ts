import type { MovementNotice } from './useMovementNoticeQueue'

let audioContext: AudioContext | null = null

/** El navegador exige un gesto del usuario antes de reproducir sonido. */
export async function enableMovementSound(): Promise<boolean> {
  try {
    if (!audioContext) {
      if (!window.AudioContext) return false
      audioContext = new window.AudioContext()
    }
    if (audioContext.state !== 'running') await audioContext.resume()
    return audioContext.state === 'running'
  } catch {
    return false
  }
}

/** Dos notas suaves: ascendentes para ingreso, descendentes para salida. */
export function playMovementSound(type: MovementNotice['type']): void {
  const audio = audioContext
  if (!audio || audio.state !== 'running') return
  const notes = type === 'IN' ? [660, 880] : [520, 392]
  notes.forEach((frequency, index) => {
    const start = audio.currentTime + index * 0.12
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(frequency, start)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.025, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16)
    oscillator.connect(gain)
    gain.connect(audio.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.17)
  })
}
