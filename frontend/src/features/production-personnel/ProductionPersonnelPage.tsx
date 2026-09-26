import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { moduleDescription } from '../../app/layouts/AppSidebar'
import { createPortal } from 'react-dom'
import { Icon } from '../../shared/ui/Icon'
import { FilterMenu, type FilterMenuOption } from '../../shared/ui/FilterMenu'
import { ContextFilterPanel } from '../../shared/ui/ContextFilterPanel'
import { ApiErrorNotice, ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { Modal } from '../../shared/ui/Modal'
import { useCan } from '../../shared/session'
import {
  createProductionPerson, createProductionPosition, deleteProductionPerson,
  deleteProductionPosition, getProductionPersonnel, getProductionPositions,
  setProductionPersonActive, updateProductionPerson, updateProductionPosition,
  type PersonnelPayload, type ProductionPerson, type ProductionPosition,
} from './api'
import {
  buildPersonnelPayload, emptyPersonnelForm, personnelFormFrom,
  selectPrincipal, selectSecondary, type PersonnelFormValue,
} from './personnelForm'
import './production-personnel.css'

type StatusFilter = 'active' | 'inactive' | 'all'
type LineFilter = 'produccion' | 'grating' | 'all'

function initials(name: string) {
  return name
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase('es'))
    .join('')
}

function lineLabel(line?: string | null) {
  if (line === 'GRATING') return 'Grating'
  if (!line) return 'Producción · línea pendiente'
  if (line.toLocaleUpperCase('es') === 'PRODUCCION') return 'Producción'
  const detail = line.toLocaleLowerCase('es')
  return `Producción · ${detail.charAt(0).toLocaleUpperCase('es')}${detail.slice(1)}`
}

function PersonnelActionMenu({
  person,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  person: ProductionPerson
  onEdit: () => void
  onToggleActive: () => void
  onDelete: () => void
}) {
  const [open, setOpen] = useState(false)
  const [placement, setPlacement] = useState({ top: 0, left: 0 })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false)
    }
    const closeOnViewportChange = () => setOpen(false)
    document.addEventListener('pointerdown', closeOutside)
    window.addEventListener('resize', closeOnViewportChange)
    window.addEventListener('scroll', closeOnViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('resize', closeOnViewportChange)
      window.removeEventListener('scroll', closeOnViewportChange, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true })
  }, [open])

  function openMenu() {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      const width = 182
      const estimatedHeight = person.can_delete ? 112 : 132
      const below = window.innerHeight - rect.bottom
      setPlacement({
        top: below >= estimatedHeight + 8 ? rect.bottom + 4 : Math.max(8, rect.top - estimatedHeight - 4),
        left: Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width)),
      })
    }
    setOpen(true)
  }

  function run(action: () => void) {
    setOpen(false)
    action()
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus({ preventScroll: true })
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const delta = event.key === 'ArrowDown' ? 1 : -1
    items[(current + delta + items.length) % items.length]?.focus({ preventScroll: true })
  }

  return <>
    <button
      ref={triggerRef}
      type="button"
      className="personnel-action-trigger"
      aria-label={`Acciones para ${person.nombre}`}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={() => open ? setOpen(false) : openMenu()}
    ><Icon name="more" /></button>
    {open && createPortal(<div
      ref={menuRef}
      className="personnel-action-menu"
      role="menu"
      aria-label={`Acciones para ${person.nombre}`}
      style={{ top: placement.top, left: placement.left }}
      onKeyDown={handleMenuKeyDown}
    >
      <button type="button" role="menuitem" onClick={() => run(onEdit)}><Icon name="edit" /> Editar personal</button>
      <button type="button" role="menuitem" onClick={() => run(onToggleActive)}>{person.activo ? 'Desactivar' : 'Reactivar'}</button>
      {person.can_delete
        ? <button type="button" role="menuitem" className="is-danger" onClick={() => run(onDelete)}>Eliminar</button>
        : <p title={`Tiene historial de producción registrado: ${personReferenceSummary(person) || 'referencias operativas'}. Solo puede desactivarse.`}><strong>Historial protegido</strong><span>Este registro no se puede eliminar.</span></p>}
    </div>, document.body)}
  </>
}

/**
 * A pending destructive action, held until the operator confirms it.
 *
 * `kind` decides both the wording and the request: deactivating preserves all
 * production history, deleting is only ever offered for a record the backend
 * reported as unreferenced, and the backend checks again before obeying.
 */
type PendingAction =
  | { kind: 'deactivate-person'; person: ProductionPerson }
  | { kind: 'activate-person'; person: ProductionPerson }
  | { kind: 'delete-person'; person: ProductionPerson }
  | { kind: 'delete-position'; position: ProductionPosition }

function personReferenceSummary(person: ProductionPerson): string {
  const references = person.references
  if (!references) return ''
  const parts = [
    references.tareo ? `${references.tareo} registro(s) de tareo` : '',
    references.assignments ? `${references.assignments} asignación(es) de proceso` : '',
    references.work_sessions ? `${references.work_sessions} sesión(es) de trabajo` : '',
  ].filter(Boolean)
  return parts.join(', ')
}

function positionReferenceSummary(position: ProductionPosition): string {
  const references = position.references
  if (!references) return ''
  const parts = [
    references.principal_of ? `${references.principal_of} persona(s) con este puesto principal` : '',
    references.secondary_of ? `${references.secondary_of} persona(s) con este puesto secundario` : '',
    references.tareo ? `${references.tareo} registro(s) de tareo` : '',
  ].filter(Boolean)
  return parts.join(', ')
}

export function ProductionPersonnelPage() {
  const canManageRates = useCan('production.personnel.rate.manage')
  const [people, setPeople] = useState<ProductionPerson[]>([])
  const [positions, setPositions] = useState<ProductionPosition[]>([])
  const [peopleLoading, setPeopleLoading] = useState(true)
  const [positionsLoading, setPositionsLoading] = useState(true)
  const [peopleError, setPeopleError] = useState<Error | null>(null)
  const [positionsError, setPositionsError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')
  const [positionFilter, setPositionFilter] = useState('all')
  /* Arranca en Producción a propósito: Grating es la línea de pisos y apoya de
     vez en cuando, así que verla mezclada todos los días estorba más de lo que
     ayuda. Sigue a un clic de distancia. */
  const [lineFilter, setLineFilter] = useState<LineFilter>('produccion')
  const [personModalOpen, setPersonModalOpen] = useState(false)
  const [positionModalOpen, setPositionModalOpen] = useState(false)
  const [editingPerson, setEditingPerson] = useState<ProductionPerson | null>(null)
  const [editingPosition, setEditingPosition] = useState<ProductionPosition | null>(null)
  const [personData, setPersonData] = useState<PersonnelFormValue>(emptyPersonnelForm)
  const [assignmentWarning, setAssignmentWarning] = useState('')
  const [positionData, setPositionData] = useState({ codigo: '', nombre: '', activo: true })
  const [formError, setFormError] = useState<Error | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [actionError, setActionError] = useState<Error | null>(null)
  const [actionNotice, setActionNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setPeopleLoading(true); setPositionsLoading(true)
    setPeopleError(null); setPositionsError(null)
    getProductionPersonnel(controller.signal)
      .then((response) => setPeople(response.data))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setPeopleError(reason instanceof Error ? reason : new Error('No se pudo cargar el personal de producción.'))
      })
      .finally(() => { if (!controller.signal.aborted) setPeopleLoading(false) })
    getProductionPositions(controller.signal)
      .then((response) => setPositions(response.data))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setPositionsError(reason instanceof Error ? reason : new Error('No se pudo cargar el catálogo de puestos.'))
      })
      .finally(() => { if (!controller.signal.aborted) setPositionsLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  const filteredPeople = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('es')
    return people.filter((person) => {
      const statusMatches = statusFilter === 'all' || (statusFilter === 'active' ? person.activo : !person.activo)
      const positionMatches = positionFilter === 'all' || [person.puesto_principal, ...person.puestos_secundarios]
        .some((position) => position?.id === Number(positionFilter))
      const lineMatches = lineFilter === 'all' || (
        lineFilter === 'grating'
          ? person.linea === 'GRATING'
          // Quien no tiene línea cargada acompaña a Producción: dejarlo fuera
          // de los dos filtros lo volvería invisible en la vista de siempre.
          : person.linea !== 'GRATING'
      )
      return statusMatches && positionMatches && lineMatches
        && (!term || person.nombre.toLocaleLowerCase('es').includes(term))
    })
  }, [lineFilter, people, positionFilter, search, statusFilter])

  const summary = useMemo(() => ({
    active: people.filter((person) => person.activo).length,
    inactive: people.filter((person) => !person.activo).length,
    positions: positions.length,
    multiPosition: people.filter((person) => person.puestos_secundarios.length > 0).length,
  }), [people, positions])

  const usablePositions = positions.filter((position) => position.activo)
  const filtersChanged = Boolean(search.trim()) || lineFilter !== 'produccion'
    || statusFilter !== 'active' || positionFilter !== 'all'

  const lineOptions: FilterMenuOption[] = [
    { value: 'produccion', label: 'Producción' },
    { value: 'grating', label: 'Grating' },
    { value: 'all', label: 'Todas' },
  ]
  const statusOptions: FilterMenuOption[] = [
    { value: 'active', label: 'Activos' },
    { value: 'inactive', label: 'Inactivos' },
    { value: 'all', label: 'Todos' },
  ]
  const positionOptions: FilterMenuOption[] = [
    { value: 'all', label: 'Todos los puestos' },
    ...positions.map((position) => ({
      value: String(position.id),
      label: `${position.nombre}${position.activo ? '' : ' · Inactivo'}`,
    })),
  ]

  function resetFilters() {
    setSearch('')
    setLineFilter('produccion')
    setStatusFilter('active')
    setPositionFilter('all')
  }

  useEffect(() => {
    if (!personModalOpen || !editingPerson || positionsLoading || positionsError) return
    const reconciled = personnelFormFrom(editingPerson, positions)
    setPersonData((current) => ({
      ...current,
      puestoPrincipalId: reconciled.value.puestoPrincipalId,
      puestosSecundariosIds: reconciled.value.puestosSecundariosIds,
    }))
    setAssignmentWarning(reconciled.inactiveAssignments.length
      ? `Los puestos inactivos ${reconciled.inactiveAssignments.join(', ')} se excluyeron de la asignación. Selecciona únicamente puestos activos.`
      : '')
  }, [editingPerson, personModalOpen, positions, positionsError, positionsLoading])

  function openPersonModal(person?: ProductionPerson) {
    setEditingPerson(person || null)
    const initial = personnelFormFrom(person, positions)
    setPersonData(initial.value)
    setAssignmentWarning(initial.inactiveAssignments.length
      ? `Los puestos inactivos ${initial.inactiveAssignments.join(', ')} se excluyeron de la asignación. Selecciona únicamente puestos activos.`
      : '')
    setFormError(null)
    setPersonModalOpen(true)
  }

  function openPositionModal(position?: ProductionPosition) {
    setEditingPosition(position || null)
    setPositionData(position ? { codigo: position.codigo, nombre: position.nombre, activo: position.activo } : { codigo: '', nombre: '', activo: true })
    setFormError(null)
    setPositionModalOpen(true)
  }

  function personPayload(): PersonnelPayload {
    return buildPersonnelPayload(personData, canManageRates)
  }

  async function submitPerson(event: FormEvent) {
    event.preventDefault()
    if (personData.puestoPrincipalId && personData.puestosSecundariosIds.includes(Number(personData.puestoPrincipalId))) {
      setFormError(new Error('El puesto principal no puede repetirse como secundario.'))
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      if (editingPerson) await updateProductionPerson(editingPerson.id, personPayload())
      else await createProductionPerson(personPayload())
      setPersonModalOpen(false)
      setReloadKey((value) => value + 1)
    } catch (reason) {
      setFormError(reason instanceof Error ? reason : new Error('No se pudo guardar el personal.'))
    } finally {
      setSaving(false)
    }
  }

  async function submitPosition(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const response = editingPosition
        ? await updateProductionPosition(editingPosition.id, positionData)
        : await createProductionPosition({ codigo: positionData.codigo, nombre: positionData.nombre })
      setPositions((current) => [...current.filter((position) => position.id !== response.data.id), response.data]
        .sort((left, right) => left.nombre.localeCompare(right.nombre, 'es')))
      setPositionsError(null)
      setPositionModalOpen(false)
    } catch (reason) {
      setFormError(reason instanceof Error ? reason : new Error('No se pudo guardar el puesto.'))
    } finally {
      setSaving(false)
    }
  }

  function requestAction(action: PendingAction) {
    setActionError(null)
    setPendingAction(action)
  }

  /**
   * Run the confirmed action, then reload so the table and the KPI strip both
   * reflect it. A 409 from the backend is shown as-is: it is the authoritative
   * answer and it already explains what is blocking the deletion.
   */
  async function confirmAction() {
    if (!pendingAction) return
    setSaving(true)
    setActionError(null)
    try {
      if (pendingAction.kind === 'delete-person') {
        await deleteProductionPerson(pendingAction.person.id)
        setActionNotice(`${pendingAction.person.nombre} se eliminó del directorio.`)
      } else if (pendingAction.kind === 'delete-position') {
        await deleteProductionPosition(pendingAction.position.id)
        setActionNotice(`El puesto ${pendingAction.position.nombre} se eliminó del catálogo.`)
      } else {
        const active = pendingAction.kind === 'activate-person'
        await setProductionPersonActive(pendingAction.person.id, active)
        setActionNotice(active
          ? `${pendingAction.person.nombre} volvió a estar disponible para producción.`
          : `${pendingAction.person.nombre} quedó inactivo; su historial se conserva.`)
      }
      setPendingAction(null)
      setReloadKey((value) => value + 1)
    } catch (reason) {
      setActionError(reason instanceof Error ? reason : new Error('No se pudo completar la acción.'))
    } finally {
      setSaving(false)
    }
  }

  async function togglePosition(position: ProductionPosition) {
    setSaving(true)
    setFormError(null)
    try {
      const response = await updateProductionPosition(position.id, { activo: !position.activo })
      setPositions((current) => current.map((item) => item.id === response.data.id ? response.data : item))
      if (!response.data.activo) {
        setPersonData((current) => ({
          ...current,
          puestoPrincipalId: current.puestoPrincipalId === String(response.data.id) ? '' : current.puestoPrincipalId,
          puestosSecundariosIds: current.puestosSecundariosIds.filter((id) => id !== response.data.id),
        }))
        setAssignmentWarning(`El puesto ${response.data.nombre} quedó inactivo y fue retirado de la asignación pendiente.`)
      }
      setPositionModalOpen(false)
    } catch (reason) {
      setFormError(reason instanceof Error ? reason : new Error('No se pudo actualizar el puesto.'))
    } finally { setSaving(false) }
  }

  return (
    <section className="page production-personnel-page" aria-label="Personal de producción">
      <header className="page-header">
        <div>
          <h1 className="page-title">Personal de producción</h1>
          <p className="page-subtitle">{moduleDescription('/production-personnel')}</p>
        </div>
        <div className="page-header__actions">
          <button type="button" className="button button--secondary" onClick={() => openPositionModal()}><Icon name="settings" /> Gestionar puestos</button>
          <button type="button" className="button button--primary" onClick={() => openPersonModal()}><Icon name="people" /> Nuevo personal</button>
        </div>
      </header>

      <section className="summary-strip personnel-summary" aria-label="Resumen de personal de producción">
        <div className="summary-cell summary-cell--dark"><span>Personal activo</span><strong>{peopleError || peopleLoading ? '—' : summary.active}</strong><small>{peopleError ? 'Datos no disponibles' : peopleLoading ? 'Cargando' : 'Disponible para producción'}</small></div>
        <div className="summary-cell"><span>Personal inactivo</span><strong>{peopleError || peopleLoading ? '—' : summary.inactive}</strong><small>{peopleError ? 'Datos no disponibles' : peopleLoading ? 'Cargando' : 'Conservado en historial'}</small></div>
        <div className="summary-cell is-active"><span>Puestos registrados</span><strong>{positionsError || positionsLoading ? '—' : summary.positions}</strong><small>{positionsError ? 'Catálogo no disponible' : positionsLoading ? 'Cargando' : 'Catálogo de producción'}</small></div>
        <div className="summary-cell"><span>Personal multipuesto</span><strong>{peopleError || peopleLoading ? '—' : summary.multiPosition}</strong><small>{peopleError ? 'Datos no disponibles' : peopleLoading ? 'Cargando' : 'Con puestos secundarios'}</small></div>
      </section>

      <section className="workspace-panel" aria-label="Listado de personal de producción">
        <header className="panel-header personnel-panel-header">
          <h2>Directorio operativo</h2>
          <span>{peopleError || peopleLoading ? 'Datos no disponibles' : `${filteredPeople.length} de ${people.length} personas`}</span>
        </header>
        {actionNotice && <p className="personnel-action-notice" role="status">{actionNotice}</p>}
        {actionError && !pendingAction && <div className="personnel-catalog-warning"><ApiErrorNotice error={actionError} /></div>}
        {positionsError && <div className="personnel-catalog-warning"><ApiErrorNotice error={positionsError} retry={() => setReloadKey((value) => value + 1)} /></div>}
        <div className="workspace-toolbar personnel-toolbar">
          <div className="personnel-toolbar__search">
            <label className="toolbar-search">
              <Icon name="search" />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre del operario" aria-label="Buscar personal" />
            </label>
          </div>
          <ContextFilterPanel context="Personal de producción" active={filtersChanged}>
          <div className="personnel-toolbar__filters">
            <FilterMenu label="Línea" value={lineFilter} options={lineOptions} onChange={(value) => setLineFilter(value as LineFilter)} />
            <FilterMenu label="Estado" value={statusFilter} options={statusOptions} onChange={(value) => setStatusFilter(value as StatusFilter)} />
            <FilterMenu label="Puesto" value={positionFilter} options={positionOptions} onChange={setPositionFilter} />
            {filtersChanged && <button type="button" className="button button--secondary personnel-clear-filters" onClick={resetFilters}>Limpiar</button>}
          </div>
          </ContextFilterPanel>
        </div>

        {peopleLoading && <SkeletonTable rows={6} />}
        {!peopleLoading && peopleError && <ApiErrorState error={peopleError} retry={() => setReloadKey((value) => value + 1)} />}
        {!peopleLoading && !peopleError && filteredPeople.length === 0 && (
          <div className="personnel-empty"><EmptyState title={people.length ? 'Sin coincidencias' : 'No hay personal de producción registrado'} message={people.length ? 'Ajusta la búsqueda o limpia los filtros para ver más personas.' : 'Registra al primer integrante del equipo operativo.'} />
            {people.length === 0 && <button type="button" className="button button--primary" onClick={() => openPersonModal()}>Registrar primer personal</button>}
          </div>
        )}
        {!peopleLoading && !peopleError && filteredPeople.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table personnel-table">
              <thead><tr><th scope="col">Personal</th><th scope="col">Puesto principal</th><th scope="col">Cobertura adicional</th><th scope="col" className="is-center">Disponibilidad</th><th scope="col" className="is-center"><span className="sr-only">Acciones</span></th></tr></thead>
              <tbody>{filteredPeople.map((person) => <tr key={person.id}>
                <th scope="row"><div className="personnel-identity"><span className="personnel-identity__mark" aria-hidden="true">{initials(person.nombre)}</span><span><strong>{person.nombre}</strong><small>{lineLabel(person.linea)}</small></span></div></th>
                <td>{person.puesto_principal ? <div className="personnel-primary-position"><strong>{person.puesto_principal.nombre}</strong><small>{person.puesto_principal.codigo}</small></div> : <span className="personnel-unassigned">Puesto por definir</span>}</td>
                <td><div className="personnel-positions">{person.puestos_secundarios.length ? <>
                  {person.puestos_secundarios.slice(0, 2).map((position) => <span className="chip" key={position.id}>{position.nombre}</span>)}
                  {person.puestos_secundarios.length > 2 && <span
                    className="chip personnel-positions__more"
                    title={person.puestos_secundarios.slice(2).map((position) => position.nombre).join(', ')}
                    aria-label={`${person.puestos_secundarios.length - 2} puestos adicionales`}
                  >+{person.puestos_secundarios.length - 2}</span>}
                </> : <span className="is-muted">—</span>}</div></td>
                <td className="is-center"><StatusBadge status={person.activo ? 'Activo' : 'Inactivo'} /></td>
                <td className="is-center"><PersonnelActionMenu
                  person={person}
                  onEdit={() => openPersonModal(person)}
                  onToggleActive={() => requestAction({ kind: person.activo ? 'deactivate-person' : 'activate-person', person })}
                  onDelete={() => requestAction({ kind: 'delete-person', person })}
                /></td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
      </section>

      {pendingAction && <Modal onClose={() => setPendingAction(null)} busy={saving} label="Confirmar acción sobre el personal de producción" dialogClassName="personnel-modal personnel-confirm">
          <header className="workspace-modal__header">
            <h2>{pendingAction.kind === 'delete-person' ? 'Eliminar personal'
              : pendingAction.kind === 'delete-position' ? 'Eliminar puesto'
              : pendingAction.kind === 'deactivate-person' ? 'Desactivar personal'
              : 'Reactivar personal'}</h2>
            <button type="button" className="icon-button" onClick={() => setPendingAction(null)} aria-label="Cerrar"><Icon name="close" /></button>
          </header>
          <div className="workspace-modal__body">
            {actionError && <ApiErrorNotice error={actionError} />}
            {pendingAction.kind === 'delete-person' && <>
              <p><strong>{pendingAction.person.nombre}</strong> se eliminará de forma permanente del directorio de personal de producción.</p>
              <p className="personnel-confirm__consequence">Esta persona no tiene tareo, asignaciones de proceso ni sesiones de trabajo registradas, por lo que no se pierde ningún historial de producción. La acción no se puede deshacer.</p>
            </>}
            {pendingAction.kind === 'delete-position' && <>
              <p>El puesto <strong>{pendingAction.position.nombre}</strong> ({pendingAction.position.codigo}) se eliminará de forma permanente del catálogo.</p>
              <p className="personnel-confirm__consequence">Ningún trabajador lo tiene asignado y no aparece en tareo, por lo que no se altera ninguna configuración ni historial. La acción no se puede deshacer.</p>
            </>}
            {pendingAction.kind === 'deactivate-person' && <>
              <p><strong>{pendingAction.person.nombre}</strong> dejará de estar disponible para nuevas asignaciones.</p>
              <p className="personnel-confirm__consequence">Su historial de producción se conserva íntegro{personReferenceSummary(pendingAction.person) ? `: ${personReferenceSummary(pendingAction.person)}` : ''}. Puedes reactivarlo cuando quieras.</p>
            </>}
            {pendingAction.kind === 'activate-person' && (
              <p><strong>{pendingAction.person.nombre}</strong> volverá a estar disponible para recibir nuevas asignaciones de producción.</p>
            )}
          </div>
          <footer className="workspace-modal__footer">
            <button type="button" className="button button--secondary" onClick={() => setPendingAction(null)}>Cancelar</button>
            <button
              type="button"
              className={pendingAction.kind.startsWith('delete') ? 'button button--danger' : 'button button--primary'}
              disabled={saving}
              onClick={() => { void confirmAction() }}
            >{saving ? 'Aplicando…'
              : pendingAction.kind === 'delete-person' ? 'Eliminar definitivamente'
              : pendingAction.kind === 'delete-position' ? 'Eliminar puesto'
              : pendingAction.kind === 'deactivate-person' ? 'Desactivar'
              : 'Reactivar'}</button>
          </footer>
      </Modal>}

      {personModalOpen && !positionModalOpen && <Modal onClose={() => setPersonModalOpen(false)} busy={saving} label={editingPerson ? 'Editar personal de producción' : 'Nuevo personal de producción'} dialogClassName="personnel-modal">
          <header className="workspace-modal__header"><h2>{editingPerson ? 'Editar personal' : 'Nuevo personal'}</h2><button type="button" className="icon-button" onClick={() => setPersonModalOpen(false)} aria-label="Cerrar"><Icon name="close" /></button></header>
          <form onSubmit={submitPerson}><div className="workspace-modal__body">
            {formError && <ApiErrorNotice error={formError} />}
            {assignmentWarning && <p className="personnel-assignment-warning" role="status">{assignmentWarning}</p>}
            <div className="field"><label htmlFor="person-name">Nombre completo</label><input id="person-name" type="text" required maxLength={120} value={personData.nombre} onChange={(event) => setPersonData({ ...personData, nombre: event.target.value })} /></div>
            <label className="check-label"><input type="checkbox" checked={personData.activo} onChange={(event) => setPersonData({ ...personData, activo: event.target.checked })} /> Personal activo</label>
            {positionsLoading && <p className="personnel-catalog-empty" role="status">Cargando catálogo de puestos…</p>}
            {!positionsLoading && positionsError && <ApiErrorNotice error={positionsError} retry={() => setReloadKey((value) => value + 1)} />}
            {!positionsLoading && !positionsError && usablePositions.length === 0 && <div className="personnel-catalog-empty"><strong>No hay puestos activos disponibles.</strong><span>Crea o reactiva un puesto antes de asignarlo al personal.</span><button type="button" className="button button--secondary" onClick={() => openPositionModal()}>Gestionar puestos</button></div>}
            {!positionsLoading && !positionsError && usablePositions.length > 0 && <>
              <div className="field"><label htmlFor="person-primary-position">Puesto principal</label><select id="person-primary-position" value={personData.puestoPrincipalId} onChange={(event) => setPersonData((current) => selectPrincipal(current, event.target.value))}><option value="">Sin definir</option>{usablePositions.map((position) => <option key={position.id} value={position.id}>{position.nombre}</option>)}</select></div>
              <fieldset className="personnel-position-checklist"><legend>Puestos secundarios</legend>{usablePositions.filter((position) => String(position.id) !== personData.puestoPrincipalId).map((position) => <label key={position.id}><input type="checkbox" checked={personData.puestosSecundariosIds.includes(position.id)} onChange={(event) => setPersonData((current) => selectSecondary(current, position.id, event.target.checked))} /><span><strong>{position.nombre}</strong><small>{position.codigo}</small></span></label>)}{usablePositions.length === 1 && personData.puestoPrincipalId && <p>El único puesto activo ya está seleccionado como principal.</p>}</fieldset>
            </>}
            {canManageRates && <div className="personnel-financial-fields" aria-label="Configuración vigente de jornal"><div className="field"><label htmlFor="person-jornal">Jornal actual</label><input id="person-jornal" type="number" min="0.01" step="0.01" required={Boolean(personData.horasBase.trim())} value={personData.jornal} onChange={(event) => setPersonData({ ...personData, jornal: event.target.value })} placeholder="80.00" /></div><div className="field"><label htmlFor="person-base-hours">Horas base</label><input id="person-base-hours" type="number" min="0.01" step="0.01" required={Boolean(personData.jornal.trim())} value={personData.horasBase} onChange={(event) => setPersonData({ ...personData, horasBase: event.target.value })} placeholder="8" /></div><small className="personnel-field-note">Configuración vigente; no muestra analítica ni costos históricos.</small></div>}
          </div><footer className="workspace-modal__footer"><button type="button" className="button button--secondary" onClick={() => setPersonModalOpen(false)}>Cancelar</button><button type="submit" className="button button--primary" disabled={saving || positionsLoading || Boolean(positionsError)}>{saving ? 'Guardando…' : 'Guardar'}</button></footer></form>
      </Modal>}

      {positionModalOpen && <Modal onClose={() => setPositionModalOpen(false)} busy={saving} label={editingPosition ? 'Editar puesto de producción' : 'Nuevo puesto de producción'} dialogClassName="personnel-modal">
          <header className="workspace-modal__header"><h2>{editingPosition ? 'Editar puesto' : 'Gestionar puestos'}</h2><button type="button" className="icon-button" onClick={() => setPositionModalOpen(false)} aria-label="Cerrar"><Icon name="close" /></button></header>
          <div className="personnel-position-list" aria-label="Puestos registrados">{positionsLoading ? <p>Cargando catálogo de puestos…</p> : positionsError ? <ApiErrorNotice error={positionsError} retry={() => setReloadKey((value) => value + 1)} /> : positions.length === 0 ? <p>No hay puestos registrados.</p> : positions.map((position) => <div className="personnel-position-row" key={position.id}><span><strong>{position.nombre}</strong><small>{position.codigo}</small></span><StatusBadge status={position.activo ? 'Activo' : 'Inactivo'} /><button type="button" className="button button--secondary personnel-edit" onClick={() => openPositionModal(position)}><Icon name="edit" /> Editar</button>{position.can_delete
              ? <button type="button" className="button button--danger" onClick={() => requestAction({ kind: 'delete-position', position })}>Eliminar</button>
              : <span className="personnel-locked" title={`En uso: ${positionReferenceSummary(position) || 'referencias operativas'}. Solo puede desactivarse.`}>En uso</span>}</div>)}</div>
          <form onSubmit={submitPosition}><div className="workspace-modal__body">
            {formError && <ApiErrorNotice error={formError} />}
            <div className="field"><label htmlFor="position-code">Código</label><input id="position-code" type="text" required maxLength={40} value={positionData.codigo} onChange={(event) => setPositionData({ ...positionData, codigo: event.target.value.toUpperCase() })} /></div>
            <div className="field"><label htmlFor="position-name">Nombre</label><input id="position-name" type="text" required maxLength={100} value={positionData.nombre} onChange={(event) => setPositionData({ ...positionData, nombre: event.target.value })} /></div>
            {editingPosition && <label className="check-label"><input type="checkbox" checked={positionData.activo} onChange={(event) => setPositionData({ ...positionData, activo: event.target.checked })} /> Puesto activo</label>}
            {editingPosition && <button type="button" className="button button--secondary personnel-position-toggle" disabled={saving} onClick={() => togglePosition(editingPosition)}>{editingPosition.activo ? 'Desactivar puesto' : 'Reactivar puesto'}</button>}
          </div><footer className="workspace-modal__footer"><button type="button" className="button button--secondary" onClick={() => setPositionModalOpen(false)}>Cancelar</button><button type="submit" className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button></footer></form>
      </Modal>}
    </section>
  )
}
