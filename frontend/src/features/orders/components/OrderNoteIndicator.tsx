import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { ApiClientError } from '../../../shared/api/client'
import { Icon } from '../../../shared/ui/Icon'
import { updateOrderNote } from '../api'
import type { OrderNote } from '../types'

const MAX_NOTE = 500
const PANEL_WIDTH = 280
/** Alto aproximado del editor abierto: por debajo de esto se abre hacia arriba. */
const PANEL_ROOM = 240

const stampFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima',
})

/** Instante UTC -> `dd/mm/aaaa HH:mm` en hora de Lima, o `null` si no se puede leer. */
export function formatNoteStamp(value: string | null | undefined) {
  if (!value) return null
  const moment = new Date(value)
  return Number.isNaN(moment.getTime()) ? null : stampFormatter.format(moment)
}

type Anchor = { top: number; left: number; above: boolean }

function NoteAuthor({ note }: { note: OrderNote }) {
  const stamp = formatNoteStamp(note.actualizada_en)
  return (
    <span className="order-note__author">
      <span>{note.actualizada_por || 'Autor no registrado'}</span>
      {stamp && <time dateTime={note.actualizada_en ?? undefined}>{stamp}</time>}
    </span>
  )
}

/**
 * La nota operativa de una OT, sin salir del listado.
 *
 * Es contexto, no estado: guardarla no toca el estado, las fechas ni el avance,
 * y lo que decía antes queda en la auditoría. Al pasar el ratón se lee; al
 * pulsar se edita, si el permiso lo permite.
 *
 * Sin nota y sin permiso no se dibuja nada. Sin nota pero con permiso queda un
 * icono que sólo aparece al pasar por la fila, para no llenar la tabla de
 * indicadores vacíos.
 *
 * El panel se posiciona fijo a la ventana: la tabla vive dentro de un
 * contenedor con desplazamiento horizontal, que recortaría un panel absoluto
 * en las últimas filas.
 */
export function OrderNoteIndicator({ orderId, orderNumber, note, canEdit, onSaved }: {
  orderId: number
  orderNumber: string
  note: OrderNote | null | undefined
  canEdit: boolean
  onSaved: (note: OrderNote | null) => void
}) {
  const [hover, setHover] = useState(false)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const rootRef = useRef<HTMLSpanElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return undefined
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    // Fijo a la ventana: un desplazamiento lo vuelve a colocar junto a su
    // icono. Cerrarlo en cualquier desplazamiento lo cerraba al abrirlo, porque
    // pulsar el icono ya puede desplazar la tabla para mostrarlo. Sólo se
    // cierra si el icono sale de la pantalla.
    const onScroll = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false)
        return
      }
      measure()
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  if (!note && !canEdit) return null

  function measure() {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const left = Math.max(8, Math.min(rect.right - PANEL_WIDTH, window.innerWidth - PANEL_WIDTH - 8))
    const above = rect.bottom + PANEL_ROOM > window.innerHeight && rect.top > PANEL_ROOM
    setAnchor({ left, top: above ? rect.top - 6 : rect.bottom + 6, above })
  }

  function showPreview() {
    if (!note || open) return
    measure()
    setHover(true)
  }

  function openPanel() {
    measure()
    setDraft(note?.texto ?? '')
    setError('')
    setHover(false)
    setOpen(true)
  }

  async function save() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const response = await updateOrderNote(orderId, draft)
      onSaved(response.data)
      setOpen(false)
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'No se pudo guardar la nota.')
    } finally {
      setSaving(false)
    }
  }

  const label = note ? `Nota de la OT ${orderNumber}` : `Agregar nota a la OT ${orderNumber}`
  const panelStyle: CSSProperties | undefined = anchor
    ? { top: anchor.top, left: anchor.left, transform: anchor.above ? 'translateY(-100%)' : undefined }
    : undefined

  return (
    <span
      ref={rootRef}
      className={`order-note ${note ? 'has-note' : 'is-empty'}`}
      onMouseEnter={showPreview}
      onMouseLeave={() => setHover(false)}
    >
      <button
        ref={triggerRef}
        type="button"
        className="order-note__trigger"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? setOpen(false) : openPanel())}
        onFocus={showPreview}
        onBlur={() => setHover(false)}
      >
        <Icon name="message" />
      </button>

      {note && hover && !open && (
        <span className="order-note__panel is-preview" role="tooltip" style={panelStyle}>
          <strong>Nota de OT</strong>
          <span className="order-note__text">{note.texto}</span>
          <NoteAuthor note={note} />
        </span>
      )}

      {open && (
        <div className="order-note__panel" id={panelId} role="dialog" aria-label={label} style={panelStyle}>
          <strong>Nota de OT</strong>
          {canEdit ? (
            <form onSubmit={(event) => { event.preventDefault(); void save() }}>
              <label className="order-note__label" htmlFor={`${panelId}-texto`}>Mensaje general OT</label>
              <textarea
                id={`${panelId}-texto`}
                rows={3}
                maxLength={MAX_NOTE}
                value={draft}
                autoFocus
                placeholder={'Por ejemplo: esperando perfiles de 3", se continúa con soportes.'}
                onChange={(event) => setDraft(event.target.value)}
              />
              <span className="order-note__meta">{draft.trim().length}/{MAX_NOTE} · Déjala vacía para quitarla.</span>
              {note && <NoteAuthor note={note} />}
              {error && <p className="order-note__error" role="alert">{error}</p>}
              <div className="order-note__actions">
                <button type="button" className="button button--secondary" disabled={saving} onClick={() => setOpen(false)}>Cancelar</button>
                <button type="submit" className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
              </div>
            </form>
          ) : note ? (
            <>
              <span className="order-note__text">{note.texto}</span>
              <NoteAuthor note={note} />
            </>
          ) : null}
        </div>
      )}
    </span>
  )
}
