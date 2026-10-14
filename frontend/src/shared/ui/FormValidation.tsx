import { useEffect, useId, useRef, useState } from 'react'

export interface FieldIssue { fieldId: string; message: string; inlineMessage?: string }

export function focusFormField(id: string) {
  const field = document.getElementById(id)
  for (let parent = field?.parentElement; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true
  }
  field?.focus()
  field?.scrollIntoView?.({ block: 'center', inline: 'nearest' })
}

export function nativeFieldIssues(form: HTMLFormElement): FieldIssue[] {
  return Array.from(form.elements).flatMap((field) => {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)
      || !field.id || !field.willValidate || field.validity.valid) return []
    const label = field.labels?.[0]?.textContent?.trim() || 'este dato'
    let message = `Revisa ${label.toLocaleLowerCase('es')}.`
    if (field.validity.valueMissing) message = `Completa ${label.toLocaleLowerCase('es')}.`
    else if (field instanceof HTMLInputElement && field.validity.rangeUnderflow) message = `${label}: el valor mínimo es ${field.min}.`
    else if (field instanceof HTMLInputElement && field.validity.rangeOverflow) message = `${label}: el valor máximo es ${field.max}.`
    else if (field.validity.badInput || field.validity.typeMismatch) message = `Introduce un valor válido en ${label.toLocaleLowerCase('es')}.`
    else if (field.validity.stepMismatch) message = `${label}: introduce un número entero válido.`
    return [{ fieldId: field.id, message }]
  })
}

export function useFormValidation() {
  const [issues, setIssues] = useState<FieldIssue[]>([])
  const focusPending = useRef(false)
  useEffect(() => {
    if (!focusPending.current) return
    focusPending.current = false
    if (issues[0]) focusFormField(issues[0].fieldId)
  }, [issues])
  const errors = Object.fromEntries(issues.map((issue) => [issue.fieldId, issue.inlineMessage ?? issue.message]))
  return {
    issues, errors,
    show(next: FieldIssue[]) {
      focusPending.current = true
      setIssues([...new Map(next.map((issue) => [issue.fieldId, issue])).values()])
    },
    clear(id: string) { setIssues((current) => current.some((issue) => issue.fieldId === id) ? current.filter((issue) => issue.fieldId !== id) : current) },
    clearPrefix(prefix: string) { setIssues((current) => current.filter((issue) => !issue.fieldId.startsWith(prefix))) },
    reset() { setIssues([]) },
    fieldProps(id: string, hintId?: string) {
      return {
        'aria-invalid': errors[id] ? true as const : undefined,
        'aria-describedby': [hintId, errors[id] ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined,
      }
    },
  }
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={`${id}-error`} className="field-error">{message}</p> : null
}

export function FormErrorSummary({ issues }: { issues: FieldIssue[] }) {
  const titleId = useId()
  if (!issues.length) return null
  return <section className="form-error-summary" role="alert" aria-labelledby={titleId}>
    <h2 id={titleId}>Revisa estos datos</h2>
    <ul>{issues.map((issue) => <li key={issue.fieldId}>
      <button type="button" onClick={() => focusFormField(issue.fieldId)}>{issue.message}</button>
    </li>)}</ul>
  </section>
}
