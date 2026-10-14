"""Rastro estructurado de los cambios de datos críticos de la OT.

El MES tiene tres registros y la mitad del desorden viene de que nadie declaró
para qué sirve cada uno:

* ``bitacora_ot`` es conversación humana: notas y coordinaciones que una
  persona escribe para otra.  Hoy también guarda frases como «Actualizó la
  fecha de término a 15/09/2026», que son un cambio de dato disfrazado de
  mensaje: el valor anterior no aparece en ninguna parte.
* ``eventos_produccion`` son hechos de producción —inicio, pausa, avance con
  ``cantidad_delta``, término, ajuste—, ya append-only e idempotentes.
* ``eventos_auditoria``, este módulo, son cambios de atributos: fechas,
  estados, prioridad, planificación, alcance, cierre y reapertura.

La frontera, para que los tres no se solapen: **cantidades y sesiones van a
producción; fechas, estados y atributos vienen aquí**.  Un cambio de prioridad
no es un hecho de producción, y un avance registrado no es un cambio de
atributo.

Ninguna función de este módulo hace commit.  El llamador es dueño de la
transacción, igual que en el resto de los servicios.
"""

from datetime import date, datetime
from decimal import Decimal

from flask import current_app, g, has_request_context
from sqlalchemy import inspect

from db_config import db
from models.catalogo_ot import EventoAuditoria
from models.produccion import BitacoraOT
from utils.schema_capabilities import get_schema_capabilities


class AuditTrailError(ValueError):
    """El evento no se puede registrar tal como se pidió."""


#: Vocabulario cerrado de acciones.
#:
#: Es deliberadamente una lista blanca: una acción mal escrita produce un error
#: en la primera prueba que la ejerza, en vez de una fila que nadie encontrará
#: nunca porque su ``accion`` tiene una letra de más.
ACCIONES = frozenset({
    'OT_CREADA',
    'OT_REPROGRAMADA',
    'OT_DOCUMENTO_CORREGIDO',
    'OT_PRIORIDAD_CAMBIADA',
    'OT_ESTADO_CAMBIADO',
    'OT_STANDBY_INICIADO',
    'OT_STANDBY_FINALIZADO',
    'OT_PLAN_MODIFICADO',
    'PL_CORREGIDO',
    'PL_ALCANCE_VINCULADO',
    'PL_BORRADO',
    'OT_FABRICACION_FECHAS_CORREGIDAS',
    'AVANCE_CORREGIDO_MANUAL',
    'ELEMENTO_LIBERADO',
    'OT_CERRADA',
    'OT_DESPACHO_REGISTRADO',
    'OT_DESPACHO_CORREGIDO',
    # La nota operativa: contexto, no estado. Se guarda el texto anterior.
    'OT_NOTA_OPERATIVA_ACTUALIZADA',
    # El PDF de origen confirmado tras revisión, con los datos que cambió.
    'OT_DOCUMENTO_ORIGEN_CARGADO',
    'OT_REABIERTA',
    'OT_CANCELADA',
    # Anticipación del recordatorio de vencimiento del Fin doc. de la OT.
    'OT_AVISO_VENCIMIENTO_CONFIGURADO',
    # Alcance operativo (20260928_0073): preparación, aclaraciones frente al
    # documento, estructuras identificadas y su destino.
    'OT_ALCANCE_PREPARADO',
    'OT_ALCANCE_MODIFICADO',
    'OT_ALCANCE_ACLARADO',
    'OT_ALCANCE_CONFIRMADO',
    'OT_ALCANCE_RETIRADO',
    'OT_ESTRUCTURAS_CREADAS',
    'OT_ESTRUCTURA_MODIFICADA',
    'OT_ESTRUCTURA_ALCANCE_CORREGIDO',
    'OT_ESTRUCTURA_SITE_ASIGNADO',
    'OT_ESTRUCTURA_RETIRADA',
    'SITE_REGISTRADO',
    # Avance por estructuras (20260928_0074).
    'OT_TIPO_ESTRUCTURA_REGISTRADO',
    'OT_TIPO_ESTRUCTURA_MODIFICADO',
    'OT_PLANTILLA_VINCULADA',
    'OT_ESTRUCTURA_TIPO_ASIGNADO',
    'AVANCE_LOTE_REGISTRADO',
    'AVANCE_LOTE_ANULADO',
    # Administración de cuentas: quién dio o quitó acceso. Nunca se guarda la
    # contraseña ni su hash; sólo que se restableció y por qué vía.
    'USUARIO_CREADO',
    'USUARIO_MODIFICADO',
    'USUARIO_CONTRASENA_RESTABLECIDA',
    'USUARIO_ELIMINADO',
    # Requerimientos: el documento operativo con el que se compra o contrata.
    'REQUERIMIENTO_CREADO',
    'REQUERIMIENTO_MODIFICADO',
    'REQUERIMIENTO_DETALLE_ESTADO_CAMBIADO',
    'REQUERIMIENTO_COMPLETADO',
    'REQUERIMIENTO_ELIMINADO',
})

#: Acciones que no admiten un cambio sin explicación.
#:
#: El caso que motiva la regla es la reprogramación: hasta ahora se podía mover
#: la fecha de término sin decir por qué, y eso convierte el indicador de
#: cumplimiento en un número sin historia.  ``eventos_auditoria.motivo`` admite
#: NULL, así que la obligación se impone aquí y no en el esquema.
MOTIVO_OBLIGATORIO = frozenset({
    'OT_DESPACHO_CORREGIDO',
    'OT_REPROGRAMADA',
    'OT_DOCUMENTO_CORREGIDO',
    'OT_PRIORIDAD_CAMBIADA',
    'OT_STANDBY_INICIADO',
    'OT_STANDBY_FINALIZADO',
    'PL_CORREGIDO',
    'AVANCE_CORREGIDO_MANUAL',
    'OT_REABIERTA',
    'OT_CANCELADA',
    # Confirmar una cantidad distinta de la del documento, o retirar alcance,
    # sin decir por qué es justo lo que el alcance operativo quiere evitar.
    'OT_ALCANCE_ACLARADO',
    'OT_ALCANCE_CONFIRMADO',
    'OT_ALCANCE_RETIRADO',
    'OT_ESTRUCTURA_RETIRADA',
    'AVANCE_LOTE_ANULADO',
    'OT_ESTRUCTURA_ALCANCE_CORREGIDO',
})

MAX_MOTIVO = 2000
MAX_ENTIDAD_TIPO = 100
MAX_ENTIDAD_ID = 120


def _plain(value):
    """Valor apto para una columna JSON.

    ``date``, ``datetime`` y ``Decimal`` no son serializables, y son
    exactamente los tipos que aparecen en un diff de fechas y pesos.  Los
    decimales se guardan como texto a propósito: un peso de cuatro decimales
    convertido a ``float`` deja de ser el número que el operador escribió, y
    una instantánea de auditoría sin precisión exacta no sirve para nada.
    """
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, dict):
        return {str(key): _plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_plain(item) for item in value]
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    return str(value)


def changed_fields(before, after):
    """Reduce dos instantáneas a lo que de verdad cambió.

    Devuelve ``(antes, despues)`` con las mismas claves en ambos lados y sólo
    las que difieren.  Registrar el objeto completo hace que «qué cambió» sea
    un ejercicio de comparación para quien lea la auditoría dentro de un año;
    registrar sólo el delta lo hace evidente.  Una clave presente en uno y
    ausente en el otro cuenta como cambio, con ``None`` en el lado que falta.
    """
    before = {str(key): _plain(value) for key, value in (before or {}).items()}
    after = {str(key): _plain(value) for key, value in (after or {}).items()}
    keys = [key for key in {**before, **after} if before.get(key) != after.get(key)]
    return (
        {key: before.get(key) for key in keys},
        {key: after.get(key) for key in keys},
    )


def _actor_fields(actor):
    if actor is None:
        return None, None
    actor_id = getattr(actor, 'id', None)
    name = getattr(actor, 'nombre', None)
    if not name and actor_id is not None:
        name = f'Usuario {actor_id}'
    return actor_id, (str(name)[:160] if name else None)


def _audit_table_available():
    """La tabla existe aunque Alembic no lo diga.

    La revisión 20260830_0020 la crea, pero una base levantada con
    ``create_all`` —la de las pruebas— la tiene sin ``alembic_version``. Lo que
    importa para no perder el evento es que la tabla esté, no la etiqueta.
    """
    if get_schema_capabilities().supports_v5_foundations:
        return True
    return inspect(db.engine).has_table(EventoAuditoria.__tablename__)


def record(
    accion,
    *,
    entidad_tipo,
    entidad_id=None,
    ot_id=None,
    antes=None,
    despues=None,
    motivo=None,
    actor=None,
    metadata=None,
    bitacora=None,
):
    """Registra un cambio y devuelve el evento, sin commit.

    ``antes``/``despues`` esperan el delta ya reducido por
    :func:`changed_fields`; se normalizan igual si llegan completos.
    ``metadata`` es el sitio de la evidencia: ``documento_id``, ``bloqueo_id``
    de la parada que causó una reprogramación, o lo que el caso necesite.

    ``bitacora``, si se indica, añade además la línea legible en
    ``bitacora_ot``.  Es deliberado que salga de aquí: mientras el mensaje y el
    evento se escriban en dos sitios distintos, seguirá siendo posible que
    exista uno y falte el otro.
    """
    if accion not in ACCIONES:
        raise AuditTrailError(f'Acción de auditoría desconocida: {accion!r}.')

    motivo_limpio = str(motivo).strip() if motivo is not None else ''
    if not motivo_limpio and accion in MOTIVO_OBLIGATORIO:
        raise AuditTrailError(f'{accion} exige un motivo.')

    entidad = str(entidad_tipo or '').strip()
    if not entidad:
        raise AuditTrailError('El evento de auditoría exige entidad_tipo.')

    if not _audit_table_available():
        # Antes se descartaba el evento con una advertencia y el cambio se
        # guardaba igual: justo la pérdida de historial que esto existe para
        # evitar. Ahora el cambio no se guarda; quien llama hace rollback.
        current_app.logger.error(
            'audit_event_refused_schema_too_old accion=%s entidad=%s ot_id=%s',
            accion, entidad, ot_id,
        )
        raise AuditTrailError(
            'No se puede registrar el historial de este cambio en la base actual; '
            'el cambio no se guardó.'
        )

    actor_id, actor_nombre = _actor_fields(actor)
    evento = EventoAuditoria(
        ot_id=ot_id,
        usuario_id=actor_id,
        actor_nombre=actor_nombre,
        accion=accion,
        entidad_tipo=entidad[:MAX_ENTIDAD_TIPO],
        entidad_id=(str(entidad_id)[:MAX_ENTIDAD_ID] if entidad_id is not None else None),
        request_id=(getattr(g, 'request_id', None) if has_request_context() else None),
        motivo=(motivo_limpio[:MAX_MOTIVO] or None),
        antes_json=_plain(antes) if antes else None,
        despues_json=_plain(despues) if despues else None,
        metadata_json=_plain(metadata) if metadata else {},
    )
    db.session.add(evento)

    if bitacora and ot_id is not None:
        db.session.add(BitacoraOT(
            ot_id=ot_id,
            usuario_id=actor_id,
            usuario_nombre=actor_nombre,
            mensaje=str(bitacora),
            tipo='audit',
        ))
    return evento


def record_change(
    accion,
    *,
    entidad_tipo,
    before,
    after,
    entidad_id=None,
    ot_id=None,
    motivo=None,
    actor=None,
    metadata=None,
    bitacora=None,
):
    """:func:`record` con el delta calculado, que es el uso habitual.

    Si nada cambió no escribe nada y devuelve ``None``: un evento de auditoría
    que dice «alguien guardó sin modificar» sólo diluye los que sí importan.
    """
    antes, despues = changed_fields(before, after)
    if not despues:
        return None
    return record(
        accion,
        entidad_tipo=entidad_tipo,
        entidad_id=entidad_id,
        ot_id=ot_id,
        antes=antes,
        despues=despues,
        motivo=motivo,
        actor=actor,
        metadata=metadata,
        bitacora=bitacora,
    )


def events_for_order(ot_id, *, acciones=None, limit=200):
    """Historial de una OT, del más reciente al más antiguo.

    Se apoya en ``ix_auditoria_ot_fecha``, que la tabla ya trae.
    """
    if not get_schema_capabilities().supports_v5_foundations:
        return []
    query = EventoAuditoria.query.filter(EventoAuditoria.ot_id == ot_id)
    if acciones:
        query = query.filter(EventoAuditoria.accion.in_(list(acciones)))
    return (
        query.order_by(
            EventoAuditoria.fecha_creacion.desc(), EventoAuditoria.id.desc()
        )
        .limit(max(1, int(limit)))
        .all()
    )
