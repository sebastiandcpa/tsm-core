import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorState, EmptyState, SkeletonTable } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { useCan } from '../../shared/session'
import {
  createProductionPerson, createProductionPosition, getProductionPersonnel,
  getProductionPositions, updateProductionPerson, updateProductionPosition,
  type PersonnelPayload, type ProductionPerson, type ProductionPosition,
} from './api'
import './production-personnel.css'

type StatusFilter = 'active' | 'inactive' | 'all'

interface PersonForm {
  nombre: string
  activo: boolean
  puestoPrincipalId: string
  puestosSecundariosIds: number[]
  jornal: string
  horasBase: string
}

const emptyPersonForm: PersonForm = {
  nombre: '', activo: true, puestoPrincipalId: '', puestosSecundariosIds: [], jornal: '', horasBase: '',
}

function personForm(person?: ProductionPerson): PersonForm {
  if (!person) return emptyPersonForm
  return {
    nombre: person.nombre,
    activo: person.activo,
    puestoPrincipalId: person.puesto_principal ? String(person.puesto_principal.id) : '',
    puestosSecundariosIds: person.puestos_secundarios.map((position) => position.id),
    jornal: person.jornal_actual || '',
    horasBase: person.horas_base_jornal || '',
  }
}

function errorMessage(reason: unknown, fallback: string) {
  return reason instanceof ApiClientError ? reason.message : fallback
}

export function ProductionPersonnelPage() {
  const canManageRates = useCan('production.personnel.rate.manage')
  const [people, setPeople] = useState<ProductionPerson[]>([])
  const [positions, setPositions] = useState<ProductionPosition[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')
  const [positionFilter, setPositionFilter] = useState('all')
  const [personModalOpen, setPersonModalOpen] = useState(false)
  const [positionModalOpen, setPositionModalOpen] = useState(false)
  const [editingPerson, setEditingPerson] = useState<ProductionPerson | null>(null)
  const [editingPosition, setEditingPosition] = useState<ProductionPosition | null>(null)
  const [personData, setPersonData] = useState<PersonForm>(emptyPersonForm)
  const [positionData, setPositionData] = useState({ codigo: '', nombre: '', activo: true })
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    Promise.all([getProductionPersonnel(controller.signal), getProductionPositions(controller.signal)])
      .then(([personnelResponse, positionResponse]) => {
        setPeople(personnelResponse.data)
        setPositions(positionResponse.data)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo cargar el personal de producción.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reloadKey])

  const filteredPeople = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('es')
    return people.filter((person) => {
      const statusMatches = statusFilter === 'all' || (statusFilter === 'active' ? person.activo : !person.activo)
      const positionMatches = positionFilter === 'all' || [person.puesto_principal, ...person.puestos_secundarios]
        .some((position) => position?.id === Number(positionFilter))
      return statusMatches && positionMatches && (!term || person.nombre.toLocaleLowerCase('es').includes(term))
    })
  }, [people, positionFilter, search, statusFilter])

  const summary = useMemo(() => ({
    active: people.filter((person) => person.activo).length,
    inactive: people.filter((person) => !person.activo).length,
    positions: positions.length,
    multiPosition: people.filter((person) => person.puestos_secundarios.length > 0).length,
  }), [people, positions])

  const usablePositions = positions.filter((position) => position.activo)

  function openPersonModal(person?: ProductionPerson) {
    setEditingPerson(person || null)
    setPersonData(personForm(person))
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
    const payload: PersonnelPayload = {
      nombre: personData.nombre,
      activo: personData.activo,
      puesto_principal_id: personData.puestoPrincipalId ? Number(personData.puestoPrincipalId) : null,
      puestos_secundarios_ids: personData.puestosSecundariosIds,
    }
    if (canManageRates && personData.jornal.trim() && personData.horasBase.trim()) {
      payload.jornal_actual = personData.jornal.trim()
      payload.horas_base_jornal = personData.horasBase.trim()
    }
    return payload
  }

  async function submitPerson(event: FormEvent) {
    event.preventDefault()
    if (personData.puestoPrincipalId && personData.puestosSecundariosIds.includes(Number(personData.puestoPrincipalId))) {
      setFormError('El puesto principal no puede repetirse como secundario.')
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
      setFormError(errorMessage(reason, 'No se pudo guardar el personal.'))
    } finally {
      setSaving(false)
    }
  }

  async function submitPosition(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      if (editingPosition) {
        await updateProductionPosition(editingPosition.id, positionData)
      } else {
        await createProductionPosition({ codigo: positionData.codigo, nombre: positionData.nombre })
      }
      setPositionModalOpen(false)
      setReloadKey((value) => value + 1)
    } catch (reason) {
      setFormError(errorMessage(reason, 'No se pudo guardar el puesto.'))
    } finally {
      setSaving(false)
    }
  }

  async function togglePosition(position: ProductionPosition) {
    try {
      await updateProductionPosition(position.id, { activo: !position.activo })
      setPositionModalOpen(false)
      setReloadKey((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo actualizar el puesto.'))
    }
  }

  return (
    <section className="page production-personnel-page" aria-label="Personal de producción">
      <header className="page-header">
        <div>
          <h1 className="page-title">Personal de Producción</h1>
          <p className="page-subtitle">Gestión del personal operativo y puestos de producción</p>
        </div>
        <div className="page-header__actions">
          <button type="button" className="button button--secondary" onClick={() => openPositionModal()}><Icon name="settings" /> Gestionar puestos</button>
          <button type="button" className="button button--primary" onClick={() => openPersonModal()}><Icon name="people" /> Nuevo personal</button>
        </div>
      </header>

      <section className="summary-strip" aria-label="Resumen de personal de producción">
        <div className="summary-cell summary-cell--dark"><span>Personal activo</span><strong>{summary.active}</strong><small>Disponible para producción</small></div>
        <div className="summary-cell"><span>Personal inactivo</span><strong>{summary.inactive}</strong><small>Conservado en historial</small></div>
        <div className="summary-cell is-active"><span>Puestos registrados</span><strong>{summary.positions}</strong><small>Catálogo de producción</small></div>
        <div className="summary-cell"><span>Personal multipuesto</span><strong>{summary.multiPosition}</strong><small>Con puestos secundarios</small></div>
      </section>

      <section className="workspace-panel" aria-label="Listado de personal de producción">
        <div className="workspace-toolbar personnel-toolbar">
          <div className="toolbar-group">
            <label className="toolbar-search">
              <Icon name="search" />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre" aria-label="Buscar personal" />
            </label>
            <span className="toolbar-chip">{filteredPeople.length} de {people.length} personas</span>
          </div>
          <div className="personnel-toolbar__filters">
            <label className="toolbar-select"><span className="sr-only">Estado</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}><option value="active">Activos</option><option value="inactive">Inactivos</option><option value="all">Todos</option></select><Icon name="chevronDown" /></label>
            <label className="toolbar-select"><span className="sr-only">Puesto</span><select value={positionFilter} onChange={(event) => setPositionFilter(event.target.value)}><option value="all">Todos los puestos</option>{positions.map((position) => <option key={position.id} value={position.id}>{position.nombre}{position.activo ? '' : ' (Inactivo)'}</option>)}</select><Icon name="chevronDown" /></label>
          </div>
        </div>

        {loading && <SkeletonTable rows={6} />}
        {!loading && error && <ApiErrorState error={error} retry={() => setReloadKey((value) => value + 1)} />}
        {!loading && !error && filteredPeople.length === 0 && (
          <div className="personnel-empty"><EmptyState title="No hay personal de producción registrado" message={people.length ? 'Ninguna persona coincide con los filtros seleccionados.' : 'Registra al primer integrante del equipo operativo.'} />
            {people.length === 0 && <button type="button" className="button button--primary" onClick={() => openPersonModal()}>Registrar primer personal</button>}
          </div>
        )}
        {!loading && !error && filteredPeople.length > 0 && (
          <div className="data-table-scroll">
            <table className="data-table personnel-table">
              <thead><tr><th scope="col">Personal</th><th scope="col">Puesto principal</th><th scope="col">Puestos secundarios</th><th scope="col" className="is-center">Estado</th><th scope="col" className="is-center">Acciones</th></tr></thead>
              <tbody>{filteredPeople.map((person) => <tr key={person.id}>
                <th scope="row" className="personnel-name">{person.nombre}</th>
                <td>{person.puesto_principal ? person.puesto_principal.nombre : <span className="is-muted">Sin definir</span>}</td>
                <td><div className="personnel-positions">{person.puestos_secundarios.length ? person.puestos_secundarios.map((position) => <span className="chip" key={position.id}>{position.nombre}</span>) : <span className="is-muted">—</span>}</div></td>
                <td className="is-center"><StatusBadge status={person.activo ? 'Activo' : 'Inactivo'} /></td>
                <td className="is-center"><button type="button" className="button button--secondary personnel-edit" onClick={() => openPersonModal(person)}><Icon name="edit" /> Editar</button></td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
      </section>

      {personModalOpen && <div className="workspace-modal" role="dialog" aria-modal="true" aria-label={editingPerson ? 'Editar personal de producción' : 'Nuevo personal de producción'}>
        <div className="workspace-modal__dialog personnel-modal"><header className="workspace-modal__header"><h2>{editingPerson ? 'Editar personal' : 'Nuevo personal'}</h2><button type="button" className="icon-button" onClick={() => setPersonModalOpen(false)} aria-label="Cerrar"><Icon name="close" /></button></header>
          <form onSubmit={submitPerson}><div className="workspace-modal__body">
            {formError && <p className="personnel-form-error" role="alert">{formError}</p>}
            <div className="field"><label htmlFor="person-name">Nombre completo</label><input id="person-name" type="text" required value={personData.nombre} onChange={(event) => setPersonData({ ...personData, nombre: event.target.value })} /></div>
            <label className="check-label"><input type="checkbox" checked={personData.activo} onChange={(event) => setPersonData({ ...personData, activo: event.target.checked })} /> Personal activo</label>
            <div className="field"><label htmlFor="person-primary-position">Puesto principal</label><select id="person-primary-position" value={personData.puestoPrincipalId} onChange={(event) => setPersonData({ ...personData, puestoPrincipalId: event.target.value })}><option value="">Sin definir</option>{usablePositions.map((position) => <option key={position.id} value={position.id}>{position.nombre}</option>)}</select></div>
            <div className="field"><label htmlFor="person-secondary-positions">Puestos secundarios</label><select id="person-secondary-positions" multiple value={personData.puestosSecundariosIds.map(String)} onChange={(event) => setPersonData({ ...personData, puestosSecundariosIds: Array.from(event.currentTarget.selectedOptions, (option) => Number(option.value)) })}>{usablePositions.filter((position) => String(position.id) !== personData.puestoPrincipalId).map((position) => <option key={position.id} value={position.id}>{position.nombre}</option>)}</select><small className="personnel-field-note">Usa Ctrl/Cmd para seleccionar más de un puesto.</small></div>
            {canManageRates && <div className="personnel-financial-fields" aria-label="Configuración vigente de jornal"><div className="field"><label htmlFor="person-jornal">Jornal actual</label><input id="person-jornal" inputMode="decimal" value={personData.jornal} onChange={(event) => setPersonData({ ...personData, jornal: event.target.value })} placeholder="80.00" /></div><div className="field"><label htmlFor="person-base-hours">Horas base</label><input id="person-base-hours" inputMode="decimal" value={personData.horasBase} onChange={(event) => setPersonData({ ...personData, horasBase: event.target.value })} placeholder="8" /></div><small className="personnel-field-note">Configuración vigente; no muestra analítica ni costos históricos.</small></div>}
          </div><footer className="workspace-modal__footer"><button type="button" className="button button--secondary" onClick={() => setPersonModalOpen(false)}>Cancelar</button><button type="submit" className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button></footer></form>
        </div>
      </div>}

      {positionModalOpen && <div className="workspace-modal" role="dialog" aria-modal="true" aria-label={editingPosition ? 'Editar puesto de producción' : 'Nuevo puesto de producción'}>
        <div className="workspace-modal__dialog personnel-modal"><header className="workspace-modal__header"><h2>{editingPosition ? 'Editar puesto' : 'Gestionar puestos'}</h2><button type="button" className="icon-button" onClick={() => setPositionModalOpen(false)} aria-label="Cerrar"><Icon name="close" /></button></header>
          <div className="personnel-position-list" aria-label="Puestos registrados">{positions.length === 0 ? <p>No hay puestos registrados.</p> : positions.map((position) => <div key={position.id}><span><strong>{position.nombre}</strong><small>{position.codigo}</small></span><StatusBadge status={position.activo ? 'Activo' : 'Inactivo'} /><button type="button" className="button button--secondary personnel-edit" onClick={() => openPositionModal(position)}><Icon name="edit" /> Editar</button></div>)}</div>
          <form onSubmit={submitPosition}><div className="workspace-modal__body">
            {formError && <p className="personnel-form-error" role="alert">{formError}</p>}
            <div className="field"><label htmlFor="position-code">Código</label><input id="position-code" type="text" required value={positionData.codigo} onChange={(event) => setPositionData({ ...positionData, codigo: event.target.value })} /></div>
            <div className="field"><label htmlFor="position-name">Nombre</label><input id="position-name" type="text" required value={positionData.nombre} onChange={(event) => setPositionData({ ...positionData, nombre: event.target.value })} /></div>
            {editingPosition && <label className="check-label"><input type="checkbox" checked={positionData.activo} onChange={(event) => setPositionData({ ...positionData, activo: event.target.checked })} /> Puesto activo</label>}
            {editingPosition && <button type="button" className="button button--secondary personnel-position-toggle" onClick={() => togglePosition(editingPosition)}>{editingPosition.activo ? 'Desactivar puesto' : 'Reactivar puesto'}</button>}
          </div><footer className="workspace-modal__footer"><button type="button" className="button button--secondary" onClick={() => setPositionModalOpen(false)}>Cancelar</button><button type="submit" className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button></footer></form>
        </div>
      </div>}
    </section>
  )
}
