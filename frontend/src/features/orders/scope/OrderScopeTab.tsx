import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import { useCan } from '../../../shared/session'
import { Icon } from '../../../shared/ui/Icon'
import { ApiErrorNotice, LoadingState } from '../../../shared/ui/PageState'
import { RowActionMenu } from '../../../shared/ui/RowActionMenu'
import { SectionHeading } from '../../../shared/ui/SectionHeading'
import { OrderReader, type OrderReaderItem } from '../components/OrderReader'
import { productionOrderPath } from '../orderRef'
import { getOrderScope } from './api'
import {
  AssignSiteDialog,
  AssignTypeDialog,
  ClarifyScopeDialog,
  CreateStructuresDialog,
  EditStructureDialog,
  PrepareScopeDialog,
  RetireDialog,
  TemplateDialog,
  TypeDialog,
  formatQuantity,
  siteLabel,
  SiteDestinationDialog,
} from './ScopeDialogs'
import type { OrderScope, ScopeAlert, ScopeItem, ScopeStructure, ScopeSubOt, ScopeType } from './types'
import './scope.css'

type Dialog =
  | { kind: 'destination'; structure?: ScopeStructure }
  | { kind: 'prepare'; subOt: ScopeSubOt | null }
  | { kind: 'clarify'; item: ScopeItem; confirm: boolean }
  | { kind: 'structures'; itemId?: number }
  | { kind: 'site'; structures: ScopeStructure[] }
  | { kind: 'type'; structures: ScopeStructure[] }
  | { kind: 'edit'; structure: ScopeStructure }
  | { kind: 'retire-structure'; structure: ScopeStructure }
  | { kind: 'retire-scope'; item: ScopeItem }
  | { kind: 'type-edit'; type: ScopeType | null }
  | { kind: 'template'; type: ScopeType }

type Open = (dialog: Dialog, trigger: HTMLElement) => void

const STATE_LABEL: Record<ScopeItem['estado'], string> = {
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  RETIRADO: 'Retirado',
}

/** Filtro de la tabla de estructuras: todas, un tipo o las que no tienen tipo. */
type TypeFilter = 'all' | 'none' | number

function Alerts({ alerts }: { alerts: ScopeAlert[] }) {
  if (!alerts.length) return null
  return <ul className="scope-alerts">{alerts.map((alert) => (
    <li key={`${alert.code}-${alert.message}`} className={`scope-alerts__item scope-alerts__item--${alert.level}`}>
      <Icon name={alert.level === 'warning' ? 'warning' : 'info'} size={14} />
      <span>{alert.message}</span>
    </li>
  ))}</ul>
}

function subOtLabel(item: ScopeItem) {
  return item.sub_ot ? item.sub_ot.numero || `#${item.sub_ot.id}` : 'Sin Sub-OT'
}

function SitesPanel({ scope, open }: { scope: OrderScope; open: Open }) {
  const destinations = scope.estructuras.filter((row) => row.estado === 'ACTIVA')
  return <section className="surface ot-card scope-panel" aria-labelledby="scope-destinations-title">
    <SectionHeading icon="location" id="scope-destinations-title" title="Sites y Sub-OT"
      description="Vincula el destino con la partida que entregarás. Después selecciónalo en el Packing List."
      actions={scope.permisos.ampliar && <button type="button" className="button button--primary" onClick={(event) => open({ kind: 'destination' }, event.currentTarget)}>Vincular site a Sub-OT</button>} />
    {!destinations.length && <p className="scope-empty">Elige una Sub-OT y registra o selecciona su site para preparar el destino.</p>}
    {destinations.map((structure) => {
      const item = scope.alcances.find((row) => row.id === structure.alcance_id)
      return <article key={structure.id} className="scope-destination-row">
        <div><strong>{structure.site ? siteLabel(structure.site) : 'Site pendiente'}</strong><p>{item?.sub_ot?.numero || 'OT sin Sub-OT'} · {structure.codigo} · {structure.tipo_diseno || item?.documental?.texto || 'Diseño pendiente'}</p>
          <small>{item?.estado === 'CONFIRMADO' ? 'Cantidad confirmada · Disponible en Packing Lists' : 'Cantidad pendiente de confirmar · Aún no disponible en Packing Lists'}</small></div>
        {scope.permisos.ampliar && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'destination', structure }, event.currentTarget)}>Corregir vínculo de {structure.codigo}</button>}
      </article>
    })}
  </section>
}

function ScopeGuide({ scope, open }: { scope: OrderScope; open: Open }) {
  const canLabor = useCan('production.labor.view')
  const unprepared = scope.sub_ots.find((sub) => sub.estado === 'VIGENTE' && !scope.alcances.some((item) => item.sub_ot_id === sub.id && item.estado !== 'RETIRADO'))
  const unconfirmed = scope.alcances.find((item) => item.estado === 'BORRADOR')
  const missing = scope.alcances.find((item) => item.estado === 'CONFIRMADO' && item.granularidad === 'ESTRUCTURAS' && item.estructuras.activas < Number(item.cantidad_confirmada))
  const pendingSites = scope.estructuras.filter((row) => row.estado === 'ACTIVA' && !row.site)
  const empty = scope.alcances.length === 0 && !unprepared
  const next = unprepared || empty ? 'Prepara el alcance: indica qué se fabricará y en qué unidad se cuenta.'
    : unconfirmed ? 'Confirma la cantidad operativa. Si el documento es ambiguo, registra la aclaración.'
      : missing ? 'Identifica cada estructura física. La cantidad confirmada es el límite de unidades.'
        : pendingSites.length ? 'Asigna el site de destino a cada estructura cuando se conozca.'
          : 'El alcance está mapeado. Puedes preparar los Packing Lists por lote en Producción.'
  return <section className="surface ot-card scope-guide" aria-labelledby="scope-guide-title">
    <h2 id="scope-guide-title">Antes de fabricar, define qué vas a entregar</h2>
    <p>Alcance convierte lo solicitado en la OT en unidades que podrás identificar y seguir. Primero confirma las cantidades; después organiza las estructuras, sus diseños y sus destinos.</p>
    <ol className="scope-guide__steps"><li>Confirmar cantidad</li><li>Identificar estructuras</li><li>Asignar tipo y site</li><li>Preparar PL por lote</li></ol>
    <div className="scope-guide__next"><p><strong>Siguiente paso:</strong> {next}</p>
      {(unprepared || empty) && scope.permisos.ampliar && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'prepare', subOt: unprepared ?? null }, event.currentTarget)}>Preparar alcance</button>}
      {unconfirmed && !unprepared && scope.permisos.confirmar && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'clarify', item: unconfirmed, confirm: true }, event.currentTarget)}>Confirmar cantidad</button>}
      {missing && !unprepared && !unconfirmed && scope.permisos.ampliar && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'structures', itemId: missing.id }, event.currentTarget)}>Identificar estructuras</button>}
    </div>
    {canLabor && !scope.orden.archivada && !['COMPLETADA', 'CERRADA', 'CANCELADA'].includes(scope.orden.estado_operacional || '') && <div className="scope-guide__labor"><p>Puedes registrar el tareo por OT y proceso aunque el PL todavía no exista. En el tareo con horarios, elige qué estructura se trabajó; las horas se cuentan una sola vez.</p><Link className="button button--secondary button--compact" to={`/labor?ot=${scope.orden.id}`}>Registrar tareo de esta OT</Link></div>}
    <details><summary>Cómo se relacionan Sub-OT, estructura, tipo, site y lote</summary>
      <dl className="scope-guide__glossary">
        <div><dt>Sub-OT</dt><dd>Una partida del documento: qué se solicita y su cantidad. Puede incluir varias estructuras.</dd></div>
        <div><dt>Estructura</dt><dd>Una unidad física concreta, con código propio: un mástil, una torre o un monopolo.</dd></div>
        <div><dt>Tipo / diseño</dt><dd>Agrupa estructuras de igual diseño. Dos unidades idénticas pueden tener el mismo tipo y sites diferentes.</dd></div>
        <div><dt>Site</dt><dd>Destino de esa estructura. Si aún no lo conoces, déjalo pendiente.</dd></div>
        <div><dt>PL / lote</dt><dd>Las piezas que se fabrican y avanzan juntas. Crea PL separados cuando necesites seguir cada estructura o site por separado.</dd></div>
      </dl>
      <p><strong>Ejemplo: OT 130.</strong> Una Sub-OT solicita 2 mástiles. Identifica M01 y M02, asigna sus sites y el mismo tipo si tienen igual diseño. Importa MA 1 en cada PL; así uno puede estar en galvanizado y el otro en pintura.</p>
      <p>La cantidad del documento se conserva. Confirmar el alcance define la cantidad operativa; las piezas y el avance se registran después en Producción.</p>
    </details>
  </section>
}

// --- Resumen ---------------------------------------------------------------------

/**
 * Cuatro lecturas en un solo riel: lo confirmado frente al documento, cuántas
 * estructuras y de qué tipo, cuántas tienen site y qué falta revisar. Todo
 * sale de los datos del alcance; nada se estima.
 */
function ScopeSummary({ scope }: { scope: OrderScope }) {
  const live = scope.alcances.filter((item) => item.estado !== 'RETIRADO')
  const confirmed = live.filter((item) => item.estado === 'CONFIRMADO')
  const units = new Set(confirmed.map((item) => item.unidad))
  const confirmedTotal = confirmed.reduce((sum, item) => sum + (item.cantidad_confirmada ?? 0), 0)
  const documentTotal = live.reduce((sum, item) => sum + (item.documental?.cantidad ?? 0), 0)
  const hasDocument = live.some((item) => item.documental?.cantidad !== null && item.documental?.cantidad !== undefined)
  const active = scope.estructuras.filter((structure) => structure.estado === 'ACTIVA')
  const withSite = active.filter((structure) => structure.site !== null).length
  const byType = (scope.tipos ?? []).map((type) => `${type.codigo} ${active.filter((row) => row.tipo_id === type.id).length}`)
  const untyped = active.filter((row) => row.tipo_id === null).length
  const warnings = [...scope.alertas, ...live.flatMap((item) => item.alertas)].filter((alert) => alert.level === 'warning')

  return <section className="summary-strip scope-summary" aria-label="Resumen del alcance">
    <div className={`summary-cell ${live.length && confirmed.length === live.length ? 'is-positive' : live.length ? 'is-warning' : ''}`}>
      <span><i aria-hidden="true" />Confirmado</span>
      <strong>{!live.length ? '—' : confirmed.length === 0 ? 'Pendiente' : units.size === 1 ? `${formatQuantity(confirmedTotal)} ${[...units][0]}` : `${confirmed.length} de ${live.length}`}</strong>
      <small>{hasDocument ? `Documento: ${formatQuantity(documentTotal)} sin unidad declarada` : live.length ? 'El documento no declara cantidad' : 'Sin alcance preparado'}</small>
    </div>
    <div className="summary-cell">
      <span>Estructuras</span>
      <strong>{active.length}</strong>
      <small>{byType.length ? [...byType, ...(untyped ? [`sin tipo ${untyped}`] : [])].join(' · ') : active.length ? 'Sin tipos definidos' : 'Ninguna identificada'}</small>
    </div>
    <div className={`summary-cell ${active.length && withSite === active.length ? 'is-positive' : active.length ? 'is-warning' : ''}`}>
      <span><i aria-hidden="true" />Sites</span>
      <strong>{active.length ? `${withSite}/${active.length}` : '—'}</strong>
      <small>{active.length ? (active.length - withSite ? `${active.length - withSite} con site pendiente` : 'Todas con destino') : 'Sin estructuras'}</small>
    </div>
    <div className={`summary-cell${warnings.length ? ' is-warning' : ''}`}>
      <span><i aria-hidden="true" />Por revisar</span>
      <strong>{warnings.length}</strong>
      <small title={warnings[0]?.message}>{warnings.length ? warnings[0].message : 'Sin pendientes'}</small>
    </div>
  </section>
}

// --- Alcance confirmado -----------------------------------------------------------

function ScopeItemsPanel({ scope, open }: { scope: OrderScope; open: Open }) {
  const { permisos } = scope
  const bySubOt = new Map<number | null, ScopeItem[]>()
  for (const item of scope.alcances) bySubOt.set(item.sub_ot_id, [...(bySubOt.get(item.sub_ot_id) || []), item])
  const unprepared = scope.sub_ots.filter((subOt) => subOt.estado === 'VIGENTE' && !(bySubOt.get(subOt.id) || []).some((item) => item.estado !== 'RETIRADO'))
  const ordered = [
    ...scope.sub_ots.flatMap((subOt) => bySubOt.get(subOt.id) || []),
    ...(bySubOt.get(null) || []),
  ]
  const alerts = [
    ...scope.alertas,
    ...ordered.filter((item) => item.estado !== 'RETIRADO').flatMap((item) => item.alertas.map((alert) => ({ ...alert, message: `${subOtLabel(item)}: ${alert.message}` }))),
  ]
  const history = ordered.flatMap((item) => item.aclaraciones.map((entry) => ({ entry, item })))
    .sort((left, right) => String(right.entry.fecha).localeCompare(String(left.entry.fecha)))

  return <section className="surface ot-card scope-panel" aria-labelledby="scope-items-title">
    <SectionHeading
      icon="box"
      id="scope-items-title"
      title="Alcance confirmado"
      description="Revisa cada partida y confirma cuántas unidades se entregarán. La cantidad del documento se conserva como referencia."
      actions={permisos.ampliar && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'prepare', subOt: null }, event.currentTarget)}>
        <Icon name="add" size={14} />{scope.sub_ots.length ? 'Alcance sin Sub-OT' : ordered.length ? 'Agregar alcance' : 'Preparar alcance'}
      </button>}
    />
    <div className="ot-origin__table-wrap scope-table-wrap">
      <table className="ot-origin__table scope-table">
        <thead><tr>
          <th scope="col">Sub-OT</th><th scope="col">Descripción</th>
          <th scope="col" className="col-num">Documento</th><th scope="col" className="col-num">Confirmado</th>
          <th scope="col" className="col-num">Estructuras</th><th scope="col">Estado</th>
          <th scope="col"><span className="sr-only">Acciones</span></th>
        </tr></thead>
        <tbody>
          {ordered.map((item) => {
            const retired = item.estado === 'RETIRADO'
            const structured = item.granularidad === 'ESTRUCTURAS'
            const actions = !retired && (permisos.aclarar || permisos.confirmar || permisos.editar || (structured && permisos.ampliar))
            return <tr key={item.id} className={retired ? 'is-retired' : undefined}>
              <th scope="row">{subOtLabel(item)}{item.sub_ot?.estado === 'RETIRADA' && <small className="scope-muted"> · fuera del documento</small>}</th>
              <td>{item.descripcion || item.documental?.texto || <span className="scope-muted">{structured ? 'Estructuras identificables' : 'Por cantidades'}</span>}</td>
              <td className="col-num">{item.documental?.cantidad ?? '—'}</td>
              <td className="col-num">{item.cantidad_confirmada !== null ? `${formatQuantity(item.cantidad_confirmada)} ${item.unidad}` : <span className="scope-muted">Pendiente</span>}</td>
              <td className="col-num">{structured ? `${item.estructuras.activas}${item.cantidad_confirmada !== null ? ` / ${formatQuantity(item.cantidad_confirmada)}` : ''}` : '—'}</td>
              <td><span className={`scope-state scope-state--${item.estado.toLowerCase()}`}>{STATE_LABEL[item.estado]}</span></td>
              <td className="row-actions">{actions && <RowActionMenu label={`alcance ${subOtLabel(item)}`}>
                {permisos.confirmar && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'clarify', item, confirm: true }, event.currentTarget)}><Icon name="check" size={14} />{item.estado === 'CONFIRMADO' ? 'Reconfirmar cantidad' : 'Confirmar alcance'}</button>}
                {permisos.aclarar && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'clarify', item, confirm: false }, event.currentTarget)}><Icon name="message" size={14} />Registrar aclaración</button>}
                {structured && permisos.ampliar && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'structures', itemId: item.id }, event.currentTarget)}><Icon name="add" size={14} />Crear estructuras</button>}
                {permisos.editar && item.estructuras.activas === 0 && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'retire-scope', item }, event.currentTarget)}><Icon name="subtract" size={14} />Retirar alcance</button>}
              </RowActionMenu>}</td>
            </tr>
          })}
          {unprepared.map((subOt) => <tr key={`sub-${subOt.id}`} className="is-pending">
            <th scope="row">{subOt.numero || `#${subOt.orden}`}</th>
            <td>{subOt.descripcion || '—'}</td>
            <td className="col-num">{subOt.cantidad ?? '—'}</td>
            <td className="col-num"><span className="scope-muted">—</span></td>
            <td className="col-num">—</td>
            <td><span className="scope-state">Sin preparar</span></td>
            <td className="row-actions">{permisos.ampliar && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'prepare', subOt }, event.currentTarget)}>Preparar</button>}</td>
          </tr>)}
          {!ordered.length && !unprepared.length && <tr><td colSpan={7} className="ot-origin__empty">
            Sin alcance preparado. {permisos.ampliar ? 'Usa «Preparar alcance» para empezar.' : ''}
          </td></tr>}
        </tbody>
      </table>
    </div>
    <Alerts alerts={alerts} />
    {history.length > 0 && <details className="scope-history">
      <summary>Aclaraciones ({history.length})</summary>
      <ol>{history.map(({ entry, item }) => <li key={entry.id}>
        <p><strong>{subOtLabel(item)} · {entry.confirma ? `confirmó ${formatQuantity(entry.cantidad_confirmada)} ${entry.unidad}` : 'aclaración'}</strong>
          {entry.cantidad_documental !== null && <> · el documento decía {entry.cantidad_documental}</>}</p>
        <p>{entry.motivo}</p>
        <p className="scope-muted">{[entry.referencia && `Ref.: ${entry.referencia}`, entry.registrada_por, entry.fecha && formatBusinessDateTime(entry.fecha)].filter(Boolean).join(' · ')}</p>
      </li>)}</ol>
    </details>}
  </section>
}

// --- Tipos y plantillas ------------------------------------------------------------

function TypesPanel({ scope, open }: { scope: OrderScope; open: Open }) {
  const types = scope.tipos ?? []
  const canEdit = scope.permisos.editar
  return <section className="surface ot-card scope-panel" aria-labelledby="scope-types-title">
    <SectionHeading
      icon="table"
      id="scope-types-title"
      title="Tipos y plantillas"
      description="Agrupa unidades de igual diseño. El site identifica su destino; los PL por lote permiten seguir su fabricación por separado."
      actions={canEdit && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'type-edit', type: null }, event.currentTarget)}>
        <Icon name="add" size={14} />Nuevo tipo
      </button>}
    />
    {types.length === 0
      ? <p className="scope-empty">Crea un tipo (A, B…) si necesitas agrupar unidades del mismo diseño. Pueden tener distintos sites y Packing Lists con avances separados. También puedes preparar un PL sin tipo y vincularlo después.</p>
      : <div className="ot-origin__table-wrap scope-table-wrap"><table className="ot-origin__table scope-table">
        <thead><tr>
          <th scope="col">Tipo</th><th scope="col">Nombre</th><th scope="col" className="col-num">Estructuras</th>
          <th scope="col">Plantilla</th><th scope="col">Cobertura</th>
          <th scope="col"><span className="sr-only">Acciones</span></th>
        </tr></thead>
        <tbody>{types.map((type) => <tr key={type.id}>
          <th scope="row">{type.codigo}</th>
          <td>{type.nombre || '—'}</td>
          <td className="col-num">{type.estructuras_activas}</td>
          <td>{type.plantilla ? type.plantilla.nombre : <span className="scope-muted">Sin plantilla</span>}</td>
          <td>{type.plantilla
            ? <span className={type.desfase ? 'scope-flag scope-flag--warning' : 'scope-flag'} title={type.plantilla.cubre.join(', ')}>
              {type.plantilla.n} {type.plantilla.n === 1 ? 'estructura' : 'estructuras'}{type.plantilla.congelada ? ' · congelada' : ''}{type.desfase ? ' · revisar' : ''}
            </span>
            : '—'}</td>
          <td className="row-actions">{canEdit && <RowActionMenu label={`tipo ${type.codigo}`}>
            <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'template', type }, event.currentTarget)}><Icon name="document" size={14} />{type.plantilla ? 'Cambiar plantilla' : 'Vincular plantilla'}</button>
            <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'type-edit', type }, event.currentTarget)}><Icon name="edit" size={14} />Editar tipo</button>
          </RowActionMenu>}</td>
        </tr>)}</tbody>
      </table></div>}
    {types.some((type) => type.desfase) && <Alerts alerts={[{
      code: 'TYPE_COVERAGE', level: 'warning',
      message: 'Hay tipos cuyas estructuras activas no coinciden con lo que cubre su plantilla. Vuelve a vincularla (o revisa el PL) antes de registrar avance por lote.',
    }]} />}
  </section>
}

// --- Estructuras -------------------------------------------------------------------

function StructuresPanel({ scope, open, presentation = 'table' }: { scope: OrderScope; open: Open; presentation?: 'table' | 'reader' }) {
  const canEdit = scope.permisos.editar
  const canOpenProduction = useCan('production.order.view')
  const types = scope.tipos
  const [filter, setFilter] = useState<TypeFilter>('all')
  const [showRetired, setShowRetired] = useState(false)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const structuredItems = scope.alcances.filter((item) => item.granularidad === 'ESTRUCTURAS' && item.estado !== 'RETIRADO')

  useEffect(() => {
    // Tras una recarga la selección conserva sólo estructuras que siguen activas.
    const alive = new Set(scope.estructuras.filter((row) => row.estado === 'ACTIVA').map((row) => row.id))
    setSelected((current) => new Set([...current].filter((id) => alive.has(id))))
  }, [scope.estructuras])

  const visible = scope.estructuras.filter((row) => (showRetired || row.estado === 'ACTIVA') && (
    filter === 'all' ? true : filter === 'none' ? row.tipo_id === null : row.tipo_id === filter
  ))
  const groups = useMemo(() => {
    const typeOrder = [...(types ?? []).map((type) => type.id), null]
    return typeOrder.map((typeId) => ({
      type: (types ?? []).find((type) => type.id === typeId) ?? null,
      rows: visible
        .filter((row) => row.tipo_id === typeId)
        .sort((left, right) => (left.site?.nombre ?? '￿').localeCompare(right.site?.nombre ?? '￿') || left.codigo.localeCompare(right.codigo)),
    })).filter((group) => group.rows.length)
  }, [types, visible])
  const selectable = visible.filter((row) => row.estado === 'ACTIVA')
  const chosen = scope.estructuras.filter((row) => selected.has(row.id))

  function toggle(ids: number[], on: boolean) {
    const next = new Set(selected)
    for (const id of ids) {
      if (on) next.add(id)
      else next.delete(id)
    }
    setSelected(next)
  }

  const counts = (typeId: number | null) => scope.estructuras.filter((row) => row.estado === 'ACTIVA' && row.tipo_id === typeId).length
  const filters: { value: TypeFilter; label: string }[] = types && types.length
    ? [
      { value: 'all', label: `Todas (${scope.estructuras.filter((row) => row.estado === 'ACTIVA').length})` },
      ...types.map((type) => ({ value: type.id as TypeFilter, label: `Tipo ${type.codigo} (${counts(type.id)})` })),
      ...(counts(null) ? [{ value: 'none' as TypeFilter, label: `Sin tipo (${counts(null)})` }] : []),
    ]
    : []
  const columns = canEdit ? 7 : 5

  return <section className="surface ot-card scope-panel" aria-labelledby="scope-structures-title">
    <SectionHeading
      icon="apps"
      id="scope-structures-title"
      title="Estructuras"
      description="Agrupadas por tipo y site. Cambiar el site o el tipo no duplica ni mueve su producción."
      actions={<>
        {scope.permisos.ampliar && <button type="button" className="button button--primary button--compact" onClick={(event) => open({ kind: 'destination' }, event.currentTarget)}>Vincular site a Sub-OT</button>}
        {canOpenProduction && <Link className="button button--secondary button--compact" to={productionOrderPath(scope.orden.numero)}>
          <Icon name="production" size={14} />Preparar Packing Lists
        </Link>}
        {scope.permisos.ampliar && structuredItems.length > 0 && <button type="button" className="button button--primary button--compact" onClick={(event) => open({ kind: 'structures' }, event.currentTarget)}>
          <Icon name="add" size={14} />Crear estructuras
        </button>}
      </>}
    />

    {scope.estructuras.length > 0 && <div className="scope-toolbar">
      {filters.length > 0 && <div className="scope-filter" role="radiogroup" aria-label="Filtrar por tipo">
        {filters.map((entry) => <button key={String(entry.value)} type="button" role="radio" aria-checked={filter === entry.value} className={`scope-filter__option${filter === entry.value ? ' is-selected' : ''}`} onClick={() => setFilter(entry.value)}>{entry.label}</button>)}
      </div>}
      {scope.estructuras.some((row) => row.estado === 'RETIRADA') && <label className="scope-dialog__check"><input type="checkbox" checked={showRetired} onChange={(event) => setShowRetired(event.target.checked)} /> Mostrar retiradas</label>}
    </div>}

    {canEdit && chosen.length > 0 && <div className="scope-bulk" role="region" aria-label="Acciones sobre la selección">
      <strong>{chosen.length} {chosen.length === 1 ? 'seleccionada' : 'seleccionadas'}</strong>
      <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'site', structures: chosen }, event.currentTarget)}><Icon name="location" size={14} />Asignar site</button>
      {types && types.length > 0 && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'type', structures: chosen }, event.currentTarget)}><Icon name="apps" size={14} />Asignar tipo</button>}
      <button type="button" className="button button--quiet button--compact" onClick={() => setSelected(new Set())}>Quitar selección</button>
    </div>}

    {scope.estructuras.length === 0
      ? <p className="scope-empty">{structuredItems.length
        ? 'Sin estructuras identificadas. Créalas en serie (T01, T02…) con su tipo; el site puede quedar pendiente.'
        : presentation === 'reader'
          ? 'Para identificar estructuras, prepara primero un alcance «por estructuras» en «Cantidades y aclaraciones».'
          : 'Para identificar estructuras, prepara primero un alcance «por estructuras» en la tabla de arriba.'}</p>
      : presentation === 'reader' ? <>
        {canEdit && selectable.length > 0 && <div className="scope-reader__selection">
          <label><input type="checkbox" aria-label="Seleccionar todas las estructuras visibles" checked={selectable.every((row) => selected.has(row.id))} onChange={(event) => toggle(selectable.map((row) => row.id), event.target.checked)} /> Seleccionar todas las visibles</label>
          {groups.map(({ type, rows }) => {
            const ids = rows.filter((row) => row.estado === 'ACTIVA').map((row) => row.id)
            return ids.length > 0 && <label key={type?.id ?? 'none'}><input type="checkbox" aria-label={`Seleccionar ${type ? `Tipo ${type.codigo}` : 'Sin tipo'}`} checked={ids.every((id) => selected.has(id))} onChange={(event) => toggle(ids, event.target.checked)} /> {type ? `Tipo ${type.codigo}` : 'Sin tipo'}</label>
          })}
        </div>}
        {visible.length ? <OrderReader className="scope-reader" label="Seleccionar estructura" items={groups.flatMap(({ type, rows }) => rows.map((structure) => ({
          id: structure.id, label: structure.codigo, icon: 'location',
          meta: <>{structure.site ? siteLabel(structure.site) : 'Site pendiente'} · {type ? `Tipo ${type.codigo}` : 'Sin tipo'}</>,
          content: <article className="scope-structure-sheet">
            <header><h3>{structure.codigo}</h3><span className={`scope-state${structure.estado === 'RETIRADA' ? ' scope-state--retirado' : ''}`}>{structure.estado === 'RETIRADA' ? 'Retirada' : 'Activa'}</span></header>
            <dl className="ot-rows">
              <div><dt>Sub-OT</dt><dd>{scope.alcances.find((row) => row.id === structure.alcance_id)?.sub_ot?.numero || 'OT sin Sub-OT'}</dd></div>
              <div><dt>Estado del alcance</dt><dd>{scope.alcances.find((row) => row.id === structure.alcance_id)?.estado === 'CONFIRMADO' ? 'Confirmado · Disponible en Packing Lists' : 'Cantidad pendiente · No disponible en Packing Lists'}</dd></div>
              <div><dt>Site</dt><dd>{structure.site ? siteLabel(structure.site) : 'Site pendiente'}</dd></div>
              <div><dt>Código cliente</dt><dd>{structure.codigo_cliente || '—'}</dd></div>
              <div><dt>Diseño</dt><dd>{structure.tipo_diseno || '—'}</dd></div>
              <div><dt>Tipo</dt><dd>{type ? `${type.codigo}${type.nombre ? ` · ${type.nombre}` : ''}` : 'Sin tipo'}</dd></div>
              <div><dt>Plantilla</dt><dd>{type?.plantilla?.nombre || 'Sin plantilla'}</dd></div>
              {structure.motivo_retiro && <div><dt>Motivo de retiro</dt><dd>{structure.motivo_retiro}</dd></div>}
            </dl>
            {canEdit && structure.estado === 'ACTIVA' && <>
              <label className="scope-dialog__check"><input type="checkbox" aria-label={`Seleccionar ${structure.codigo}`} checked={selected.has(structure.id)} onChange={(event) => toggle([structure.id], event.target.checked)} /> Incluir en selección múltiple</label>
              <div className="scope-reader__actions">
                <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'edit', structure }, event.currentTarget)}><Icon name="edit" />Editar</button>
                {scope.permisos.ampliar && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'destination', structure }, event.currentTarget)}>Corregir Sub-OT y site</button>}
                <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'site', structures: [structure] }, event.currentTarget)}><Icon name="location" />Asignar site</button>
                {!!types?.length && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'type', structures: [structure] }, event.currentTarget)}><Icon name="apps" />Asignar tipo</button>}
                <button type="button" className="button button--quiet" onClick={(event) => open({ kind: 'retire-structure', structure }, event.currentTarget)}><Icon name="subtract" />Retirar</button>
              </div>
            </>}
          </article>,
        })))} /> : <p className="scope-empty">Ninguna estructura con este filtro.</p>}
      </> : <div className="ot-origin__table-wrap scope-table-wrap">
        <table className={`ot-origin__table scope-table scope-structures${canEdit ? ' has-select' : ''}`}>
          <caption className="sr-only">Estructuras de la OT</caption>
          <thead><tr>
            {canEdit && <th scope="col"><input type="checkbox" aria-label="Seleccionar todas las estructuras visibles" checked={selectable.length > 0 && selectable.every((row) => selected.has(row.id))} onChange={(event) => toggle(selectable.map((row) => row.id), event.target.checked)} /></th>}
            <th scope="col">Código</th><th scope="col">Site</th><th scope="col">Código cliente</th><th scope="col">Diseño</th>
            {canEdit && <th scope="col">Estado</th>}
            {canEdit ? <th scope="col"><span className="sr-only">Acciones</span></th> : <th scope="col">Estado</th>}
          </tr></thead>
          <tbody>{groups.map(({ type, rows }) => {
            const activeIds = rows.filter((row) => row.estado === 'ACTIVA').map((row) => row.id)
            const groupLabel = type ? `Tipo ${type.codigo}` : 'Sin tipo'
            let lastSite: string | null | undefined
            return <Fragment key={type ? type.id : 'none'}>
              {types !== null && <tr className="scope-group-row">
                <th scope="colgroup" colSpan={columns}>
                  <span className="scope-group-row__label">
                    {canEdit && activeIds.length > 0 && <input type="checkbox" aria-label={`Seleccionar ${groupLabel}`} checked={activeIds.every((id) => selected.has(id))} onChange={(event) => toggle(activeIds, event.target.checked)} />}
                    <strong>{groupLabel}</strong>
                    {type?.nombre && <span className="scope-muted">{type.nombre}</span>}
                    <span className="scope-muted">· {activeIds.length} {activeIds.length === 1 ? 'activa' : 'activas'}</span>
                    {type?.plantilla && <span className="scope-muted">· plantilla {type.plantilla.nombre}</span>}
                  </span>
                </th>
              </tr>}
              {rows.map((structure) => {
                const retired = structure.estado === 'RETIRADA'
                const siteKey = structure.site ? String(structure.site.id) : null
                const siteHeader = siteKey !== lastSite && rows.length > 1
                lastSite = siteKey
                return <Fragment key={structure.id}>
                  {siteHeader && <tr className="scope-site-row"><td colSpan={columns}>
                    <Icon name="location" size={12} />{structure.site ? siteLabel(structure.site) : 'Site pendiente'}
                  </td></tr>}
                  <tr className={retired ? 'is-retired' : selected.has(structure.id) ? 'is-selected' : undefined}>
                    {canEdit && <td>{!retired && <input type="checkbox" aria-label={`Seleccionar ${structure.codigo}`} checked={selected.has(structure.id)} onChange={(event) => toggle([structure.id], event.target.checked)} />}</td>}
                    <th scope="row">{structure.codigo}<small className="scope-muted"> · {scope.alcances.find((row) => row.id === structure.alcance_id)?.sub_ot?.numero || 'OT sin Sub-OT'}</small></th>
                    <td>{structure.site ? siteLabel(structure.site) : <span className="scope-muted">Site pendiente</span>}</td>
                    <td>{structure.codigo_cliente || '—'}</td>
                    <td>{structure.tipo_diseno || '—'}</td>
                    <td>{retired ? <span title={structure.motivo_retiro || undefined}>Retirada</span> : 'Activa'}</td>
                    {canEdit && <td className="row-actions">{!retired && <RowActionMenu label={structure.codigo}>
                      <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'edit', structure }, event.currentTarget)}><Icon name="edit" size={14} />Editar</button>
                      {scope.permisos.ampliar && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'destination', structure }, event.currentTarget)}>Corregir Sub-OT y site</button>}
                      <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'site', structures: [structure] }, event.currentTarget)}><Icon name="location" size={14} />Asignar site</button>
                      {types && types.length > 0 && <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'type', structures: [structure] }, event.currentTarget)}><Icon name="apps" size={14} />Asignar tipo</button>}
                      <button type="button" className="button button--secondary" onClick={(event) => open({ kind: 'retire-structure', structure }, event.currentTarget)}><Icon name="subtract" size={14} />Retirar</button>
                    </RowActionMenu>}</td>}
                  </tr>
                </Fragment>
              })}
            </Fragment>
          })}
          {!groups.length && <tr><td colSpan={columns} className="ot-origin__empty">Ninguna estructura con este filtro.</td></tr>}
          </tbody>
        </table>
      </div>}
  </section>
}

/**
 * Alcance operativo de la OT: qué se fabrica, cuánto se confirmó frente al
 * documento, de qué tipo es cada estructura y a qué site va. No registra
 * avance: eso vive en Producción, junto a la matriz.
 */
export function OrderScopeTab({ orderId, presentation = 'table' }: { orderId: number; presentation?: 'table' | 'reader' }) {
  const [scope, setScope] = useState<OrderScope | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    getOrderScope(orderId, controller.signal)
      .then(setScope)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason : new Error('No se pudo cargar el alcance.'))
      })
    return () => controller.abort()
  }, [orderId, reloadKey])

  const open = useCallback<Open>((next, element) => {
    setTrigger(element)
    setNotice('')
    setDialog(next)
  }, [])
  const reload = useCallback(() => setReloadKey((key) => key + 1), [])

  if (error && !scope) return <ApiErrorNotice error={error} retry={reload} />
  if (!scope) return <LoadingState label="Cargando alcance" />

  const common = {
    orderId,
    returnFocus: trigger,
    onClose: () => setDialog(null),
    onSaved: (next: OrderScope, message: string) => {
      setScope(next)
      setNotice(message)
      setDialog(null)
    },
    onConflict: reload,
  }
  const structuredItems = scope.alcances.filter((item) => item.granularidad === 'ESTRUCTURAS' && item.estado !== 'RETIRADO')
  const legacySites = scope.sites_heredados.length > 0 && <section className="surface ot-card scope-panel" aria-labelledby="scope-legacy-sites">
      <SectionHeading
        icon="location"
        id="scope-legacy-sites"
        title="Sites escritos en Packing Lists"
        description="Texto libre anterior a los sites registrados."
      />
      <p className="panel-note">Se muestran como referencia. No se convierten en sites registrados ni se asignan a estructuras automáticamente.</p>
      <div className="ot-origin__table-wrap scope-table-wrap"><table className="ot-origin__table scope-table">
        <thead><tr><th scope="col">Packing List</th><th scope="col">Site (texto)</th></tr></thead>
        <tbody>{scope.sites_heredados.map((row) => <tr key={row.packing_list_id}><td>{row.packing_list}</td><td>{row.site}</td></tr>)}</tbody>
      </table></div>
    </section>
  const sections: OrderReaderItem[] = [
    { id: 'structures', label: 'Estructuras', meta: 'Identidad, tipo y destino', icon: 'apps', content: <StructuresPanel scope={scope} open={open} presentation="reader" /> },
    { id: 'destinations', label: 'Sites y Sub-OT', meta: 'Destinos para Packing Lists', icon: 'location', content: <SitesPanel scope={scope} open={open} /> },
    { id: 'quantities', label: 'Cantidades y aclaraciones', meta: 'Documento y alcance confirmado', icon: 'box', content: <ScopeItemsPanel scope={scope} open={open} /> },
    ...(scope.tipos !== null ? [{ id: 'types', label: 'Tipos y plantillas', meta: 'Diseños y Packing Lists', icon: 'table' as const, content: <TypesPanel scope={scope} open={open} /> }] : []),
    ...(legacySites ? [{ id: 'legacy-sites', label: 'Sites en Packing Lists', meta: 'Destinos escritos como referencia', icon: 'location' as const, content: legacySites }] : []),
    { id: 'guide', label: 'Preparar el alcance', meta: 'Guía y siguientes pasos', icon: 'info', content: <ScopeGuide scope={scope} open={open} /> },
  ]

  return <div className="scope-tab">
    {notice && <p className="scope-tab__notice" role="status"><Icon name="success" size={14} />{notice}</p>}
    {error && <ApiErrorNotice error={error} retry={reload} />}
    {presentation === 'table' && <ScopeGuide scope={scope} open={open} />}
    <ScopeSummary scope={scope} />
    {presentation === 'reader'
      ? <OrderReader key={orderId} className="ot-scope-reader" label="Apartados del alcance" items={sections} keepMounted />
      : <>
        <ScopeItemsPanel scope={scope} open={open} />
        {scope.tipos !== null && <TypesPanel scope={scope} open={open} />}
        <StructuresPanel scope={scope} open={open} />
        {legacySites}
      </>}

    {dialog?.kind === 'prepare' && <PrepareScopeDialog {...common} subOt={dialog.subOt} />}
    {dialog?.kind === 'destination' && <SiteDestinationDialog {...common} scope={scope} initialStructure={dialog.structure} />}
    {dialog?.kind === 'clarify' && <ClarifyScopeDialog {...common} item={dialog.item} confirm={dialog.confirm} />}
    {dialog?.kind === 'structures' && structuredItems.length > 0 && <CreateStructuresDialog {...common} items={structuredItems} initialItemId={dialog.itemId} types={scope.tipos} />}
    {dialog?.kind === 'site' && <AssignSiteDialog {...common} structures={dialog.structures} orderClient={scope.orden.cliente} />}
    {dialog?.kind === 'type' && <AssignTypeDialog {...common} structures={dialog.structures} types={scope.tipos ?? []} />}
    {dialog?.kind === 'edit' && <EditStructureDialog {...common} structure={dialog.structure} />}
    {dialog?.kind === 'retire-structure' && <RetireDialog {...common} target={{ kind: 'structure', structure: dialog.structure }} />}
    {dialog?.kind === 'retire-scope' && <RetireDialog {...common} target={{ kind: 'scope', item: dialog.item }} />}
    {dialog?.kind === 'type-edit' && <TypeDialog {...common} type={dialog.type} />}
    {dialog?.kind === 'template' && <TemplateDialog {...common} type={dialog.type} packingLists={scope.packing_lists} />}
  </div>
}
