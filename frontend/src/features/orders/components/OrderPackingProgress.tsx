import { useEffect, useState, type ReactNode } from 'react'
import { getJson } from '../../../shared/api/client'
import { Icon } from '../../../shared/ui/Icon'
import { Modal } from '../../../shared/ui/Modal'
import { ApiErrorState, EmptyState, SkeletonTable } from '../../../shared/ui/PageState'
import { OrderProgressAccessPanel } from '../../production/components/OrderProgressAccessPanel'
import { formatProgressNumber as format } from '../../production/components/PackingProgressBars'
import {
  getPackingProgress, orderAccessPath, orderSharedPagePath, plantDate, stateLabels,
  type OrderProgressAccess, type PackingProgress, type PieceState, type ProgressSummary,
} from '../../production/packingProgress'
import type { WorkspaceLot } from '../types'

const sheetStates: PieceState[] = ['pending', 'enabled', 'process', 'ready', 'galvanized', 'complete']
const groups = [
  ['pending', 'Pendiente'], ['fabrication', 'Fabricación'], ['ready', 'Listo'],
  ['galvanized', 'Galvanizado'], ['complete', 'Completo'],
] as const
const quantities = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: true })
const kilograms = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true })

function formatMetric(value: number, pieces: boolean) {
  return (pieces ? quantities : kilograms).formatToParts(value)
    .map(part => part.type === 'group' ? '\u00a0' : part.value).join('')
}

function LotSummary({ name, summary }: { name: string; summary: ProgressSummary }) {
  const states = groups.flatMap(([key, label]) => {
    const measure = summary.groups[key]
    return measure && (key !== 'galvanized' && key !== 'complete' || measure.quantity > 0)
      ? [{ key, label, measure }] : []
  })
  return <aside className="ot-progress__summary" aria-label="Resumen del lote">
    <h3>Resumen del lote</h3>
    <p>{name}</p>
    {(['quantity', 'weight'] as const).map(metric => {
      const pieces = metric === 'quantity'
      const unit = pieces ? 'und.' : 'kg'
      const total = summary[metric]
      return <section className="ot-progress__metric" key={metric}>
        <div className="ot-progress__metric-heading">
          <h4>{pieces ? 'Por cantidad de piezas' : 'Por peso del lote'}</h4>
          <strong>{total === null ? 'S/D' : `${formatMetric(total, pieces)} ${unit}`}</strong>
        </div>
        {total !== null && <>
          <div className="ot-progress__meter" aria-hidden="true">
            {states.map(({ key, measure }) => <span key={key} className={`ot-progress__swatch--${key}`}
              style={{ width: `${measure[`${metric}_percent`] ?? 0}%` }} />)}
          </div>
          <dl className="ot-progress__legend">
            {states.map(({ key, label, measure }) => <div key={key}>
              <dt><i className={`ot-progress__swatch--${key}`} aria-hidden="true" />{label}</dt>
              <dd>{measure[metric] === null ? 'S/D' : `${formatMetric(measure[metric], pieces)}${pieces ? '' : ' kg'}`}</dd>
            </div>)}
          </dl>
        </>}
        {!pieces && !summary.coverage_complete && <p>
          {summary.missing_weight_codes} {summary.missing_weight_codes === 1 ? 'código sin peso registrado' : 'códigos sin peso registrado'}.
        </p>}
      </section>
    })}
  </aside>
}

function PackingSheet({ data, name, search, setSearch }: {
  data: PackingProgress; name: string; search: string; setSearch: (value: string) => void
}) {
  const rows = data.rows.filter(row => row.included)
  const query = search.trim().toLocaleLowerCase('es')
  const filtered = rows.filter(row => [row.code, row.description, row.location].some(value => value.toLocaleLowerCase('es').includes(query)))
  const states = sheetStates.filter(state => state !== 'galvanized' && state !== 'complete' || data.summary.states[state].quantity > 0)
  return <div className="ot-progress__layout">
    <section className="ot-progress__sheet" aria-label="Avance por código">
      <div className="ot-progress__sheet-heading">
        <h3>Avance por código</h3>
        <label className="ot-progress__search">
          <Icon name="search" />
          <input type="search" aria-label="Buscar código o pieza" placeholder="Buscar código o pieza" value={search}
            onChange={event => setSearch(event.target.value)} />
        </label>
      </div>
      {filtered.length > 0 ? <div className="ot-progress__table-scroll" role="region" aria-label="Tabla de avance por código" tabIndex={0}>
        <table className="ot-progress__table">
          <thead><tr>
            <th scope="col">Código</th><th scope="col">Descripción</th><th scope="col">Ubicación</th><th scope="col">Total</th>
            {states.map(state => <th key={state} scope="col">{stateLabels[state]}</th>)}
          </tr></thead>
          <tbody>{filtered.map(row => <tr key={row.id}>
            <th scope="row">{row.code}</th><td>{row.description || '—'}</td><td>{row.location || '—'}</td><td>{format(row.quantity, 0)}</td>
            {states.map(state => <td key={state}>{row.counts[state] > 0
              ? <span className={`ot-progress__count ot-progress__count--${state}`}>{format(row.counts[state], 0)}</span> : '—'}</td>)}
          </tr>)}</tbody>
        </table>
      </div> : <p className="ot-progress__empty">{rows.length ? 'No hay códigos que coincidan con la búsqueda.' : 'Este lote no tiene códigos incluidos en el avance.'}</p>}
      {rows.length > 0 && <p className="ot-progress__result" role="status">{filtered.length} de {rows.length} {rows.length === 1 ? 'código' : 'códigos'}</p>}
    </section>
    <LotSummary name={name} summary={data.summary} />
  </div>
}

export function OrderPackingProgress({ orderId, lots, canShare, productionAction }: {
  orderId: number; lots: WorkspaceLot[]; canShare: boolean; productionAction?: ReactNode
}) {
  const [lotId, setLotId] = useState<number | null>(null)
  const [cut, setCut] = useState('')
  const [search, setSearch] = useState('')
  const [retry, setRetry] = useState(0)
  const [shareTrigger, setShareTrigger] = useState<HTMLButtonElement | null>(null)
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copying' | 'copied'>('idle')
  const [response, setResponse] = useState<{ key: string; data?: PackingProgress; error?: Error } | null>(null)
  const lot = lots.find(item => item.id === lotId) ?? lots[0]
  const selectedId = lot?.id
  const key = `${orderId}:${selectedId}:${cut}:${retry}`
  const current = response?.key === key ? response : null
  const data = current?.data
  const latest = data?.history[0]?.date

  useEffect(() => {
    if (selectedId === undefined) return
    const controller = new AbortController()
    getPackingProgress(orderId, selectedId, cut, controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted) setResponse({ key, data })
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setResponse({ key, error })
      })
    return () => controller.abort()
  }, [key, orderId, selectedId, cut])

  async function copyLink(trigger: HTMLButtonElement) {
    setCopyStatus('copying')
    try {
      if (navigator.clipboard?.writeText) {
        const { data: access } = await getJson<{ data: OrderProgressAccess }>(orderAccessPath(orderId))
        if (access.active && access.token) {
          await navigator.clipboard.writeText(`${window.location.origin}${orderSharedPagePath}#${access.token}`)
          setCopyStatus('copied')
          return
        }
      }
    } catch {
      // Link settings let the user retry or select the URL if the clipboard is unavailable.
    }
    setCopyStatus('idle')
    setShareTrigger(trigger)
  }

  return <section className="ot-progress" aria-labelledby="ot-packing-title">
    <div className="ot-progress__toolbar">
      <h2 id="ot-packing-title">Packing list</h2>
      {lot && <>
        <select aria-label="Lote" value={lot.id} onChange={event => {
          setLotId(Number(event.target.value))
          setCut('')
          setSearch('')
        }}>
          {lots.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <label className="ot-progress__cut"><span>Corte</span>
          <input type="date" aria-label="Fecha de corte" max={plantDate()} value={cut || latest || ''}
            onChange={event => setCut(event.target.value)} />
        </label>
        {cut && <button type="button" className="button button--secondary" onClick={() => setCut('')}>Último avance</button>}
        {canShare && <div className="ot-progress__share">
          <button type="button" className="button button--secondary ot-progress__copy" disabled={copyStatus === 'copying'}
            onClick={event => void copyLink(event.currentTarget)}>
            <Icon name={copyStatus === 'copied' ? 'check' : 'external'} />
            <span aria-live="polite">{copyStatus === 'copied' ? 'Enlace copiado' : 'Copiar enlace'}</span>
          </button>
          <button type="button" className="button button--secondary ot-progress__share-settings" aria-label="Configurar enlace de la OT"
            title="Configurar enlace de la OT" disabled={copyStatus === 'copying'}
            onClick={event => { setCopyStatus('idle'); setShareTrigger(event.currentTarget) }}>
            <Icon name="chevronDown" />
          </button>
        </div>}
      </>}
    </div>
    {!lot ? <EmptyState icon="table" title="Sin packing lists" message="Esta OT todavía no tiene un packing list registrado." action={productionAction} />
      : current?.error ? <ApiErrorState error={current.error} retry={() => setRetry(value => value + 1)} />
        : !data ? <SkeletonTable rows={5} />
          : !data.exists_at_date ? <EmptyState icon="activity" title={cut ? 'Sin avance para este corte' : 'Avance pendiente de confirmar'}
            message={cut ? 'Elige una fecha posterior para consultar el avance de este lote.' : 'El avance aparecerá cuando se confirme el control de este packing list.'}
            action={cut ? undefined : productionAction} />
            : <PackingSheet data={data} name={lot.name} search={search} setSearch={setSearch} />}
    {shareTrigger && <Modal label="Compartir OT" returnFocus={shareTrigger} onClose={() => setShareTrigger(null)} closeOnBackdrop dialogClassName="ot-progress__share-dialog">
      <div className="ot-progress__dialog-actions">
        <button type="button" className="button button--secondary" aria-label="Cerrar" onClick={() => setShareTrigger(null)}><Icon name="close" /></button>
      </div>
      <OrderProgressAccessPanel orderId={orderId} />
    </Modal>}
  </section>
}
