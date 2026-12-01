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

export function OrderProgressAccessPanel({ orderId }: { orderId: number }) {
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
      <span className="ot-share__icon" aria-hidden="true"><OrderMotionIcon name="link" /></span>
      <div className="ot-share__title">
        <h3>Enlace de consulta de la OT</h3>
        <p>El cliente ve el avance de esta OT sin crear una cuenta: entra con el enlace y escribe su nombre.</p>
      </div>
      <span className={`ot-share__state is-${state}`}><i aria-hidden="true" />{stateLabel}</span>
    </header>

    {error && <ApiErrorNotice error={error} />}
    {notice && <p className="ot-share__notice" role="status"><Icon name="check" size={16} />{notice}</p>}

    <form className="ot-share__form" onSubmit={submit}>
      <div className="ot-share__field">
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
                <Icon name="close" size={14} />
              </button>
            </li>)}
          </ul>}
          <input id={`ot-share-name-${orderId}`} value={draft} maxLength={1200} autoComplete="off"
            placeholder={people.length ? 'Agregar otra persona' : 'Escribe un nombre y presiona Enter'}
            onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown} onPaste={onPaste} onBlur={() => add(draft)} />
        </div>
        <p className="ot-share__hint">Solo entran las personas de esta lista. El enlace dura 3 días desde que se genera.</p>
      </div>
      <button type="submit" className="button button--primary ot-share__submit" disabled={busy || !access || !list.length}>
        {busy ? 'Guardando…' : access?.active ? 'Guardar nombres' : access?.expired ? 'Generar nuevo enlace' : 'Generar enlace de la OT'}
      </button>
    </form>

    {access?.expired && access.expires_at && <p className="ot-share__expired"><Icon name="warning" size={16} />El enlace anterior venció el {reportClock(access.expires_at)} (hora de Lima).</p>}

    {url && <section className="ot-share__issued" aria-label="Enlace generado">
      <div className="ot-share__url">
        <label htmlFor={`ot-share-url-${orderId}`}>Enlace para el cliente</label>
        <div>
          <input id={`ot-share-url-${orderId}`} readOnly value={url} onFocus={event => event.currentTarget.select()} />
          {navigator.clipboard && <button type="button" className={`ot-share__copy${copied ? ' is-copied' : ''}`} onClick={() => void copy(url)}>
            <Icon name={copied ? 'check' : 'document'} size={16} />{copied ? 'Copiado' : 'Copiar enlace'}
          </button>}
        </div>
      </div>
      {access?.expires_at && <p className="ot-share__expiry">
        <OrderMotionIcon name="clock" />
        <span>Vence el <time dateTime={access.expires_at}>{reportClock(access.expires_at)}</time> (hora de Lima)</span>
        <b>Quedan {remaining(access.expires_at)}</b>
      </p>}
      <div className="ot-share__actions">
        <a className="button button--secondary" href={url} target="_blank" rel="noreferrer"><OrderMotionIcon name="external-link" />Abrir consulta</a>
        <button type="button" className="button ot-share__revoke" disabled={busy} onClick={() => manage('revoke')}>Desactivar enlace de la OT</button>
      </div>
    </section>}

    {canAudit && <details className="ot-share__audit">
      <summary><OrderMotionIcon name="clipboard-list" />Registro de ingresos<Icon name="chevronDown" size={16} className="ot-share__chevron" /></summary>
      <div className="ot-share__audit-body">
        <button type="button" className="button button--secondary" disabled={busy} onClick={loadAudit}>{records ? 'Actualizar ingresos' : 'Ver ingresos'}</button>
        {records && (records.length ? <div className="ot-share__audit-table"><table className="data-table"><thead><tr>
          <th>Nombre</th><th>Inicio en Lima</th><th>Dirección IP</th><th>Navegador</th><th>Fin o vencimiento</th>
        </tr></thead><tbody>{records.map(item => <tr key={item.id}>
          <td>{item.name}</td><td>{reportClock(item.started_at)}</td><td>{item.ip || '—'}</td><td>{item.user_agent || '—'}</td>
          <td>{reportClock(item.ended_at ?? item.expires_at)}</td>
        </tr>)}</tbody></table></div> : <p className="ot-share__empty">Todavía no se registran ingresos.</p>)}
      </div>
    </details>}
  </div>
}
