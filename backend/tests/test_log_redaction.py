"""El token del terminal de asistencia no debe quedar escrito en el registro.

`POST /api/v1/attendance/events/hook/<token>` lleva la credencial en la URL
porque la pantalla «HTTP Listening» del DS-K1T342 no permite escribir cabeceras;
el controlador lo documenta como «esta URL es el secreto». El registro
estructurado escribía `request.path` tal cual, así que cada entrega del
terminal —que son continuas— dejaba el token en claro en la salida estándar y
en cualquier agregador detrás de ella.
"""

from utils.logging_config import REDACTED, loggable_path


def test_a_token_path_parameter_is_redacted():
    path = '/api/v1/attendance/events/hook/SUPER-SECRETO-123'
    redacted = loggable_path(path, {'token': 'SUPER-SECRETO-123'})

    assert 'SUPER-SECRETO-123' not in redacted
    assert REDACTED in redacted
    # La ruta sigue siendo legible: se ve qué se pidió, sin la credencial.
    assert redacted.startswith('/api/v1/attendance/events/hook/')


def test_an_ordinary_path_parameter_is_left_alone():
    """Un identificador de OT no es un secreto y hace falta para diagnosticar."""
    path = '/api/v1/orders/2026-0010'
    assert loggable_path(path, {'order_id': '2026-0010'}) == path


def test_a_path_without_parameters_is_unchanged():
    assert loggable_path('/api/v1/auth/me', None) == '/api/v1/auth/me'
    assert loggable_path('/api/v1/auth/me', {}) == '/api/v1/auth/me'


def test_the_delivered_request_log_no_longer_carries_the_token(app, client):
    """De punta a punta: se pide la ruta y se revisa lo que se escribió.

    Se engancha un manejador propio en lugar de usar `caplog`:
    `configure_structured_logging` pone `app.logger.propagate = False`, así que
    el registro nunca llega al capturador de pytest. Comprobar lo que de verdad
    sale por el manejador es además lo que importa aquí.
    """
    import logging

    written = []

    class Collect(logging.Handler):
        def emit(self, record):
            written.append((record, self.format(record)))

    handler = Collect()
    # El mismo formateador JSON que usa el proceso real: el token podría
    # escaparse por un campo del formato y no por el mensaje.
    handler.setFormatter(app.logger.handlers[0].formatter)
    app.logger.addHandler(handler)
    try:
        token = 'TOKEN-QUE-NO-DEBE-APARECER'
        client.post(f'/api/v1/attendance/events/hook/{token}', json={})
    finally:
        app.logger.removeHandler(handler)

    requests_logged = [
        (record, text) for record, text in written
        if record.getMessage() == 'request_completed'
    ]
    assert requests_logged, 'no se registró la petición'
    for record, text in requests_logged:
        assert token not in text
        assert REDACTED in getattr(record, 'path', '')
