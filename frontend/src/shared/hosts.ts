// Reparto de dominios de la familia TSM Core:
//   tsmcore.com      → portada pública (repo tsm-core-web, fuera de este MES)
//   mes.tsmcore.com  → TSM Core MES (este espacio de trabajo)
//   erp.tsmcore.com  → TSM Core ERP (aplicación aparte)
// La portada pasa al MES todo lo que no es su página, así que a veces llegan aquí
// rutas con el dominio tsmcore.com: App.tsx las manda a mes.tsmcore.com.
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

export function erpLoginHref(): string {
  return `https://${ERP_HOST}/`
}

/** La portada de TSM Core, que ya no vive en el MES. */
export function landingHref(): string {
  return `https://${LANDING_HOST}/`
}

export function appUrlFor(path: string, search = '', hash = ''): string {
  const clean = path.startsWith('/') ? path : `/${path}`
  return `https://${APP_HOST}${clean}${search}${hash}`
}
