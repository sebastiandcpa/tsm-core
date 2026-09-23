/**
 * Sondeo que se detiene cuando nadie está mirando.
 *
 * El tablero de la jornada se deja abierto todo el día —es su razón de ser—,
 * pero casi siempre detrás de otra pestaña. Sondeando cada 30 s sin condición,
 * una sola pantalla olvidada pide la jornada 2 880 veces en un turno, y en la
 * oficina hay varias. Ninguna de esas respuestas se llega a ver.
 *
 * Al volver a la pestaña se pide de inmediato en vez de esperar al siguiente
 * turno del reloj: quien regresa ve el estado actual, no el de hace medio
 * minuto. Es más barato y además se lee mejor.
 */
export function pollWhileVisible(run: () => void, intervalMs: number): () => void {
  let timer: number | null = null

  const start = () => {
    if (timer === null) timer = window.setInterval(run, intervalMs)
  }
  const stop = () => {
    if (timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
  }
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      run()
      start()
    } else {
      stop()
    }
  }

  if (document.visibilityState === 'visible') start()
  document.addEventListener('visibilitychange', onVisibilityChange)

  return () => {
    stop()
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
