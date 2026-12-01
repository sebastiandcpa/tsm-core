"""Notificaciones: emisión, destinatarios, lecturas y suscripciones.

Contrato: ``docs/NOTIFICATIONS_CONTRACT.md``.

* La emisión va dentro de la transacción de la operación de negocio que la
  produce y **nunca** hace commit: si la operación se revierte, el aviso
  también.
* Los destinatarios se fijan al emitir (usuarios activos, elegibles y, si la
  categoría es opcional, suscritos). Quien obtenga el permiso después no
  recibe hechos anteriores: no se inventan destinatarios históricos.
* Toda lectura vuelve a exigir los permisos de la categoría: un permiso
  revocado oculta el aviso, lo saca del contador y no deja marcarlo.
* Nada de aquí interpreta texto de ``bitacora_ot``.
"""

import os
from datetime import date
from urllib.parse import quote

from flask import current_app
from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.notificacion import (
    MESSAGE_LABELS, MensajeOTImportante, MensajeOTLectura, Notificacion,
    NotificacionAlertaVista, NotificacionDestinatario, NotificacionSuscripcion,
    OTAvisoVencimiento, utc_now,
)
from models.produccion import BitacoraOT
from models.usuario import Usuario
from services import notification_catalog as catalog
from utils.schema_capabilities import get_schema_capabilities


EXCERPT_LENGTH = 140
MAX_IDS = 200


class NotificationError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def available():
    return bool(getattr(get_schema_capabilities(), 'supports_notifications', False))


def require_schema():
    if not available():
        raise NotificationError(
            'NOTIFICATIONS_SCHEMA_REQUIRED',
            'Las notificaciones requieren la revisión de base de datos '
            '20260925_0070.',
            409,
        )


def iso_instant(value):
    """Instante UTC ingenuo del sistema -> ISO con ``Z``."""
    if value is None:
        return None
    return value.replace(microsecond=0).isoformat() + 'Z'


def iso_day(value):
    return value.isoformat() if isinstance(value, date) else None


def order_path(number):
    return f'/orders/{quote(str(number), safe="")}'


def _actor(actor):
    if actor is None:
        return None, None
    actor_id = getattr(actor, 'id', None)
    name = getattr(actor, 'nombre', None) or (
        f'Usuario {actor_id}' if actor_id is not None else None
    )
    return actor_id, (str(name)[:160] if name else None)


# --------------------------------------------------------------- suscripciones

def user_overrides(user_id, category_key=None):
    """``{(categoría, ot_id|None): activa}`` del usuario."""
    query = NotificacionSuscripcion.query.filter_by(usuario_id=user_id)
    if category_key is not None:
        query = query.filter_by(categoria=category_key)
    return {(row.categoria, row.ot_id): bool(row.activa) for row in query.all()}


def wants(user, category, ot_id=None, overrides=None):
    """¿Recibe este usuario esta categoría (en esta OT)? Ver contrato §3."""
    if not category.eligible(user):
        return False
    if category.mandatory(user):
        return True
    overrides = overrides or {}
    if ot_id is not None and (category.key, ot_id) in overrides:
        return overrides[(category.key, ot_id)]
    if (category.key, None) in overrides:
        return overrides[(category.key, None)]
    return category.default_enabled(user)


def _recipients(category, ot_id, exclude_user_id, audience=None):
    query = Usuario.query.filter(Usuario.activo.is_(True))
    if audience is not None:
        # Un aviso dirigido (la respuesta a un reporte) sólo llega a quien
        # corresponde, y aun así pasa por la elegibilidad de la categoría.
        query = query.filter(Usuario.id.in_(sorted(audience) or [0]))
    users = query.all()
    overrides = {}
    for row in NotificacionSuscripcion.query.filter(
        NotificacionSuscripcion.categoria == category.key,
        or_(
            NotificacionSuscripcion.ot_id.is_(None),
            NotificacionSuscripcion.ot_id == ot_id,
        ) if ot_id is not None else NotificacionSuscripcion.ot_id.is_(None),
    ).all():
        overrides.setdefault(row.usuario_id, {})[(row.categoria, row.ot_id)] = bool(row.activa)
    return [
        user.id for user in users
        if user.id != exclude_user_id
        and wants(user, category, ot_id, overrides.get(user.id))
    ]


# -------------------------------------------------------------------- emisión

def emit(
    tipo,
    *,
    categoria,
    dedupe_key,
    entidad_tipo,
    entidad_id=None,
    ot_id=None,
    actor=None,
    datos=None,
    audience=None,
):
    """Registra un hecho y sus destinatarios, sin commit.

    Devuelve la notificación (nueva o la ya existente con la misma clave), o
    ``None`` si la base todavía no tiene la migración: la operación de negocio
    sigue funcionando igual. ``audience`` limita los destinatarios a esos ids.
    """
    category = catalog.get(categoria)
    if category is None:
        raise ValueError(f'Categoría de notificación desconocida: {categoria!r}.')
    if not available():
        current_app.logger.info(
            'notification_not_emitted_schema_required tipo=%s ot_id=%s', tipo, ot_id,
        )
        return None
    existing = Notificacion.query.filter_by(clave_dedupe=dedupe_key).first()
    if existing is not None:
        return existing
    actor_id, actor_name = _actor(actor)
    recipients = _recipients(category, ot_id, actor_id, audience)
    notification = Notificacion(
        tipo=tipo,
        categoria=categoria,
        ot_id=ot_id,
        entidad_tipo=entidad_tipo,
        entidad_id=(str(entidad_id) if entidad_id is not None else None),
        clave_dedupe=dedupe_key[:200],
        actor_id=actor_id,
        actor_nombre=actor_name,
        datos=datos or {},
        creado_en=utc_now(),
    )
    try:
        # Una colisión concurrente de la misma clave no puede abortar la
        # operación de negocio: queda aislada en un savepoint.
        with db.session.begin_nested():
            db.session.add(notification)
            db.session.flush()
            for user_id in recipients:
                db.session.add(NotificacionDestinatario(
                    notificacion_id=notification.id, usuario_id=user_id,
                ))
            db.session.flush()
    except IntegrityError:
        existing = Notificacion.query.filter_by(clave_dedupe=dedupe_key[:200]).first()
        if existing is None:
            # A foreign-key/check failure is not a duplicate. Let the business
            # transaction roll back instead of reporting a partial success.
            raise
        return existing
    return notification


def retire(entidad_tipo, entidad_id, motivo):
    """Retira los avisos vivos de una entidad (p. ej. un mensaje eliminado)."""
    if not available():
        return 0
    rows = Notificacion.query.filter_by(
        entidad_tipo=entidad_tipo, entidad_id=str(entidad_id), retirado_en=None,
    ).all()
    now = utc_now()
    for row in rows:
        row.retirado_en = now
        row.motivo_retiro = motivo[:200]
    return len(rows)


# ------------------------------------------------------------------- lecturas

def _visible(user, *, category=None):
    keys = catalog.eligible_keys(user)
    if category is not None:
        keys &= {category}
    query = (
        db.session.query(Notificacion, NotificacionDestinatario.leida_en, CatalogoOT.ot)
        .join(
            NotificacionDestinatario,
            and_(
                NotificacionDestinatario.notificacion_id == Notificacion.id,
                NotificacionDestinatario.usuario_id == user.id,
            ),
        )
        .outerjoin(CatalogoOT, CatalogoOT.item == Notificacion.ot_id)
        .filter(
            Notificacion.retirado_en.is_(None),
            Notificacion.categoria.in_(sorted(keys) or ['-']),
            # Una OT archivada no se consulta; sus avisos tampoco.
            or_(Notificacion.ot_id.is_(None), CatalogoOT.archivado.is_(False)),
        )
    )
    return query


def unread_count(user, *, category=None):
    query = _visible(user, category=category).filter(
        NotificacionDestinatario.leida_en.is_(None)
    )
    return query.with_entities(func.count(Notificacion.id)).scalar() or 0


_SEVERITY = {
    'FIN_DOC_SET': 'info',
    'FIN_DOC_DISCREPANCY': 'warning',
    'IMPORTANT_MESSAGE': 'warning',
    'PHOTOS_PUBLISHED': 'info',
    'DOCUMENTS_PUBLISHED': 'info',
    'PRODUCTION_INCIDENT_REPORTED': 'warning',
}
_SECTION = {
    'FIN_DOC_SET': 'dates',
    'FIN_DOC_DISCREPANCY': 'dates',
    'IMPORTANT_MESSAGE': 'messages',
    'PHOTOS_PUBLISHED': 'photos',
    'DOCUMENTS_PUBLISHED': 'documents',
    'PRODUCTION_INCIDENT_REPORTED': 'incidents',
}
_LABEL_TEXT = {
    'FALTA_MATERIAL': 'Falta material',
    'CALIDAD': 'Calidad',
    'SEGURIDAD': 'Seguridad',
    'GENERAL': 'Aviso general',
}
_DOCUMENT_TEXT = {'reportes': 'reporte(s)', 'otros': 'documento(s)'}
#: Avisos sin OT que igual llevan a una pantalla propia.
_GLOBAL_LINKS = {
    'SUPPORT_REPORT_CREATED': {'path': '/settings', 'section': 'support'},
    'SUPPORT_REPORT_ANSWERED': {'path': '/profile', 'section': 'support'},
}
_SUPPORT_TYPE_TEXT = {
    'PROBLEMA': 'Algo no funciona',
    'LENTITUD': 'Está lento o no carga',
    'MEJORA': 'Idea de mejora',
    'DUDA': 'Duda',
}
_SUPPORT_STATE_TEXT = {
    'EN_REVISION': 'En revisión',
    'RESUELTO': 'Resuelto',
    'DESCARTADO': 'Descartado',
}


def _day_text(raw):
    try:
        return date.fromisoformat(raw).strftime('%d/%m/%Y')
    except (TypeError, ValueError):
        return 'sin fecha'


def _excerpt(text):
    text = ' '.join(str(text or '').split())
    return text if len(text) <= EXCERPT_LENGTH else text[:EXCERPT_LENGTH - 1] + '…'


def _render(notification, number, message_texts):
    datos = dict(notification.datos or {})
    tipo = notification.tipo
    ot_text = f'OT {number}' if number else 'OT'
    if tipo == 'FIN_DOC_SET':
        title = f'Fin doc. registrado en la {ot_text}'
        body = f'Fin doc. {_day_text(datos.get("current"))}'
    elif tipo == 'FIN_DOC_DISCREPANCY':
        title = f'Documento con otro Fin doc. en la {ot_text}'
        body = (
            f'El documento declara {_day_text(datos.get("document"))}; '
            f'se conserva {_day_text(datos.get("current"))}.'
        )
    elif tipo == 'IMPORTANT_MESSAGE':
        title = f'Aviso importante en la {ot_text}'
        body = _LABEL_TEXT.get(datos.get('label'), 'Aviso importante')
        datos['excerpt'] = _excerpt(message_texts.get(datos.get('message_id')))
    elif tipo == 'PHOTOS_PUBLISHED':
        title = f'Fotografías publicadas en la {ot_text}'
        body = f'{int(datos.get("count") or 0)} fotografía(s) nueva(s)'
    elif tipo == 'DOCUMENTS_PUBLISHED':
        title = f'Documentos publicados en la {ot_text}'
        body = (
            f'{int(datos.get("count") or 0)} '
            f'{_DOCUMENT_TEXT.get(datos.get("document_category"), "documento(s)")} '
            'nuevo(s)'
        )
    elif tipo == 'PRODUCTION_INCIDENT_REPORTED':
        title = f'Incidencia de producción en la {ot_text}'
        body = (
            f'{datos.get("incident_type") or "Incidencia"} · '
            f'severidad {str(datos.get("incident_severity") or "").lower()}'
        )
    elif tipo == 'SUPPORT_REPORT_CREATED':
        title = 'Nuevo reporte de soporte'
        body = _SUPPORT_TYPE_TEXT.get(datos.get('report_type'), 'Reporte')
    elif tipo == 'SUPPORT_REPORT_ANSWERED':
        title = (
            'Respondieron tu reporte' if datos.get('answered')
            else 'Tu reporte cambió de estado'
        )
        body = _SUPPORT_STATE_TEXT.get(datos.get('state'), 'Actualizado')
    else:  # pragma: no cover - catálogo cerrado
        title, body = 'Aviso', ''
    return title, body, datos


def serialize(notification, read_at, number, message_texts):
    title, body, datos = _render(notification, number, message_texts)
    link = None
    if notification.ot_id is not None and number:
        link = {'path': order_path(number), 'section': _SECTION.get(notification.tipo)}
    elif notification.tipo in _GLOBAL_LINKS:
        link = dict(_GLOBAL_LINKS[notification.tipo])
    return {
        'id': notification.id,
        'type': notification.tipo,
        'category': notification.categoria,
        'severity': _SEVERITY.get(notification.tipo, 'info'),
        'title': title,
        'body': body,
        'order': (
            {'id': notification.ot_id, 'number': number}
            if notification.ot_id is not None else None
        ),
        'link': link,
        'actor': {'name': notification.actor_nombre} if notification.actor_nombre else None,
        'created_at': iso_instant(notification.creado_en),
        'read_at': iso_instant(read_at),
        'data': datos,
    }


def list_for(user, *, state='all', category=None, before_id=None, limit=20):
    query = _visible(user, category=category)
    if state == 'unread':
        query = query.filter(NotificacionDestinatario.leida_en.is_(None))
    if before_id is not None:
        query = query.filter(Notificacion.id < before_id)
    rows = query.order_by(Notificacion.id.desc()).limit(limit + 1).all()
    page = rows[:limit]
    message_ids = [
        (row[0].datos or {}).get('message_id') for row in page
        if row[0].tipo == 'IMPORTANT_MESSAGE'
    ]
    message_texts = {
        message.id: message.mensaje
        for message in BitacoraOT.query.filter(
            BitacoraOT.id.in_([value for value in message_ids if value] or [0])
        ).all()
    }
    return (
        [serialize(item, read_at, number, message_texts) for item, read_at, number in page],
        page[-1][0].id if len(rows) > limit and page else None,
    )


def _visible_ids(user, ids=None, *, category=None, unread_only=False):
    query = _visible(user, category=category).with_entities(Notificacion.id)
    if ids is not None:
        query = query.filter(Notificacion.id.in_(ids or [0]))
    if unread_only:
        query = query.filter(NotificacionDestinatario.leida_en.is_(None))
    return [row[0] for row in query.all()]


def mark_read(user, ids=None, *, category=None):
    """Marca leídas sólo las notificaciones que este usuario puede ver hoy."""
    targets = _visible_ids(user, ids, category=category, unread_only=True)
    if not targets:
        return 0
    return NotificacionDestinatario.query.filter(
        NotificacionDestinatario.usuario_id == user.id,
        NotificacionDestinatario.notificacion_id.in_(targets),
        NotificacionDestinatario.leida_en.is_(None),
    ).update({'leida_en': utc_now()}, synchronize_session=False)


def mark_unread(user, ids):
    targets = _visible_ids(user, ids)
    if not targets:
        return 0
    return NotificacionDestinatario.query.filter(
        NotificacionDestinatario.usuario_id == user.id,
        NotificacionDestinatario.notificacion_id.in_(targets),
        NotificacionDestinatario.leida_en.is_not(None),
    ).update({'leida_en': None}, synchronize_session=False)


def validate_ids(raw):
    if not isinstance(raw, list) or not raw or len(raw) > MAX_IDS or any(
        type(value) is not int or value < 1 for value in raw
    ):
        raise NotificationError(
            'INVALID_REQUEST',
            f'Indica entre 1 y {MAX_IDS} identificadores de notificación.',
            400,
        )
    return list(dict.fromkeys(raw))


# ------------------------------------------------------ suscripciones (API)

def _order_or_error(order_id):
    order = db.session.get(CatalogoOT, order_id) if order_id is not None else None
    if order_id is not None and (order is None or order.archivado):
        raise NotificationError('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
    return order


def _category_or_error(user, key):
    category = catalog.get(key) if isinstance(key, str) else None
    if category is None:
        raise NotificationError('CATEGORY_NOT_FOUND', 'La categoría no existe.', 404)
    if not category.eligible(user):
        raise NotificationError(
            'CATEGORY_NOT_PERMITTED',
            'No tienes los permisos que exige esta categoría.',
            403,
        )
    return category


def subscription_view(user, category, overrides=None):
    overrides = overrides if overrides is not None else user_overrides(user.id, category.key)
    order_rows = sorted(
        (ot_id, enabled) for (key, ot_id), enabled in overrides.items()
        if key == category.key and ot_id is not None
    )
    numbers = {
        order.item: order.ot for order in CatalogoOT.query.filter(
            CatalogoOT.item.in_([ot_id for ot_id, _ in order_rows] or [0]),
            CatalogoOT.archivado.is_(False),
        ).all()
    }
    global_override = overrides.get((category.key, None))
    return {
        'category': category.key,
        'label': category.label,
        'kind': category.kind,
        'scope': category.scope,
        'mandatory': category.mandatory(user),
        'default_enabled': category.default_enabled(user),
        'global_enabled': wants(user, category, None, overrides),
        'global_override': global_override,
        'orders': [
            {'order': {'id': ot_id, 'number': numbers[ot_id]}, 'enabled': enabled}
            for ot_id, enabled in order_rows if ot_id in numbers
        ],
    }


def subscriptions_for(user):
    overrides = user_overrides(user.id)
    return [
        subscription_view(user, category, overrides)
        for category in catalog.CATEGORIES if category.eligible(user)
    ]


def set_subscription(user, key, order_id, enabled):
    category = _category_or_error(user, key)
    if type(enabled) is not bool:
        raise NotificationError('INVALID_REQUEST', 'Indica si la suscripción está activa.', 400)
    if order_id is not None and (type(order_id) is not int or order_id < 1):
        raise NotificationError('INVALID_REQUEST', 'La OT indicada no es válida.', 400)
    if order_id is not None and category.scope != catalog.SCOPE_ORDER:
        raise NotificationError(
            'SUBSCRIPTION_SCOPE_INVALID',
            'Esta categoría no se suscribe por OT.',
            422,
        )
    if category.mandatory(user) and not enabled:
        raise NotificationError(
            'SUBSCRIPTION_MANDATORY',
            'Este aviso es obligatorio para tu rol y no puede desactivarse.',
            409,
        )
    _order_or_error(order_id)
    row = NotificacionSuscripcion.query.filter_by(
        usuario_id=user.id, categoria=category.key, ot_id=order_id,
    ).first()
    if row is None:
        row = NotificacionSuscripcion(
            usuario_id=user.id, categoria=category.key, ot_id=order_id,
        )
        db.session.add(row)
    row.activa = enabled
    row.actualizado_en = utc_now()
    db.session.flush()
    return subscription_view(user, category)


def clear_subscription(user, key, order_id):
    category = _category_or_error(user, key)
    NotificacionSuscripcion.query.filter_by(
        usuario_id=user.id, categoria=category.key, ot_id=order_id,
    ).delete(synchronize_session=False)


def forget_user(user_id):
    """Estado personal de la campana que muere con la cuenta."""
    if not available():
        return
    for model in (
        NotificacionDestinatario, NotificacionSuscripcion, NotificacionAlertaVista,
    ):
        model.query.filter_by(usuario_id=user_id).delete(synchronize_session=False)


# --------------------------------------------------------- mensajes importantes

def validate_important_message(data):
    """``(importante, etiqueta, clave)`` del cuerpo de ``/api/mensajes/enviar``."""
    important = data.get('importante', False)
    if type(important) is not bool:
        raise NotificationError('INVALID_REQUEST', 'importante debe ser verdadero o falso.', 400)
    if not important:
        return False, None, None
    label = str(data.get('etiqueta') or '').strip().upper()
    if label not in MESSAGE_LABELS:
        raise NotificationError(
            'INVALID_REQUEST',
            'Elige la etiqueta del aviso: ' + ', '.join(MESSAGE_LABELS) + '.',
            400,
        )
    key = data.get('idempotency_key')
    if key is not None and (not isinstance(key, str) or not key.strip() or len(key) > 80):
        raise NotificationError(
            'INVALID_REQUEST', 'idempotency_key admite hasta 80 caracteres.', 400,
        )
    return True, label, (key.strip() if key else None)


def find_message_replay(author_id, key):
    if not key:
        return None
    row = MensajeOTImportante.query.filter_by(
        autor_id=author_id, clave_idempotencia=key,
    ).first()
    return db.session.get(BitacoraOT, row.bitacora_id) if row else None


def publish_important_message(message, label, author, key):
    """Destaca un mensaje recién creado y emite su aviso (sin commit)."""
    db.session.add(MensajeOTImportante(
        bitacora_id=message.id,
        etiqueta=label,
        autor_id=getattr(author, 'id', None),
        clave_idempotencia=key,
        marcado_en=utc_now(),
    ))
    db.session.flush()
    emit(
        'IMPORTANT_MESSAGE',
        categoria='order.important_message',
        dedupe_key=f'message:{message.id}',
        entidad_tipo='bitacora_ot',
        entidad_id=message.id,
        ot_id=message.ot_id,
        actor=author,
        datos={'message_id': message.id, 'label': label},
    )


def forget_message(message):
    """Antes de borrar un mensaje: su marca, sus lecturas y su aviso.

    Se borra explícitamente en lugar de confiar en el CASCADE porque SQLite no
    aplica claves foráneas sin configurarlo.
    """
    if not available():
        return
    MensajeOTLectura.query.filter_by(bitacora_id=message.id).delete(synchronize_session=False)
    MensajeOTImportante.query.filter_by(bitacora_id=message.id).delete(synchronize_session=False)
    retire('bitacora_ot', message.id, 'El autor eliminó el mensaje.')


def _recipient_ids(message_id):
    notification = Notificacion.query.filter_by(clave_dedupe=f'message:{message_id}').first()
    if notification is None:
        return []
    return [
        row.usuario_id for row in NotificacionDestinatario.query.filter_by(
            notificacion_id=notification.id,
        ).all()
    ]


def _still_eligible(user_ids):
    category = catalog.get('order.important_message')
    users = Usuario.query.filter(Usuario.id.in_(user_ids or [0])).all()
    return [user for user in users if user.activo and category.eligible(user)]


def decorate_messages(message_dicts, user):
    """Añade ``importante``, ``mi_lectura`` y ``lecturas`` a mensajes serializados."""
    if not available() or not message_dicts:
        for item in message_dicts:
            item.setdefault('importante', None)
            item.setdefault('mi_lectura', None)
            item.setdefault('lecturas', None)
        return message_dicts
    ids = [item['id'] for item in message_dicts]
    important = {
        row.bitacora_id: row for row in MensajeOTImportante.query.filter(
            MensajeOTImportante.bitacora_id.in_(ids),
        ).all()
    }
    mine = {
        row.bitacora_id: row for row in MensajeOTLectura.query.filter(
            MensajeOTLectura.bitacora_id.in_(list(important) or [0]),
            MensajeOTLectura.usuario_id == user.id,
        ).all()
    }
    authored = [
        item['id'] for item in message_dicts
        if item['id'] in important and item.get('usuario_id') == user.id
    ]
    read_counts = dict(
        db.session.query(MensajeOTLectura.bitacora_id, func.count())
        .filter(MensajeOTLectura.bitacora_id.in_(authored or [0]))
        .group_by(MensajeOTLectura.bitacora_id).all()
    )
    for item in message_dicts:
        row = important.get(item['id'])
        item['importante'] = (
            {'etiqueta': row.etiqueta, 'marcado_en': iso_instant(row.marcado_en)}
            if row else None
        )
        item['mi_lectura'] = (
            {'leido_en': iso_instant(mine[item['id']].leido_en)}
            if row and item['id'] in mine else None
        )
        item['lecturas'] = None
        if item['id'] in authored:
            item['lecturas'] = {
                'leidos': int(read_counts.get(item['id'], 0)),
                'destinatarios': len(_still_eligible(_recipient_ids(item['id']))),
            }
    return message_dicts


def record_message_reads(user, order_id, message_ids):
    """El contenido de estos mensajes se mostró al usuario en la conversación."""
    if (
        not isinstance(message_ids, list) or not message_ids or len(message_ids) > 100
        or any(type(value) is not int or value < 1 for value in message_ids)
    ):
        raise NotificationError(
            'INVALID_REQUEST', 'Indica entre 1 y 100 mensajes.', 400,
        )
    message_ids = list(dict.fromkeys(message_ids))
    valid = {
        row.id for row in db.session.query(BitacoraOT.id)
        .join(MensajeOTImportante, MensajeOTImportante.bitacora_id == BitacoraOT.id)
        .filter(BitacoraOT.id.in_(message_ids), BitacoraOT.ot_id == order_id)
        .all()
    }
    already = {
        row.bitacora_id for row in MensajeOTLectura.query.filter(
            MensajeOTLectura.usuario_id == user.id,
            MensajeOTLectura.bitacora_id.in_(list(valid) or [0]),
        ).all()
    }
    recorded = [value for value in message_ids if value in valid and value not in already]
    now = utc_now()
    for value in recorded:
        db.session.add(MensajeOTLectura(bitacora_id=value, usuario_id=user.id, leido_en=now))
    if valid:
        # Ver el mensaje en la conversación consume su aviso. Lo inverso no.
        notification_ids = [
            row.id for row in Notificacion.query.filter(
                Notificacion.clave_dedupe.in_([f'message:{value}' for value in valid]),
            ).all()
        ]
        if notification_ids:
            mark_read(user, notification_ids)
    db.session.flush()
    return {
        'recorded': recorded,
        'already_read': [value for value in message_ids if value in already],
        'ignored': [value for value in message_ids if value not in valid],
    }


def message_reads(user, order_id, message_id):
    message = db.session.get(BitacoraOT, message_id)
    important = db.session.get(MensajeOTImportante, message_id) if message else None
    if message is None or message.ot_id != order_id or important is None:
        raise NotificationError('MESSAGE_NOT_FOUND', 'El mensaje no existe.', 404)
    if message.usuario_id != user.id:
        raise NotificationError(
            'READS_FORBIDDEN',
            'Sólo el autor del mensaje puede ver quién lo leyó.',
            403,
        )
    reads = MensajeOTLectura.query.filter_by(bitacora_id=message_id).order_by(
        MensajeOTLectura.leido_en.asc(),
    ).all()
    readers = {
        reader.id: reader for reader in Usuario.query.filter(
            Usuario.id.in_([row.usuario_id for row in reads] or [0]),
        ).all()
    }
    read_ids = {row.usuario_id for row in reads}
    pending = [
        candidate for candidate in _still_eligible(_recipient_ids(message_id))
        if candidate.id not in read_ids
    ]
    return {
        'message_id': message_id,
        'recipients': len(_still_eligible(_recipient_ids(message_id))),
        'read': [
            {
                'name': readers[row.usuario_id].nombre if row.usuario_id in readers else None,
                'read_at': iso_instant(row.leido_en),
                'active': bool(readers.get(row.usuario_id) and readers[row.usuario_id].activo),
            }
            for row in reads
        ],
        'pending': sorted(
            ({'name': candidate.nombre, 'active': bool(candidate.activo)} for candidate in pending),
            key=lambda item: str(item['name']).casefold(),
        ),
    }


# ------------------------------------------------ anticipación de vencimiento

def default_due_days():
    try:
        value = int(os.environ.get('NOTIFICATIONS_DUE_REMINDER_DEFAULT_DAYS', '3'))
    except (TypeError, ValueError):
        value = 3
    return max(0, min(60, value))


def due_reminder_view(order):
    from services.work_order_service import original_commitment

    setting = db.session.get(OTAvisoVencimiento, order.item)
    commitment = original_commitment(order.item) or {}
    default_days = default_due_days()
    days = setting.dias if setting is not None else None
    return {
        'order_id': order.item,
        'fin_doc': iso_day(commitment.get('fecha')),
        'fin_doc_uncertain': bool(commitment.get('incierto')),
        'enabled': bool(setting.activo) if setting is not None else True,
        'days': days,
        'effective_days': days if days is not None else default_days,
        'default_days': default_days,
        'source': 'ORDER' if days is not None else 'DEFAULT',
        'updated_at': iso_instant(setting.actualizado_en) if setting is not None else None,
        'updated_by': setting.actualizado_por_nombre if setting is not None else None,
    }


def set_due_reminder(order, body, actor):
    from services import audit_trail

    if not isinstance(body, dict):
        raise NotificationError('INVALID_REQUEST', 'Indica la configuración del aviso.', 400)
    enabled = body.get('enabled', True)
    days = body.get('days')
    if type(enabled) is not bool or (
        days is not None and (type(days) is not int or not 0 <= days <= 60)
    ):
        raise NotificationError(
            'INVALID_REQUEST',
            'La anticipación es un número de días entre 0 y 60, o vacía para '
            'usar el valor por defecto.',
            400,
        )
    setting = db.session.get(OTAvisoVencimiento, order.item)
    before = (
        {'activo': bool(setting.activo), 'dias': setting.dias}
        if setting is not None else {'activo': True, 'dias': None}
    )
    if setting is None:
        setting = OTAvisoVencimiento(ot_id=order.item)
        db.session.add(setting)
    actor_id, actor_name = _actor(actor)
    setting.activo = enabled
    setting.dias = days
    setting.actualizado_por_id = actor_id
    setting.actualizado_por_nombre = actor_name
    setting.actualizado_en = utc_now()
    db.session.flush()
    audit_trail.record_change(
        'OT_AVISO_VENCIMIENTO_CONFIGURADO',
        entidad_tipo='ot_aviso_vencimiento',
        entidad_id=order.item,
        ot_id=order.item,
        before=before,
        after={'activo': enabled, 'dias': days},
        actor=actor,
    )
    return due_reminder_view(order)
