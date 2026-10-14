"""Quién puede pedir una mutación con la sesión de una persona.

Las rutas ``/api/v1`` están exentas de Flask-WTF: su defensa era la cookie de
sesión ``SameSite=Lax`` más cuerpos JSON, que un formulario de otro sitio no
puede enviar sin una verificación previa del navegador. Pero ``/api/v1`` ya
acepta ``multipart/form-data`` (fotos de planta, análisis de documentos), y un
formulario sí puede enviar eso; y ``SameSite`` considera «mismo sitio» a
cualquier subdominio de ``tsmcore.com``.

La política adoptada es la verificación de origen que recomienda OWASP para
APIs con cookie: en ``POST``/``PUT``/``PATCH``/``DELETE``, si el navegador dice
de dónde viene la petición (``Origin`` o, en su defecto, ``Referer``), tiene que
ser este mismo host o uno declarado de confianza. Sin ninguna de las dos
cabeceras la petición no viene de un navegador —el agente de asistencia, el
terminal, un script—, no lleva la cookie de nadie y se deja pasar: ésas se
autentican con su token, no con la sesión.

``Origin: null`` (iframe aislado, ``file://``, redirecciones opacas) se
rechaza: no prueba nada y es justamente lo que usaría un ataque.
"""

from urllib.parse import urlsplit

UNSAFE_METHODS = frozenset({'POST', 'PUT', 'PATCH', 'DELETE'})
LOOPBACK_HOSTNAMES = frozenset({'localhost', '127.0.0.1', '::1'})


def parse_trusted_origins(raw):
    """``CSRF_TRUSTED_ORIGINS``: lista separada por comas de hosts u orígenes."""
    hosts = set()
    for item in (raw or '').split(','):
        item = item.strip().lower()
        if not item:
            continue
        hosts.add(urlsplit(item).netloc if '://' in item else item)
    return frozenset(hosts)


def _netloc(source):
    try:
        parts = urlsplit(source.strip())
    except ValueError:
        return None
    if parts.scheme not in ('http', 'https') or not parts.netloc:
        return None
    return parts.netloc.lower()


def is_trusted_source(source, *, host, trusted=frozenset(), allow_loopback=False):
    """``True`` si la cabecera ``Origin``/``Referer`` es de este sitio.

    Se compara el host con su puerto, no el esquema: detrás del proxy de Azure
    el esquema llega reescrito y compararlo rechazaría peticiones legítimas, y
    nadie puede servir una página en este mismo host sin controlarlo.
    """
    netloc = _netloc(source)
    if netloc is None:
        return False
    if netloc == (host or '').lower() or netloc in trusted:
        return True
    if allow_loopback:
        hostname = urlsplit(f'//{netloc}').hostname or ''
        return hostname in LOOPBACK_HOSTNAMES
    return False


def cross_site_source(request, *, trusted=frozenset(), allow_loopback=False):
    """La cabecera rechazada, o ``None`` si la petición puede seguir."""
    if request.method not in UNSAFE_METHODS:
        return None
    source = request.headers.get('Origin') or request.headers.get('Referer')
    if not source:
        # Referrer policies can suppress both headers. Browser fetch metadata
        # must not turn a cross-site request into an unauthenticated script.
        fetch_site = request.headers.get('Sec-Fetch-Site', '').strip().lower()
        if fetch_site in {'cross-site', 'same-site'}:
            return fetch_site
        return None
    if is_trusted_source(source, host=request.host, trusted=trusted, allow_loopback=allow_loopback):
        return None
    return source
