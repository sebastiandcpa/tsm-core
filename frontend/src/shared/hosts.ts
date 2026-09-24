/**
 * Reparto de dominios de TSM Core.
 *
 * `tsmcore.com` sirve la landing pública y `app.tsmcore.com` sirve el espacio
 * de trabajo, empezando por el login. Los dos apuntan al mismo Container App,
 * así que quien decide qué mostrar es el `Host` de la petición, no la ruta.
 *
 * Ambos valores son configurables porque el reparto se monta primero en local
 * y en staging, donde los nombres no existen todavía. En cualquier host que no
 * sea el de la aplicación —`localhost` incluido— la raíz muestra la landing y
 * `/login` funciona en el mismo origen, para que el desarrollo no dependa de
 * tener DNS real.
 */

const APP_HOST = import.meta.env.VITE_APP_HOST || 'app.tsmcore.com'
const LANDING_HOST = import.meta.env.VITE_LANDING_HOST || 'tsmcore.com'

function hostname(): string {
  return typeof window === 'undefined' ? '' : window.location.hostname
}

/** El dominio del espacio de trabajo: aquí no se muestra nunca la landing. */
export function isAppHost(): boolean {
  return hostname() === APP_HOST
}

/** El dominio público real, con o sin `www`. Excluye localhost a propósito. */
export function isLandingHost(): boolean {
  const host = hostname()
  return host === LANDING_HOST || host === `www.${LANDING_HOST}`
}

/**
 * Destino del botón de acceso. Desde la landing real salta de dominio; en
 * local y en cualquier otro host se queda en el mismo origen.
 */
export function loginHref(): string {
  return isLandingHost() ? `https://${APP_HOST}/login` : '/login'
}

/**
 * Vuelta a la landing desde el login. En el dominio de la aplicación salta al
 * público; en local y en cualquier otro host la raíz ya es la landing.
 */
export function landingHref(): string {
  return isAppHost() ? `https://${LANDING_HOST}/` : '/'
}

/**
 * Ruta de aplicación pedida al dominio de la landing: se reenvía al dominio de
 * la aplicación conservando ruta, query y fragmento. Sin esto, un enlace
 * antiguo a `tsmcore.com/production` caería en la landing sin explicación.
 */
export function appUrlFor(path: string, search = '', hash = ''): string {
  const clean = path.startsWith('/') ? path : `/${path}`
  return `https://${APP_HOST}${clean}${search}${hash}`
}
