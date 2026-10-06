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
