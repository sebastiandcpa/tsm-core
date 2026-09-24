"""Compresión gzip de las respuestas de texto.

El ingress de Azure Container Apps no comprime: entrega lo que la aplicación
le da. Sin esto, la primera carga de la SPA baja el bundle, la hoja de estilos
y las fuentes en claro —alrededor de 1,1 MB— y en la planta, donde la conexión
se comparte con el terminal de la puerta y la red del taller, eso se siente.

Se comprime lo que se beneficia: JavaScript, CSS, HTML, JSON y SVG. Las
fuentes (`woff2`), las imágenes y los `.xlsx` ya vienen comprimidos; volver a
pasarlos por gzip gasta CPU y los deja igual o más grandes.

Los archivos con huella de contenido se comprimen **una vez por proceso**. Son
inmutables por definición —un cambio de contenido cambia el nombre— así que el
resultado se guarda en memoria con el propio contenido como llave: dos
respuestas idénticas no pueden producir dos comprimidos distintos. Las
respuestas de la API no se guardan: cambian con cada consulta y llenarían la
caché sin acertar nunca.
"""

import gzip
import zlib

#: Debajo de este tamaño gzip no compensa: la cabecera y el diccionario suelen
#: dejar la respuesta igual o más grande, y aun así cuesta CPU.
MIN_COMPRESSIBLE_BYTES = 1024

#: Nivel 6 es el punto donde la curva se aplana: nivel 9 gana ~1 % de tamaño y
#: cuesta cerca del doble de CPU.
COMPRESSION_LEVEL = 6

#: Tipos que sí encogen. Todo lo demás —woff2, png, jpeg, xlsx, pdf— ya llega
#: comprimido desde su propio formato.
COMPRESSIBLE_TYPES = frozenset({
    'text/html',
    'text/css',
    'text/plain',
    'text/csv',
    'text/javascript',
    'application/javascript',
    'application/json',
    'application/manifest+json',
    'image/svg+xml',
    'application/xml',
    'text/xml',
})

#: Sufijo que distingue el ETag del cuerpo comprimido del ETag del original.
#: Es la misma convención de nginx y de mod_deflate, por la misma razón: dos
#: cuerpos distintos no pueden compartir validador.
GZIP_ETAG_SUFFIX = '-gzip'


#: Tope de la caché de activos. El build entero comprimido no llega a 1 MB;
#: el límite existe para que un despliegue raro no haga crecer el proceso.
_CACHE_MAX_ENTRIES = 64
_CACHE_MAX_BYTES = 8 * 1024 * 1024

_cache = {}
_cache_bytes = 0


def _cache_get(key):
    return _cache.get(key)


def _cache_put(key, payload):
    global _cache_bytes
    if len(_cache) >= _CACHE_MAX_ENTRIES or _cache_bytes + len(payload) > _CACHE_MAX_BYTES:
        _cache.clear()
        _cache_bytes = 0
    _cache[key] = payload
    _cache_bytes += len(payload)


def _is_immutable(response):
    """¿Es un activo con huella de contenido, que nunca va a cambiar?"""
    return 'immutable' in (response.headers.get('Cache-Control') or '')


def compress_response(response):
    """Devuelve la respuesta comprimida cuando vale la pena, o tal cual."""
    from flask import request

    # `Vary` viaja siempre que la respuesta PODRÍA comprimirse, se comprima o
    # no: sin él una caché intermedia serviría el comprimido a un cliente que
    # no lo pidió.
    mimetype = (response.mimetype or '').lower()
    if mimetype not in COMPRESSIBLE_TYPES:
        return response
    # `vary.add` y no `headers.add`: el segundo escribe una SEGUNDA línea
    # `Vary`, y quien la lea después —la sesión de Flask, que añade `Cookie`
    # cuando ya terminaron los `after_request`— sólo ve la primera y reescribe
    # la cabecera entera, borrando esta. `vary` mantiene una sola línea con
    # todos los nombres, así que el orden en que se añaden deja de importar.
    response.vary.add('Accept-Encoding')

    if response.status_code != 200:
        return response
    if response.headers.get('Content-Encoding'):
        return response
    # Una respuesta parcial comprimida ya no corresponde al rango pedido.
    if response.headers.get('Content-Range'):
        return response
    if 'gzip' not in request.accept_encodings:
        return response

    # `send_from_directory` entrega el archivo en modo passthrough; leerlo aquí
    # es lo que permite comprimirlo sin montar un servidor de estáticos aparte.
    was_passthrough = response.direct_passthrough
    if was_passthrough:
        response.direct_passthrough = False
    data = response.get_data()
    if len(data) < MIN_COMPRESSIBLE_BYTES:
        if was_passthrough:
            response.direct_passthrough = True
        return response

    cacheable = _is_immutable(response)
    key = (zlib.crc32(data), len(data)) if cacheable else None
    payload = _cache_get(key) if cacheable else None
    if payload is None:
        payload = gzip.compress(data, COMPRESSION_LEVEL)
        # Un comprimido más grande que el original no se sirve.
        if len(payload) >= len(data):
            if was_passthrough:
                response.direct_passthrough = True
            return response
        if cacheable:
            _cache_put(key, payload)

    response.set_data(payload)
    response.headers['Content-Encoding'] = 'gzip'
    response.headers['Content-Length'] = str(len(payload))
    # El ETag de `send_file` describe el archivo en claro; mantenerlo haría que
    # una revalidación devolviera 304 para un cuerpo que ya no es ese.
    if response.headers.get('ETag'):
        etag = response.headers['ETag']
        response.headers['ETag'] = (
            f'{etag[:-1]}{GZIP_ETAG_SUFFIX}"' if etag.endswith('"')
            else f'{etag}{GZIP_ETAG_SUFFIX}'
        )
    return response


def restore_conditional_etag():
    """Devuelve `If-None-Match` a su forma original antes de comparar.

    El navegador guarda el ETag que recibió, que lleva el sufijo del
    comprimido. Flask compara contra el del archivo en claro, así que sin esto
    ninguna revalidación acertaría y `index.html` —que por diseño se revalida
    en cada carga— volvería entero en vez de responder 304.
    """
    from flask import request

    header = request.headers.get('If-None-Match')
    if not header or GZIP_ETAG_SUFFIX not in header:
        return
    restored = header.replace(f'{GZIP_ETAG_SUFFIX}"', '"')
    request.environ['HTTP_IF_NONE_MATCH'] = restored


def install_compression(app):
    """Registra la compresión como el último paso antes de enviar."""
    app.before_request(restore_conditional_etag)
    app.after_request(compress_response)
    return app
