import { useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  MAX_DATE_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_SITE_LENGTH,
  MAX_STRUCTURE_LENGTH,
  TEMPLATE_CONTROL,
  type PhotoReportTemplate,
} from '../api'
import type { PhotoReportDraft, PhotoReportTarget, ReportProcess } from '../usePhotoReportDraft'
import { Icon } from '../../../shared/ui/Icon'

/** Logo del membrete: el mismo archivo que usa el servidor para el PDF. */
const LOGO_URL = '/static/images/nuevologo.png'
const PHOTOS_PER_ROW = 3

/** Alto justo para el texto: se escribe sobre la hoja sin barra de scroll. */
function useAutosize(value: string) {
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const element = field.current
    if (!element) return
    const fit = () => {
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
    }
    fit()
    // Con otro ancho el mismo texto ocupa otras líneas.
    if (typeof ResizeObserver === 'undefined') return
    let width = element.clientWidth
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return
      width = element.clientWidth
      fit()
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [value])
  return field
}

/** Lo que se ve en el proceso: un párrafo que va bajo sus fotos. */
function NoteField({ value, name, onChange }: { value: string; name: string; onChange: (value: string) => void }) {
  const field = useAutosize(value)
  return <textarea
    ref={field}
    value={value}
    maxLength={MAX_DESCRIPTION_LENGTH}
    rows={1}
    placeholder={`¿Qué se ve en ${name}?`}
    onChange={(event) => onChange(event.target.value)}
  />
}

/**
 * Campo de la cabecera que crece con el texto: una estructura larga
 * («Suministro de monopolo de 29.50 m galvanizado») se lee entera, como en
 * el PDF, en vez de cortarse en una línea.
 */
function GrowingField({ value, maxLength, label, onChange }: {
  value: string
  maxLength: number
  label: string
  onChange: (value: string) => void
}) {
  const field = useAutosize(value)
  return <span className="rs-edit">
    <textarea
      ref={field}
      className="rs-inline rs-inline--grow"
      rows={1}
      value={value}
      maxLength={maxLength}
      aria-label={label}
      onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
      onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }}
    />
    <Icon name="edit" />
  </span>
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = []
  for (let index = 0; index < items.length; index += size) rows.push(items.slice(index, index + size))
  return rows
}

/**
 * La hoja del reporte, tal como va quedando.
 *
 * Reproduce la plantilla elegida con las fotos y textos de este reporte. Cada
 * proceso es un casillero: tocarlo abre sus fotos, y debajo se escribe lo que
 * se ve. Sólo los procesos con fotos salen en el PDF, numerados en orden, igual
 * que los numera el servidor.
 */
export function ReportSheet({
  draft,
  order,
  template,
  onOpenProcess,
}: {
  draft: PhotoReportDraft
  order: PhotoReportTarget
  template: PhotoReportTemplate
  onOpenProcess: (key: string, trigger: HTMLElement) => void
}) {
  const control = TEMPLATE_CONTROL[template]
  // El servidor pone MATERIA PRIMA primero y numera sólo lo que tiene fotos.
  const withPhotos = draft.processes.filter((process) => process.photos.length > 0)
  const ordered = [
    ...withPhotos.filter((process) => process.name.toUpperCase().includes('MATERIA PRIMA')),
    ...withPhotos.filter((process) => !process.name.toUpperCase().includes('MATERIA PRIMA')),
  ]
  const numberOf = (process: ReportProcess) => ordered.indexOf(process) + 1

  const field = (label: string, value: ReactNode) => <div className="rs-field" key={label}><small>{label}</small><span>{value}</span></div>
  const data = [
    field('Cliente', order.client || 'Sin cliente'),
    field('Site', <GrowingField
      value={draft.site}
      maxLength={MAX_SITE_LENGTH}
      label="Site impreso en el reporte"
      onChange={(value) => draft.editHeader('site', value)}
    />),
    field('Estructura', <GrowingField
      value={draft.structure}
      maxLength={MAX_STRUCTURE_LENGTH}
      label="Estructura"
      onChange={(value) => draft.editHeader('structure', value)}
    />),
    field('Orden (OT)', order.number),
    field('Proceso', control.processLabel),
    field('Fecha inicio', <span className={`rs-edit ${draft.reportDate ? '' : 'is-empty'}`}>
      <input
        className="rs-inline"
        value={draft.reportDate}
        maxLength={MAX_DATE_LENGTH}
        aria-label="Fecha de inicio"
        onChange={(event) => draft.editHeader('reportDate', event.target.value)}
      />
      <Icon name="edit" />
    </span>),
  ]

  function header() {
    const logo = <img src={LOGO_URL} alt="Top Solution Metal" />
    const meta = <div className="rs-meta">
      <div><b>Código</b> {control.code}</div>
      <div><b>Versión</b> {control.version}</div>
      <div><b>Fecha</b> {control.date}</div>
    </div>
    if (template === 'avance_mosaico') {
      return <>
        <div className="rs-head rs-head--mosaic">
          {logo}
          <div className="rs-bigtitle"><h2>Avance fotográfico<br />de producción</h2><p>DEPARTAMENTO DE PRODUCCIÓN</p></div>
          <table className="rs-control">
            <tbody>
              <tr><th scope="row">CÓDIGO</th><td>{control.code}</td></tr>
              <tr><th scope="row">VERSIÓN</th><td>{control.version}</td></tr>
              <tr><th scope="row">FECHA</th><td>{control.date}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="rs-bars rs-bars--head"><i /><i /></div>
        <div className="rs-data rs-data--panel">{data}</div>
      </>
    }
    if (template === 'avance_formato') {
      return <>
        <div className="rs-head rs-head--form">
          <div className="rs-head__logo">{logo}</div>
          <div className="rs-head__title"><strong>{control.title}</strong><span>DEPARTAMENTO DE PRODUCCIÓN</span><span>ÁREA: PRODUCCIÓN</span></div>
          {meta}
        </div>
        <p className="rs-caption">A. DATOS GENERALES DEL PROYECTO</p>
        <div className="rs-data rs-data--grid">{data}</div>
        <p className="rs-caption">B. REGISTRO FOTOGRÁFICO</p>
      </>
    }
    return <>
      <div className="rs-head rs-head--process">
        <div className="rs-head__logo">{logo}</div>
        <div className="rs-head__title"><strong>{control.title}</strong><span>DEPARTAMENTO DE PRODUCCIÓN</span></div>
        {meta}
      </div>
      <p className="rs-caption rs-caption--solid">A. DATOS GENERALES DEL PROYECTO</p>
      <div className="rs-data rs-data--grid">{data}</div>
      <p className="rs-caption rs-caption--solid">B. REGISTRO FOTOGRÁFICO</p>
    </>
  }

  function img(photoId: string) {
    const photo = draft.photoById(photoId)
    const src = photo ? draft.displayOf(photo) : null
    return src ? <img src={src} alt={photo?.nombre || ''} /> : <span className="rs-missing"><Icon name="image" /></span>
  }

  function photosOf(process: ReportProcess, number: number) {
    if (template === 'avance_mosaico') {
      const lead = process.photos.slice(0, 3)
      const rest = process.photos.slice(3)
      return <>
        <div className={`rs-mosaic n${lead.length}`}>
          <span className="rs-tag"><i>{String(number).padStart(2, '0')}</i>{process.name}</span>
          {lead.map((id, index) => <div key={id} className={index === 0 ? 'big' : ''}>{img(id)}</div>)}
        </div>
        {chunk(rest, PHOTOS_PER_ROW).map((row) => (
          <div key={row[0]} className="rs-row">{row.map((id) => <div key={id} className="rs-cell">{img(id)}</div>)}</div>
        ))}
      </>
    }
    return chunk(process.photos, PHOTOS_PER_ROW).map((row, rowIndex) => (
      <div key={row[0]} className="rs-row">
        {row.map((id, index) => <div key={id} className="rs-cell">
          {img(id)}
          {template === 'avance_formato' && (
            <small className="rs-label">Foto {String(number).padStart(2, '0')}.{rowIndex * PHOTOS_PER_ROW + index + 1} <span>· {process.name}</span></small>
          )}
        </div>)}
      </div>
    ))
  }

  function processBlock(process: ReportProcess) {
    const number = numberOf(process)
    const hasPhotos = process.photos.length > 0
    // En Mosaico el número y el nombre ya van en la etiqueta sobre la foto:
    // arriba sólo queda el rótulo para editar, sin repetirlos.
    const chrome = !hasPhotos || template === 'avance_mosaico'
    const title = <span className="rs-proc__title">
      {hasPhotos && !chrome ? `${String(number).padStart(2, '0')}. ` : ''}
      <span className="rs-edit rs-edit--process">
        <input
          key={process.name}
          className="rs-inline rs-proc__name"
          defaultValue={process.name}
          aria-label={`Nombre del proceso ${process.name}`}
          onBlur={(event) => { if (event.target.value.trim().toUpperCase() !== process.name) draft.renameProcess(process.key, event.target.value) }}
          onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
        />
        <Icon name="edit" />
      </span>
    </span>
    const tools = <span className="rs-proc__tools">
      <button type="button" className="rs-tool" onClick={(event) => onOpenProcess(process.key, event.currentTarget)}>
        <Icon name="image" /> {hasPhotos ? `Fotos (${process.photos.length})` : 'Elegir fotos'}
      </button>
      {draft.processes.length > 1 && (
        <button type="button" className="rs-tool rs-tool--quiet" aria-label={`Quitar ${process.name} del reporte`} onClick={() => draft.removeProcess(process.key)}>
          <Icon name="close" />
        </button>
      )}
    </span>
    const barTop = template === 'avance_formato' && hasPhotos
    return <section key={process.key} className={`rs-proc ${hasPhotos ? 'has-photos' : 'is-empty'}`} aria-label={`Proceso ${process.name}`}>
      {(barTop || !hasPhotos || template === 'avance_mosaico') && (
        <div className={`rs-proc__head ${barTop ? 'is-bar' : ''} ${chrome ? 'is-chrome' : ''}`}>{title}{tools}</div>
      )}
      {hasPhotos
        ? <button type="button" className="rs-proc__photos" onClick={(event) => onOpenProcess(process.key, event.currentTarget)} aria-label={`Cambiar las fotos de ${process.name}`}>
            {photosOf(process, number)}
          </button>
        : <button type="button" className="rs-slot" onClick={(event) => onOpenProcess(process.key, event.currentTarget)}>
            <Icon name="image" />
            <span>Toca para elegir las fotos de {process.name}</span>
            <small>Sin fotos, este proceso no sale en el reporte.</small>
          </button>}
      {hasPhotos && template === 'proceso' && <div className="rs-proc__head is-bar is-foot">{title}{tools}</div>}
      {hasPhotos && <label className="rs-note">
        <span className="rs-note__heading">Descripción de {process.name} <small>Opcional</small></span>
        <NoteField value={process.description} name={process.name} onChange={(value) => draft.describeProcess(process.key, value)} />
        {process.description.length > MAX_DESCRIPTION_LENGTH - 100 && (
          <small>{process.description.length} / {MAX_DESCRIPTION_LENGTH}</small>
        )}
      </label>}
    </section>
  }

  return <article className={`rs-sheet rs-sheet--${template}`} aria-label="Hoja del reporte">
    {header()}
    <div className="rs-processes">{draft.processes.map(processBlock)}</div>
    <button type="button" className="rs-add" onClick={(event) => onOpenProcess(draft.addProcess(), event.currentTarget)}>
      Añadir proceso
    </button>
    <footer className="rs-foot">
      <div className="rs-foot__row">
        <strong>TOP SOLUTION METAL S.A.C.</strong>
        <small>Planta: Urb. Fundo, Av. Chacra Cerro MZ c, Comas 15316<br />Web: www.topsolutionmetal.com | Email: roxana.cardenas@topsolutionmetal.com</small>
      </div>
      <div className="rs-bars"><i /><i /></div>
    </footer>
  </article>
}
