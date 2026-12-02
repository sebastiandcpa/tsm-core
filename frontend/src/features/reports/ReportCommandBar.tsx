import { WrittenEditorTabs, type EditorSection } from './WrittenEditorTabs'

export interface MissingItem { label: string; section: string }

const SAVE_TEXT = {
  full: { short: 'Borrador guardado', long: 'El borrador se guarda solo en este navegador para esta OT.' },
  lite: { short: 'Guardado sin algunas fotos', long: 'Los textos están guardados. Algunas fotos o ediciones no caben en este navegador: mantén la página abierta hasta generar el PDF.' },
  failed: { short: 'Sin guardar', long: 'No se pudo guardar el borrador en este navegador. Mantén esta página abierta hasta generar el PDF.' },
} as const

/**
 * Una sola barra para el editor de informes: los pasos numerados a la izquierda y, a la
 * derecha, si el borrador está guardado y «Generar PDF». Si todavía no se puede generar,
 * dice qué falta y lleva al paso donde se completa.
 */
export function ReportCommandBar({ id, sections, active, onChange, saved, missing, generating, locked, onGenerate }: {
  id: string
  sections: EditorSection[]
  active: string
  onChange: (section: string) => void
  saved: 'full' | 'lite' | 'failed' | string
  missing: MissingItem[]
  generating: boolean
  locked: boolean
  onGenerate: () => void
}) {
  const save = SAVE_TEXT[saved as keyof typeof SAVE_TEXT] ?? SAVE_TEXT.failed
  const ready = missing.length === 0
  return <div className="report-commandbar">
    <WrittenEditorTabs id={id} sections={sections} active={active} onChange={onChange} numbered />
    <div className="report-commandbar__end">
      <span className={`report-save is-${saved in SAVE_TEXT ? saved : 'failed'}`} role="status" title={save.long}><i aria-hidden="true" />{save.short}</span>
      <button type="button" className="button button--primary" disabled={locked || !ready} onClick={onGenerate}
        aria-describedby={ready ? undefined : `${id}-missing`}>{generating ? 'Generando…' : 'Generar PDF'}</button>
    </div>
    {!ready && <p className="report-commandbar__missing" id={`${id}-missing`}>
      Para generar el PDF falta {missing.map((item, index) => <span key={item.label}>
        {index > 0 && (index === missing.length - 1 ? ' y ' : ', ')}
        <button type="button" className="studio-link" onClick={() => onChange(item.section)}>{item.label}</button>
      </span>)}.
    </p>}
  </div>
}
