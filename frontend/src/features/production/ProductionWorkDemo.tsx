import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getJson } from '../../shared/api/client'
import { Icon } from '../../shared/ui/Icon'
import { ExecutionPanel } from './components/ExecutionPanel'

export function ProductionWorkDemo() {
  const [items, setItems] = useState<Array<{ id: number; label: string }>>([])
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    getJson<{ data: Array<{ id: number; label: string }> }>('/api/v1/production/local-demo', controller.signal)
      .then((result) => { setItems(result.data); setSelected(result.data[0]?.id || 0) })
      .catch(() => { if (!controller.signal.aborted) setError('Esta vista está disponible únicamente en la demo local.') })
    return () => controller.abort()
  }, [])
  return <article className="page-stack work-demo">
    <header><Link className="button button--secondary work-demo-back" to="/labor/photos"><Icon name="back" />Volver a fotografías</Link><h1 className="page-title">Fabricación · Demo local</h1><p>Datos inventados · Dos packing lists de DEMO-0001. Las fechas pertenecen al elemento; las horas permanecen en el tareo.</p></header>
    {error && <p role="alert">{error}</p>}
    {!!items.length && <label className="work-demo-picker">Elemento y packing list <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>{items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}
    {!!selected && <ExecutionPanel key={selected} progressId={selected} onChanged={() => undefined} onClose={() => { window.location.href = '/labor/photos' }} />}
  </article>
}
