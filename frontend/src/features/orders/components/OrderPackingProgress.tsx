import { useEffect, useRef, useState, type ReactNode } from 'react'
import { OrderMotionIcon } from './OrderMotionIcon'
import { AnimatedNumber } from '../../../shared/ui/AnimatedNumber'
import { Modal } from '../../../shared/ui/Modal'
import { Icon } from '../../../shared/ui/Icon'
import { useCan } from '../../../shared/session'
import { BUSINESS_TIME_ZONE, businessDayKey } from '../../../shared/businessTime'
import { preparePhotoReportDocument } from '../../reports/photoReportDocument'
import { ApiErrorState, EmptyState, SkeletonTable } from '../../../shared/ui/PageState'
import { OrderProgressAccessPanel } from '../../production/components/OrderProgressAccessPanel'
import { formatProgressNumber as format } from '../../production/components/PackingProgressBars'
import {
  downloadProgressReport, getPackingProgress, plantDate, progressDocument, stateLabels,
  type PackingProgress, type PieceState, type ProgressChange, type ProgressLastSaved, type ProgressSummary, type SharedProgressRow,
} from '../../production/packingProgress'
import type { WorkspaceLot } from '../types'

const sheetStates: PieceState[] = ['pending', 'enabled', 'process', 'ready', 'galvanized', 'complete']
const groups = [
  ['pending', 'Pendiente'], ['fabrication', 'Fabricación'], ['ready', 'Listo'],
  ['galvanized', 'Galvanizado'], ['complete', 'Completo'],
] as const
const quantities = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: true })
const kilograms = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true })
// Leyenda de estados igual a la plantilla TSM-PR-FOR-01.
const stateLegend: Array<[PieceState, string]> = [
  ['pending', 'Material que aún no se ha habilitado o que no está disponible.'],
  ['enabled', 'Material habilitado en tronzadora o cizalla.'],
  ['process', 'Material en trazado, perforación, armado, soldadura, codificación o limpieza.'],
  ['ready', 'Fabricado en fierro negro, pendiente de enviar a galvanizado.'],
  ['galvanized', 'Elementos enviados a galvanizar, pendientes de retorno.'],
  ['complete', 'Elementos que regresaron del galvanizado o terminados sin requerir ese proceso.'],
]
const sections = { MASTILES: 'Mástiles', EEMM_CERCO: 'EEMM y cerco', OTROS: 'Otros elementos' } as const
const savedClock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: BUSINESS_TIME_ZONE })
const dayLabel = (day: string) => day.split('-').reverse().join('/')

/** «a las 16:05», o «el 02/12/2026 a las 08:10» si se guardó otro día que el del avance. */
function savedMoment(at: string, workDate: string) {
  const day = businessDayKey(at)
  if (!day) return ''
  const time = `a las ${savedClock.format(new Date(at))}`
  return day === workDate ? time : `el ${dayLabel(day)} ${time}`
}

/** «último cambio: 1ET-5 de Habilitado a En proceso (2 und.) y 3 códigos más». */
function changeText(change?: ProgressChange | null) {
  if (!change) return ''
  const more = change.codes > 1 ? ` y ${change.codes - 1} ${change.codes === 2 ? 'código más' : 'códigos más'}` : ''
  return ` · último cambio: ${change.code} de ${stateLabels[change.from] ?? change.from} a ${stateLabels[change.to] ?? change.to} (${format(change.quantity, 0)} und.)${more}`
}

/** Cuándo se guardó por última vez el avance del lote (publicado y borrador) y qué cambió, para la OT y su enlace. */
export function ProgressSaveStatus({ saved }: { saved?: ProgressLastSaved | null }) {
  const published = saved?.published
  const draft = saved?.draft
  if (!published && !draft) return null
  return <ul className="ot-progress__saved" aria-label="Último guardado del avance">
    {published && <li>
      <i className="ot-progress__saved-mark ot-progress__saved-mark--published" aria-hidden="true" />
      <strong>{published.kind === 'reconcile' ? 'Revisión del packing list' : 'Avance del día'} {dayLabel(published.date)}</strong>
      {' '}<span>guardado {savedMoment(published.at, published.date)}{published.user ? ` por ${published.user}` : ''}{changeText(published.change)}</span>
    </li>}
    {draft && <li>
      <i className="ot-progress__saved-mark ot-progress__saved-mark--draft" aria-hidden="true" />
      <strong>Borrador del {dayLabel(draft.date)}</strong>
      {' '}<span>guardado {savedMoment(draft.at, draft.date)}{changeText(draft.change)} · aún sin cerrar la jornada</span>
    </li>}
  </ul>
}

function searchText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es')
}

function packingSection(row: SharedProgressRow): keyof typeof sections {
  if (row.section) return row.section
  const text = searchText(`${row.location} ${row.description}`)
  if (/\b(?:eemm|cercos?)\b/.test(text)) return 'EEMM_CERCO'
  if (/\bmastil(?:es)?\b/.test(text)) return 'MASTILES'
  return 'OTROS'
}

function formatMetric(value: number, pieces: boolean) {
  return (pieces ? quantities : kilograms).formatToParts(value)
    .map(part => part.type === 'group' ? '\u00a0' : part.value).join('')
}

function LotSummary({ name, summary, review }: { name: string; summary: ProgressSummary; review?: ReactNode }) {
  const states = groups.flatMap(([key, label]) => {
    const measure = summary.groups[key]
    return measure ? [{ key, label, measure }] : []
  })
  return <aside className="ot-progress__summary" aria-label="Resumen del lote">
    <div className="ot-progress__summary-heading"><h3>Resumen del lote</h3>{review}</div>
    <p>{name}</p>
    {(['quantity', 'weight'] as const).map(metric => {
      const pieces = metric === 'quantity'
      const unit = pieces ? 'und.' : 'kg'
      const total = summary[metric]
      const share = `${metric}_percent` as const
      return <section className="ot-progress__metric" key={metric}>
        <div className="ot-progress__metric-heading">
          <h4>{pieces ? 'Por cantidad de piezas' : 'Por peso del lote'}</h4>
          <strong>{total === null ? 'S/D' : <><AnimatedNumber value={total} format={value => formatMetric(value, pieces)} /> {unit}</>}</strong>
        </div>
        {total !== null && <>
          <div className="ot-progress__meter" aria-hidden="true">
            {states.map(({ key, measure }) => <span key={key} className={`ot-progress__swatch--${key}`}
              style={{ width: `${measure[share] ?? 0}%` }} />)}
          </div>
          <dl className="ot-progress__legend">
            {states.map(({ key, label, measure }) => <div key={key}>
              <dt><i className={`ot-progress__swatch--${key}`} aria-hidden="true" />{label}</dt>
              <dd>
                <span>{measure[metric] === null ? 'S/D' : <><AnimatedNumber value={measure[metric]} format={value => formatMetric(value, pieces)} />{pieces ? '' : ' kg'}</>}</span>
                <span className="ot-progress__legend-percent">{measure[share] === null ? '—' : <><AnimatedNumber value={measure[share]} format={value => format(value, 1)} /> %</>}</span>
              </dd>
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

export function OrderPackingSheet({ rows, summary, name, review, structures }: {
  rows: SharedProgressRow[]; summary: ProgressSummary; name: string; review?: ReactNode; structures?: number | null
}) {
  const [search, setSearch] = useState('')
  const query = searchText(search.trim())
  const sectioned = rows.map(row => ({ row, section: packingSection(row) }))
  const matches = sectioned.filter(({ row, section }) =>
    [row.code, row.description, row.location, section === 'OTROS' ? '' : sections[section]]
      .some(value => searchText(value).includes(query)),
  )
  const grouped = sectioned.some(({ section }) => section !== 'OTROS')
  const scale = structures && structures > 1 ? structures : null
  const states = sheetStates
  return <><div className="ot-progress__layout">
    <section className="ot-progress__sheet" aria-label="Avance por código">
      <div className="ot-progress__sheet-heading">
        <h3>Avance por código</h3>
        <label className="ot-progress__search">
          <OrderMotionIcon name="search" />
          <input type="search" aria-label="Buscar código o pieza" placeholder="Buscar código o pieza" value={search}
            onChange={event => setSearch(event.target.value)} />
        </label>
      </div>
      {matches.length > 0 ? <div className="ot-progress__table-scroll" role="region" aria-label="Tabla de avance por código" tabIndex={0}>
        <table className="ot-progress__table">
          <thead><tr>
            <th scope="col">Código</th><th scope="col">Descripción</th><th scope="col">Ubicación</th>
            {scale && <th scope="col" title="Piezas y peso por estructura">×1</th>}
            <th scope="col" title={scale ? `Piezas y peso para ${scale} estructuras` : undefined}>{scale ? `×${scale}` : 'Total'}</th>
            {states.map(state => <th key={state} scope="col">{stateLabels[state]}</th>)}
          </tr></thead>
          {(Object.keys(sections) as (keyof typeof sections)[]).map(section => {
            const entries = matches.filter(match => match.section === section)
            if (!entries.length) return null
            return <tbody key={section}>
              {grouped && <tr className="ot-progress__table-group"><th scope="rowgroup" colSpan={4 + Number(Boolean(scale)) + states.length}>
                {sections[section]} <span>{entries.length} {entries.length === 1 ? 'código' : 'códigos'}</span>
              </th></tr>}
              {entries.map(({ row }) => {
                const canDivide = scale && row.quantity % scale === 0
                return <tr key={row.id}>
                  <th scope="row">{row.code}</th><td>{row.description || '—'}</td><td>{row.location || '—'}</td>
                  {scale && <td className="ot-progress__table-quantity" title={canDivide ? undefined : 'El total no se divide en cantidades enteras por estructura'}>
                    {canDivide ? format(row.quantity / scale, 0) : '—'}
                    {canDivide && row.weight !== null && <small>{format(Number(row.weight) / scale, 2)} kg</small>}
                  </td>}
                  <td className={scale ? 'ot-progress__table-quantity' : undefined}>{format(row.quantity, 0)}
                    {scale && row.weight !== null && <small>{format(row.weight, 2)} kg</small>}
                  </td>
                  {states.map(state => <td key={state}>{row.counts[state] > 0
                    ? <span className={`ot-progress__count ot-progress__count--${state}`}>{format(row.counts[state], 0)}</span> : '—'}</td>)}
                </tr>
              })}
            </tbody>
          })}
        </table>
      </div> : <p className="ot-progress__empty">{rows.length ? 'No hay códigos que coincidan con la búsqueda.' : 'Este lote no tiene códigos incluidos en el avance.'}</p>}
      {rows.length > 0 && <p className="ot-progress__result" role="status">{matches.length} de {rows.length} {rows.length === 1 ? 'código' : 'códigos'}</p>}
    </section>
    <LotSummary name={name} summary={summary} review={review} />
  </div>
  <section className="ot-progress__states" aria-labelledby="ot-progress-states-title">
    <h3 id="ot-progress-states-title">Leyenda de estados</h3>
    <dl>
      {stateLegend.map(([state, text]) => <div key={state}>
        <dt><i className={`ot-progress__dot ot-progress__dot--${state}`} aria-hidden="true" />{stateLabels[state]}</dt>
        <dd>{text}</dd>
      </div>)}
    </dl>
  </section></>
}

export function OrderPackingProgress({ orderId, lots, productionAction, review }: {
  orderId: number; lots: WorkspaceLot[]; productionAction?: ReactNode; review: ReactNode
}) {
  const [lotId, setLotId] = useState<number | null>(null)
  const [cut, setCut] = useState('')
  const [retry, setRetry] = useState(0)
  const [response, setResponse] = useState<{ key: string; data?: PackingProgress; error?: Error } | null>(null)
  const lot = lots.find(item => item.id === lotId) ?? lots[0]
  const selectedId = lot?.id
  const key = `${orderId}:${selectedId}:${cut}:${retry}`
  const current = response?.key === key ? response : null
  const data = current?.data
  const latest = data?.history[0]?.date
  // Informe de avance en el formato TSM-PR-FOR-01, listo para imprimir o guardar como PDF.
  const canReport = useCan('reports.generate')
  const [exporting, setExporting] = useState<'report' | 'manual' | null>(null)
  const [exportError, setExportError] = useState('')
  const documentUrls = useRef<string[]>([])
  useEffect(() => () => documentUrls.current.forEach(url => URL.revokeObjectURL(url)), [])

  async function downloadReport() {
    if (selectedId === undefined) return
    setExporting('report'); setExportError('')
    try {
      const { blob, name } = await downloadProgressReport(orderId, selectedId, cut)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = name
      document.body.append(anchor); anchor.click(); anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) {
      setExportError(reason instanceof Error ? reason.message : 'No se pudo generar el informe.')
    } finally { setExporting(null) }
  }

  async function exportReport(manual: boolean) {
    if (selectedId === undefined) return
    const target = window.open('', '_blank')
    setExporting(manual ? 'manual' : 'report'); setExportError('')
    try {
      const result = await progressDocument(orderId, selectedId, manual, cut)
      const url = URL.createObjectURL(new Blob([preparePhotoReportDocument(result.data.html_report)], { type: 'text/html;charset=utf-8' }))
      documentUrls.current.push(url)
      if (target) target.location.href = url
      else throw new Error('Permite abrir ventanas emergentes para ver el informe.')
    } catch (reason) {
      target?.close()
      setExportError(reason instanceof Error ? reason.message : 'No se pudo preparar el informe.')
    } finally { setExporting(null) }
  }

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

  return <section className="ot-progress" aria-labelledby="ot-packing-title">
    <div className="ot-progress__toolbar">
      <h2 id="ot-packing-title">Packing list</h2>
      {lot && <>
        <select aria-label="Lote" value={lot.id} onChange={event => {
          setLotId(Number(event.target.value))
          setCut('')
        }}>
          {lots.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <label className="ot-progress__cut"><span>Corte</span>
          <input type="date" aria-label="Fecha de corte" max={plantDate()} value={cut || latest || ''}
            onChange={event => setCut(event.target.value)} />
        </label>
        {cut && <button type="button" className="button button--secondary" onClick={() => setCut('')}>Último avance</button>}
        {canReport && data?.exists_at_date && <div className="ot-progress__export" role="group" aria-label="Informe de avance">
          <button type="button" className="button button--primary" disabled={exporting !== null} onClick={() => void downloadReport()}
            title="Informe general de avance (TSM-PR-FOR-01) del lote y corte elegidos">
            <Icon name="download" />{exporting === 'report' ? 'Generando…' : 'Generar reporte'}</button>
          <button type="button" className="button button--secondary" disabled={exporting !== null} onClick={() => void exportReport(true)}
            title="Hoja con los estados en blanco para llenar en planta">
            <Icon name="document" />{exporting === 'manual' ? 'Preparando…' : 'Hoja a mano'}</button>
        </div>}
      </>}
      {exportError && <p className="field__hint" role="alert">{exportError}</p>}
      {!data?.exists_at_date && review}
    </div>
    {data && <ProgressSaveStatus saved={data.last_saved} />}
    {!lot ? <EmptyState icon="table" title="Sin packing lists" message="Esta OT todavía no tiene un packing list registrado." action={productionAction} />
      : current?.error ? <ApiErrorState error={current.error} retry={() => setRetry(value => value + 1)} />
        : !data ? <SkeletonTable rows={5} />
          : !data.exists_at_date ? <EmptyState icon="activity" title={cut ? 'Sin avance para este corte' : 'Avance pendiente de confirmar'}
            message={cut ? 'Elige una fecha posterior para consultar el avance de este lote.' : 'El avance aparecerá cuando se confirme el control de este packing list.'}
            action={cut ? undefined : productionAction} />
            : <OrderPackingSheet key={lot.id} rows={data.rows.filter(row => row.included)} summary={data.summary} name={lot.name}
              structures={data.structures} review={review} />}
  </section>
}

export function OrderShareAction({ orderId }: { orderId: number }) {
  const [shareTrigger, setShareTrigger] = useState<HTMLButtonElement | null>(null)

  return <>
    <button type="button" className="button button--secondary ot-workspace__icon-action"
      aria-label="Compartir OT" title="Compartir OT" aria-haspopup="dialog" aria-expanded={Boolean(shareTrigger)}
      onClick={event => setShareTrigger(event.currentTarget)}><OrderMotionIcon name="link" /></button>
    {shareTrigger && <Modal label="Compartir OT" returnFocus={shareTrigger} onClose={() => setShareTrigger(null)} closeOnBackdrop dialogClassName="ot-progress__share-dialog">
      <OrderProgressAccessPanel orderId={orderId} onClose={() => setShareTrigger(null)} />
    </Modal>}
  </>
}
