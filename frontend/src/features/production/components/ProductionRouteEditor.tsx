import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ApiClientError } from '../../../shared/api/client'
import { Icon } from '../../../shared/ui/Icon'
import {
  activateManualProductionRoute,
  saveManualProductionRoute,
} from '../api'
import type { ProductionRouteConfiguration, ProductionRouteStep } from '../types'

interface DraftStep {
  process_id: number
  code: string
  name: string
  weight: string
}

const focusable = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function cents(value: string): number | null {
  const normalized = value.trim().replace(',', '.')
  if (!/^\d{1,3}(?:\.\d{0,2})?$/.test(normalized)) return null
  const [whole, fraction = ''] = normalized.split('.')
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(result) && result <= 10000 ? result : null
}

function errorMessage(error: unknown) {
  return error instanceof ApiClientError
    ? error.message
    : 'No se pudo guardar la ruta. Revisa los datos y vuelve a intentarlo.'
}

export function ProductionRouteEditor({
  orderId,
  orderNumber,
  configuration,
  returnFocus,
  onChanged,
  onClose,
}: {
  orderId: number
  orderNumber: string
  configuration: ProductionRouteConfiguration
  returnFocus: HTMLButtonElement | null
  onChanged: () => void
  onClose: () => void
}) {
  const source = configuration.draft_version
    ?? configuration.active_version
    ?? (configuration.steps.length ? {
      id: 0,
      number: 0,
      state: configuration.state,
      total_weight: configuration.total_weight,
      steps: configuration.steps,
    } : null)
  const [name, setName] = useState(
    configuration.mode === 'UNCONFIGURED'
      ? `Ruta ${orderNumber}`
      : configuration.name,
  )
  const [steps, setSteps] = useState<DraftStep[]>(() => (
    source?.steps
      .filter((step): step is ProductionRouteStep & { process_id: number } => step.process_id != null)
      .map((step) => ({
        process_id: step.process_id,
        code: step.code,
        name: step.name,
        weight: step.weight == null ? '' : step.weight.toFixed(2),
      })) ?? []
  ))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const dialog = useRef<HTMLDivElement>(null)

  const used = useMemo(() => new Set(steps.map((step) => step.process_id)), [steps])
  const available = configuration.catalog.filter((process) => !used.has(process.id))
  const processRows = [
    ...steps.map((step) => configuration.catalog.find((process) => process.id === step.process_id) ?? {
      id: step.process_id,
      code: step.code,
      name: step.name,
    }),
    ...available,
  ]
  const parsedWeights = steps.map((step) => cents(step.weight))
  const validWeights = parsedWeights.every((value) => value !== null)
  const totalCents = validWeights
    ? parsedWeights.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    : null
  const total = totalCents === null ? null : totalCents / 100
  // Stated in points rather than derived from the total on screen, so the
  // operator is never asked to do the subtraction that decides activation.
  const remaining = totalCents === null ? null : (10000 - totalCents) / 100
  const totalState = totalCents === null
    ? 'is-invalid'
    : totalCents === 10000
      ? 'is-valid'
      : totalCents > 10000
        ? 'is-invalid'
        : 'is-draft'

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus()
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !dialog.current) return
      const items = Array.from(
        dialog.current.querySelectorAll<HTMLElement>(focusable),
      )
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = previousOverflow
      returnFocus?.focus({ preventScroll: true })
    }
  }, [onClose, returnFocus])

  function toggleProcess(process: { id: number; code: string; name: string }, selected: boolean) {
    setSteps((current) => selected
      ? [...current, { ...process, process_id: process.id, weight: '' }]
      : current.filter((step) => step.process_id !== process.id))
    setNotice('')
  }

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= steps.length) return
    setSteps((current) => {
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
    setNotice('')
  }

  async function save(activate: boolean) {
    if (!name.trim() || !validWeights || totalCents === null || totalCents > 10000) return
    setBusy(true); setError(''); setNotice('')
    try {
      await saveManualProductionRoute(orderId, {
        name: name.trim(),
        steps: steps.map((step) => ({
          process_id: step.process_id,
          weight: step.weight.trim().replace(',', '.'),
        })),
      })
      if (activate) await activateManualProductionRoute(orderId)
      setNotice(activate ? 'Ruta activada para esta OT.' : 'Borrador guardado sin normalizar pesos.')
      onChanged()
      if (activate) onClose()
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className="production-drawer-layer" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <div
        ref={dialog}
        className="production-drawer production-route-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="route-editor-title"
        tabIndex={-1}
      >
        <header className="production-drawer__header">
          <div>
            <h2 id="route-editor-title">Configurar ruta</h2>
            <p>Ruta de fabricación propia · OT {orderNumber}</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar editor de ruta">
            <Icon name="close" />
          </button>
        </header>

        <div className="production-drawer__body">
          {configuration.locked && (
            <p className="route-editor__locked" role="status">
              {configuration.lock_reason}
            </p>
          )}
          {error && <p className="execution-error" role="alert">{error}</p>}
          {notice && <p className="route-editor__notice" role="status">{notice}</p>}

          <label className="field route-editor__name">
            <span>Nombre</span>
            <input
              type="text"
              value={name}
              maxLength={100}
              disabled={busy || configuration.locked}
              onChange={(event) => { setName(event.target.value); setNotice('') }}
            />
          </label>

          <section className="route-editor__sequence" aria-labelledby="route-sequence-title">
            <header>
              <div>
                <h3 id="route-sequence-title">Procesos y peso</h3>
                <p>Selecciona solo los procesos que esta OT utiliza.</p>
              </div>
              <div className="route-editor__totals">
                <span>Total <strong className={`route-editor__total ${totalState}`}>{total === null ? 'Inválido' : `${total.toFixed(2)}%`}</strong></span>
                <span>Restante <strong className={`route-editor__remaining ${totalState}`}>{remaining === null ? '—' : `${remaining.toFixed(2)}%`}</strong></span>
              </div>
            </header>

            <div className="route-editor__column-head" aria-hidden="true"><span>Proceso</span><span>Peso</span></div>
            <ol className="route-editor__steps">
              {processRows.map((process) => {
                const index = steps.findIndex((step) => step.process_id === process.id)
                const selected = index >= 0
                const step = selected ? steps[index] : null
                return (
                  <li key={process.id} className={selected ? 'is-selected' : ''}>
                    <label className="route-editor__selection">
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={busy || configuration.locked}
                        onChange={(event) => toggleProcess(process, event.target.checked)}
                      />
                      <span className="route-editor__order">{selected ? String(index + 1).padStart(2, '0') : '—'}</span>
                      <span className="route-editor__process">
                        <strong>{process.name}</strong>
                        <small>{process.code.toUpperCase()}</small>
                      </span>
                    </label>
                    {step && <>
                      <label className="route-editor__weight">
                        <span className="sr-only">Peso de {step.name}</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Peso de ${step.name}`}
                          value={step.weight}
                          disabled={busy || configuration.locked}
                          aria-invalid={cents(step.weight) === null}
                          onChange={(event) => {
                            const value = event.target.value
                            setSteps((current) => current.map((item, itemIndex) => (
                              itemIndex === index ? { ...item, weight: value } : item
                            )))
                            setNotice('')
                          }}
                        />
                        <b>%</b>
                      </label>
                      <div className="route-editor__row-actions">
                        <button type="button" disabled={busy || configuration.locked || index === 0} onClick={() => move(index, -1)}>Subir</button>
                        <button type="button" disabled={busy || configuration.locked || index === steps.length - 1} onClick={() => move(index, 1)}>Bajar</button>
                      </div>
                    </>}
                  </li>
                )
              })}
            </ol>
          </section>

          <p className="route-editor__rule">El borrador admite menos de 100%. Para activar, el total debe ser exactamente 100.00%.</p>
        </div>

        <footer className="production-drawer__footer">
          <button type="button" className="button button--secondary" onClick={onClose}>Cancelar</button>
          <button
            type="button"
            className="button button--secondary"
            disabled={busy || configuration.locked || !name.trim() || !validWeights || totalCents === null || totalCents > 10000}
            onClick={() => save(false)}
          >
            {busy ? 'Guardando…' : 'Guardar borrador'}
          </button>
          <button
            type="button"
            className="button button--primary"
            disabled={busy || configuration.locked || !name.trim() || totalCents !== 10000}
            onClick={() => save(true)}
          >
            Activar ruta
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
