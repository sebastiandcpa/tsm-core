
const APP_HOST = import.meta.env.VITE_APP_HOST || 'app.tsmcore.com'
const LANDING_HOST = import.meta.env.VITE_LANDING_HOST || 'tsmcore.com'

function hostname(): string {
  return typeof window === 'undefined' ? '' : window.location.hostname
}

export function isAppHost(): boolean {
  return hostname() === APP_HOST
}

export function isLandingHost(): boolean {
  const host = hostname()
  return host === LANDING_HOST || host === `www.${LANDING_HOST}`
}

export function loginHref(): string {
  return isLandingHost() ? `https://${APP_HOST}/login` : '/login'
}

export function landingHref(): string {
  return isAppHost() ? `https://${LANDING_HOST}/` : '/'
}

export function appUrlFor(path: string, search = '', hash = ''): string {
  const clean = path.startsWith('/') ? path : `/${path}`
  return `https://${APP_HOST}${clean}${search}${hash}`
}
