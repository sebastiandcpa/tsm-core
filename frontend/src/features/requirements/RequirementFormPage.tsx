import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorNotice, LoadingState } from '../../shared/ui/PageState'
import { useSession } from '../../shared/session'
import { createRequirement, getRequirement, updateRequirement } from './api'
import { RequirementItemsEditor, emptyRow } from './components/RequirementItemsEditor'
import { TYPE_LABELS } from './types'
import type { RequirementDraft, RequirementType } from './types'
import './requirements.css'

interface RequirementFormPageProps {
  mode: 'create' | 'edit'
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

// El solicitante no forma parte del borrador: lo asigna el backend con el
// usuario autenticado. El formulario sólo lo muestra.
function emptyDraft(): RequirementDraft {
  return {
    numero: '',
    fecha: today(),
    tipo: 'COMPRA',
    ot: '',
    observaciones: '',
    detalles: [emptyRow()],
  }
}

/**
 * Una sola experiencia de creación y edición para los dos tipos.
 *
 * El tipo se elige primero porque determina qué columnas pide el detalle, pero
 * la cabecera, las validaciones y el guardado son comunes.
 */
export function RequirementFormPage({ mode }: RequirementFormPageProps) {
  const { requirementId } = useParams()
  const navigate = useNavigate()
  const user = useSession()
  const fieldId = useId()

  const [draft, setDraft] = useState<RequirementDraft>(emptyDraft)
  const [loading, setLoading] = useState(mode === 'edit')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [invalidRows, setInvalidRows] = useState<Set<number>>(new Set())

  useEffect(() => {
    if (mode !== 'edit' || !requirementId) return
    const controller = new AbortController()
    setLoading(true)
    getRequirement(Number(requirementId), controller.signal)
      .then(({ data }) => {
        setDraft({
          numero: data.numero,
          fecha: data.fecha ?? today(),
          tipo: data.tipo,
          ot: data.ot_numero ?? '',
          observaciones: data.observaciones ?? '',
          detalles: data.detalles.length > 0
            ? data.detalles.map((detalle) => ({
              id: detalle.id,
              nombre: detalle.nombre,
              descripcion: detalle.descripcion ?? '',
              cantidad: detalle.cantidad !== null ? String(detalle.cantidad) : '',
              unidad: detalle.unidad ?? '',
              estatus: detalle.estatus,
            }))
            : [emptyRow()],
        })
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo cargar el requerimiento.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [mode, requirementId])

  const isPurchase = draft.tipo === 'COMPRA'

  const filledRows = useMemo(
    () => draft.detalles.filter((row) => row.nombre.trim() || row.descripcion.trim()
      || row.cantidad.trim() || row.unidad.trim()),
    [draft.detalles],
  )

  function validate(): boolean {
    setFormError(null)
    const invalid = new Set<number>()
    if (!draft.numero.trim()) {
      setFormError('El número del requerimiento es obligatorio.')
      return false
    }
    if (!draft.fecha) {
      setFormError('La fecha es obligatoria.')
      return false
    }
    draft.detalles.forEach((row, index) => {
      const usada = row.nombre.trim() || row.descripcion.trim()
        || row.cantidad.trim() || row.unidad.trim()
      if (!usada) return
      if (!row.nombre.trim()) invalid.add(index)
      if (isPurchase) {
        const cantidad = Number(row.cantidad.replace(',', '.'))
        if (!row.cantidad.trim() || Number.isNaN(cantidad) || cantidad <= 0) invalid.add(index)
      }
    })
    setInvalidRows(invalid)
    if (invalid.size > 0) {
      setFormError(isPurchase
        ? 'Revisa las filas marcadas: el producto y una cantidad mayor que cero son obligatorios.'
        : 'Revisa las filas marcadas: el servicio es obligatorio.')
      return false
    }
    if (filledRows.length === 0) {
      setFormError(`Agrega al menos un ${isPurchase ? 'producto' : 'servicio'}.`)
      return false
    }
    return true
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return // evita el doble envío
    if (!validate()) return
    setSaving(true)
    setFormError(null)
    try {
      const { data } = mode === 'edit' && requirementId
        ? await updateRequirement(Number(requirementId), draft)
        : await createRequirement(draft)
      navigate(`/requirements/${data.id}`, { replace: true })
    } catch (reason) {
      setFormError(reason instanceof ApiClientError
        ? reason.message
        : 'No se pudo guardar el requerimiento.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingState label="Cargando requerimiento" />
  if (error) return <ApiErrorNotice error={error} />

  return (
    <div className="page requirement-form-page">
      <header className="page-header">
        <div>
          <p className="page-eyebrow">Requerimientos</p>
          <h1 className="page-title">
            {mode === 'edit' ? `Editar ${draft.numero}` : 'Nuevo requerimiento'}
          </h1>
          <p className="page-subtitle">
            {isPurchase
              ? 'Materiales y productos solicitados para la OT'
              : 'Servicios solicitados para la OT'}
          </p>
        </div>
        <div className="page-header__actions">
          <Link className="button button--secondary" to="/requirements">
            <Icon name="back" /> Volver
          </Link>
        </div>
      </header>

      <form className="page-stack" onSubmit={handleSubmit} noValidate>
        {formError && (
          <p className="settings-form-error" role="alert">{formError}</p>
        )}

        <section className="surface requirement-header-card" aria-label="Datos del requerimiento">
          <div className="panel-body requirement-header-grid">
            <fieldset className="requirement-type">
              <legend>Tipo de requerimiento</legend>
              {(['COMPRA', 'SERVICIO'] as RequirementType[]).map((tipo) => (
                <label key={tipo} className={`requirement-type__option ${draft.tipo === tipo ? 'is-active' : ''}`}>
                  <input
                    type="radio"
                    name="requirement-tipo"
                    value={tipo}
                    checked={draft.tipo === tipo}
                    disabled={saving}
                    onChange={() => setDraft((current) => ({ ...current, tipo }))}
                  />
                  <span>{TYPE_LABELS[tipo]}</span>
                </label>
              ))}
            </fieldset>

            <div className="field">
              <label htmlFor={`${fieldId}-numero`}>Número</label>
              <input
                id={`${fieldId}-numero`}
                type="text"
                value={draft.numero}
                maxLength={50}
                required
                disabled={saving}
                aria-describedby={`${fieldId}-numero-hint`}
                onChange={(event) => setDraft((c) => ({ ...c, numero: event.target.value }))}
              />
              <small id={`${fieldId}-numero-hint`} className="field-hint">
                No puede repetirse.
              </small>
            </div>

            <div className="field">
              <label htmlFor={`${fieldId}-fecha`}>Fecha</label>
              <input
                id={`${fieldId}-fecha`}
                type="date"
                value={draft.fecha}
                required
                disabled={saving}
                onChange={(event) => setDraft((c) => ({ ...c, fecha: event.target.value }))}
              />
            </div>

            <div className="field">
              <label htmlFor={`${fieldId}-ot`}>OT</label>
              <input
                id={`${fieldId}-ot`}
                type="text"
                value={draft.ot}
                disabled={saving}
                placeholder="2026-0033"
                aria-describedby={`${fieldId}-ot-hint`}
                onChange={(event) => setDraft((c) => ({ ...c, ot: event.target.value }))}
              />
              <small id={`${fieldId}-ot-hint`} className="field-hint">
                Número de la OT asociada. Opcional.
              </small>
            </div>

            <div className="field">
              <label htmlFor={`${fieldId}-solicitante`}>Solicitante</label>
              <input
                id={`${fieldId}-solicitante`}
                type="text"
                value={user?.display_name ?? ''}
                readOnly
                disabled
                aria-describedby={`${fieldId}-solicitante-hint`}
              />
              <small id={`${fieldId}-solicitante-hint`} className="field-hint">
                Se registra con tu usuario.
              </small>
            </div>

            <div className="field requirement-observations">
              <label htmlFor={`${fieldId}-observaciones`}>Observaciones</label>
              <textarea
                id={`${fieldId}-observaciones`}
                value={draft.observaciones}
                disabled={saving}
                rows={2}
                onChange={(event) => setDraft((c) => ({ ...c, observaciones: event.target.value }))}
              />
            </div>
          </div>
        </section>

        <RequirementItemsEditor
          tipo={draft.tipo}
          rows={draft.detalles}
          disabled={saving}
          invalidRows={invalidRows}
          onChange={(detalles) => setDraft((current) => ({ ...current, detalles }))}
        />

        <div className="requirement-form-actions">
          <Link className="button button--secondary" to="/requirements">Cancelar</Link>
          <button type="submit" className="button button--primary" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar requerimiento'}
          </button>
        </div>
      </form>
    </div>
  )
}
