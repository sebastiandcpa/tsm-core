import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router-dom'
import { Modal } from './Modal'
import { usePendingChanges } from './PendingChanges'

export function useUnsavedChanges(dirty: boolean, { busy = false }: { busy?: boolean } = {}) {
  const saved = useRef(false)
  const latest = useRef({ dirty, busy })
  latest.current = { dirty, busy }
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null)
  const shared = usePendingChanges()
  const titleId = useId()
  const descriptionId = useId()
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (
    (dirty || busy) && !saved.current && (
      currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search
    )
  ))

  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if ((!dirty && !busy) || saved.current) return
    event.preventDefault()
    event.returnValue = ''
  }, [dirty, busy]))

  const allowNavigation = useCallback(() => {
    saved.current = true
    setPendingAction(null)
  }, [])
  const requestAction = useCallback((action: () => void) => {
    if ((!latest.current.dirty && !latest.current.busy) || saved.current) action()
    else setPendingAction(() => action)
  }, [])
  useEffect(() => shared?.register({ requestAction, allowNavigation }), [shared, requestAction, allowNavigation])

  function keepEditing() {
    setPendingAction(null)
    if (blocker.state === 'blocked') blocker.reset()
  }
  function discard() {
    if (busy) return
    const action = pendingAction
    setPendingAction(null)
    if (action) action()
    else if (blocker.state === 'blocked') blocker.proceed()
  }
  const navigationPrompt = blocker.state === 'blocked' || pendingAction ? (
    <Modal labelledBy={titleId} describedBy={descriptionId} onClose={keepEditing} dialogClassName="unsaved-changes-dialog">
      <header className="workspace-modal__header"><h2 id={titleId}>{busy ? 'Guardado en curso' : 'Tienes cambios sin guardar'}</h2></header>
      <div className="workspace-modal__body"><p id={descriptionId}>{busy ? 'Espera a que termine el guardado antes de salir. Así podrás comprobar si los cambios se guardaron.' : 'Si sales ahora, perderás los cambios de este formulario.'}</p></div>
      <footer className="workspace-modal__footer">
        <button type="button" className="button button--secondary" onClick={keepEditing}>{busy ? 'Volver al formulario' : 'Continuar editando'}</button>
        {!busy && <button type="button" className="button button--danger" onClick={discard}>Descartar cambios y salir</button>}
      </footer>
    </Modal>
  ) : null

  return { allowNavigation, navigationPrompt, requestAction }
}
