import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatBusinessDateTime } from '../../../shared/businessTime'
import { ApiErrorNotice, LoadingState } from '../../../shared/ui/PageState'
import { getOrderScope } from './api'
import {
  AssignSiteDialog,
  ClarifyScopeDialog,
  CreateStructuresDialog,
  EditStructureDialog,
  PrepareScopeDialog,
  RetireDialog,
  formatQuantity,
  siteLabel,
} from './ScopeDialogs'
import type { OrderScope, ScopeAlert, ScopeItem, ScopeStructure, ScopeSubOt } from './types'
import './scope.css'

type Dialog =
  | { kind: 'prepare'; subOt: ScopeSubOt | null }
  | { kind: 'clarify'; item: ScopeItem; confirm: boolean }
  | { kind: 'structures'; item: ScopeItem }
  | { kind: 'site'; structures: ScopeStructure[] }
  | { kind: 'edit'; structure: ScopeStructure }
  | { kind: 'retire-structure'; structure: ScopeStructure }
  | { kind: 'retire-scope'; item: ScopeItem }

const STATE_LABEL: Record<ScopeItem['estado'], string> = {
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  RETIRADO: 'Retirado',
}

function Alerts({ alerts }: { alerts: ScopeAlert[] }) {
  if (!alerts.length) return null
  return <ul className="scope-alerts">{alerts.map((alert) => (
    <li key={`${alert.code}-${alert.message}`} className={`scope-alerts__item scope-alerts__item--${alert.level}`}>{alert.message}</li>
  ))}</ul>
}

interface ItemProps {
  item: ScopeItem
  structures: ScopeStructure[]
  scope: OrderScope
  open: (dialog: Dialog, trigger: HTMLElement) => void
}

function StructureTable({ item, structures, scope, open }: ItemProps) {
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const active = structures.filter((structure) => structure.estado === 'ACTIVA')
  const canEdit = scope.permisos.editar && item.estado !== 'RETIRADO'

  useEffect(() => {
    // Una recarga puede retirar filas seleccionadas: la selección sigue a las vigentes.
    setSelected((current) => new Set([...current].filter((id) => active.some((row) => row.id === id))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structures])

  if (!structures.length) {
    return <p className="scope-item__empty">Sin estructuras identificadas.</p>
  }
  const allSelected = active.length > 0 && active.every((row) => selected.has(row.id))
  function toggle(id: number) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }
  const chosen = active.filter((row) => selected.has(row.id))

  return <div className="scope-structures">
    {canEdit && <div className="scope-structures__bar">
      <span>{chosen.length ? `${chosen.length} seleccionadas` : 'Selecciona estructuras para asignar su site'}</span>
      <button type="button" className="button button--secondary button--compact" disabled={!chosen.length} onClick={(event) => open({ kind: 'site', structures: chosen }, event.currentTarget)}>Asignar site</button>
    </div>}
    <div className="ot-origin__table-wrap">
      <table className={`ot-origin__table scope-structures__table${canEdit ? ' has-select' : ''}`}>
        <caption className="sr-only">Estructuras del alcance</caption>
        <thead><tr>
          {canEdit && <th scope="col"><input type="checkbox" aria-label="Seleccionar todas las estructuras activas" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(active.map((row) => row.id)))} /></th>}
          <th scope="col">Código</th><th scope="col">Código cliente</th><th scope="col">Tipo / diseño</th><th scope="col">Site</th><th scope="col">Estado</th>
          {canEdit && <th scope="col"><span className="sr-only">Acciones</span></th>}
        </tr></thead>
        <tbody>{structures.map((structure) => {
          const retired = structure.estado === 'RETIRADA'
          return <tr key={structure.id} className={retired ? 'is-retired' : undefined}>
            {canEdit && <td>{!retired && <input type="checkbox" aria-label={`Seleccionar ${structure.codigo}`} checked={selected.has(structure.id)} onChange={() => toggle(structure.id)} />}</td>}
            <th scope="row">{structure.codigo}</th>
            <td>{structure.codigo_cliente || '—'}</td>
            <td>{structure.tipo_diseno || '—'}</td>
            <td>{structure.site ? siteLabel(structure.site) : <span className="scope-muted">Site pendiente</span>}</td>
            <td>{retired ? <span title={structure.motivo_retiro || undefined}>Retirada</span> : 'Activa'}</td>
            {canEdit && <td className="scope-structures__actions">{!retired && <div>
              <button type="button" className="button button--secondary button--compact" aria-label={`Editar ${structure.codigo}`} onClick={(event) => open({ kind: 'edit', structure }, event.currentTarget)}>Editar</button>
              <button type="button" className="button button--secondary button--compact" aria-label={`Retirar ${structure.codigo}`} onClick={(event) => open({ kind: 'retire-structure', structure }, event.currentTarget)}>Retirar</button>
            </div>}</td>}
          </tr>
        })}</tbody>
      </table>
    </div>
  </div>
}

function ScopeItemCard(props: ItemProps) {
  const { item, scope, open } = props
  const retired = item.estado === 'RETIRADO'
  const structured = item.granularidad === 'ESTRUCTURAS'
  const documentQuantity = item.documental?.cantidad
  return <article className={`scope-item${retired ? ' is-retired' : ''}`} aria-label={`Alcance ${item.descripcion || item.unidad}`}>
    <div className="scope-item__head">
      <div className="scope-item__title">
        <strong>{structured ? 'Estructuras identificables' : 'Por cantidades'}</strong>
        <span className={`scope-state scope-state--${item.estado.toLowerCase()}`}>{STATE_LABEL[item.estado]}</span>
        {item.descripcion && <span className="scope-muted">{item.descripcion}</span>}
      </div>
      <dl className="scope-item__figures">
        <div><dt>Documento</dt><dd>{documentQuantity ?? '—'}{documentQuantity !== null && documentQuantity !== undefined && <small> sin unidad declarada</small>}</dd></div>
        <div><dt>Confirmado</dt><dd>{item.cantidad_confirmada !== null ? `${formatQuantity(item.cantidad_confirmada)} ${item.unidad}` : <span className="scope-muted">Pendiente</span>}</dd></div>
        {structured && <div><dt>Identificadas</dt><dd>{item.estructuras.activas}</dd></div>}
      </dl>
    </div>
    {!retired && <div className="scope-item__actions">
      {scope.permisos.aclarar && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'clarify', item, confirm: false }, event.currentTarget)}>Registrar aclaración</button>}
      {scope.permisos.confirmar && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'clarify', item, confirm: true }, event.currentTarget)}>{item.estado === 'CONFIRMADO' ? 'Reconfirmar cantidad' : 'Confirmar alcance'}</button>}
      {structured && scope.permisos.ampliar && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'structures', item }, event.currentTarget)}>Crear estructuras</button>}
      {scope.permisos.editar && item.estructuras.activas === 0 && <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'retire-scope', item }, event.currentTarget)}>Retirar alcance</button>}
    </div>}
    {retired && item.motivo_retiro && <p className="scope-muted">Retirado: {item.motivo_retiro}</p>}
    <Alerts alerts={item.alertas} />
    {structured && <StructureTable {...props} />}
    {item.aclaraciones.length > 0 && <details className="scope-history">
      <summary>Aclaraciones ({item.aclaraciones.length})</summary>
      <ol>{item.aclaraciones.map((entry) => <li key={entry.id}>
        <p>
          <strong>{entry.confirma ? `Confirmó ${formatQuantity(entry.cantidad_confirmada)} ${entry.unidad}` : 'Aclaración'}</strong>
          {entry.cantidad_documental !== null && <> · el documento decía {entry.cantidad_documental}</>}
        </p>
        <p>{entry.motivo}</p>
        <p className="scope-muted">
          {[entry.referencia && `Ref.: ${entry.referencia}`, entry.registrada_por, entry.fecha && formatBusinessDateTime(entry.fecha)].filter(Boolean).join(' · ')}
        </p>
      </li>)}</ol>
    </details>}
  </article>
}

/**
 * Alcance operativo de la OT: qué se fabrica, cuánto se confirmó frente al
 * documento y a qué site va cada estructura. No toca la matriz de producción,
 * el Packing List ni el avance.
 */
export function OrderScopeTab({ orderId }: { orderId: number }) {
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

  const open = useCallback((next: Dialog, element: HTMLElement) => {
    setTrigger(element)
    setNotice('')
    setDialog(next)
  }, [])
  const reload = useCallback(() => setReloadKey((key) => key + 1), [])

  const groups = useMemo(() => {
    if (!scope) return []
    const bySubOt = new Map<number | null, ScopeItem[]>()
    for (const item of scope.alcances) {
      const key = item.sub_ot_id
      bySubOt.set(key, [...(bySubOt.get(key) || []), item])
    }
    const rows: { subOt: ScopeSubOt | null; items: ScopeItem[] }[] = scope.sub_ots
      .filter((subOt) => subOt.estado === 'VIGENTE' || bySubOt.has(subOt.id))
      .map((subOt) => ({ subOt, items: bySubOt.get(subOt.id) || [] }))
    if (bySubOt.has(null) || scope.sub_ots.length === 0) rows.push({ subOt: null, items: bySubOt.get(null) || [] })
    return rows
  }, [scope])

  if (error && !scope) return <ApiErrorNotice error={error} retry={reload} />
  if (!scope) return <LoadingState label="Cargando alcance" />

  const structuresByItem = new Map<number, ScopeStructure[]>()
  for (const structure of scope.estructuras) {
    structuresByItem.set(structure.alcance_id, [...(structuresByItem.get(structure.alcance_id) || []), structure])
  }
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

  return <div className="scope-tab">
    <p className="scope-tab__intro">
      Qué se fabrica y a dónde va. Los datos del documento de origen se conservan tal cual; aquí se confirma lo operativo, con su motivo y referencia.
    </p>
    {notice && <p className="scope-tab__notice" role="status">{notice}</p>}
    {error && <ApiErrorNotice error={error} retry={reload} />}
    <Alerts alerts={scope.alertas} />

    {groups.map(({ subOt, items }) => {
      const retiredSubOt = subOt?.estado === 'RETIRADA'
      const liveItems = items.filter((item) => item.estado !== 'RETIRADO')
      return <section key={subOt ? subOt.id : 'direct'} className="surface ot-card scope-group" aria-label={subOt ? `Sub-OT ${subOt.numero || subOt.orden}` : 'Alcance sin Sub-OT'}>
        <header className="ot-card__header">
          <h2>{subOt ? `Sub-OT ${subOt.numero || `#${subOt.orden}`}` : scope.sub_ots.length ? 'Alcance sin Sub-OT' : 'Alcance de la OT'}</h2>
          {retiredSubOt && <span className="scope-state scope-state--retirado">Ya no figura en el documento</span>}
          <p>{subOt
            ? [subOt.descripcion, subOt.cantidad !== null ? `Documento: ${subOt.cantidad} (sin unidad declarada)` : 'Documento sin cantidad'].filter(Boolean).join(' · ')
            : scope.sub_ots.length ? 'Preparado directamente sobre la OT.' : 'Esta OT no tiene Sub-OT registradas: el alcance se prepara directamente.'}</p>
        </header>
        {items.map((item) => <ScopeItemCard key={item.id} item={item} structures={structuresByItem.get(item.id) || []} scope={scope} open={open} />)}
        {!items.length && <p className="scope-item__empty">Sin preparar para fabricación.</p>}
        {scope.permisos.ampliar && !retiredSubOt && <div className="scope-group__footer">
          <button type="button" className={liveItems.length ? 'button button--secondary button--compact' : 'button button--primary'} onClick={(event) => open({ kind: 'prepare', subOt }, event.currentTarget)}>
            {liveItems.length ? 'Agregar otra preparación' : 'Preparar fabricación'}
          </button>
        </div>}
      </section>
    })}

    {scope.permisos.ampliar && scope.sub_ots.length > 0 && !groups.some((group) => group.subOt === null) && <div className="scope-group__footer">
      <button type="button" className="button button--secondary button--compact" onClick={(event) => open({ kind: 'prepare', subOt: null }, event.currentTarget)}>Preparar alcance sin Sub-OT</button>
    </div>}

    {scope.sites_heredados.length > 0 && <section className="surface ot-card" aria-labelledby="scope-legacy-sites">
      <header className="ot-card__header"><h2 id="scope-legacy-sites">Sites escritos en Packing Lists</h2><p>Texto libre anterior a los sites registrados</p></header>
      <p className="panel-note">Se muestran como referencia. No se convierten en sites registrados ni se asignan a estructuras automáticamente.</p>
      <div className="ot-origin__table-wrap"><table className="ot-origin__table scope-legacy-table">
        <thead><tr><th scope="col">Packing List</th><th scope="col">Site (texto)</th></tr></thead>
        <tbody>{scope.sites_heredados.map((row) => <tr key={row.packing_list_id}><td>{row.packing_list}</td><td>{row.site}</td></tr>)}</tbody>
      </table></div>
    </section>}

    {dialog?.kind === 'prepare' && <PrepareScopeDialog {...common} subOt={dialog.subOt} />}
    {dialog?.kind === 'clarify' && <ClarifyScopeDialog {...common} item={dialog.item} confirm={dialog.confirm} />}
    {dialog?.kind === 'structures' && <CreateStructuresDialog {...common} item={dialog.item} />}
    {dialog?.kind === 'site' && <AssignSiteDialog {...common} structures={dialog.structures} orderClient={scope.orden.cliente} />}
    {dialog?.kind === 'edit' && <EditStructureDialog {...common} structure={dialog.structure} />}
    {dialog?.kind === 'retire-structure' && <RetireDialog {...common} target={{ kind: 'structure', structure: dialog.structure }} />}
    {dialog?.kind === 'retire-scope' && <RetireDialog {...common} target={{ kind: 'scope', item: dialog.item }} />}
  </div>
}
