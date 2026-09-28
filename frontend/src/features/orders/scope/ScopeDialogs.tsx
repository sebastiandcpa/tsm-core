import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { ApiClientError } from '../../../shared/api/client'
import { Modal } from '../../../shared/ui/Modal'
import {
  assignStructureSite,
  clarifyScope,
  createSite,
  createStructures,
  prepareScope,
  previewStructures,
  retireScope,
  retireStructure,
  searchSites,
  updateStructure,
} from './api'
import type {
  OrderScope,
  ScopeGranularity,
  ScopeItem,
  ScopeSite,
  ScopeStructure,
  ScopeSubOt,
  StructurePreview,
  StructureSeries,
} from './types'

const quantityFormatter = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 })

export function formatQuantity(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : quantityFormatter.format(value)
}

export function siteLabel(site: ScopeSite) {
  const context = [site.codigo, site.cliente].filter(Boolean).join(' · ')
  return context ? `${site.nombre} (${context})` : site.nombre
}

function errorText(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback
}

interface DialogFrameProps {
  title: string
  busy: boolean
  error: string
  submitLabel: string
  submitDisabled?: boolean
  onClose: () => void
  onSubmit: () => void
  returnFocus?: HTMLElement | null
  children: ReactNode
  footerExtra?: ReactNode
}

/** Encabezado, cuerpo y pie comunes: el aspecto de los demás diálogos. */
function DialogFrame({
  title, busy, error, submitLabel, submitDisabled, onClose, onSubmit, returnFocus, children, footerExtra,
}: DialogFrameProps) {
  const titleId = useId()
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!busy && !submitDisabled) onSubmit()
  }
  return <Modal onClose={onClose} busy={busy} labelledBy={titleId} returnFocus={returnFocus} dialogClassName="scope-dialog">
    <form onSubmit={submit}>
      <header className="workspace-modal__header"><h2 id={titleId}>{title}</h2></header>
      <div className="workspace-modal__body scope-dialog__body">
        {children}
        {error && <p className="settings-form-error" role="alert">{error}</p>}
      </div>
      <footer className="workspace-modal__footer">
        {footerExtra}
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="submit" className="button button--primary" disabled={busy || submitDisabled}>
          {busy ? 'Guardando…' : submitLabel}
        </button>
      </footer>
    </form>
  </Modal>
}

interface Common {
  orderId: number
  onClose: () => void
  onSaved: (scope: OrderScope, notice: string) => void
  /** Un conflicto de versión exige releer: lo que se veía ya no es lo vigente. */
  onConflict: () => void
  returnFocus?: HTMLElement | null
}

function useSubmit(onConflict: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(errorText(reason, fallback))
      if (reason instanceof ApiClientError && reason.code === 'VERSION_CONFLICT') onConflict()
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}

// --- Preparar fabricación -----------------------------------------------------

export function PrepareScopeDialog({ subOt, ...common }: Common & { subOt: ScopeSubOt | null }) {
  const [granularity, setGranularity] = useState<ScopeGranularity>('ESTRUCTURAS')
  const [unit, setUnit] = useState('ESTRUCTURA')
  const [description, setDescription] = useState('')
  const { busy, error, run } = useSubmit(common.onConflict)

  function changeGranularity(next: ScopeGranularity) {
    setGranularity(next)
    // La unidad propuesta sigue a la granularidad sólo si nadie la escribió.
    if (unit === 'ESTRUCTURA' || unit === 'UND') setUnit(next === 'ESTRUCTURAS' ? 'ESTRUCTURA' : 'UND')
  }

  const title = subOt ? `Preparar fabricación · Sub-OT ${subOt.numero || subOt.orden}` : 'Preparar alcance de la OT'
  return <DialogFrame
    title={title}
    busy={busy}
    error={error}
    submitLabel="Guardar borrador"
    submitDisabled={!unit.trim()}
    onClose={common.onClose}
    returnFocus={common.returnFocus}
    onSubmit={() => run(async () => {
      const scope = await prepareScope(common.orderId, {
        sub_ot_id: subOt?.id ?? null,
        granularidad: granularity,
        unidad: unit,
        descripcion: description || null,
      })
      common.onSaved(scope, 'Alcance preparado en borrador. Confirma la cantidad cuando esté aclarada.')
    }, 'No se pudo preparar el alcance.')}
  >
    {subOt && <p className="panel-note">
      El documento indica {subOt.cantidad ?? 'sin cantidad'}{subOt.cantidad !== null && ' (sin unidad declarada)'}
      {subOt.descripcion && <> · «{subOt.descripcion}»</>}. Preparar no confirma ninguna cantidad.
    </p>}
    <fieldset className="scope-dialog__choice">
      <legend>¿Cómo se identifica lo que se fabrica?</legend>
      <label><input type="radio" name="granularity" checked={granularity === 'ESTRUCTURAS'} onChange={() => changeGranularity('ESTRUCTURAS')} /> Estructuras identificables <small>Cada torre, poste o plataforma con su código (T01, T02…).</small></label>
      <label><input type="radio" name="granularity" checked={granularity === 'CANTIDAD'} onChange={() => changeGranularity('CANTIDAD')} /> Por cantidades <small>Piezas o suministros que no se siguen por estructura.</small></label>
    </fieldset>
    <div className="field"><label htmlFor="scope-unit">Unidad</label><input id="scope-unit" type="text" required maxLength={20} value={unit} onChange={(event) => setUnit(event.target.value.toUpperCase())} /><p className="field__hint">TORRE, POSTE, UND, KG… La cantidad confirmada siempre lleva unidad.</p></div>
    <div className="field"><div className="field__label"><label htmlFor="scope-description">Descripción operativa</label><span className="field__optional">Opcional</span></div><input id="scope-description" type="text" maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} /></div>
  </DialogFrame>
}

// --- Aclarar o confirmar ---------------------------------------------------------

export function ClarifyScopeDialog({ item, confirm, ...common }: Common & { item: ScopeItem; confirm: boolean }) {
  const [quantity, setQuantity] = useState(item.cantidad_confirmada !== null ? String(item.cantidad_confirmada) : '')
  const [unit, setUnit] = useState(item.unidad)
  const [reason, setReason] = useState('')
  const [reference, setReference] = useState('')
  const { busy, error, run } = useSubmit(common.onConflict)
  const documentQuantity = item.documental?.cantidad
  const source = item.sub_ot ? `La Sub-OT ${item.sub_ot.numero || ''}` : 'El documento de origen'

  const incomplete = !reason.trim() || (confirm && (!quantity.trim() || !reference.trim() || !unit.trim()))
  return <DialogFrame
    title={confirm ? 'Confirmar alcance operativo' : 'Registrar aclaración'}
    busy={busy}
    error={error}
    submitLabel={confirm ? 'Confirmar alcance' : 'Registrar aclaración'}
    submitDisabled={incomplete}
    onClose={common.onClose}
    returnFocus={common.returnFocus}
    onSubmit={() => run(async () => {
      const scope = await clarifyScope(common.orderId, item.id, {
        confirmar: confirm,
        motivo: reason,
        referencia: reference || null,
        ...(confirm ? {
          cantidad_confirmada: quantity,
          unidad: unit,
          expected_version: item.version,
        } : {}),
      })
      common.onSaved(scope, confirm ? 'Alcance confirmado. El valor del documento se conserva.' : 'Aclaración registrada.')
    }, 'No se pudo registrar la aclaración.')}
  >
    <p className="panel-note">
      {documentQuantity !== null && documentQuantity !== undefined
        ? <>{source} indica <strong>{documentQuantity}</strong> (sin unidad declarada){item.documental?.texto && <> · «{item.documental.texto}»</>}. Ese valor no se modifica.</>
        : <>{source} no declara cantidad para este alcance.</>}
    </p>
    {confirm && <div className="scope-dialog__row">
      <div className="field"><label htmlFor="clarify-quantity">Cantidad confirmada</label><input id="clarify-quantity" type="number" min="0" step={item.granularidad === 'ESTRUCTURAS' ? 1 : 'any'} required value={quantity} onChange={(event) => setQuantity(event.target.value)} /></div>
      <div className="field"><label htmlFor="clarify-unit">Unidad</label><input id="clarify-unit" type="text" required maxLength={20} value={unit} onChange={(event) => setUnit(event.target.value.toUpperCase())} /></div>
    </div>}
    <div className="field"><label htmlFor="clarify-reason">Motivo</label><textarea id="clarify-reason" rows={3} required maxLength={2000} value={reason} placeholder={confirm ? 'Por ejemplo: el 40 de la tabla corresponde a 20 torres × 2 tratamientos.' : 'Qué se consultó o qué falta aclarar.'} onChange={(event) => setReason(event.target.value)} /></div>
    <div className="field">
      <div className="field__label"><label htmlFor="clarify-reference">Referencia que lo respalda</label>{!confirm && <span className="field__optional">Opcional</span>}</div>
      <input id="clarify-reference" type="text" required={confirm} maxLength={300} value={reference} placeholder="Correo, acta, O/C, llamada…" onChange={(event) => setReference(event.target.value)} />
    </div>
  </DialogFrame>
}

// --- Crear estructuras -----------------------------------------------------------

function seriesFrom(mode: 'series' | 'list', fields: { prefix: string; start: string; count: string; digits: string; list: string }): StructureSeries | null {
  if (mode === 'list') {
    const codigos = fields.list.split(/[\n,;]+/).map((code) => code.trim()).filter(Boolean)
    return codigos.length ? { codigos } : null
  }
  const start = Number(fields.start)
  const count = Number(fields.count)
  const digits = Number(fields.digits)
  if (!fields.prefix.trim() || !Number.isInteger(start) || !Number.isInteger(count) || count < 1 || !Number.isInteger(digits)) return null
  return { prefijo: fields.prefix, inicio: start, cantidad: count, digitos: digits }
}

export function CreateStructuresDialog({ item, ...common }: Common & { item: ScopeItem }) {
  const confirmed = item.estado === 'CONFIRMADO' ? item.cantidad_confirmada : null
  const remaining = confirmed !== null ? Math.max(confirmed - item.estructuras.activas, 0) : null
  const [mode, setMode] = useState<'series' | 'list'>('series')
  const [fields, setFields] = useState({
    prefix: 'T', start: String(item.estructuras.activas + item.estructuras.retiradas + 1),
    count: remaining !== null ? String(remaining || 1) : '1', digits: '2', list: '',
  })
  const [design, setDesign] = useState('')
  const [preview, setPreview] = useState<StructurePreview | null>(null)
  const [previewKey, setPreviewKey] = useState('')
  const { busy, error, setError, run } = useSubmit(common.onConflict)
  const series = seriesFrom(mode, fields)
  const key = JSON.stringify([series, design])

  async function loadPreview() {
    if (!series) return
    await run(async () => {
      const result = await previewStructures(common.orderId, item.id, { ...series, tipo_diseno: design || null })
      setPreview(result)
      setPreviewKey(key)
    }, 'No se pudo preparar la vista previa.')
  }

  function update(patch: Partial<typeof fields>) {
    setFields({ ...fields, ...patch })
    setPreview(null)
    setError('')
  }

  const ready = preview !== null && previewKey === key
  const shown = preview?.codigos ?? []
  return <DialogFrame
    title="Crear estructuras"
    busy={busy}
    error={error}
    submitLabel={ready ? `Crear ${preview.total} estructuras` : 'Revisar vista previa'}
    submitDisabled={!series}
    onClose={common.onClose}
    returnFocus={common.returnFocus}
    onSubmit={() => {
      if (!ready || !series) {
        void loadPreview()
        return
      }
      void run(async () => {
        const scope = await createStructures(common.orderId, item.id, { ...series, tipo_diseno: design || null })
        common.onSaved(scope, `${preview.total} estructuras creadas. El site queda pendiente hasta asignarlo.`)
      }, 'No se pudieron crear las estructuras.')
    }}
  >
    <p className="panel-note">
      {confirmed !== null
        ? <>Alcance confirmado: {formatQuantity(confirmed)} {item.unidad}. Ya hay {item.estructuras.activas} identificadas; se pueden crear {remaining}.</>
        : <>El alcance todavía es un borrador: las estructuras quedan previstas hasta confirmar la cantidad.</>}
    </p>
    <fieldset className="scope-dialog__choice scope-dialog__choice--inline">
      <legend>Códigos</legend>
      <label><input type="radio" name="structure-mode" checked={mode === 'series'} onChange={() => { setMode('series'); setPreview(null) }} /> Serie</label>
      <label><input type="radio" name="structure-mode" checked={mode === 'list'} onChange={() => { setMode('list'); setPreview(null) }} /> Lista de códigos</label>
    </fieldset>
    {mode === 'series' ? <div className="scope-dialog__row scope-dialog__row--four">
      <div className="field"><label htmlFor="structure-prefix">Prefijo</label><input id="structure-prefix" type="text" maxLength={30} value={fields.prefix} onChange={(event) => update({ prefix: event.target.value.toUpperCase() })} /></div>
      <div className="field"><label htmlFor="structure-start">Desde</label><input id="structure-start" type="number" min="0" value={fields.start} onChange={(event) => update({ start: event.target.value })} /></div>
      <div className="field"><label htmlFor="structure-count">Cantidad</label><input id="structure-count" type="number" min="1" max="500" value={fields.count} onChange={(event) => update({ count: event.target.value })} /></div>
      <div className="field"><label htmlFor="structure-digits">Dígitos</label><input id="structure-digits" type="number" min="1" max="6" value={fields.digits} onChange={(event) => update({ digits: event.target.value })} /></div>
    </div> : <div className="field">
      <label htmlFor="structure-list">Códigos</label>
      <textarea id="structure-list" rows={4} value={fields.list} placeholder={'T01\nT02\nP-03'} onChange={(event) => update({ list: event.target.value })} />
      <p className="field__hint">Uno por línea, o separados por comas.</p>
    </div>}
    <div className="field"><div className="field__label"><label htmlFor="structure-design">Tipo o diseño</label><span className="field__optional">Opcional</span></div><input id="structure-design" type="text" maxLength={120} value={design} placeholder="TAC 21 m" onChange={(event) => { setDesign(event.target.value); setPreview(null) }} /></div>
    {ready && <div className="scope-preview" aria-live="polite">
      <p><strong>{preview.total}</strong> estructuras: {shown.slice(0, 8).join(', ')}{shown.length > 8 && ` … ${shown[shown.length - 1]}`}</p>
      <p className="field__hint">Quedarán {preview.activas_despues} activas en este alcance{preview.cantidad_confirmada !== null && ` de ${preview.cantidad_confirmada} confirmadas`}.</p>
    </div>}
  </DialogFrame>
}

// --- Asignar site ---------------------------------------------------------------

export function AssignSiteDialog({ structures, orderClient, ...common }: Common & { structures: ScopeStructure[]; orderClient: string }) {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<ScopeSite[]>([])
  // Empieza buscando: sin esto, «Sin coincidencias» aparece antes de la primera consulta.
  const [searching, setSearching] = useState(true)
  const [choice, setChoice] = useState<ScopeSite | 'none' | null>(null)
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState({ nombre: '', codigo: '', cliente: orderClient, referencia: '' })
  const [allowHomonym, setAllowHomonym] = useState(false)
  const [homonym, setHomonym] = useState(false)
  const [reason, setReason] = useState('')
  const { busy, error, setError, run } = useSubmit(common.onConflict)
  const reassigning = structures.some((structure) => structure.site !== null)

  useEffect(() => {
    const controller = new AbortController()
    setSearching(true)
    const timer = window.setTimeout(() => {
      searchSites(search.trim(), controller.signal)
        .then(setResults)
        .catch(() => { /* la lista vacía ya dice que no hay coincidencias */ })
        .finally(() => { if (!controller.signal.aborted) setSearching(false) })
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [search])

  const codes = useMemo(() => structures.map((structure) => structure.codigo), [structures])
  // Igual que el servidor: sólo cambiar o quitar un destino ya asignado pide motivo.
  const needsReason = reassigning && structures.some((structure) => structure.site !== null && (
    creating || choice === 'none' || (choice !== null && structure.site.id !== choice.id)
  ))
  const canSubmit = creating ? draft.nombre.trim().length > 0 : choice !== null
  return <DialogFrame
    title={`Asignar site · ${structures.length} ${structures.length === 1 ? 'estructura' : 'estructuras'}`}
    busy={busy}
    error={error}
    submitLabel={creating ? 'Registrar y asignar' : choice === 'none' ? 'Dejar site pendiente' : 'Asignar site'}
    submitDisabled={!canSubmit || (needsReason && !reason.trim())}
    onClose={common.onClose}
    returnFocus={common.returnFocus}
    onSubmit={() => run(async () => {
      let siteId: number | null = choice === 'none' || choice === null ? null : choice.id
      if (creating) {
        try {
          const site = await createSite({
            nombre: draft.nombre,
            codigo: draft.codigo || null,
            cliente: draft.cliente || null,
            referencia: draft.referencia || null,
            permitir_homonimo: allowHomonym,
          })
          siteId = site.id
        } catch (reason) {
          if (reason instanceof ApiClientError && reason.code === 'SITE_HOMONYM') {
            setHomonym(true)
            setSearch(draft.nombre)
          }
          throw reason
        }
      }
      const scope = await assignStructureSite(common.orderId, {
        site_id: siteId,
        motivo: reason || null,
        estructuras: structures.map((structure) => ({ id: structure.id, version: structure.version })),
      })
      common.onSaved(scope, siteId === null ? 'Site marcado como pendiente.' : 'Site asignado. El destino anterior queda en el historial.')
    }, 'No se pudo asignar el site.')}
  >
    <p className="panel-note">Estructuras: {codes.slice(0, 10).join(', ')}{codes.length > 10 && ` y ${codes.length - 10} más`}. Cambiar el site no duplica ni mueve su producción.</p>
    {!creating ? <>
      <div className="field"><label htmlFor="site-search">Buscar site registrado</label><input id="site-search" type="search" value={search} placeholder="Nombre, código o cliente" onChange={(event) => setSearch(event.target.value)} /></div>
      <ul className="scope-site-list" aria-label="Sites registrados" aria-busy={searching}>
        <li><label><input type="radio" name="site-choice" checked={choice === 'none'} onChange={() => setChoice('none')} /> Site pendiente <small>Sin destino confirmado todavía.</small></label></li>
        {results.map((site) => <li key={site.id}><label>
          <input type="radio" name="site-choice" checked={choice !== null && choice !== 'none' && choice.id === site.id} onChange={() => setChoice(site)} />
          {siteLabel(site)}{site.referencia && <small>{site.referencia}</small>}
        </label></li>)}
        {!searching && results.length === 0 && <li className="scope-site-list__empty">Sin coincidencias.</li>}
      </ul>
      <button type="button" className="button button--secondary button--compact" onClick={() => { setCreating(true); setDraft({ ...draft, nombre: search.trim() }); setError('') }}>Registrar site nuevo</button>
    </> : <>
      <div className="scope-dialog__row">
        <div className="field"><label htmlFor="site-name">Nombre</label><input id="site-name" type="text" required maxLength={150} value={draft.nombre} onChange={(event) => { setDraft({ ...draft, nombre: event.target.value }); setHomonym(false); setAllowHomonym(false) }} /></div>
        <div className="field"><div className="field__label"><label htmlFor="site-code">Código del cliente</label><span className="field__optional">Opcional</span></div><input id="site-code" type="text" maxLength={60} value={draft.codigo} onChange={(event) => setDraft({ ...draft, codigo: event.target.value })} /></div>
      </div>
      <div className="scope-dialog__row">
        <div className="field"><label htmlFor="site-client">Cliente</label><input id="site-client" type="text" maxLength={100} value={draft.cliente} onChange={(event) => setDraft({ ...draft, cliente: event.target.value })} /></div>
        <div className="field"><div className="field__label"><label htmlFor="site-reference">Ubicación</label><span className="field__optional">Opcional</span></div><input id="site-reference" type="text" maxLength={300} value={draft.referencia} placeholder="Región, dirección o coordenadas" onChange={(event) => setDraft({ ...draft, referencia: event.target.value })} /></div>
      </div>
      {homonym && <label className="scope-dialog__check"><input type="checkbox" checked={allowHomonym} onChange={(event) => setAllowHomonym(event.target.checked)} /> Es otra ubicación con el mismo nombre</label>}
      <button type="button" className="button button--secondary button--compact" onClick={() => { setCreating(false); setHomonym(false); setError('') }}>Elegir un site registrado</button>
    </>}
    {needsReason && <div className="field"><label htmlFor="site-reason">Motivo del cambio de destino</label><textarea id="site-reason" rows={2} required maxLength={2000} value={reason} placeholder="Por ejemplo: reasignación del cliente, correo del 26/09." onChange={(event) => setReason(event.target.value)} /></div>}
  </DialogFrame>
}

// --- Editar y retirar ------------------------------------------------------------

export function EditStructureDialog({ structure, ...common }: Common & { structure: ScopeStructure }) {
  const [code, setCode] = useState(structure.codigo)
  const [clientCode, setClientCode] = useState(structure.codigo_cliente || '')
  const [design, setDesign] = useState(structure.tipo_diseno || '')
  const { busy, error, run } = useSubmit(common.onConflict)
  return <DialogFrame
    title={`Editar estructura ${structure.codigo}`}
    busy={busy}
    error={error}
    submitLabel="Guardar"
    submitDisabled={!code.trim()}
    onClose={common.onClose}
    returnFocus={common.returnFocus}
    onSubmit={() => run(async () => {
      const scope = await updateStructure(common.orderId, structure.id, {
        expected_version: structure.version,
        codigo: code,
        codigo_cliente: clientCode || null,
        tipo_diseno: design || null,
      })
      common.onSaved(scope, 'Estructura actualizada. Su identidad y su historial no cambian.')
    }, 'No se pudo guardar la estructura.')}
  >
    <div className="field"><label htmlFor="structure-code">Código interno</label><input id="structure-code" type="text" required maxLength={40} value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} /></div>
    <div className="field"><div className="field__label"><label htmlFor="structure-client-code">Código del cliente</label><span className="field__optional">Opcional</span></div><input id="structure-client-code" type="text" maxLength={80} value={clientCode} onChange={(event) => setClientCode(event.target.value)} /></div>
    <div className="field"><div className="field__label"><label htmlFor="structure-type">Tipo o diseño</label><span className="field__optional">Opcional</span></div><input id="structure-type" type="text" maxLength={120} value={design} onChange={(event) => setDesign(event.target.value)} /></div>
  </DialogFrame>
}

export function RetireDialog({ target, ...common }: Common & (
  { target: { kind: 'structure'; structure: ScopeStructure } | { kind: 'scope'; item: ScopeItem } }
)) {
  const [reason, setReason] = useState('')
  const { busy, error, run } = useSubmit(common.onConflict)
  const isStructure = target.kind === 'structure'
  return <DialogFrame
    title={isStructure ? `Retirar estructura ${target.structure.codigo}` : 'Retirar alcance'}
    busy={busy}
    error={error}
    submitLabel="Retirar"
    submitDisabled={!reason.trim()}
    onClose={common.onClose}
    returnFocus={common.returnFocus}
    onSubmit={() => run(async () => {
      const scope = target.kind === 'structure'
        ? await retireStructure(common.orderId, target.structure.id, { expected_version: target.structure.version, motivo: reason })
        : await retireScope(common.orderId, target.item.id, { expected_version: target.item.version, motivo: reason })
      common.onSaved(scope, isStructure ? 'Estructura retirada. Su código queda reservado.' : 'Alcance retirado. Su historia se conserva.')
    }, 'No se pudo retirar.')}
  >
    <p className="panel-note">
      {isStructure
        ? 'La estructura no se borra: conserva su historial y su código no se vuelve a usar en esta OT.'
        : 'El alcance no se borra: conserva sus aclaraciones. Sólo se puede retirar sin estructuras activas.'}
    </p>
    <div className="field"><label htmlFor="retire-reason">Motivo</label><textarea id="retire-reason" rows={3} required maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
  </DialogFrame>
}
