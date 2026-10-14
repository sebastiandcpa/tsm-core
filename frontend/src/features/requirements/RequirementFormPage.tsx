import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { FieldError, FormErrorSummary, nativeFieldIssues, useFormValidation } from '../../shared/ui/FormValidation'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorNotice, LoadingState } from '../../shared/ui/PageState'
import { useSession } from '../../shared/session'
import {
  createRequirement,
  getRequirement,
  resolveReference,
  updateRequirement,
} from './api'
import { RequirementItemsEditor, emptyRow } from './components/RequirementItemsEditor'
import { TYPE_LABELS } from './types'
import type {
  RequirementDraft,
  RequirementReference,
  RequirementType,
} from './types'
import './requirements.css'
import { useUnsavedChanges } from '../../shared/ui/useUnsavedChanges'

interface RequirementFormPageProps {
  mode: 'create' | 'edit'
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function emptyDraft(solicitanteNombre = ''): RequirementDraft {
  return {
    numero: '',
    fecha: today(),
    tipo: 'COMPRA',
    solicitante_nombre: solicitanteNombre,
    ot: '',
    observaciones: '',
    detalles: [emptyRow()],
  }
}

type ReferenceState =
  | { status: 'empty' }
  | { status: 'checking' }
  | { status: 'resolved'; reference: RequirementReference }
  | { status: 'unknown'; message: string }

function referenceLabel(reference: RequirementReference): string {
  if (reference.tipo === 'OT') {
    return reference.detalle
      ? `OT ${reference.codigo} · ${reference.detalle}`
      : `OT ${reference.codigo}`
  }
  return reference.detalle
    ? `Centro de costo · ${reference.detalle}`
    : `Centro de costo ${reference.codigo}`
}

export function RequirementFormPage({ mode }: RequirementFormPageProps) {
  const { requirementId } = useParams()
  const navigate = useNavigate()
  const user = useSession()
  const fieldId = useId()
  const validation = useFormValidation()
  const itemPrefix = `${fieldId}-items`

  const [draft, setDraft] = useState<RequirementDraft>(() => emptyDraft(user?.display_name ?? ''))
  const [savedDraft, setSavedDraft] = useState(draft)
  const [loading, setLoading] = useState(mode === 'edit')
  const [saving, setSaving] = useState(false)
  const [reference, setReference] = useState<ReferenceState>({ status: 'empty' })
  const [error, setError] = useState<Error | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [version, setVersion] = useState<string | null>(null)
  const { allowNavigation, navigationPrompt } = useUnsavedChanges(!loading && JSON.stringify(draft) !== JSON.stringify(savedDraft), { busy: saving })

  useEffect(() => {
    if (mode !== 'edit' || !requirementId) return
    const controller = new AbortController()
    setLoading(true)
    getRequirement(Number(requirementId), controller.signal)
      .then(({ data }) => {
        setVersion(data.version)
        const loadedDraft: RequirementDraft = {
          numero: data.numero,
          fecha: data.fecha ?? today(),
          tipo: data.tipo,
          solicitante_nombre: data.solicitante_nombre ?? user?.display_name ?? '',
          ot: data.referencia_codigo ?? '',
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
        }
        setDraft(loadedDraft)
        setSavedDraft(loadedDraft)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo cargar el requerimiento.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [mode, requirementId])


  useEffect(() => {
    const codigo = draft.ot.trim()
    if (!codigo) {
      setReference({ status: 'empty' })
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setReference({ status: 'checking' })
      resolveReference(codigo, controller.signal)
        .then(({ data }) => {
          setReference(data
            ? { status: 'resolved', reference: data }
            : { status: 'empty' })
        })
        .catch((reason: unknown) => {
          if (reason instanceof DOMException && reason.name === 'AbortError') return
          setReference({
            status: 'unknown',
            message: reason instanceof ApiClientError
              ? reason.message
              : 'No se pudo verificar el código.',
          })
        })
    }, 350)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [draft.ot])

  const isPurchase = draft.tipo === 'COMPRA'

  const filledRows = useMemo(
    () => draft.detalles.filter((row) => row.nombre.trim() || row.descripcion.trim()
      || row.cantidad.trim() || row.unidad.trim()),
    [draft.detalles],
  )

  function validate(form: HTMLFormElement): boolean {
    setFormError(null)
    const issues = nativeFieldIssues(form)
    if (!draft.numero.trim()) {
      issues.push({ fieldId: `${fieldId}-numero`, message: 'El número del requerimiento es obligatorio.' })
    }
    if (!draft.fecha) {
      issues.push({ fieldId: `${fieldId}-fecha`, message: 'La fecha es obligatoria.' })
    }
    draft.detalles.forEach((row, index) => {
      const usada = row.nombre.trim() || row.descripcion.trim()
        || row.cantidad.trim() || row.unidad.trim()
      if (!usada) return
      if (!row.nombre.trim()) issues.push({ fieldId: `${itemPrefix}-nombre-${index}`, message: `Escribe el ${isPurchase ? 'producto' : 'servicio'} de la fila ${index + 1}.` })
      if (isPurchase) {
        const cantidad = Number(row.cantidad.replace(',', '.'))
        if (!row.cantidad.trim() || !Number.isFinite(cantidad) || cantidad <= 0) {
          issues.push({ fieldId: `${itemPrefix}-cant-${index}`, message: `La cantidad de la fila ${index + 1} debe ser un número mayor que cero.`, inlineMessage: 'Usa un número mayor que cero.' })
        }
      }
    })
    if (filledRows.length === 0) {
      issues.push({ fieldId: `${itemPrefix}-nombre-0`, message: `Agrega al menos un ${isPurchase ? 'producto' : 'servicio'}.` })
    }
    if (reference.status === 'unknown') {
      issues.push({ fieldId: `${fieldId}-ot`, message: reference.message })
    }
    if (issues.length) { validation.show(issues); return false }
    validation.reset()
    return true
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (!validate(event.currentTarget as HTMLFormElement)) return
    setSaving(true)
    setFormError(null)
    try {
      const { data } = mode === 'edit' && requirementId
        ? await updateRequirement(Number(requirementId), draft, version)
        : await createRequirement(draft)
      allowNavigation()
      navigate(`/requirements/${data.id}`, { replace: true })
    } catch (reason) {
      setFormError(reason instanceof ApiClientError
        ? reason.message
        : 'No se pudo guardar el requerimiento.')
      setSaving(false)
    }
  }

  if (loading) return <LoadingState label="Cargando requerimiento" />
  if (error) return <ApiErrorNotice error={error} />

  return (
    <div className="page requirement-form-page">
      {navigationPrompt}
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

      <form className="page-stack" onSubmit={handleSubmit} noValidate onChangeCapture={(event) => validation.clear((event.target as HTMLElement).id)}>
        <FormErrorSummary issues={validation.issues} />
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
                    onChange={() => { validation.clearPrefix(itemPrefix); setDraft((current) => ({ ...current, tipo })) }}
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
                {...validation.fieldProps(`${fieldId}-numero`, `${fieldId}-numero-hint`)}
                onChange={(event) => setDraft((c) => ({ ...c, numero: event.target.value }))}
              />
              <FieldError id={`${fieldId}-numero`} message={validation.errors[`${fieldId}-numero`]} />
              <small id={`${fieldId}-numero-hint`} className="field-hint">
                No puede repetirse.
              </small>
            </div>

            <div className="field">
              <label htmlFor={`${fieldId}-fecha`}>Fecha</label>
              <input
                id={`${fieldId}-fecha`}
                {...validation.fieldProps(`${fieldId}-fecha`)}
                type="date"
                value={draft.fecha}
                required
                disabled={saving}
                onChange={(event) => setDraft((c) => ({ ...c, fecha: event.target.value }))}
              />
              <FieldError id={`${fieldId}-fecha`} message={validation.errors[`${fieldId}-fecha`]} />
            </div>

            <div className="field requirement-reference">
              <label htmlFor={`${fieldId}-ot`}>OT / Centro de costo</label>
              <input
                id={`${fieldId}-ot`}
                type="text"
                value={draft.ot}
                disabled={saving}
                placeholder="Ej. 2026-0098 o CCO-002"
                autoComplete="off"
                {...validation.fieldProps(`${fieldId}-ot`, `${fieldId}-ot-hint`)}
                aria-invalid={Boolean(validation.errors[`${fieldId}-ot`]) || reference.status === 'unknown' || undefined}
                onChange={(event) => setDraft((c) => ({ ...c, ot: event.target.value }))}
              />
              <FieldError id={`${fieldId}-ot`} message={validation.errors[`${fieldId}-ot`]} />
              <small
                id={`${fieldId}-ot-hint`}
                className={`field-hint requirement-reference__hint is-${reference.status}`}
                role={reference.status === 'unknown' ? 'alert' : 'status'}
              >
                {reference.status === 'empty' && 'Número de OT o código de centro de costo. Opcional.'}
                {reference.status === 'checking' && 'Verificando…'}
                {reference.status === 'resolved' && referenceLabel(reference.reference)}
                {reference.status === 'unknown' && reference.message}
              </small>
            </div>

            <div className="field">
              <label htmlFor={`${fieldId}-solicitante`}>Solicitante</label>
              <input
                id={`${fieldId}-solicitante`}
                type="text"
                value={draft.solicitante_nombre}
                maxLength={160}
                disabled={saving}
                aria-describedby={`${fieldId}-solicitante-hint`}
                onChange={(event) => setDraft((current) => ({
                  ...current, solicitante_nombre: event.target.value,
                }))}
              />
              <small id={`${fieldId}-solicitante-hint`} className="field-hint">
                Puedes indicar el nombre de quien solicita el requerimiento.
              </small>
            </div>

            <div className="field requirement-observations">
              <label htmlFor={`${fieldId}-observaciones`}>Nota</label>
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
          idPrefix={itemPrefix}
          errors={validation.errors}
          onStructureChange={() => validation.clearPrefix(itemPrefix)}
          tipo={draft.tipo}
          rows={draft.detalles}
          disabled={saving}
          onChange={(detalles) => setDraft((current) => ({ ...current, detalles }))}
        />

        <div className="requirement-form-actions">
          <span className="sr-only" role="status">{saving ? 'Guardando requerimiento…' : ''}</span>
          <Link className="button button--secondary" to="/requirements">Cancelar</Link>
          <button
            type="submit"
            className={`button button--primary requirement-save ${saving ? 'is-saving' : ''}`}
            disabled={saving}
            aria-busy={saving || undefined}
          >
            <span className="requirement-save__label">
              {saving && <span className="requirement-save__spinner" aria-hidden="true" />}
              {saving ? 'Guardando…' : 'Guardar requerimiento'}
            </span>
          </button>
        </div>
      </form>
    </div>
  )
}
