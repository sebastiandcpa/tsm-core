import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiClientError } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { ApiErrorState, LoadingState } from '../../shared/ui/PageState'
import { createOrder, getOrder, updateOrder, type OrderMutationPayload } from './api'

const emptyForm: OrderMutationPayload = {
  ot: '', cliente: '', descripcion: '', fecha_iniciado: '', fecha_termino: '', estado: 'No Empezado',
}

export function OrderFormPage({ mode }: { mode: 'create' | 'edit' }) {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const [form, setForm] = useState<OrderMutationPayload>(emptyForm)
  const [loading, setLoading] = useState(mode === 'edit')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiClientError | Error | null>(null)

  useEffect(() => {
    if (mode !== 'edit') return
    const id = Number(orderId)
    const controller = new AbortController()
    getOrder(id, controller.signal).then((order) => setForm({
      ot: order.number, cliente: order.client || '', descripcion: order.description || '',
      fecha_iniciado: order.dates.start || '', fecha_termino: order.dates.end || '',
      estado: order.status || 'No Empezado', expected_version: order.version,
    })).catch((reason: unknown) => {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason : new Error('No se pudo cargar la OT.'))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [mode, orderId])

  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError(null)
    try {
      const response = mode === 'create' ? await createOrder(form) : await updateOrder(Number(orderId), form)
      navigate(`/orders/${response.data.id}`, { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('No se pudo guardar la OT.'))
    } finally { setSaving(false) }
  }

  if (loading) return <LoadingState label="Cargando orden de trabajo" />
  return <section className="page order-form-page" aria-labelledby="order-form-title">
    <header className="page-header"><div><Link className="back-link" to={mode === 'edit' ? `/orders/${orderId}` : '/orders'}><Icon name="back" /> Volver</Link><h1 className="page-title" id="order-form-title">{mode === 'create' ? 'Nueva OT' : 'Editar OT'}</h1><p className="page-subtitle">Información general de la orden de trabajo</p></div></header>
    {error && <ApiErrorState error={error} />}
    <form className="surface order-form" onSubmit={submit}>
      <div className="field"><label htmlFor="order-code">Código OT</label><input id="order-code" required maxLength={50} value={form.ot} disabled={mode === 'edit'} onChange={(event) => setForm({ ...form, ot: event.target.value.toUpperCase() })} /></div>
      <div className="field"><label htmlFor="order-client">Cliente</label><input id="order-client" required maxLength={100} value={form.cliente} onChange={(event) => setForm({ ...form, cliente: event.target.value })} /></div>
      <div className="field order-form__wide"><label htmlFor="order-description">Estructura / descripción</label><textarea id="order-description" rows={4} maxLength={5000} value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} /></div>
      <div className="field"><label htmlFor="order-start">Fecha de inicio</label><input id="order-start" type="date" required value={form.fecha_iniciado} onChange={(event) => setForm({ ...form, fecha_iniciado: event.target.value })} /></div>
      <div className="field"><label htmlFor="order-end">Fecha de término</label><input id="order-end" type="date" required min={form.fecha_iniciado || undefined} value={form.fecha_termino} onChange={(event) => setForm({ ...form, fecha_termino: event.target.value })} /></div>
      <div className="field"><label htmlFor="order-state">Estado</label><select id="order-state" value={form.estado} onChange={(event) => setForm({ ...form, estado: event.target.value })}><option>No Empezado</option><option>En Proceso</option><option>Terminado</option></select></div>
      <footer className="order-form__actions"><Link className="button button--secondary" to={mode === 'edit' ? `/orders/${orderId}` : '/orders'}>Cancelar</Link><button className="button button--primary" disabled={saving}>{saving ? 'Guardando…' : mode === 'create' ? 'Crear OT' : 'Guardar cambios'}</button></footer>
    </form>
  </section>
}
