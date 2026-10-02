import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { Modal } from '../../shared/ui/Modal'
import { ApiErrorState, EmptyState, LoadingState } from '../../shared/ui/PageState'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { useCan } from '../../shared/session'
import {
  completeRequirement, deleteRequirement, exportUrl, getRequirement, updateDetailStatus,
} from './api'
import { DETAIL_STATUSES, STATUS_LABELS, TYPE_LABELS, finalStatusOf } from './types'
import type { Requirement, RequirementDetailStatus } from './types'
import './requirements.css'

export function RequirementDetailPage() {
  const { requirementId } = useParams()
  const id = Number(requirementId)
  const canEdit = useCan('requirements.edit')
  const canStatus = useCan('requirements.status')
  const canExport = useCan('requirements.export')
  const canDelete = useCan('requirements.delete')
  const navigate = useNavigate()

  const [requirement, setRequirement] = useState<Requirement | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [busyDetail, setBusyDetail] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [maximized, setMaximized] = useState(false)

  // Escape sale de la vista maximizada, como en cualquier otra capa del sistema.
  useEffect(() => {
    if (!maximized) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMaximized(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [maximized])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmTrigger, setConfirmTrigger] = useState<HTMLElement | null>(null)
  const [completing, setCompleting] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteTrigger, setDeleteTrigger] = useState<HTMLElement | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getRequirement(id, controller.signal)
      .then(({ data }) => setRequirement(data))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo cargar el requerimiento.'))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id, reloadKey])

  const changeStatus = useCallback(async (detailId: number, estatus: RequirementDetailStatus) => {
    setBusyDetail(detailId)
    setActionError(null)
    try {
      const { data } = await updateDetailStatus(id, detailId, estatus)
      setRequirement(data)
    } catch (reason) {
      setActionError(reason instanceof ApiClientError
        ? reason.message
        : 'No se pudo actualizar el estado.')
    } finally {
      setBusyDetail(null)
    }
  }, [id])

  async function confirmComplete() {
    if (completing) return // evita el doble envío
    setCompleting(true)
    setActionError(null)
    try {
      const { data } = await completeRequirement(id, requirement?.version ?? null)
      setRequirement(data)
      setConfirmOpen(false)
      setNotice(data.tipo === 'COMPRA'
        ? 'Todos los productos quedaron marcados como entregados.'
        : 'Todos los servicios quedaron marcados como completados.')
    } catch (reason) {
      setActionError(reason instanceof ApiClientError
        ? reason.message
        : 'No se pudo completar el requerimiento.')
    } finally {
      setCompleting(false)
    }
  }

  async function confirmDelete() {
    if (deleting) return // evita el doble envío
    setDeleting(true)
    setActionError(null)
    try {
      await deleteRequirement(id, requirement?.version ?? null)
      navigate('/requirements', { replace: true })
    } catch (reason) {
      setActionError(reason instanceof ApiClientError
        ? reason.message
        : 'No se pudo eliminar el requerimiento.')
      setDeleting(false)
    }
  }

  if (loading) return <LoadingState label="Cargando requerimiento" />
  if (error) return <ApiErrorState error={error} retry={() => setReloadKey((key) => key + 1)} />
  if (!requirement) return null

  const isPurchase = requirement.tipo === 'COMPRA'
  const finalStatus = finalStatusOf(requirement.tipo)
  const alreadyComplete = requirement.estado === 'COMPLETADO'

  return (
    <article className="page requirement-detail-page" aria-labelledby="requirement-title">
      <header className="page-header">
        <div>
          <p className="page-eyebrow">Requerimientos · {TYPE_LABELS[requirement.tipo]}</p>
          <div className="object-header__identity">
            <h1 id="requirement-title" className="page-title">{requirement.numero}</h1>
            <StatusBadge status={STATUS_LABELS[requirement.estado] ?? requirement.estado} />
          </div>
          <p className="page-subtitle">
            {requirement.referencia_tipo === 'OT'
              ? `OT ${requirement.referencia_codigo}`
              : requirement.referencia_tipo === 'CENTRO_COSTO'
                ? `Centro de costo ${requirement.centro_costo}`
                + (requirement.centro_costo_area ? ` · ${requirement.centro_costo_area}` : '')
                : 'Sin OT ni centro de costo'}
            {' · '}
            {requirement.solicitante_nombre || 'Sin solicitante'}
          </p>
        </div>
        <div className="page-header__actions">
          <Link className="button button--secondary" to="/requirements">
            <Icon name="back" /> Volver
          </Link>
          {canEdit && (
            <Link className="button button--secondary" to={`/requirements/${requirement.id}/edit`}>
              <Icon name="edit" /> Editar
            </Link>
          )}
          {canExport && (
            <a className="button button--primary" href={exportUrl(requirement.id)}>
              <Icon name="download" /> Exportar Excel
            </a>
          )}
          {canDelete && (
            <button
              type="button"
              className="button button--danger"
              onClick={(event) => { setDeleteTrigger(event.currentTarget); setDeleteOpen(true) }}
            >
              <Icon name="close" /> Eliminar
            </button>
          )}
        </div>
      </header>

      {notice && <p className="workspace-success" role="status"><Icon name="success" /> {notice}</p>}
      {actionError && <p className="settings-form-error" role="alert">{actionError}</p>}

      <section className="summary-strip" aria-label="Datos del requerimiento">
        <div className="summary-cell">
          <span>Tipo</span><strong>{TYPE_LABELS[requirement.tipo]}</strong>
        </div>
        <div className="summary-cell">
          <span>Fecha</span><strong>{requirement.fecha ?? '—'}</strong>
        </div>
        <div className="summary-cell">
          <span>OT / Centro de costo</span>
          <strong>{requirement.referencia_codigo ?? '—'}</strong>
          {requirement.centro_costo_area && <small>{requirement.centro_costo_area}</small>}
        </div>
        <div className="summary-cell">
          <span>Solicitante</span><strong>{requirement.solicitante_nombre ?? '—'}</strong>
        </div>
        <div className="summary-cell">
          <span>{isPurchase ? 'Productos' : 'Servicios'}</span>
          <strong>{requirement.total_detalles}</strong>
        </div>
      </section>

      {requirement.observaciones && (
        <section className="surface requirement-observations-card" aria-label="Nota">
          <div className="panel-header"><h2>Nota</h2></div>
          <div className="panel-body"><p>{requirement.observaciones}</p></div>
        </section>
      )}

      <section
        className={`workspace-panel requirement-detail-list ${maximized ? 'is-maximized' : ''}`}
        aria-label={isPurchase ? 'Productos solicitados' : 'Servicios solicitados'}
      >
        <div className="workspace-toolbar requirement-detail-toolbar">
          <h2 className="requirement-detail-toolbar__title">
            {isPurchase ? 'Productos' : 'Servicios'}
          </h2>
          <div style={{ display: 'flex', gap: '12px' }}>
            {canStatus && requirement.total_detalles > 0 && (
              <button
                type="button"
                className="button button--secondary"
                disabled={alreadyComplete}
                onClick={(event) => { setConfirmTrigger(event.currentTarget); setConfirmOpen(true) }}
              >
                <Icon name="check" />
                {isPurchase ? ' Marcar todo como entregado' : ' Marcar todo como completado'}
              </button>
            )}
            {/* Con muchas líneas conviene leer sólo el requerimiento y su lista:
                el panel ocupa la pantalla sin cambiar nada de su contenido. */}
            {requirement.detalles.length > 0 && (
              <button
                type="button"
                className="button button--secondary requirement-detail-maximize"
                aria-pressed={maximized}
                onClick={() => setMaximized((value) => !value)}
              >
                <Icon name={maximized ? 'collapse' : 'expand'} />
                {maximized ? ' Restaurar' : ' Maximizar'}
              </button>
            )}
          </div>
        </div>

        {requirement.detalles.length === 0 ? (
          <EmptyState
            icon="orders"
            title={isPurchase ? 'Sin productos' : 'Sin servicios'}
            message="Este requerimiento todavía no tiene líneas registradas."
            action={canEdit
              ? <Link className="button button--primary" to={`/requirements/${requirement.id}/edit`}>Agregar líneas</Link>
              : undefined}
          />
        ) : (
          <div className="data-table-scroll">
            <table className={`data-table requirement-detail-table ${isPurchase ? 'is-purchase' : 'is-service'}`}>
              <thead>
                <tr>
                  <th scope="col" className="requirement-detail-table__order">#</th>
                  <th scope="col">{isPurchase ? 'Producto' : 'Servicio'}</th>
                  <th scope="col">{isPurchase ? 'Especificación' : 'Alcance'}</th>
                  {isPurchase && <th scope="col" className="col-num">Cantidad</th>}
                  {isPurchase && <th scope="col">Unidad</th>}
                  <th scope="col" className="col-status">Estado</th>
                </tr>
              </thead>
              <tbody>
                {requirement.detalles.map((detalle, index) => (
                  <tr key={detalle.id}>
                    <th scope="row" className="requirement-detail-table__order">{index + 1}</th>
                    <td title={detalle.nombre}>{detalle.nombre}</td>
                    <td title={detalle.descripcion ?? undefined}>{detalle.descripcion || '—'}</td>
                    {isPurchase && <td className="col-num">{detalle.cantidad ?? '—'}</td>}
                    {isPurchase && <td>{detalle.unidad || '—'}</td>}
                    <td className="col-status">
                      {canStatus ? (
                        <label className="toolbar-select">
                          <span className="sr-only">Estado de {detalle.nombre}</span>
                          <select
                            value={detalle.estatus}
                            disabled={busyDetail === detalle.id}
                            onChange={(event) => void changeStatus(
                              detalle.id, event.target.value as RequirementDetailStatus,
                            )}
                          >
                            {DETAIL_STATUSES[requirement.tipo].map((status) => (
                              <option key={status} value={status}>{STATUS_LABELS[status]}</option>
                            ))}
                          </select>
                          <Icon name="chevronDown" />
                        </label>
                      ) : (
                        <StatusBadge status={STATUS_LABELS[detalle.estatus]} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {confirmOpen && (
        <Modal
          onClose={() => setConfirmOpen(false)}
          returnFocus={confirmTrigger}
          busy={completing}
          labelledBy="requirement-complete-title"
        >
          <header className="workspace-modal__header">
            <h2 id="requirement-complete-title">
              {isPurchase ? 'Marcar todo como entregado' : 'Marcar todo como completado'}
            </h2>
          </header>
          <div className="workspace-modal__body">
            <p className="panel-note">
              Se cambiará el estado de {requirement.total_detalles}
              {isPurchase ? ' producto(s)' : ' servicio(s)'} a
              {' '}<strong>{STATUS_LABELS[finalStatus]}</strong>.
            </p>
            <p className="panel-note">
              El requerimiento pasará a <strong>Completado</strong>.
            </p>
          </div>
          <footer className="workspace-modal__footer">
            <button
              type="button"
              className="button button--secondary"
              disabled={completing}
              onClick={() => setConfirmOpen(false)}
            >Cancelar</button>
            <button
              type="button"
              className="button button--primary"
              disabled={completing}
              onClick={() => void confirmComplete()}
            >{completing ? 'Aplicando…' : 'Confirmar'}</button>
          </footer>
        </Modal>
      )}
      {deleteOpen && (
        <Modal
          onClose={() => setDeleteOpen(false)}
          returnFocus={deleteTrigger}
          busy={deleting}
          labelledBy="requirement-delete-title"
        >
          <header className="workspace-modal__header">
            <h2 id="requirement-delete-title">Eliminar requerimiento</h2>
          </header>
          <div className="workspace-modal__body">
            <p className="panel-note">
              Se eliminará <strong>{requirement.numero}</strong> y sus
              {' '}{requirement.total_detalles} línea(s) de detalle.
            </p>
            <p className="settings-form-error" role="alert">
              Esta acción no se puede deshacer.
            </p>
          </div>
          <footer className="workspace-modal__footer">
            <button
              type="button"
              className="button button--secondary"
              disabled={deleting}
              onClick={() => setDeleteOpen(false)}
            >Cancelar</button>
            <button
              type="button"
              className="button button--danger"
              disabled={deleting}
              onClick={() => void confirmDelete()}
            >{deleting ? 'Eliminando…' : 'Eliminar definitivamente'}</button>
          </footer>
        </Modal>
      )}
    </article>
  )
}
