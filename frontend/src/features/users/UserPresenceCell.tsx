import { formatBusinessDateTime, formatRelativeBusinessTime } from '../../shared/businessTime'
import type { UserData } from './api'

/** Minutos desde un instante ISO, sin negativos por relojes desfasados. */
function minutesSince(value: string | null | undefined) {
  if (!value) return null
  const time = new Date(value).getTime()
  if (Number.isNaN(time)) return null
  return Math.max(0, Math.floor((Date.now() - time) / 60000))
}

function idleLabel(minutes: number | null) {
  if (minutes === null) return 'Página abierta sin uso'
  if (minutes < 60) return `Sin uso hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  return `Sin uso hace ${hours} h`
}

/**
 * Conexión de la cuenta. El estado lo decide el servidor; aquí sólo se
 * redacta. Sin pulso registrado se cae al último inicio de sesión, que es el
 * dato que la columna mostraba antes.
 */
export function UserPresenceCell({ user }: { user: UserData }) {
  const presence = user.presencia
  const state = presence?.estado ?? 'desconectado'

  if (state === 'activo') {
    return (
      <span className="presence">
        <i className="presence-dot is-activo" aria-hidden="true" />
        <span className="presence__label" title={`Última actividad: ${formatBusinessDateTime(presence?.desde) || '—'}`}>Activo ahora</span>
      </span>
    )
  }

  if (state === 'inactivo') {
    return (
      <span className="presence">
        <i className="presence-dot is-inactivo" aria-hidden="true" />
        <span className="presence__label" title={`Tiene la página abierta. Última actividad: ${formatBusinessDateTime(presence?.desde) || '—'}`}>Ausente</span>
        <small>{idleLabel(minutesSince(presence?.desde))}</small>
      </span>
    )
  }

  const lastSignal = presence?.desde ?? user.ultimo_acceso
  return (
    <span className={lastSignal ? 'presence is-offline' : 'presence is-offline settings-never'}>
      <i className="presence-dot" aria-hidden="true" />
      <span className="presence__label" title={formatBusinessDateTime(lastSignal) || undefined}>{lastSignal ? formatRelativeBusinessTime(lastSignal) : 'Nunca'}</span>
    </span>
  )
}

export function presenceCounts(users: UserData[]) {
  let activo = 0
  let inactivo = 0
  for (const user of users) {
    if (user.presencia?.estado === 'activo') activo += 1
    else if (user.presencia?.estado === 'inactivo') inactivo += 1
  }
  return { activo, inactivo, total: activo + inactivo }
}
