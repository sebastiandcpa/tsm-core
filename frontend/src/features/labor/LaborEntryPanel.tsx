import { useRef, type ReactNode } from 'react'
import { useDialogChrome } from '../../shared/ui/Modal'
import { Icon } from '../../shared/ui/Icon'

/** Stays mounted when closed so the day's unsaved rows survive reopening. */
export function LaborEntryPanel({ desktop, open, busy, title, date, returnFocus, onClose, children }: {
  desktop: boolean; open: boolean; busy: boolean; title: string; date: string;
  returnFocus: HTMLElement | null; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDivElement>(null)
  useDialogChrome(dialog, { active: desktop && open, busy, returnFocus, onClose })
  return <div className={desktop ? 'workspace-modal labor-entry-overlay' : 'labor-entry-flow'} hidden={desktop && !open}>
    <div ref={dialog} className={desktop ? 'workspace-modal__dialog labor-entry-dialog' : 'labor-entry-flow'}
      role={desktop && open ? 'dialog' : undefined} aria-modal={desktop && open ? true : undefined}
      aria-label={desktop && open ? title : undefined} tabIndex={desktop ? -1 : undefined}>
      {desktop && <header className="workspace-modal__header">
        <div><h2>{title}</h2><p>Fecha de registro: {date.split('-').reverse().join('/')}</p></div>
        <button type="button" className="icon-button" aria-label="Cerrar formulario" disabled={busy} onClick={onClose}><Icon name="close" /></button>
      </header>}
      {children}
    </div>
  </div>
}
