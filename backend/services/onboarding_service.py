"""Recorrido de bienvenida: quién lo tiene pendiente y cómo terminó.

Decisión del dueño (2026-09-26): sólo las cuentas **nuevas** lo ven solas al
entrar. Se asigna al crear la cuenta; las cuentas anteriores no tienen fila y
no lo reciben, aunque cualquiera puede repetirlo desde Ayuda.

El contenido del recorrido no vive aquí: el frontend lo arma con los módulos
que la sesión realmente ve, así que cambia solo cuando cambian los permisos.
"""

from db_config import db
from models.notificacion import utc_now
from models.soporte import UsuarioRecorrido
from models.usuario import Usuario
from services.support_service import SupportError, available


WELCOME = 'bienvenida'
#: Versión vigente de cada recorrido. Subirla no reabre los ya terminados.
TOURS = {WELCOME: 1}
OUTCOMES = ('completed', 'skipped')


def assign_welcome(user):
    """Deja pendiente el recorrido de bienvenida de una cuenta recién creada.

    Sin commit, dentro de la misma transacción del alta. Sin la migración no
    hace nada: crear usuarios no puede depender de esta tabla.
    """
    if not available():
        return None
    row = UsuarioRecorrido(
        usuario_id=user.id,
        recorrido=WELCOME,
        version=TOURS[WELCOME],
        pendiente_desde=utc_now(),
    )
    db.session.add(row)
    return row


def state_for(user):
    """``{recorrido: {pending, version}}`` para ``/auth/me``; ``None`` sin esquema."""
    if not available():
        return None
    rows = {
        row.recorrido: row
        for row in UsuarioRecorrido.query.filter_by(usuario_id=user.id).all()
    }
    state = {}
    for key, version in TOURS.items():
        row = rows.get(key)
        state[key] = {
            'pending': bool(
                row is not None and row.completado_en is None and row.omitido_en is None
            ),
            'version': version,
        }
    return state


def finish(user, tour, data):
    """Marca el recorrido como terminado u omitido. Sin commit. Idempotente."""
    if tour not in TOURS:
        raise SupportError('TOUR_NOT_FOUND', 'El recorrido no existe.', 404)
    data = data if isinstance(data, dict) else {}
    outcome = data.get('outcome')
    if outcome not in OUTCOMES:
        raise SupportError(
            'INVALID_REQUEST', 'Indica si el recorrido se terminó o se omitió.', 400,
        )
    db.session.get(Usuario, user.id, with_for_update=True, populate_existing=True)
    row = db.session.get(UsuarioRecorrido, (user.id, tour), populate_existing=True)
    now = utc_now()
    if row is None:
        # Repetir el recorrido desde Ayuda sin tenerlo asignado: queda
        # registrado como hecho, nunca como pendiente.
        row = UsuarioRecorrido(
            usuario_id=user.id, recorrido=tour, version=TOURS[tour], pendiente_desde=now,
        )
        db.session.add(row)
    if row.completado_en is None and row.omitido_en is None:
        if outcome == 'completed':
            row.completado_en = now
        else:
            row.omitido_en = now
    return state_for(user)


def forget_user(user_id):
    """El estado del recorrido muere con la cuenta."""
    if not available():
        return
    UsuarioRecorrido.query.filter_by(usuario_id=user_id).delete(synchronize_session=False)
