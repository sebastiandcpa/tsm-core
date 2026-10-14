"""Buzón de soporte: reportes, ideas y dudas enviados desde la aplicación.

Diseño: ``docs/SOPORTE_Y_RECORRIDO_AUDITORIA.md`` §5.

* Cualquier sesión puede reportar; atender y responder exige
  ``support.manage``.
* El contexto técnico que manda el navegador se depura con una lista blanca:
  lo que no está previsto se descarta y las rutas pierden sus parámetros de
  búsqueda, que pueden llevar texto escrito por la persona. Nunca se guarda
  contenido de formularios, mensajes ni credenciales.
* Los avisos van dentro de la misma transacción y nunca hacen commit.
"""

from flask import g, has_request_context
from sqlalchemy import func

from db_config import db
from models.notificacion import utc_now
from models.soporte import REPORT_STATES, REPORT_TYPES, SoporteReporte
from models.usuario import Usuario
from services import notification_service
from utils.schema_capabilities import get_schema_capabilities


MAX_DESCRIPTION = 4000
MAX_RESPONSE = 4000
MAX_RECENT_REQUESTS = 10
PAGE_SIZE = 30

#: Estados que cierran el reporte: exigen una respuesta para el autor.
CLOSING_STATES = ('RESUELTO', 'DESCARTADO')
_METHODS = ('GET', 'POST', 'PUT', 'PATCH', 'DELETE')


class SupportError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def available():
    return bool(getattr(get_schema_capabilities(), 'supports_support_center', False))


def require_schema():
    if not available():
        raise SupportError(
            'SUPPORT_SCHEMA_REQUIRED',
            'El buzón de soporte requiere la revisión de base de datos '
            '20260926_0071.',
            409,
        )


def _iso(value):
    return notification_service.iso_instant(value)


# ------------------------------------------------------------------ contexto

def _text(value, limit):
    if not isinstance(value, str):
        return None
    value = ' '.join(value.split())
    return value[:limit] or None


def _path(value, limit=300):
    """Ruta propia sin ``?búsqueda`` ni ``#ancla``."""
    value = _text(value, 2000)
    if not value or not value.startswith('/') or value.startswith('//'):
        return None
    return value.split('?', 1)[0].split('#', 1)[0][:limit] or None


def _int(value, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if not low <= value <= high:
        return None
    value = int(value)
    return value if low <= value <= high else None


def _request_entry(raw):
    if not isinstance(raw, dict):
        return None
    method = raw.get('method')
    entry = {
        'method': method if method in _METHODS else None,
        'path': _path(raw.get('path'), 200),
        'status': _int(raw.get('status'), 0, 599),
        'code': _text(raw.get('code'), 60),
        'request_id': _text(raw.get('request_id'), 100),
        'duration_ms': _int(raw.get('duration_ms'), 0, 600000),
        'at': _text(raw.get('at'), 40),
    }
    return entry if entry['path'] else None


def clean_context(raw):
    """Lista blanca del contexto técnico adjunto por el navegador."""
    raw = raw if isinstance(raw, dict) else {}
    context = {}
    for key, limit in (
        ('module', 80), ('user_agent', 300), ('language', 20), ('app_build', 80),
    ):
        value = _text(raw.get(key), limit)
        if value:
            context[key] = value
    path = _path(raw.get('path'))
    if path:
        context['path'] = path
    if raw.get('theme') in ('light', 'dark'):
        context['theme'] = raw['theme']
    if isinstance(raw.get('online'), bool):
        context['online'] = raw['online']
    viewport = raw.get('viewport')
    if isinstance(viewport, dict):
        width = _int(viewport.get('width'), 0, 20000)
        height = _int(viewport.get('height'), 0, 20000)
        if width is not None and height is not None:
            context['viewport'] = {'width': width, 'height': height}
    requests = raw.get('recent_requests')
    if isinstance(requests, list):
        cleaned = [
            entry for entry in (_request_entry(item) for item in requests[-MAX_RECENT_REQUESTS:])
            if entry
        ]
        if cleaned:
            context['recent_requests'] = cleaned
    error = raw.get('error')
    if isinstance(error, dict):
        cleaned = {
            'code': _text(error.get('code'), 60),
            'status': _int(error.get('status'), 0, 599),
            'request_id': _text(error.get('request_id'), 100),
            'message': _text(error.get('message'), 300),
        }
        cleaned = {key: value for key, value in cleaned.items() if value is not None}
        if cleaned:
            context['error'] = cleaned
    if has_request_context() and getattr(g, 'request_id', None):
        # La petición que registró el reporte, para buscarla en el log.
        context['server_request_id'] = str(g.request_id)[:100]
    return context


# ----------------------------------------------------------------- serializar

def serialize(report, *, full=False):
    data = {
        'id': report.id,
        'type': report.tipo,
        'state': report.estado,
        'description': report.descripcion,
        'module': report.modulo,
        'path': report.ruta,
        'created_at': _iso(report.creado_en),
        'updated_at': _iso(report.actualizado_en),
        'response': report.respuesta,
        'responded_at': _iso(report.respondido_en),
        'responded_by': (
            {'name': report.respondido_por_nombre} if report.respondido_por_nombre else None
        ),
    }
    if full:
        data['author'] = (
            {'id': report.autor_id, 'name': report.autor_nombre}
            if report.autor_nombre or report.autor_id else None
        )
        data['context'] = dict(report.contexto or {})
    return data


# ------------------------------------------------------------------- crear

def _author_name(user):
    name = getattr(user, 'nombre', None) or f'Usuario {user.id}'
    return str(name)[:160]


def create_report(user, data):
    """Registra el reporte y avisa a quien atiende. Sin commit.

    Devuelve ``(reporte, creado)``: un reintento con la misma clave devuelve
    el reporte ya registrado.
    """
    if not isinstance(data, dict):
        raise SupportError('INVALID_REQUEST', 'Se requiere un objeto JSON.', 400)
    key = data.get('idempotency_key')
    if key is not None and (not isinstance(key, str) or not key.strip() or len(key.strip()) > 80):
        raise SupportError('INVALID_REQUEST', 'La clave de reintento debe ser texto de 1 a 80 caracteres.', 400)
    key = key.strip() if key is not None else None
    report_type = data.get('type')
    if report_type not in REPORT_TYPES:
        raise SupportError('INVALID_TYPE', 'Elige qué quieres reportar.', 400)
    description = data.get('description')
    description = description.strip() if isinstance(description, str) else ''
    if not description:
        raise SupportError('DESCRIPTION_REQUIRED', 'Cuéntanos qué pasó.', 400)
    if len(description) > MAX_DESCRIPTION:
        raise SupportError(
            'DESCRIPTION_TOO_LONG',
            f'El texto no puede superar {MAX_DESCRIPTION} caracteres.',
            400,
        )
    # Per-author serialization makes the lookup and insert atomic. The low
    # reporting rate keeps this lock short; no external I/O runs under it.
    db.session.get(Usuario, user.id, with_for_update=True, populate_existing=True)
    if key:
        existing = SoporteReporte.query.filter_by(autor_id=user.id, clave_idempotencia=key).first()
        if existing is not None:
            if existing.tipo != report_type or existing.descripcion != description:
                raise SupportError('IDEMPOTENCY_CONFLICT', 'La clave de reintento pertenece a otro reporte.', 409)
            return existing, False
    context = clean_context(data.get('context'))
    now = utc_now()
    report = SoporteReporte(
        tipo=report_type,
        estado='NUEVO',
        descripcion=description,
        modulo=context.get('module'),
        ruta=context.get('path'),
        contexto=context,
        autor_id=user.id,
        autor_nombre=_author_name(user),
        clave_idempotencia=key or None,
        creado_en=now,
        actualizado_en=now,
    )
    db.session.add(report)
    db.session.flush()
    notification_service.emit(
        'SUPPORT_REPORT_CREATED',
        categoria='support.report',
        dedupe_key=f'support-report:{report.id}',
        entidad_tipo='soporte_reportes',
        entidad_id=report.id,
        actor=user,
        datos={'report_id': report.id, 'report_type': report.tipo},
    )
    return report, True


# ------------------------------------------------------------------ leer

def list_mine(user):
    rows = (
        SoporteReporte.query.filter_by(autor_id=user.id)
        .order_by(SoporteReporte.id.desc())
        .limit(100)
        .all()
    )
    return [serialize(row) for row in rows]


def list_all(*, state=None, report_type=None, before_id=None, limit=PAGE_SIZE):
    if state is not None and state not in REPORT_STATES:
        raise SupportError('INVALID_REQUEST', 'El estado no es válido.', 400)
    if report_type is not None and report_type not in REPORT_TYPES:
        raise SupportError('INVALID_REQUEST', 'El tipo no es válido.', 400)
    query = SoporteReporte.query
    if state is not None:
        query = query.filter(SoporteReporte.estado == state)
    if report_type is not None:
        query = query.filter(SoporteReporte.tipo == report_type)
    if before_id is not None:
        query = query.filter(SoporteReporte.id < before_id)
    rows = query.order_by(SoporteReporte.id.desc()).limit(limit + 1).all()
    page = rows[:limit]
    counts = {state_key: 0 for state_key in REPORT_STATES}
    for state_key, total in (
        db.session.query(SoporteReporte.estado, func.count(SoporteReporte.id))
        .group_by(SoporteReporte.estado)
        .all()
    ):
        counts[state_key] = int(total)
    return (
        [serialize(row, full=True) for row in page],
        page[-1].id if len(rows) > limit and page else None,
        counts,
    )


def get_or_404(report_id):
    report = db.session.get(SoporteReporte, report_id, with_for_update=True, populate_existing=True)
    if report is None:
        raise SupportError('REPORT_NOT_FOUND', 'El reporte no existe.', 404)
    return report


# --------------------------------------------------------------- atender

def update_report(report, data, actor):
    """Cambia el estado y/o la respuesta. Sin commit.

    Cerrar (resuelto o descartado) exige una respuesta: el autor tiene que
    saber qué pasó con lo que mandó. Cada cambio visible le llega por la
    campana.
    """
    if not isinstance(data, dict):
        raise SupportError('INVALID_REQUEST', 'Se requiere un objeto JSON.', 400)
    state = data.get('state', report.estado)
    # Un reporte ya tomado no vuelve a «Nuevo».
    if state not in REPORT_STATES or (state == 'NUEVO' and report.estado != 'NUEVO'):
        raise SupportError('INVALID_STATE', 'El estado no es válido.', 400)
    response = data.get('response', report.respuesta)
    if response is not None and not isinstance(response, str):
        raise SupportError('INVALID_REQUEST', 'La respuesta no es válida.', 400)
    response = (response or '').strip() or None
    if response and len(response) > MAX_RESPONSE:
        raise SupportError(
            'RESPONSE_TOO_LONG',
            f'La respuesta no puede superar {MAX_RESPONSE} caracteres.',
            400,
        )
    if state in CLOSING_STATES and not response:
        raise SupportError(
            'RESPONSE_REQUIRED',
            'Escribe una respuesta para la persona antes de cerrar el reporte.',
            400,
        )
    changed_state = state != report.estado
    changed_response = response != report.respuesta
    if not changed_state and not changed_response:
        return report
    now = utc_now()
    report.estado = state
    report.actualizado_en = now
    if changed_response:
        report.respuesta = response
        report.respondido_en = now if response else None
        report.respondido_por_id = getattr(actor, 'id', None) if response else None
        report.respondido_por_nombre = _author_name(actor) if response else None
    db.session.flush()
    if report.autor_id is not None and state != 'NUEVO':
        stamp = now.strftime('%Y%m%d%H%M%S%f')
        notification_service.emit(
            'SUPPORT_REPORT_ANSWERED',
            categoria='support.reply',
            dedupe_key=f'support-reply:{report.id}:{stamp}',
            entidad_tipo='soporte_reportes',
            entidad_id=report.id,
            actor=actor,
            datos={
                'report_id': report.id,
                'state': report.estado,
                'answered': bool(report.respuesta),
            },
            audience={report.autor_id},
        )
    return report
