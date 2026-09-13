"""Paradas de una OT: cuándo se detuvo, por qué, quién lo pidió y cuánto duró.

``bloqueos_ot`` existía desde la revisión 0020 con casi todo lo necesario
—alcance, motivo obligatorio, severidad con CHECK, actor en los dos extremos y
las dos fechas con un CHECK que exige la de resolución al cerrar— y sin una
sola escritura. Sólo le faltaba el área solicitante.

Un Stand By no es un booleano ni un estado: es una condición **ortogonal** al
estado de la OT. Una OT puede estar en ejecución y detenida a la vez, y ésa es
justamente la situación que hace falta poder representar. Por eso vive en su
propia tabla, admite varias paradas simultáneas con alcances distintos, y el
estado operacional de la OT no se toca.

La duración no se almacena: se deriva. Una duración guardada empieza a
discrepar de sus extremos en cuanto alguien corrige una fecha.

Ninguna función hace commit; el llamador es dueño de la transacción.
"""

from datetime import datetime, timezone

from db_config import db
from models.catalogo_ot import BloqueoOT, CatalogoOT
from services import audit_trail
from utils.schema_capabilities import get_schema_capabilities


class StandbyError(ValueError):
    """La parada no se puede abrir o cerrar tal como se pidió."""


#: Los mismos cuatro valores que ya impone el CHECK de la tabla.
SEVERIDADES = ('BAJA', 'MEDIA', 'ALTA', 'CRITICA')

#: Qué queda detenido. ``OT`` para la orden completa; ``PROCESO`` para un
#: trabajo concreto dentro de ella, que además marca su fila de avance como
#: ``BLOQUEADO``.
ALCANCES = ('OT', 'PROCESO')

MAX_AREA = 60


def _utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _naive_utc(moment):
    """Un instante leído de la base, comparable con :func:`_utc_now`.

    ``bloqueos_ot.fecha_bloqueo`` y ``fecha_resolucion`` son ``timestamptz`` en
    PostgreSQL, y el driver devuelve datetimes **con zona** sin importar cómo
    los declare el modelo. El resto del proyecto trabaja en UTC sin zona, así
    que restar uno de otro lanzaba ``TypeError: can't subtract offset-naive and
    offset-aware datetimes`` en cuanto alguien leía una parada.

    No se ve en las pruebas porque SQLite devuelve el valor sin zona: es un
    fallo que sólo existe contra la base real. Se normaliza a UTC sin zona, que
    es la convención del proyecto, en vez de volver aware todo lo demás.
    """
    if moment is None or moment.tzinfo is None:
        return moment
    return moment.astimezone(timezone.utc).replace(tzinfo=None)


def _require_schema():
    if not get_schema_capabilities().supports_v5_foundations:
        raise StandbyError(
            'El registro de paradas requiere Database V5.1 o posterior.'
        )


def open_standby(
    order_id, *, motivo, actor, severidad='MEDIA', alcance='OT',
    area_solicitante=None,
):
    """Abre una parada y devuelve la fila, sin commit."""
    _require_schema()
    order = db.session.get(CatalogoOT, order_id)
    if order is None or order.archivado:
        raise StandbyError('La OT no está disponible.')

    reason = str(motivo or '').strip()
    if not reason:
        raise StandbyError(
            'La parada exige un motivo: sin él, el análisis de causas no puede '
            'decir nada.'
        )
    if severidad not in SEVERIDADES:
        raise StandbyError(f'La severidad debe ser una de {", ".join(SEVERIDADES)}.')
    if alcance not in ALCANCES:
        raise StandbyError(f'El alcance debe ser uno de {", ".join(ALCANCES)}.')

    area = str(area_solicitante or '').strip()[:MAX_AREA] or None
    standby = BloqueoOT(
        ot_id=order.item,
        alcance=alcance,
        motivo=reason,
        severidad=severidad,
        area_solicitante=area,
        bloqueado_por_id=getattr(actor, 'id', None),
        bloqueado_por_nombre=getattr(actor, 'nombre', None),
        fecha_bloqueo=_utc_now(),
        resuelto=False,
    )
    db.session.add(standby)
    db.session.flush()

    audit_trail.record(
        'OT_STANDBY_INICIADO',
        entidad_tipo='bloqueos_ot',
        entidad_id=standby.id,
        ot_id=order.item,
        motivo=reason,
        actor=actor,
        despues={
            'alcance': alcance, 'severidad': severidad, 'area_solicitante': area,
        },
        bitacora=f'Stand By iniciado ({severidad.lower()}): {reason}',
    )
    return standby


def close_standby(standby_id, *, resolucion, actor):
    """Cierra una parada. La resolución es obligatoria por el CHECK de la tabla."""
    _require_schema()
    standby = db.session.get(BloqueoOT, standby_id, with_for_update=True)
    if standby is None:
        raise StandbyError('La parada no existe.')
    if standby.resuelto:
        raise StandbyError('La parada ya estaba resuelta.')

    outcome = str(resolucion or '').strip()
    if not outcome:
        raise StandbyError(
            'Cerrar una parada exige decir cómo se resolvió: es lo que permite '
            'después agrupar las causas.'
        )

    standby.resuelto = True
    standby.resolucion = outcome
    standby.resuelto_por_id = getattr(actor, 'id', None)
    standby.fecha_resolucion = _utc_now()

    audit_trail.record(
        'OT_STANDBY_FINALIZADO',
        entidad_tipo='bloqueos_ot',
        entidad_id=standby.id,
        ot_id=standby.ot_id,
        motivo=outcome,
        actor=actor,
        antes={'resuelto': False},
        despues={'resuelto': True, 'horas': duration_hours(standby)},
        bitacora=f'Stand By resuelto tras {duration_hours(standby):.1f} h: {outcome}',
    )
    return standby


def duration_hours(standby, *, now=None):
    """Horas que lleva detenida, o que estuvo detenida.

    Una parada abierta sigue contando: es el dato que hace visible el coste de
    dejarla sin resolver.
    """
    end = _naive_utc(standby.fecha_resolucion) or _naive_utc(now) or _utc_now()
    inicio = _naive_utc(standby.fecha_bloqueo)
    return max(0.0, (end - inicio).total_seconds() / 3600.0)


def is_on_standby(order_id):
    """¿Hay alguna parada abierta? No sustituye al estado de la OT."""
    if not get_schema_capabilities().supports_v5_foundations:
        return False
    return db.session.query(
        BloqueoOT.query.filter(
            BloqueoOT.ot_id == order_id, BloqueoOT.resuelto.is_(False)
        ).exists()
    ).scalar()


def standbys_for_order(order_id, *, include_resolved=True):
    """Paradas de una OT, de la más reciente a la más antigua."""
    if not get_schema_capabilities().supports_v5_foundations:
        return []
    query = BloqueoOT.query.filter(BloqueoOT.ot_id == order_id)
    if not include_resolved:
        query = query.filter(BloqueoOT.resuelto.is_(False))
    return query.order_by(
        BloqueoOT.fecha_bloqueo.desc(), BloqueoOT.id.desc()
    ).all()


def total_standby_hours(order_id, *, since=None, until=None):
    """Horas detenidas, opcionalmente recortadas a una ventana.

    El recorte importa para el tiempo efectivo de fabricación: una parada
    anterior al inicio real no descuenta nada de la fabricación.
    """
    total = 0.0
    for standby in standbys_for_order(order_id):
        start = _naive_utc(standby.fecha_bloqueo)
        end = _naive_utc(standby.fecha_resolucion) or _utc_now()
        if since is not None:
            start = max(start, _naive_utc(since))
        if until is not None:
            end = min(end, _naive_utc(until))
        if end > start:
            total += (end - start).total_seconds() / 3600.0
    return total


def to_dict(standby):
    return {
        'id': standby.id,
        'ot_id': standby.ot_id,
        'alcance': standby.alcance,
        'motivo': standby.motivo,
        'severidad': standby.severidad,
        'area_solicitante': standby.area_solicitante,
        'iniciado_por': standby.bloqueado_por_nombre,
        'fecha_inicio': (
            standby.fecha_bloqueo.isoformat() if standby.fecha_bloqueo else None
        ),
        'fecha_fin': (
            standby.fecha_resolucion.isoformat()
            if standby.fecha_resolucion else None
        ),
        'resuelto': bool(standby.resuelto),
        'resolucion': standby.resolucion,
        'horas': round(duration_hours(standby), 2),
    }
