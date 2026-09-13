import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import { createOrder, getOrder, updateOrder, type OrderMutationPayload } from './api'
import { orderEditPath, orderPath, useOrderRef } from './orderRef'

const emptyForm: OrderMutationPayload = {
  ot: '', cliente: '', descripcion: '', fecha_iniciado: '', fecha_termino: '', estado: 'No Empezado',
}

/**
 * En modo edición la URL trae el número de OT, no la clave interna: se
 * resuelve antes de montar el formulario, igual que en el resto de pantallas
 * de una OT.
 */
export function OrderFormPage({ mode }: { mode: 'create' | 'edit' }) {
  if (mode === 'create') return <OrderForm mode="create" orderId={null} orderRef="" />
  return <OrderEditForm />
}

function OrderEditForm() {
  const { id, error, retry, reference } = useOrderRef(orderEditPath)
  if (error) return <ApiErrorState error={error} retry={retry} />
  if (id === null) return <LoadingState label="Cargando orden de trabajo" />
  return <OrderForm key={id} mode="edit" orderId={id} orderRef={reference} />
}

function OrderForm({ mode, orderId, orderRef }: {
  mode: 'create' | 'edit'
  orderId: number | null
  orderRef: string
}) {
  const navigate = useNavigate()
  const [form, setForm] = useState<OrderMutationPayload>(emptyForm)
  // Las fechas tal como se cargaron. Sin ellas no hay forma de distinguir
  // «abrió el formulario y guardó» de «movió el compromiso», y es justo esa
  // diferencia la que decide si hace falta explicar el cambio.
  const [loadedDates, setLoadedDates] = useState({ start: '', end: '' })
  const [loading, setLoading] = useState(mode === 'edit')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiClientError | Error | null>(null)

  useEffect(() => {
    if (mode !== 'edit' || orderId === null) return
    const id = orderId
    const controller = new AbortController()
    getOrder(id, controller.signal).then((order) => {
      setForm({
        ot: order.number, cliente: order.client || '', descripcion: order.description || '',
        fecha_iniciado: order.dates.start || '', fecha_termino: order.dates.end || '',
        estado: order.status || 'No Empezado', expected_version: order.version,
        doc_tipo: order.origin?.doc_tipo || '',
        doc_numero: order.origin?.doc_numero || '',
        doc_fecha_emision: order.origin?.doc_fecha_emision || '',
        area_responsable: order.origin?.area_responsable || '',
        lugar_entrega: order.origin?.lugar_entrega || '',
      })
      setLoadedDates({ start: order.dates.start || '', end: order.dates.end || '' })
    }).catch((reason: unknown) => {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason : new Error('No se pudo cargar la OT.'))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [mode, orderId])

  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError(null)
    try {
      const response = mode === 'create' ? await createOrder(form) : await updateOrder(orderId as number, form)
      // La URL oficial de una OT es su número, también recién creada.
      navigate(orderPath(response.data.number), { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo guardar la OT.'))
    } finally { setSaving(false) }
  }

  const startMoved = mode === 'edit' && form.fecha_iniciado !== loadedDates.start
  const endMoved = mode === 'edit' && form.fecha_termino !== loadedDates.end
  const datesMoved = startMoved || endMoved

  if (loading) return <LoadingState label="Cargando orden de trabajo" />
  return <section className="page order-form-page" aria-labelledby="order-form-title">
    <header className="page-header"><div><Link className="back-link" to={mode === 'edit' ? orderPath(orderRef) : '/orders'}><Icon name="back" /> Volver</Link><h1 className="page-title" id="order-form-title">{mode === 'create' ? 'Nueva OT' : 'Editar OT'}</h1><p className="page-subtitle">Información general de la orden de trabajo</p></div></header>
    {error && <ApiErrorState error={error} />}
    <form className="surface order-form" onSubmit={submit}>
      <div className="field"><label htmlFor="order-code">Código OT</label><input id="order-code" type="text" required maxLength={50} value={form.ot} disabled={mode === 'edit'} onChange={(event) => setForm({ ...form, ot: event.target.value.toUpperCase() })} /></div>
      <div className="field"><label htmlFor="order-client">Cliente</label><input id="order-client" type="text" required maxLength={100} value={form.cliente} onChange={(event) => setForm({ ...form, cliente: event.target.value })} /></div>
      <div className="field order-form__wide"><label htmlFor="order-description">Estructura / descripción</label><textarea id="order-description" rows={4} maxLength={5000} value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} /></div>
      <div className="field"><label htmlFor="order-start">Fecha de inicio</label><input id="order-start" type="date" required value={form.fecha_iniciado} onChange={(event) => setForm({ ...form, fecha_iniciado: event.target.value })} /></div>
      <div className="field"><label htmlFor="order-end">Fecha de término</label><input id="order-end" type="date" required min={form.fecha_iniciado || undefined} value={form.fecha_termino} onChange={(event) => setForm({ ...form, fecha_termino: event.target.value })} /></div>
      <fieldset className="order-form__origin order-form__wide">
        <legend>Documento de origen</legend>
        <p className="field__hint">Lo que declara el papel que originó la OT. Opcional: si todavía no lo tienes a mano, una edición posterior completa lo que falte.</p>
        <div className="order-form__origin-grid">
          <div className="field"><label htmlFor="order-doc-type">Tipo</label><input id="order-doc-type" type="text" maxLength={40} placeholder="ORDEN DE TRABAJO" value={form.doc_tipo || ''} onChange={(event) => setForm({ ...form, doc_tipo: event.target.value })} /></div>
          <div className="field"><label htmlFor="order-doc-number">Número</label><input id="order-doc-number" type="text" maxLength={80} value={form.doc_numero || ''} onChange={(event) => setForm({ ...form, doc_numero: event.target.value })} /></div>
          <div className="field"><label htmlFor="order-doc-date">Fecha de emisión</label><input id="order-doc-date" type="date" value={form.doc_fecha_emision || ''} onChange={(event) => setForm({ ...form, doc_fecha_emision: event.target.value })} /></div>
          <div className="field"><label htmlFor="order-area">Área responsable</label><input id="order-area" type="text" maxLength={60} placeholder="PRODUCCIÓN" value={form.area_responsable || ''} onChange={(event) => setForm({ ...form, area_responsable: event.target.value })} /></div>
          <div className="field"><label htmlFor="order-delivery">Lugar de entrega</label><input id="order-delivery" type="text" maxLength={120} value={form.lugar_entrega || ''} onChange={(event) => setForm({ ...form, lugar_entrega: event.target.value })} /></div>
        </div>
      </fieldset>
      <div className="field"><label htmlFor="order-state">Estado</label><select id="order-state" value={form.estado} onChange={(event) => setForm({ ...form, estado: event.target.value })}><option>No Empezado</option><option>En Proceso</option><option>Terminado</option></select></div>
      {datesMoved && <div className="field order-form__wide order-form__reason">
        <label htmlFor="order-reason">{endMoved ? 'Motivo de la reprogramación' : 'Motivo del cambio de fecha'}</label>
        <textarea id="order-reason" rows={2} required maxLength={2000} value={form.motivo || ''} placeholder={endMoved ? 'Por ejemplo: ampliación de alcance autorizada por el cliente.' : 'Por ejemplo: corrección de la fecha transcrita del documento.'} onChange={(event) => setForm({ ...form, motivo: event.target.value })} />
        <p className="field__hint">{endMoved
          ? `Se guarda junto a la fecha anterior (${loadedDates.end || 'sin fecha'}), de modo que el compromiso original siga siendo consultable.`
          : `Se guarda junto a la fecha anterior (${loadedDates.start || 'sin fecha'}).`}</p>
      </div>}
      <footer className="order-form__actions"><Link className="button button--secondary" to={mode === 'edit' ? orderPath(orderRef) : '/orders'}>Cancelar</Link><button className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : mode === 'create' ? 'Crear OT' : 'Guardar cambios'}</button></footer>
    </form>
  </section>
}
