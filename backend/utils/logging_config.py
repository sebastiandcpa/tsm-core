import json
import logging
import os
import time
import uuid
from datetime import datetime, timezone

from flask import g, has_request_context, request


class JsonFormatter(logging.Formatter):
    CONTEXT_FIELDS = (
        'request_id',
        'method',
        'path',
        'status',
        'duration_ms',
        'user_id',
        'ot_id',
        'packing_list_id',
        'photo_id',
        'reason',
    )

    def format(self, record):
        payload = {
            'timestamp': datetime.now(timezone.utc).isoformat(),
            'level': record.levelname,
            'logger': record.name,
            'message': record.getMessage(),
        }
        if has_request_context() and getattr(g, 'request_id', None):
            payload['request_id'] = g.request_id
        for field in self.CONTEXT_FIELDS:
            value = getattr(record, field, None)
            if value is not None:
                payload[field] = value
        if record.exc_info:
            payload['exception'] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


#: Parámetros de ruta cuyo valor es una credencial y no debe quedar escrito.
#:
#: Existe por `POST /api/v1/attendance/events/hook/<token>`. La pantalla «HTTP
#: Listening» del terminal Hikvision no permite escribir cabeceras, así que el
#: token del equipo viaja en la URL —el propio controlador lo documenta como
#: «esta URL es el secreto»—. El registro estructurado escribía `request.path`
#: tal cual, de modo que cada entrega del terminal, que son continuas, dejaba
#: el token en claro en la salida estándar y en cualquier agregador detrás.
#:
#: El nombre del parámetro es lo que se mira, no la ruta: una ruta nueva con un
#: `<token>` queda cubierta sin que nadie tenga que acordarse de esta lista.
SECRET_VIEW_ARGS = frozenset({'token'})

REDACTED = '<redacted>'


def loggable_path(path, view_args=None):
    """`path` con los valores secretos sustituidos.

    Se sustituye el valor, no el segmento por posición: así la ruta sigue
    siendo legible —se ve *qué* se pidió— sin llevar la credencial.
    """
    if not view_args:
        return path
    for name, value in view_args.items():
        if name in SECRET_VIEW_ARGS and value:
            path = path.replace(str(value), REDACTED)
    return path


def configure_structured_logging(app):
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    level = getattr(logging, os.environ.get('LOG_LEVEL', 'INFO').upper(), logging.INFO)

    app.logger.handlers.clear()
    app.logger.addHandler(handler)
    app.logger.setLevel(level)
    app.logger.propagate = False

    @app.before_request
    def start_request_log():
        supplied_request_id = request.headers.get('X-Request-ID', '').strip()
        g.request_id = supplied_request_id[:100] or str(uuid.uuid4())
        g.request_started_at = time.perf_counter()

    @app.after_request
    def finish_request_log(response):
        request_id = getattr(g, 'request_id', None)
        if not request_id:
            supplied_request_id = request.headers.get('X-Request-ID', '').strip()
            request_id = supplied_request_id[:100] or str(uuid.uuid4())
            g.request_id = request_id
        started_at = getattr(g, 'request_started_at', time.perf_counter())
        duration_ms = round((time.perf_counter() - started_at) * 1000, 2)
        response.headers['X-Request-ID'] = request_id
        app.logger.info(
            'request_completed',
            extra={
                'method': request.method,
                'path': loggable_path(request.path, request.view_args),
                'status': response.status_code,
                'duration_ms': duration_ms,
            },
        )
        return response
