"""Retención de datos de seguridad y de acceso (TSM-DB-002).

Estas tablas crecen con cada inicio de sesión y cada visita por enlace, y
guardan dirección IP y agente de usuario: datos personales que no deben
conservarse más de lo necesario (Ley 29733). Nada aquí toca órdenes,
avances, bitácora ni ``eventos_auditoria``.

Plazos propuestos (a aprobar por el dueño; ver ``docs/DATA_RETENTION.md``):

* ``auth_security_events``: 12 meses. Se conserva siempre el último
  ``LOGIN_SUCCESS`` de cada usuario, porque de él sale el «último acceso»
  que muestra Administración.
* ``auth_sessions`` revocadas: 30 días después de revocadas.
* ``auth_password_reset_requests`` resueltas: 12 meses.
* ``order_progress_sessions`` (visitas por enlace de invitado): 12 meses
  después de terminar o vencer.

:func:`purge` sólo cuenta salvo que se le pida borrar; el script
``scripts/purge_expired_security_data.py`` simula por defecto.
"""

from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import and_, delete, func, or_, select

from models.auth_security import AuthPasswordResetRequest, AuthSecurityEvent, AuthSession
from models.order_progress_access import OrderProgressSession
from services.auth_security_service import LOGIN_SUCCESS_EVENT

SECURITY_EVENT_RETENTION = timedelta(days=365)
REVOKED_SESSION_RETENTION = timedelta(days=30)
RESET_REQUEST_RETENTION = timedelta(days=365)
GUEST_VISIT_RETENTION = timedelta(days=365)


@dataclass(frozen=True)
class RetentionRule:
    name: str
    table: str
    condition: object


def _rules(now_aware):
    now_naive = now_aware.replace(tzinfo=None)
    latest_success = (
        select(func.max(AuthSecurityEvent.id))
        .where(
            AuthSecurityEvent.event_type == LOGIN_SUCCESS_EVENT,
            AuthSecurityEvent.user_id.isnot(None),
        )
        .group_by(AuthSecurityEvent.user_id)
    )
    return (
        RetentionRule(
            'Eventos de seguridad de más de 12 meses',
            AuthSecurityEvent,
            and_(
                AuthSecurityEvent.created_at < now_aware - SECURITY_EVENT_RETENTION,
                AuthSecurityEvent.id.not_in(latest_success),
            ),
        ),
        RetentionRule(
            'Sesiones revocadas hace más de 30 días',
            AuthSession,
            and_(
                AuthSession.revoked_at.isnot(None),
                AuthSession.revoked_at < now_aware - REVOKED_SESSION_RETENTION,
            ),
        ),
        RetentionRule(
            'Solicitudes de contraseña resueltas hace más de 12 meses',
            AuthPasswordResetRequest,
            and_(
                AuthPasswordResetRequest.status != 'PENDING',
                func.coalesce(
                    AuthPasswordResetRequest.completed_at,
                    AuthPasswordResetRequest.requested_at,
                ) < now_aware - RESET_REQUEST_RETENTION,
            ),
        ),
        RetentionRule(
            'Visitas por enlace de invitado terminadas hace más de 12 meses',
            OrderProgressSession,
            or_(
                and_(
                    OrderProgressSession.ended_at.isnot(None),
                    OrderProgressSession.ended_at < now_naive - GUEST_VISIT_RETENTION,
                ),
                and_(
                    OrderProgressSession.ended_at.is_(None),
                    OrderProgressSession.expires_at < now_naive - GUEST_VISIT_RETENTION,
                ),
            ),
        ),
    )


def purge(session, now_aware, *, apply=False):
    """Cuenta (y con ``apply`` borra) lo vencido. Devuelve ``[(regla, filas)]``.

    No confirma la transacción: decide quien llama, para que una simulación
    y un borrado real recorran exactamente el mismo código.
    """
    results = []
    for rule in _rules(now_aware):
        count = session.scalar(
            select(func.count()).select_from(rule.table).where(rule.condition)
        )
        if apply and count:
            session.execute(
                delete(rule.table).where(rule.condition),
                execution_options={'synchronize_session': False},
            )
        results.append((rule.name, count or 0))
    return results
