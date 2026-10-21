import { useRef } from 'react'

export interface EditorSection { id: string; label: string; count?: number }

export function WrittenEditorTabs({ sections, active, onChange, id }: {
  sections: EditorSection[]; active: string; onChange: (id: string) => void; id: string
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  return <div className="written-editor-tabs" data-section-count={sections.length} role="tablist" aria-label="Secciones del informe">
    {sections.map((section, index) => <button
      key={section.id} type="button" role="tab" id={`${id}-tab-${section.id}`}
      aria-selected={active === section.id} aria-controls={`${id}-panel-${section.id}`}
      tabIndex={active === section.id ? 0 : -1} ref={(element) => { buttons.current[index] = element }}
      onClick={() => onChange(section.id)}
      onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })}
      onKeyDown={(event) => {
        let next = index
        if (event.key === 'ArrowRight') next = (index + 1) % sections.length
        else if (event.key === 'ArrowLeft') next = (index + sections.length - 1) % sections.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = sections.length - 1
        else return
        event.preventDefault()
        onChange(sections[next].id)
        buttons.current[next]?.focus()
      }}
    >{section.label}{section.count !== undefined && <span aria-hidden="true">{section.count}</span>}</button>)}
  </div>
}
