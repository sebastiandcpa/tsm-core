"""Presencia de usuarios: quién usa el sistema ahora y quién sólo lo dejó abierto.

Pensado para un servidor pequeño. El SPA manda un pulso cada 2 minutos con la
pestaña visible y cada 5 con la pestaña en segundo plano; el servidor guarda
una sola fila por usuario y, aunque haya varias pestañas abiertas, no reescribe
esa fila más de una vez cada ``MIN_WRITE_INTERVAL``. No hay historial que
crezca ni consultas periódicas del lado del servidor: el estado se calcula al
leer la lista de usuarios.

El estado nunca se inventa. Una cuenta sin pulsos aparece desconectada.
"""

from datetime import timedelta

from sqlalchemy import or_

from db_config import db
from models.auth_security import AuthUserPresence
from services.auth_security_service import _aware_utc, utc_now

#: Cadencias del pulso; el cliente usa las mismas (usePresenceHeartbeat.ts).
VISIBLE_HEARTBEAT = timedelta(minutes=2)
HIDDEN_HEARTBEAT = timedelta(minutes=5)

#: Un pulso perdido se tolera; dos seguidos significan que la pestaña se cerró,
#: el equipo se suspendió o se quedó sin red.
VISIBLE_GRACE = VISIBLE_HEARTBEAT * 2 + timedelta(minutes=1)
HIDDEN_GRACE = HIDDEN_HEARTBEAT * 2 + timedelta(minutes=1)

#: Mouse, teclado o toque dentro de esta ventana = «Activo ahora».
ACTIVE_WINDOW = timedelta(minutes=5)

#: Tope de escrituras por usuario, sin importar cuántas pestañas tenga.
MIN_WRITE_INTERVAL = timedelta(seconds=45)

#: El cliente no puede declarar una inactividad mayor que esto (un día).
MAX_IDLE_SECONDS = 24 * 60 * 60

ACTIVE = 'activo'
IDLE = 'inactivo'
OFFLINE = 'desconectado'


def record_heartbeat(user_id, idle_seconds, visible, now=None):
    """Registra un pulso. Devuelve ``True`` si se escribió en la base.

    Una sola sentencia UPDATE condicionada en el caso normal; el INSERT ocurre
    únicamente la primera vez que el usuario abre la aplicación.
    """
    now = now or utc_now()
    idle = min(max(int(idle_seconds or 0), 0), MAX_IDLE_SECONDS)
    last_interaction = now - timedelta(seconds=idle)
    visible = bool(visible)

    updated = (
        AuthUserPresence.query.filter(
            AuthUserPresence.user_id == user_id,
            or_(
                AuthUserPresence.last_seen_at <= now - MIN_WRITE_INTERVAL,
                AuthUserPresence.tab_visible != visible,
                AuthUserPresence.signed_out_at.isnot(None),
            ),
        ).update(
            {
                'last_seen_at': now,
                'last_interaction_at': last_interaction,
                'tab_visible': visible,
                'signed_out_at': None,
            },
            synchronize_session=False,
        )
    )
    if updated:
        db.session.commit()
        return True

    if db.session.get(AuthUserPresence, user_id) is not None:
        # Otra pestaña ya escribió hace menos de MIN_WRITE_INTERVAL.
        db.session.rollback()
        return False

    db.session.add(AuthUserPresence(
        user_id=user_id,
        last_seen_at=now,
        last_interaction_at=last_interaction,
        tab_visible=visible,
    ))
    try:
        db.session.commit()
    except Exception:
        # Dos pestañas estrenando la fila a la vez: la otra ya la creó.
        db.session.rollback()
        return False
    return True


def record_sign_out(user_id, now=None):
    """Marca el cierre de sesión explícito. No crea filas nuevas."""
    now = now or utc_now()
    AuthUserPresence.query.filter_by(user_id=user_id).update(
        {'signed_out_at': now},
        synchronize_session=False,
    )
    db.session.commit()


def presence_state(row, now=None):
    """Estado legible de una fila de presencia (o de su ausencia)."""
    if row is None:
        return {'estado': OFFLINE, 'desde': None}
    now = now or utc_now()
    last_seen = _aware_utc(row.last_seen_at)
    signed_out = _aware_utc(row.signed_out_at)
    last_interaction = _aware_utc(row.last_interaction_at) or last_seen

    if signed_out is not None:
        return {'estado': OFFLINE, 'desde': signed_out.isoformat()}

    grace = VISIBLE_GRACE if row.tab_visible else HIDDEN_GRACE
    if now - last_seen > grace:
        return {'estado': OFFLINE, 'desde': last_seen.isoformat()}

    if now - last_interaction <= ACTIVE_WINDOW:
        return {'estado': ACTIVE, 'desde': last_interaction.isoformat()}
    return {'estado': IDLE, 'desde': last_interaction.isoformat()}


def presence_by_user(user_ids, now=None):
    """``{user_id: {'estado', 'desde'}}`` con una sola consulta."""
    user_ids = list(user_ids)
    now = now or utc_now()
    rows = {}
    if user_ids:
        rows = {
            row.user_id: row
            for row in AuthUserPresence.query.filter(
                AuthUserPresence.user_id.in_(user_ids)
            ).all()
        }
    return {user_id: presence_state(rows.get(user_id), now) for user_id in user_ids}
