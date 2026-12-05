// Reparto de dominios de la familia TSM Core:
//   tsmcore.com      → landing pública
//   mes.tsmcore.com  → TSM Core MES (este espacio de trabajo)
//   erp.tsmcore.com  → TSM Core ERP (aplicación aparte)
// `app.tsmcore.com` fue el dominio anterior del MES: el servidor lo redirige a
// `mes.tsmcore.com`, y mientras tanto se sigue tratando como el del MES.
const APP_HOST = import.meta.env.VITE_APP_HOST || 'mes.tsmcore.com'
const LEGACY_APP_HOSTS = ['app.tsmcore.com']
const LANDING_HOST = import.meta.env.VITE_LANDING_HOST || 'tsmcore.com'
const ERP_HOST = import.meta.env.VITE_ERP_HOST || 'erp.tsmcore.com'

function hostname(): string {
  return typeof window === 'undefined' ? '' : window.location.hostname
}

export function isAppHost(): boolean {
  const host = hostname()
  return host === APP_HOST || LEGACY_APP_HOSTS.includes(host)
}

export function isLandingHost(): boolean {
  const host = hostname()
  return host === LANDING_HOST || host === `www.${LANDING_HOST}`
}

export function loginHref(): string {
  return isLandingHost() ? `https://${APP_HOST}/login` : '/login'
}

/** El ERP se publica aparte; mientras no esté en línea la landing lo muestra como próximo. */
export function erpAvailable(): boolean {
  return import.meta.env.VITE_ERP_AVAILABLE === 'true'
}

export function erpLoginHref(): string {
  return `https://${ERP_HOST}/`
}

export function landingHref(): string {
  return isAppHost() ? `https://${LANDING_HOST}/` : '/'
}

export function appUrlFor(path: string, search = '', hash = ''): string {
  const clean = path.startsWith('/') ? path : `/${path}`
  return `https://${APP_HOST}${clean}${search}${hash}`
}
