import { useEffect, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { getJson, postJson } from '../../../shared/api/client'
import { useCan } from '../../../shared/session'
import { Icon } from '../../../shared/ui/Icon'
import { ApiErrorNotice } from '../../../shared/ui/PageState'
import { OrderMotionIcon } from '../../orders/components/OrderMotionIcon'
import { orderAccessPath, orderSharedPagePath, type OrderProgressAccess, type OrderProgressLogin } from '../packingProgress'
import { reportClock } from './SharedProgressReport'
import './order-progress-access.css'

const MAX_NAMES = 60
const split = (value: string) => value.split(/[\n,;]+/).map(name => name.trim().replace(/\s+/g, ' ')).filter(Boolean)
const sameName = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0

function remaining(expiresAt: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((Date.parse(expiresAt) - now) / 60000))
  if (minutes >= 1440) { const days = Math.floor(minutes / 1440); return `${days} ${days === 1 ? 'día' : 'días'}` }
  if (minutes >= 60) { const hours = Math.floor(minutes / 60); return `${hours} ${hours === 1 ? 'hora' : 'horas'}` }
  return `${minutes} min`
}

type DeviceKind = 'phone' | 'tablet' | 'computer'
function describeDevice(agent: string): { kind: DeviceKind; label: string } {
  const ua = agent || ''
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador'
  const system = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  const kind: DeviceKind = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'tablet'
    : /Mobile|iPhone|Android/.test(ua) ? 'phone' : 'computer'
  return { kind, label: system ? `${browser} en ${system}` : ua ? browser : 'Dispositivo desconocido' }
}

function DeviceGlyph({ kind }: { kind: DeviceKind }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'computer' ? <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>
      : kind === 'tablet' ? <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M11 18h2" /></>
        : <><rect x="7" y="2.5" width="10" height="19" rx="2.2" /><path d="M11 18.5h2" /></>}
  </svg>
}

export function OrderProgressAccessPanel({ orderId, onClose }: { orderId: number; onClose?: () => void }) {
  const path = orderAccessPath(orderId)
  const canAudit = useCan('audit.view')
  const [access, setAccess] = useState<OrderProgressAccess | null>(null)
  const [people, setPeople] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [records, setRecords] = useState<OrderProgressLogin[] | null>(null)
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const [devicesOpen, setDevicesOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    getJson<{ data: OrderProgressAccess }>(path, controller.signal).then(result => {
      if (!controller.signal.aborted) { setAccess(result.data); setPeople(result.data.names) }
    }).catch(reason => { if (!controller.signal.aborted) setError(reason) })
    return () => controller.abort()
  }, [path])

  function add(value: string) {
    const incoming = split(value)
    if (!incoming.length) return
    setPeople(current => {
      const next = [...current]
      for (const name of incoming) if (!next.some(item => sameName(item, name)) && next.length < MAX_NAMES) next.push(name.slice(0, 120))
      return next
    })
    setDraft('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); add(draft) }
    else if (event.key === 'Backspace' && !draft && people.length) setPeople(current => current.slice(0, -1))
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData('text')
    if (!/[\n,;]/.test(text)) return
    event.preventDefault()
    add(text)
  }

  const pending = split(draft).filter(name => !people.some(item => sameName(item, name)))
  const list = [...people, ...pending]

  async function manage(action: 'save' | 'revoke') {
    setBusy(true); setError(null); setNotice(''); setCopied(false)
    try {
      const result = await postJson<{ data: OrderProgressAccess }>(path, { action, names: list })
      setAccess(result.data); setPeople(result.data.names); setDraft('')
      setNotice(action === 'revoke' ? 'Enlace y sesiones desactivados.'
        : result.data.token === access?.token ? 'Nombres autorizados guardados.' : 'Enlace de consulta generado.')
    } catch (reason) { setError(reason instanceof Error ? reason : new Error('No se pudo actualizar el enlace.')) }
    finally { setBusy(false) }
  }

  async function loadAudit() {
    setBusy(true); setError(null)
    try { setRecords((await getJson<{ data: OrderProgressLogin[] }>(`${path}/ingresos`)).data) }
    catch (reason) { setError(reason instanceof Error ? reason : new Error('No se pudo consultar los ingresos.')) }
    finally { setBusy(false) }
  }

  async function copy(url: string) {
    try { await navigator.clipboard.writeText(url); setCopied(true); setNotice('Enlace copiado.') }
    catch { setNotice('Copia el enlace desde el campo.') }
  }

  function submit(event: FormEvent) { event.preventDefault(); void manage('save') }
  const url = access?.token ? `${window.location.origin}${orderSharedPagePath}#${access.token}` : ''
  const state = !access ? 'loading' : access.active && url ? 'active' : access.expired ? 'expired' : 'none'
  const stateLabel = { loading: 'Consultando…', active: 'Activo', expired: 'Vencido', none: 'Sin enlace' }[state]

  return <div className="ot-share">
    <header className="ot-share__head">
      <div className="ot-share__title">
        <h3><span className="ot-share__glyph" aria-hidden="true"><OrderMotionIcon name="link" once /></span>Enlace de consulta de la OT</h3>
        <p>El cliente ve el avance de esta OT sin crear una cuenta: entra con el enlace y escribe su nombre.</p>
      </div>
      {onClose && <button type="button" className="ot-share__close" aria-label="Cerrar" onClick={onClose}><Icon name="close" size={18} /></button>}
    </header>

    {devicesOpen ? <div className="ot-share__scroll ot-share__devices">
      <div className="ot-share__devices-head">
        <button type="button" className="ot-share__back" onClick={() => setDevicesOpen(false)} aria-label="Volver al enlace">
          <Icon name="chevronLeft" size={18} />
        </button>
        <div>
          <h4>Dispositivos que ingresaron</h4>
          <p>Quién abrió la consulta de esta OT, desde qué equipo y cuándo.</p>
        </div>
        <button type="button" className="ot-share__refresh" disabled={busy} onClick={loadAudit} aria-label="Actualizar ingresos"><Icon name="refresh" size={16} /></button>
      </div>
      {error && <ApiErrorNotice error={error} />}
      {!records ? <p className="ot-share__empty">{busy ? 'Consultando ingresos…' : 'No se pudo consultar los ingresos.'}</p>
        : records.length ? <ul className="ot-share__device-list">
          {records.map(item => {
            const device = describeDevice(item.user_agent)
            const until = item.ended_at ?? item.expires_at
            const live = !item.ended_at && Date.parse(item.expires_at) > Date.now()
            return <li key={item.id}>
              <span className={`ot-share__device-icon is-${device.kind}`}><DeviceGlyph kind={device.kind} /></span>
              <div className="ot-share__device-main">
                <strong>{item.name}</strong>
                <span>{device.label}{item.ip ? ` · ${item.ip}` : ''}</span>
                <small>Entró {reportClock(item.started_at)} · {live ? `sesión hasta ${reportClock(until)}` : `terminó ${reportClock(until)}`}</small>
              </div>
              <span className={`ot-share__device-state${live ? ' is-live' : ''}`}><i aria-hidden="true" />{live ? 'Activo' : 'Cerrado'}</span>
            </li>
          })}
        </ul> : <p className="ot-share__empty">Todavía nadie ha ingresado con este enlace.</p>}
    </div> : <div className="ot-share__scroll">
      {error && <ApiErrorNotice error={error} />}
      {notice && <p className="ot-share__notice" role="status"><Icon name="check" size={16} />{notice}</p>}

      <ol className="ot-share__steps">
        <li className="ot-share__step">
          <span className="ot-share__step-n" aria-hidden="true">1</span>
          <form className="ot-share__form" onSubmit={submit}>
            <div className="ot-share__label-row">
              <label htmlFor={`ot-share-name-${orderId}`}>Nombres autorizados</label>
              <span>{list.length} {list.length === 1 ? 'persona' : 'personas'}</span>
            </div>
            <div className="ot-share__names" onClick={event => (event.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
              {people.length > 0 && <ul aria-label="Personas autorizadas">
                {people.map(name => <li key={name}>
                  <span className="ot-share__avatar" aria-hidden="true">{name.charAt(0).toLocaleUpperCase('es')}</span>
                  {name}
                  <button type="button" aria-label={`Quitar a ${name}`} onClick={() => setPeople(current => current.filter(item => item !== name))}>
                    <Icon name="close" size={13} />
                  </button>
                </li>)}
              </ul>}
              <input id={`ot-share-name-${orderId}`} value={draft} maxLength={1200} autoComplete="off"
                placeholder={people.length ? 'Agregar otra persona' : 'Escribe un nombre y presiona Enter'}
                onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown} onPaste={onPaste} onBlur={() => add(draft)} />
            </div>
            <p className="ot-share__hint">Solo entran las personas de esta lista. El enlace dura 3 días desde que se genera.</p>
            <button type="submit" className="button button--primary ot-share__submit" disabled={busy || !access || !list.length}>
              {busy ? 'Guardando…' : access?.active ? 'Guardar nombres' : access?.expired ? 'Generar nuevo enlace' : 'Generar enlace de la OT'}
            </button>
          </form>
        </li>

        <li className="ot-share__step">
          <span className="ot-share__step-n" aria-hidden="true">2</span>
          <section className="ot-share__link" aria-label="Enlace generado">
            <div className="ot-share__label-row">
              <h4>Enlace para el cliente</h4>
              <span className={`ot-share__state is-${state}`}><i aria-hidden="true" />{stateLabel}</span>
            </div>
            {access?.expired && access.expires_at && <p className="ot-share__expired"><Icon name="warning" size={15} />El enlace anterior venció el {reportClock(access.expires_at)} (hora de Lima).</p>}
            {url ? <>
              <div className="ot-share__url">
                <input id={`ot-share-url-${orderId}`} aria-label="Enlace para el cliente" readOnly value={url} onFocus={event => event.currentTarget.select()} />
                {navigator.clipboard && <button type="button" className={`ot-share__copy${copied ? ' is-copied' : ''}`} onClick={() => void copy(url)}>
                  <Icon name={copied ? 'check' : 'document'} size={15} />{copied ? 'Copiado' : 'Copiar enlace'}
                </button>}
              </div>
              {access?.expires_at && <p className="ot-share__expiry">
                <OrderMotionIcon name="clock" once />
                <span>Vence el <time dateTime={access.expires_at}>{reportClock(access.expires_at)}</time> (hora de Lima)</span>
                <b>Quedan {remaining(access.expires_at)}</b>
              </p>}
              <div className="ot-share__actions">
                <a className="button button--secondary" href={url} target="_blank" rel="noreferrer"><OrderMotionIcon name="external-link" once />Abrir consulta</a>
                <button type="button" className="button ot-share__revoke" disabled={busy} onClick={() => manage('revoke')}>Desactivar enlace</button>
              </div>
            </> : <p className="ot-share__placeholder">Al generarlo aparece aquí para copiarlo y enviarlo al cliente.</p>}
          </section>
        </li>
      </ol>

      {canAudit && <button type="button" className="ot-share__audit-open" onClick={() => { setDevicesOpen(true); void loadAudit() }}>
        <span className="ot-share__audit-icon"><DeviceGlyph kind="computer" /></span>
        <span><strong>Registro de ingresos</strong><small>Dispositivos y personas que abrieron la consulta</small></span>
        <Icon name="chevron" size={16} />
      </button>}
    </div>}
  </div>
}
