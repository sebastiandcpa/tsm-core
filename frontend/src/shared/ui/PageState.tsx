import type { ReactNode } from 'react'
import { Icon } from './Icon'
import type { IconName } from './Icon'
import { ApiClientError } from '../api/client'
import { reportPrefillFor, shortReference, useSupportActions } from '../support/context'
import { MediaWave } from './MediaWave'

export function SkeletonBlock({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={`skeleton-shimmer ${className}`} style={{ maxWidth: '100%', ...style }} aria-hidden="true" />
}

export function SkeletonSummary({ label = 'Cargando resumen', cells = 5 }: { label?: string; cells?: number }) {
  return <div className="summary-strip summary-skeleton" role="status" aria-label={label}>
    <span className="sr-only">{label}…</span>
    {Array.from({ length: cells }, (_, index) => <div key={index} aria-hidden="true">
      <SkeletonBlock style={{ width: '65%', height: 12 }} />
      <SkeletonBlock style={{ width: '35%', height: 26, marginTop: 8 }} />
      <SkeletonBlock style={{ width: '80%', height: 10, marginTop: 8 }} />
    </div>)}
  </div>
}

export function SkeletonTable({ rows = 6 }: { rows?: number }) {
  return (
    <div className="skeleton-table-wrap" role="status" aria-label="Cargando datos">
      <span className="sr-only">Cargando datos…</span>
      <div className="skeleton-table">
        {Array.from({ length: rows }).map((_, i) => (
          <div className="skeleton-row" key={i}>
            <SkeletonBlock style={{ width: '12%', height: '16px' }} />
            <SkeletonBlock style={{ width: '22%', height: '16px' }} />
            <SkeletonBlock style={{ width: '28%', height: '14px' }} />
            <SkeletonBlock style={{ width: '14%', height: '14px' }} />
            <SkeletonBlock style={{ width: '12%', height: '8px' }} />
            <SkeletonBlock style={{ width: '8%', height: '22px', borderRadius: '999px' }} />
          </div>
        ))}
      </div>
    </div>
  )
}

export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="skeleton-cards" role="status" aria-label="Cargando tarjetas">
      <span className="sr-only">Cargando tarjetas…</span>
      {Array.from({ length: count }).map((_, i) => (
        <div className="skeleton-card" key={i}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
            <SkeletonBlock style={{ width: '140px', height: '18px' }} />
            <SkeletonBlock style={{ width: '80px', height: '22px', borderRadius: '999px' }} />
          </div>
          <SkeletonBlock style={{ width: '65%', height: '14px', marginBottom: '14px' }} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            <SkeletonBlock style={{ height: '32px' }} />
            <SkeletonBlock style={{ height: '32px' }} />
            <SkeletonBlock style={{ height: '32px' }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function SkeletonObjectHeader() {
  return (
    <div className="skeleton-object-header" role="status" aria-label="Cargando vista">
      <span className="sr-only">Cargando vista…</span>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
        <SkeletonBlock style={{ width: '120px', height: '16px' }} />
        <SkeletonBlock style={{ width: '90px', height: '24px', borderRadius: '999px' }} />
      </div>
      <SkeletonBlock style={{ width: '220px', height: '26px', marginBottom: '8px' }} />
      <SkeletonBlock style={{ width: '380px', height: '14px', marginBottom: '20px' }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
        <SkeletonBlock style={{ height: '44px' }} />
        <SkeletonBlock style={{ height: '44px' }} />
        <SkeletonBlock style={{ height: '44px' }} />
        <SkeletonBlock style={{ height: '44px' }} />
      </div>
    </div>
  )
}

export function LoadingState({ label = 'Cargando información' }: { label?: string }) {
  return (
    <div className="page-state page-state--loading">
      <MediaWave label={label} />
      <p aria-hidden="true">{label}</p>
    </div>
  )
}

export function EmptyState({ title, message, icon = 'orders', action }: {
  title: string
  message: string
  icon?: IconName | null
  action?: ReactNode
}) {
  return (
    <div className="page-state">
      {icon && <span className="page-state__icon"><Icon name={icon} /></span>}
      <h2>{title}</h2><p>{message}</p>
      {action && <div className="page-state__action">{action}</div>}
    </div>
  )
}

function useErrorSupport(error: unknown, message: string) {
  const support = useSupportActions()
  const reference = error instanceof ApiClientError ? shortReference(error.requestId) : null
  const report = support ? () => support.openReport(reportPrefillFor(error, message)) : null
  return { reference, report }
}

export function ErrorState({ title = 'No pudimos cargar esta vista', message, retry, retryLabel = 'Reintentar', error }:
  { title?: string; message: string; retry?: () => void; retryLabel?: string; error?: unknown }) {
  const { reference, report } = useErrorSupport(error, message)
  return (
    <div className="page-state page-state--error" role="alert">
      <span className="page-state__icon"><Icon name="activity" /></span>
      <h2>{title}</h2><p>{message}</p>
      {reference && <p className="page-state__reference">Código de referencia: <code>{reference}</code></p>}
      {(retry || report) && <div className="page-state__action">
        {retry && <button className="button button--secondary" onClick={retry}>{retryLabel}</button>}
        {report && <button type="button" className="button button--secondary" onClick={report}>Reportar este problema</button>}
      </div>}
    </div>
  )
}

function apiErrorPresentation(error: Error) {
  const apiError = error instanceof ApiClientError ? error : null
  const status = apiError?.status ?? 0
  const code = apiError?.code ?? ''
  const schemaRequired = code === 'SCHEMA_REQUIRED'
  const versionConflict = status === 409 && (
    /VERSION|STALE/.test(code)
    || /versi[oó]n|actualiz(?:a|ar).*pantalla|modificad[oa] por otro/i.test(error.message)
  )
  if (schemaRequired) return { title: 'Actualización de base de datos requerida', kind: 'schema' }
  if (status === 403) return { title: 'Acceso denegado', kind: 'forbidden' }
  if (status === 404) return { title: 'Recurso no encontrado', kind: 'not-found' }
  if (versionConflict) return { title: 'La información cambió', kind: 'version' }
  if (status === 409) return { title: 'Conflicto de datos', kind: 'conflict' }
  if (status === 413) return { title: 'Archivo demasiado grande', kind: 'size' }
  if (status === 415) return { title: 'Tipo de archivo no admitido', kind: 'media' }
  if (status >= 500) return { title: 'Servicio temporalmente no disponible', kind: 'server' }
  return { title: 'No pudimos completar la solicitud', kind: 'request' }
}

export function ApiErrorState({ error, retry }: { error: Error; retry?: () => void }) {
  const { title } = apiErrorPresentation(error)
  return <ErrorState title={title} message={error.message} retry={retry} error={error} />
}

export function ApiErrorNotice({ error, retry }: { error: Error; retry?: () => void }) {
  const { title, kind } = apiErrorPresentation(error)
  const { reference, report } = useErrorSupport(error, error.message)
  return <div className={`api-error-notice api-error-notice--${kind}`} role="alert">
    <div>
      <strong>{title}</strong><p>{error.message}</p>
      {reference && <p className="api-error-notice__reference">Código de referencia: <code>{reference}</code></p>}
    </div>
    {(retry || report) && <div className="api-error-notice__actions">
      {retry && <button type="button" className="button button--secondary" onClick={retry}>Reintentar</button>}
      {report && <button type="button" className="button button--secondary" onClick={report}>Reportar</button>}
    </div>}
  </div>
}
