import { useState, type CSSProperties } from 'react'
import type { OrderHeaderPresentation } from '../../features/orders/OrderWorkspacePage'
import { Icon } from '../../shared/ui/Icon'
import { ProgressBar } from '../../shared/ui/ProgressBar'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { EditorialHeader, type HeaderCoverController } from './EditorialHeader'
import './headerProposals.css'

export const HEADER_PROPOSALS = [
  { id: 'A', name: 'Franja', description: 'Identidad arriba. Un renglón de indicadores y avance a todo lo ancho.' },
  { id: 'B', name: 'Doble plano', description: 'La orden y sus acciones a la izquierda; la situación de producción a la derecha.' },
  { id: 'C', name: 'Tramos', description: 'El avance atraviesa la cabecera. Los elementos, lotes y personal se leen juntos.' },
  { id: 'D', name: 'Ficha lateral', description: 'Una ficha abierta para la orden y un índice vertical para sus indicadores.' },
  { id: 'E', name: 'Editorial', description: 'Tu referencia elegida: suministro y fotografía. Propuesta: el administrador elige la foto de esta OT.' },
] as const
export type HeaderProposal = typeof HEADER_PROPOSALS[number]['id']
export function readHeaderProposal(value: string | null): HeaderProposal {
  return HEADER_PROPOSALS.find(item => item.id === value)?.id || 'E'
}

export function HeaderProposalSelector({ value, onChange, onReplay }: {
  value: HeaderProposal; onChange: (value: HeaderProposal) => void; onReplay: () => void
}) {
  const [choice, setChoice] = useState(() => readSavedChoice())
  const [notice, setNotice] = useState('')
  const selected = HEADER_PROPOSALS.find(item => item.id === value)!
  function choose() {
    try {
      localStorage.setItem('tsm-preview-ot-header-choice', value)
      setChoice(value); setNotice(`Elegiste ${value} · ${selected.name}. Guardado solo en este navegador.`)
    } catch { setNotice('No se pudo guardar en este navegador. Puedes señalar la letra de tu elección.') }
  }
  return <section className="header-proposal-selector" aria-label="Plantillas de cabecera">
    <div className="header-proposal-selector__intro"><strong>Prueba la cabecera de tu OT</strong><span>Solo cambia esta zona. Tus secciones conservan su diseño.</span></div>
    <div className="header-proposal-selector__controls">
      <div className="header-proposal-selector__options" role="group" aria-label="Diseño de cabecera" style={{ '--selected-header': HEADER_PROPOSALS.findIndex(item => item.id === value), '--header-option-count': HEADER_PROPOSALS.length } as CSSProperties}>
        <span className="header-proposal-selector__selection" aria-hidden="true" />
        {HEADER_PROPOSALS.map(item => <button type="button" key={item.id} aria-pressed={item.id === value} onClick={() => onChange(item.id)}><b>{item.id}</b><span>{item.name}</span></button>)}
      </div>
      <div className="header-proposal-selector__utilities">
        <button className="button button--secondary" type="button" onClick={onReplay}><Icon name="refresh" /> Repetir movimiento</button>
        <button className="button button--primary" type="button" onClick={choose}><Icon name="check" /> {choice === value ? `Elegida ${value}` : 'Elegir esta cabecera'}</button>
      </div>
    </div>
    <p>{selected.description}</p><span className="header-proposal-selector__notice" role="status">{notice}</span>
  </section>
}
function readSavedChoice(): HeaderProposal | null {
  try { const value = localStorage.getItem('tsm-preview-ot-header-choice'); return value ? readHeaderProposal(value) : null } catch { return null }
}

function Identity({ data }: { data: OrderHeaderPresentation }) {
  return <div className="header-concept__identity">
    <div className="header-concept__title"><h1 id="order-title">{data.number}</h1><StatusBadge status={data.status} /></div>
    <p className="header-concept__client">{data.client}</p><p className="header-concept__description">{data.description}</p>
  </div>
}
function Start({ data }: { data: OrderHeaderPresentation }) {
  return <span className="header-concept__start"><Icon name="calendar" />{data.productionStart ? `Inicio de producción ${data.productionStart}` : 'Sin inicio de producción'}</span>
}
function Indicators({ data }: { data: OrderHeaderPresentation }) {
  return <dl className="header-concept__counts" aria-label="Indicadores de OT">
    <div><dt><Icon name="box" />Elementos</dt><dd><strong>{data.completed}</strong><span> / {data.total}</span></dd><small>Completados / total</small></div>
    <div><dt><Icon name="warehouse" />Lotes</dt><dd><strong>{data.lots ?? '—'}</strong></dd><small>{data.lots === null ? 'Datos no disponibles' : 'Registrados'}</small></div>
    <div><dt><Icon name="people" />Personal</dt><dd><strong>{data.personnel ?? '—'}</strong></dd><small>{data.personnel === null ? 'Datos no disponibles' : 'Asignado a la OT'}</small></div>
  </dl>
}
function Progress({ data, segmented = false }: { data: OrderHeaderPresentation; segmented?: boolean }) {
  return <div className={`header-concept__progress ${segmented ? 'header-concept__progress--segmented' : ''}`}>
    <div className="header-concept__progress-title"><span>Avance general</span><strong>{data.progress.toFixed(1)}<span>%</span></strong></div>
    <ProgressBar value={data.progress} label="Avance general" showLabel={false} />
    {segmented && <div className="header-concept__ruler" aria-hidden="true"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>}
  </div>
}

export function HeaderConcept({ data, variant, cover, canEditPhoto = false }: { data: OrderHeaderPresentation; variant: HeaderProposal; cover?: HeaderCoverController; canEditPhoto?: boolean }) {
  if (variant === 'E' && cover) return <EditorialHeader data={data} cover={cover} canEditPhoto={canEditPhoto} />
  const actions = <div className="header-concept__actions">{data.actions}</div>
  if (variant === 'A') return <header className="header-concept header-concept--A">
    <div className="header-concept__heading"><Identity data={data} />{actions}</div>
    <div className="header-concept__strip"><div className="header-concept__situation"><span>Estado actual</span><StatusBadge status={data.status} /><Start data={data} /></div><Indicators data={data} /></div>
    <Progress data={data} />
  </header>
  if (variant === 'B') return <header className="header-concept header-concept--B">
    <div className="header-concept__order"><Identity data={data} />{actions}</div>
    <div className="header-concept__board"><Progress data={data} /><Indicators data={data} /><div className="header-concept__situation"><span>Estado actual</span><StatusBadge status={data.status} /><Start data={data} /></div></div>
  </header>
  if (variant === 'C') return <header className="header-concept header-concept--C">
    <div className="header-concept__heading"><Identity data={data} />{actions}</div>
    <div className="header-concept__measurement"><div className="header-concept__situation"><span>Estado actual</span><StatusBadge status={data.status} /><Start data={data} /></div><Progress data={data} segmented /></div>
    <Indicators data={data} />
  </header>
  return <header className="header-concept header-concept--D">
    <div className="header-concept__record"><Identity data={data} /><div className="header-concept__situation"><span>Estado actual</span><StatusBadge status={data.status} /><Start data={data} /></div>{actions}</div>
    <div className="header-concept__index"><Progress data={data} /><Indicators data={data} /></div>
  </header>
}
