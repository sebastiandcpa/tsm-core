import { useEffect, useRef, useState } from 'react'
import { useCan } from '../../shared/session'
import { Icon } from '../../shared/ui/Icon'
import { listHistoryFiles, getHistoryFile, uploadHistory, previewHistory, getHistoryBatch, confirmHistory, historyOriginalUrl,
  type ExcelSheet, type HistoryFile, type HistoryConfig, type HistoryBatch } from './historyApi'
import './laborHistory.css'

const fields = [
  ['fecha', 'Fecha', 'Obligatoria'], ['codigo', 'Código del trabajador', 'Código o nombre'],
  ['trabajador', 'Nombre del trabajador', 'Código o nombre'], ['ot', 'Orden de trabajo', 'OT o centro de costo'],
  ['centro_costo', 'Centro de costo', 'OT o centro de costo'], ['horas', 'Horas trabajadas', 'Horas o costo'],
  ['costo', 'Costo H.H.', 'Horas o costo'], ['proceso', 'Proceso', 'Opcional'],
  ['tipo_hora', 'Tipo de hora', 'Opcional'], ['puesto', 'Puesto / cargo', 'Se conserva como origen'],
] as const
const aliases: Record<string, string[]> = {
  fecha: ['fecha', 'fecha de trabajo', 'fecha trabajo', 'dia'], codigo: ['codigo', 'cod', 'codigo trabajador', 'cod trabajador', 'codigo personal', 'cod personal'],
  trabajador: ['trabajador', 'personal', 'nombre', 'nombre trabajador', 'apellidos y nombres'], ot: ['ot', 'orden de trabajo', 'orden trabajo', 'n ot'],
  centro_costo: ['centro costo', 'centro de costo', 'cc'], horas: ['horas', 'hh', 'horas hombre', 'horas trabajadas', 'n horas'],
  costo: ['costo hh', 'costo h h', 'costo', 'importe', 'costo mano de obra', 'total costo'], proceso: ['proceso', 'codigo proceso', 'cod proceso'],
  tipo_hora: ['tipo hora', 'tipo de hora', 'tipo', 'jornal hs'], puesto: ['puesto', 'cargo', 'puesto trabajo'],
}
const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const format = (value: string | number) => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 }).format(Number(value))
const readableDate = (value: string | null) => value ? value.split('-').reverse().join('/') : 'Sin fecha'
const message = (value: unknown) => value instanceof Error ? value.message : 'No se pudo completar la carga. Intenta nuevamente.'
const rowCount = (count: number) => `${format(count)} ${count === 1 ? 'fila' : 'filas'}`
const stateLabel = (value: string) => value === 'IMPORTADO' ? 'Importado' : value === 'REVERTIDO' ? 'Revertido' : 'En revisión'

function suggested(sheet: ExcelSheet, header: number): Record<string, number> {
  const cells = sheet.muestra?.find(r => r.fila === header)?.celdas ?? []
  const result: Record<string, number> = {}
  for (const [field, names] of Object.entries(aliases)) {
    const matches = cells.flatMap((cell, index) => names.includes(normalize(cell.valor)) ? [index] : [])
    if (matches.length === 1 && !Object.values(result).includes(matches[0])) result[field] = matches[0]
  }
  return result
}

export function LaborHistoryPage() {
  const canManage = useCan('production.labor.manage')
  const [files, setFiles] = useState<HistoryFile[]>([])
  const [file, setFile] = useState<HistoryFile | null>(null)
  const [config, setConfig] = useState<HistoryConfig | null>(null)
  const [batch, setBatch] = useState<HistoryBatch | null>(null)
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reviewed, setReviewed] = useState(false)
  const [pending, setPending] = useState(false)
  const [reload, setReload] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    listHistoryFiles(controller.signal).then(setFiles).catch(e => { if (!controller.signal.aborted) setError(message(e)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])
  useEffect(() => { heading.current?.focus() }, [step])

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null); setNotice(null)
    try { await action() } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  function rememberBatch(current: HistoryBatch) {
    setBatch(current)
    setFile(previous => previous ? { ...previous, lotes: [...previous.lotes.filter(b => b.id !== current.id), current] } : previous)
  }
  function chooseSheet(current: HistoryFile, name: string) {
    const sheet = current.hojas.find(s => s.nombre === name)!
    const header = sheet.encabezado_sugerido ?? 1
    const existing = current.lotes.find(b => b.hoja === name)
    setConfig(existing?.configuracion ?? { hoja: name, encabezado: header, columnas: suggested(sheet, header), modo_costo: 'SIN_CONFIRMAR', moneda: null })
    setBatch(existing ?? null); setReviewed(false); setPending(false)
  }
  async function openFile(id: number) {
    await run(async () => {
      const current = await getHistoryFile(id)
      setFile(current); chooseSheet(current, current.hojas[0].nombre); setStep(2)
    })
  }
  async function receive(selected?: File) {
    if (!selected) return
    if (!/\.(xlsx|xlsm)$/i.test(selected.name)) { setError('Selecciona un archivo .xlsx o .xlsm.'); return }
    if (selected.size > 25 * 1024 * 1024) { setError('El archivo supera los 25 MB. Divídelo por período.'); return }
    await run(async () => {
      const result = await uploadHistory(selected)
      setFile(result.data); chooseSheet(result.data, result.data.hojas[0].nombre); setStep(2); setReload(v => v + 1)
      if (result.duplicado) setNotice('Este archivo ya está guardado. Puedes continuar su revisión sin duplicar las horas.')
    })
    if (input.current) input.current.value = ''
  }
  async function review() {
    if (!file || !config) return
    await run(async () => {
      const current = batch?.estado === 'IMPORTADO' ? await getHistoryBatch(batch.id) : await previewHistory(file.id, config, batch?.version)
      rememberBatch(current); setReviewed(false); setPending(false); setStep(3); setReload(v => v + 1)
    })
  }
  async function page(offset: number, onlyPending: boolean) {
    if (!batch) return
    await run(async () => { setBatch(await getHistoryBatch(batch.id, offset, onlyPending)); setPending(onlyPending) })
  }
  async function confirm() {
    if (!batch || !reviewed) return
    await run(async () => {
      const current = await confirmHistory(batch)
      rememberBatch(current); setPending(false); setReload(v => v + 1)
      setNotice(`Importación completada: ${rowCount(current.resumen.listas)}. ${current.resumen.pendientes ? `${rowCount(current.resumen.pendientes)} ${current.resumen.pendientes === 1 ? 'permanece pendiente' : 'permanecen pendientes'} de revisión.` : 'La hoja está completa.'}`)
    })
  }
  const sheet = file?.hojas.find(s => s.nombre === config?.hoja)
  const headers = sheet?.muestra?.find(r => r.fila === config?.encabezado)?.celdas ?? []
  const samples = sheet?.muestra?.filter(r => r.fila > (config?.encabezado ?? 1)).slice(0, 3) ?? []
  const imported = batch?.estado === 'IMPORTADO'
  const mapped = config?.columnas ?? {}
  const valid = 'fecha' in mapped && ('codigo' in mapped || 'trabajador' in mapped) && ('ot' in mapped || 'centro_costo' in mapped) && ('horas' in mapped || 'costo' in mapped)

  return <div className="page-stack labor-history" aria-busy={busy}>
    <header className="labor-history__heading">
      <a href="/labor" className="labor-history__back"><Icon name="chevronLeft" size={16} />Tareo de producción</a>
      <div><p className="labor-history__eyebrow">BASE HISTÓRICA</p><h1 className="page-title">Importar tareo desde Excel</h1>
        <p className="page-subtitle">Carga las horas de todo el año y conserva el origen de cada registro.</p></div>
    </header>
    <ol className="labor-history__steps" aria-label="Progreso de la importación">{['Archivo', 'Columnas', 'Revisión'].map((name, index) => <li key={name} aria-current={step === index + 1 ? 'step' : undefined} data-complete={step > index + 1}><span>{step > index + 1 ? '✓' : index + 1}</span>{name}</li>)}</ol>
    {error && <div className="labor-history__alert is-error" role="alert">{error}{step === 1 && <button className="button button--secondary" disabled={busy} onClick={() => { setError(null); setReload(v => v + 1) }}>Reintentar</button>}</div>}
    {notice && <div className="labor-history__alert is-success" role="status">{notice}</div>}
    {step === 1 ? <>
      <section className="labor-history__intake surface" aria-labelledby="history-step-title">
        <div className="labor-history__upload" data-dragging={dragging} onDragOver={e => { e.preventDefault(); if (canManage && !busy) setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); if (canManage && !busy) void receive(e.dataTransfer.files[0]) }}>
          <span className="labor-history__file-icon"><Icon name="table" size={30} /></span>
          <h2 id="history-step-title" ref={heading} tabIndex={-1}>Tu base, tal como está en Excel</h2>
          <p>Arrastra el archivo aquí o selecciónalo desde tu equipo.<br />Podrás elegir la hoja y revisar las columnas en el siguiente paso.</p>
          <input ref={input} type="file" accept=".xlsx,.xlsm" className="sr-only" tabIndex={-1} aria-label="Archivo Excel" disabled={!canManage || busy} onChange={e => void receive(e.target.files?.[0])} />
          <button className="button button--primary" disabled={!canManage || busy} onClick={() => input.current?.click()}><Icon name="document" size={18} />{busy ? 'Leyendo archivo…' : 'Seleccionar Excel'}</button>
          <small>.xlsm y .xlsx · Hasta 25 MB · Hasta 100 000 filas</small>
          {!canManage && <p>Tu acceso permite consultar las cargas. Un responsable de tareo puede importar archivos.</p>}
        </div>
        <aside className="labor-history__guide"><h3>Antes de empezar</h3><ul>
          <li><strong>Una fila por registro</strong><span>Fecha, trabajador, OT o centro de costo, y horas o costo.</span></li>
          <li><strong>Sin copiar a una plantilla</strong><span>Relaciona tus columnas y confirma qué significa «Costo H.H.».</span></li>
          <li><strong>Revisión antes de guardar</strong><span>Verás los totales, las coincidencias y las filas pendientes.</span></li>
        </ul><p>El archivo original se conserva. Las macros no se ejecutan.</p></aside>
      </section>
      <section className="labor-history__recent surface"><header><div><h2>Archivos recibidos</h2><p>Continúa una revisión o consulta las hojas que ya importaste.</p></div><span>Últimos 50</span></header>
        {loading ? <p role="status">Cargando archivos…</p> : !files.length ? <div className="labor-history__empty"><Icon name="history" size={24} /><strong>Tu histórico comienza aquí</strong><p>Cuando subas tu primer Excel, encontrarás sus hojas y su estado en esta lista.</p></div> : <ul>{files.map(f => <li key={f.id}><Icon name="table" size={22} /><div><strong>{f.nombre}</strong><span>{f.hojas.length} hojas · {format(f.tamano / 1024)} KB{f.lotes.length ? ` · ${f.lotes.filter(b => b.estado === 'IMPORTADO').length} importadas` : ' · Sin revisar'}</span></div><button className="button button--secondary" disabled={busy} onClick={() => void openFile(f.id)}>Abrir<span className="sr-only"> {f.nombre}</span></button></li>)}</ul>}
      </section>
    </> : file && config ? <>
      <div className="labor-history__filebar"><Icon name="table" size={22} /><div><strong>{file.nombre}</strong><span>{file.hojas.length} hojas · Original conservado</span></div><a href={historyOriginalUrl(file.id)} className="button button--secondary">Descargar original</a><button className="button button--secondary" disabled={busy} onClick={() => { setStep(1); setError(null); setNotice(null) }}>Cambiar archivo</button></div>
      {step === 2 ? <section className="surface labor-history__mapping">
        <header><h2 id="history-step-title" ref={heading} tabIndex={-1}>Relaciona las columnas</h2><p>Las coincidencias sugeridas se pueden cambiar. Solo se leen las filas después del encabezado.</p></header>
        <div className="labor-history__selectors"><label>Hoja del Excel<select value={config.hoja} disabled={busy} onChange={e => chooseSheet(file, e.target.value)}>{file.hojas.map(s => <option key={s.nombre} value={s.nombre}>{s.nombre} · {format(s.filas)} filas</option>)}</select></label><label>Fila de encabezados<select disabled={busy || imported || !canManage} value={config.encabezado} onChange={e => { const header = Number(e.target.value); setConfig({ ...config, encabezado: header, columnas: suggested(sheet!, header) }) }}>{sheet?.muestra?.map(r => <option key={r.fila} value={r.fila}>Fila {r.fila} · {r.celdas.slice(0, 3).map(c => c.valor).filter(Boolean).join(' / ')}</option>)}</select></label></div>
          <fieldset disabled={busy || imported || !canManage}><div className="labor-history__columns"><div className="labor-history__columnhead"><span>Campo en TSM Core</span><span>Columna en tu Excel</span><span>Ejemplo del archivo</span></div>{fields.map(([field, label, hint]) => <div className="labor-history__column" key={field}><label htmlFor={`history-${field}`}>{label}<small>{hint}</small></label><select id={`history-${field}`} value={mapped[field] ?? ''} onChange={e => { const columns = { ...mapped }; if (e.target.value === '') delete columns[field]; else columns[field] = Number(e.target.value); setConfig({ ...config, columnas: columns }) }}><option value="">Sin columna</option>{headers.map((c, index) => <option key={index} value={index} disabled={Object.entries(mapped).some(([f, column]) => f !== field && column === index)}>{index + 1}. {String(c.valor ?? `Columna ${index + 1}`)}</option>)}</select><span className="labor-history__sample">{mapped[field] !== undefined ? samples.map(r => r.celdas[mapped[field]]?.valor ?? '—').map(String).join(' · ') || '—' : '—'}</span></div>)}</div>
          {'costo' in mapped && <div className="labor-history__cost"><div><h3>¿Qué representa el costo en tu archivo?</h3><p>Usaremos el valor histórico del Excel. Las celdas vacías seguirán pendientes de valorizar.</p></div><label>Significado del costo<select value={config.modo_costo} onChange={e => setConfig({ ...config, modo_costo: e.target.value as HistoryConfig['modo_costo'] })}><option value="SIN_CONFIRMAR">Selecciona el significado</option><option value="IMPORTE">Importe total de la fila</option><option value="TARIFA">Tarifa por hora × horas de la fila</option></select></label><label>Moneda<select value={config.moneda ?? ''} onChange={e => setConfig({ ...config, moneda: e.target.value || null })}><option value="">Selecciona la moneda</option><option value="PEN">Soles · PEN</option><option value="USD">Dólares · USD</option></select></label></div>}
        </fieldset>
        {imported && <p className="labor-history__alert is-success">Esta hoja ya fue importada. Puedes consultar sus registros.</p>}
        <footer className="labor-history__footer"><p>Los registros sin horario pueden formar parte del histórico.</p><button className="button button--primary" disabled={busy || (!imported && (!valid || !canManage))} onClick={() => void review()}>{busy ? 'Preparando revisión…' : imported ? 'Ver registros importados' : 'Revisar datos'}<Icon name="chevron" size={16} /></button></footer>
      </section> : batch && <section className="surface labor-history__review">
        <header><div><h2 id="history-step-title" ref={heading} tabIndex={-1}>{imported ? 'Hoja importada' : 'Revisa antes de importar'}</h2><p>{batch.hoja} · {readableDate(batch.resumen.desde)} — {readableDate(batch.resumen.hasta)} · {stateLabel(batch.estado)}</p></div><button className="button button--secondary" disabled={busy} onClick={() => setStep(2)}>{imported ? 'Ver columnas / otra hoja' : 'Volver a columnas'}</button></header>
        <dl className="labor-history__totals"><div><dt>Filas del archivo</dt><dd>{format(batch.resumen.filas)}</dd></div><div><dt>{imported ? 'Filas importadas' : 'Listas para importar'}</dt><dd>{format(batch.resumen.listas)}</dd></div><div data-warning={batch.resumen.pendientes > 0}><dt>Pendientes de revisión</dt><dd>{format(batch.resumen.pendientes)}</dd></div><div><dt>Horas {imported ? 'importadas' : 'listas'}</dt><dd>{format(batch.resumen.horas_listas)} <small>h</small></dd></div></dl>
        <div className="labor-history__reconciliation"><p>Horas leídas del Excel: <strong>{format(batch.resumen.horas_origen)} h</strong>. Las filas pendientes se excluyen de la importación.</p>{'costo' in mapped && (config.modo_costo !== 'SIN_CONFIRMAR' && config.moneda ? <p>Importe conocido del Excel: {config.moneda} {format(batch.resumen.importe_origen ?? batch.resumen.importe_listo)} · {imported ? 'Importado' : 'Listo para importar'}: <strong>{config.moneda} {format(batch.resumen.importe_listo)}</strong> · {rowCount(batch.resumen.sin_costo)} sin costo entre las listas.</p> : <p>Confirma el significado del costo y su moneda para comparar los importes.</p>)}<p>Este histórico se conserva por separado del tareo diario. No crea horarios ni vuelve a calcular jornales.</p></div>
        <div className="labor-history__tablebar"><div role="group" aria-label="Filtrar registros"><button className={`button ${!pending ? 'button--primary' : 'button--secondary'}`} aria-pressed={!pending} disabled={busy} onClick={() => void page(0, false)}>Todas ({batch.resumen.filas})</button><button className={`button ${pending ? 'button--primary' : 'button--secondary'}`} aria-pressed={pending} disabled={busy} onClick={() => void page(0, true)}>Pendientes ({batch.resumen.pendientes})</button></div><span>Filas {(batch.offset ?? 0) + ((batch.filas?.length ?? 0) ? 1 : 0)}–{(batch.offset ?? 0) + (batch.filas?.length ?? 0)} de {batch.total ?? 0}</span></div>
        <div className="labor-history__table" tabIndex={0} role="region" aria-label="Vista previa de los registros"><table><thead><tr><th>Fila</th><th>Fecha</th><th>Trabajador</th><th>Destino</th><th>Horas</th>{'costo' in mapped && <th>Importe</th>}<th>Revisión</th></tr></thead><tbody>{batch.filas?.map(row => <tr key={row.fila}><td>{row.fila}</td><td>{readableDate(row.fecha)}</td><td><strong>{row.origen.trabajador || row.origen.codigo || 'Sin trabajador'}</strong>{row.origen.trabajador && <small>{row.origen.codigo}</small>}</td><td>{row.origen.ot || row.origen.centro_costo || '—'}</td><td className="labor-history__numeric">{row.horas === null ? '—' : format(row.horas)}</td>{'costo' in mapped && <td className="labor-history__numeric">{row.importe === null ? 'Sin costo' : format(row.importe)}</td>}<td><span className={`labor-history__badge ${row.pendientes.length ? 'is-pending' : 'is-ready'}`}>{row.pendientes.length ? 'Pendiente' : imported ? 'Importada' : 'Lista'}</span>{[...row.pendientes, ...row.advertencias].map((text, i) => <small key={i}>{text}</small>)}</td></tr>)}</tbody></table>{batch.total === 0 && <p className="labor-history__empty">No hay filas pendientes en esta hoja.</p>}</div>
        <div className="labor-history__pagination"><button className="button button--secondary" disabled={busy || !batch.offset} onClick={() => void page(Math.max(0, (batch.offset ?? 0) - 100), pending)}>Anterior</button><button className="button button--secondary" disabled={busy || batch.next_offset == null} onClick={() => void page(batch.next_offset!, pending)}>Siguiente</button></div>
        {!imported && <footer className="labor-history__confirm"><label><input type="checkbox" checked={reviewed} disabled={busy || !canManage} onChange={e => setReviewed(e.target.checked)} /><span>Revisé las columnas y los totales. Importar {rowCount(batch.resumen.listas)} {batch.resumen.listas === 1 ? 'lista' : 'listas'} y conservar {rowCount(batch.resumen.pendientes)} {batch.resumen.pendientes === 1 ? 'pendiente' : 'pendientes'}.</span></label><button className="button button--primary" disabled={busy || !reviewed || !batch.resumen.listas || !canManage} onClick={() => void confirm()}>{busy ? 'Importando…' : `Importar ${rowCount(batch.resumen.listas)}`}</button></footer>}
      </section>}
    </> : null}
  </div>
}
