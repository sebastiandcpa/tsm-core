"""Cabeceras de seguridad de respuesta: CSP y reparto de indexación.

Dos cosas que `app.py` no podía resolver con `setdefault` sobre una constante:

1. La **Content-Security-Policy**. La política no es una cadena fija porque
   `index.html` del build lleva un `<script>` en línea —el que aplica el tema
   antes del primer pintado— y un `script-src` que no lo contemple deja la
   aplicación pintando en claro para quien eligió oscuro. Se calcula su hash
   SHA-256 leyendo el propio archivo construido, así que un `npm run build`
   nuevo no invalida la política y no hace falta tocar nada del frontend.

2. El **reparto de indexación**. `tsmcore.com` sirve una landing pública y
   `mes.tsmcore.com` el espacio de trabajo del MES; los dos son el mismo contenedor y
   lo único que los distingue es el `Host`. Con una sola `X-Robots-Tag` de
   `noindex` y un `robots.txt` con `Disallow: /` para todos los hosts, la
   landing pública queda igual de invisible que la aplicación privada.

   El host público por omisión es `tsmcore.com`, el mismo que el `index.html`
   construido ya declara en su `canonical` y sus `og:*`. `PUBLIC_LANDING_HOST`
   permite cambiarlo —o vaciarlo, y entonces nada se indexa, que era el
   comportamiento anterior—. Sólo la raíz de ese host y los recursos que esa
   página referencia dejan de estar marcados como privados: el espacio de
   trabajo sigue cerrado, venga por el dominio que venga.
"""

import base64
import hashlib
import os
import re
from pathlib import Path
from xml.sax.saxutils import escape


#: `X-Robots-Tag` de la aplicación privada. La misma cadena que se publicaba
#: antes para todas las respuestas.
PRIVATE_ROBOTS_TAG = 'noindex, nofollow, noarchive, nosnippet'

#: `robots.txt` de un host privado: ni rastreo ni indexación.
PRIVATE_ROBOTS_TXT = 'User-agent: *\nDisallow: /\n'

#: Bloques `<script>` sin `src` de un documento HTML. Se trabaja en bytes: el
#: archivo se lee en binario para no dejar que Python traduzca los saltos de
#: línea antes de calcular el hash (ver `inline_script_hashes`).
_INLINE_SCRIPT = re.compile(
    br'<script(?![^>]*\ssrc=)[^>]*>(.*?)</script>',
    re.IGNORECASE | re.DOTALL,
)


def _newline_variants(body):
    """El cuerpo tal cual, y con los saltos de línea normalizados a ``\\n``.

    Aquí está el detalle que rompe una política de hash sin avisar. El
    `index.html` que produce el build en Windows lleva CRLF, pero el analizador
    de HTML normaliza CRLF —y un CR suelto— a LF *antes* de construir el DOM,
    así que el texto sobre el que el navegador calcula el digest ya no es el
    que estaba en el archivo.

    En lugar de apostar a una lectura de la especificación cuyo fallo sería
    silencioso —el tema deja de aplicarse y sólo se ve en el navegador—, se
    publican las dos fuentes. CSP autoriza el script si **alguna** coincide, y
    una fuente de hash que no corresponde a nada no autoriza nada.
    """
    normalized = body.replace(b'\r\n', b'\n').replace(b'\r', b'\n')
    return [body] if normalized == body else [body, normalized]


def inline_script_hashes(index_html):
    """Fuentes `sha256-...` de los scripts en línea de un `index.html`.

    Devuelve una lista vacía si el archivo no existe todavía: sin build no hay
    página que romper, y la política se queda con `self` a secas.
    """
    try:
        source = Path(index_html).read_bytes()
    except OSError:
        return []

    sources = []
    for body in _INLINE_SCRIPT.findall(source):
        for variant in _newline_variants(body):
            digest = hashlib.sha256(variant).digest()
            source_expression = "'sha256-{}'".format(
                base64.b64encode(digest).decode('ascii')
            )
            if source_expression not in sources:
                sources.append(source_expression)
    return sources


def content_security_policy(script_sources=(), *, upgrade_insecure=False):
    """Política de la SPA, enumerada a partir de lo que el cliente usa de verdad.

    Las decisiones que no son obvias:

    - ``img-src``/``media-src`` incluyen ``data:`` y ``blob:`` porque el reporte
      fotográfico viaja como `data:` dentro del JSON y las vistas previas de
      documento se construyen con ``URL.createObjectURL``.
    - ``frame-src`` incluye ``blob:``: la vista previa de PDF es un `<iframe>`
      sobre un blob local.
    - ``style-src`` conserva ``'unsafe-inline'``. No es laxitud: el reporte que
      genera el backend se abre como documento `blob:`, que **hereda** la
      política de quien lo creó, y lleva su hoja de estilo en un `<style>` en
      línea. Sin esto el reporte se abre sin formato.
    - ``script-src`` **no** lleva ``'unsafe-inline'``: el único script en línea
      es el del tema, y entra por su hash. Ahí está el valor real de la
      política.
    - ``connect-src 'self'``: la API es del mismo origen. Las miniaturas de
      Drive las sirve el backend, no el navegador.
    """
    directives = [
        ('default-src', ["'self'"]),
        ('base-uri', ["'self'"]),
        ('object-src', ["'none'"]),
        ('frame-ancestors', ["'self'"]),
        ('form-action', ["'self'"]),
        ('script-src', ["'self'", *script_sources]),
        ('style-src', ["'self'", "'unsafe-inline'"]),
        ('img-src', ["'self'", 'data:', 'blob:']),
        ('media-src', ["'self'", 'blob:']),
        ('font-src', ["'self'", 'data:']),
        ('connect-src', ["'self'"]),
        ('frame-src', ["'self'", 'blob:']),
        ('worker-src', ["'self'", 'blob:']),
        ('manifest-src', ["'self'"]),
    ]
    policy = '; '.join(
        '{} {}'.format(name, ' '.join(sources)) for name, sources in directives
    )
    if upgrade_insecure:
        policy += '; upgrade-insecure-requests'
    return policy


def _normalize_host(value):
    """Host sin puerto y en minúsculas, o cadena vacía."""
    host = str(value or '').strip().lower()
    if not host:
        return ''
    # `Host` puede traer puerto (`tsmcore.com:443`) y una IPv6 va entre
    # corchetes, donde los dos puntos no son separador de puerto.
    if host.startswith('['):
        return host
    return host.split(':', 1)[0]


#: Dominio público por omisión. No es una elección nueva: es el que el
#: `index.html` construido ya declara en `canonical` y `og:url`, y el que
#: `frontend/src/shared/hosts.ts` reconoce como el de la landing. Dejarlo fuera
#: de aquí haría que todo ese trabajo del frontend no sirviera para nada hasta
#: que alguien recordara declarar una variable de entorno.
DEFAULT_PUBLIC_LANDING_HOST = 'tsmcore.com'


def public_hosts(raw_value=None):
    """Hosts que sí deben indexarse, leídos de ``PUBLIC_LANDING_HOST``.

    Acepta una lista separada por comas y añade la variante ``www.`` de cada
    nombre, porque los buscadores llegan por las dos y el reparto del frontend
    (`shared/hosts.ts`) ya trata ambas como el dominio público.

    Sin la variable se usa `DEFAULT_PUBLIC_LANDING_HOST`. Declararla vacía
    —`PUBLIC_LANDING_HOST=`— es la forma explícita de volver al comportamiento
    anterior, en el que ningún host se indexa.
    """
    if raw_value is None:
        raw_value = os.environ.get(
            'PUBLIC_LANDING_HOST', DEFAULT_PUBLIC_LANDING_HOST
        )
    hosts = set()
    for candidate in str(raw_value or '').split(','):
        host = _normalize_host(candidate)
        if not host:
            continue
        hosts.add(host)
        if not host.startswith('www.'):
            hosts.add('www.{}'.format(host))
    return hosts


def is_public_host(host, allowed=None):
    """¿La petición llegó al dominio público de la landing?"""
    if allowed is None:
        allowed = public_hosts()
    if not allowed:
        return False
    return _normalize_host(host) in allowed


#: Prefijos de aplicación que un buscador no debe recorrer ni en el host
#: público: el frontend reenvía esas rutas al dominio del espacio de trabajo,
#: así que rastrearlas sólo produce redirecciones y rastro de rutas privadas.
PRIVATE_PATH_PREFIXES = (
    '/api/',
    '/reporte/',
    '/health',
    '/login',
    '/dashboard',
    '/orders',
    '/production',
    '/production-personnel',
    '/planning',
    '/attendance',
    '/labor',
    '/hours-comparison',
    '/requirements',
    '/warehouse',
    '/reports',
    '/profile',
    '/settings',
)


def robots_txt(*, public, sitemap_url=None):
    """Cuerpo de `/robots.txt` para el host que hizo la petición."""
    if not public:
        return PRIVATE_ROBOTS_TXT

    lines = ['User-agent: *']
    lines.extend('Disallow: {}'.format(path) for path in PRIVATE_PATH_PREFIXES)
    lines.append('Allow: /')
    if sitemap_url:
        lines.append('')
        lines.append('Sitemap: {}'.format(sitemap_url))
    return '\n'.join(lines) + '\n'


def sitemap_xml(base_url, *, lastmod=None):
    """Sitemap del host público: una sola URL, la landing.

    Declarar más sería inventar: no hay otra página pública, y las rutas de la
    aplicación se reenvían al otro dominio. `lastmod` se omite si no se puede
    conocer con certeza —una fecha inventada es peor que ninguna, porque el
    buscador la cree—.
    """
    root = base_url.rstrip('/') + '/'
    entry = ['  <url>', '    <loc>{}</loc>'.format(escape(root))]
    if lastmod:
        entry.append('    <lastmod>{}</lastmod>'.format(escape(str(lastmod))))
    entry.append('  </url>')
    return '\n'.join([
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        *entry,
        '</urlset>',
        '',
    ])


#: Rutas que la landing pública necesita que un buscador pueda leer sin
#: marcarlas `noindex`. La raíz es la página; `/assets/` es donde vive su
#: `og:image`, y un `noindex` sobre esa imagen impide que aparezca en la ficha
#: del resultado o en la tarjeta de una red social.
_PUBLIC_INDEXABLE_PREFIXES = ('/assets/',)

#: Archivos de control del rastreo. Nunca se indexan como resultado, así que la
#: cabecera no aporta nada sobre ellos y sólo puede confundir a un rastreador
#: que la lea antes de decidir si vale la pena descargarlos.
_CRAWLER_CONTROL_PATHS = ('/robots.txt', '/sitemap.xml')


def robots_tag(*, public, path):
    """`X-Robots-Tag` de una respuesta concreta, o ``None`` si no lleva ninguna.

    Sólo la raíz del host público —y los recursos que esa página referencia—
    quedan indexables. Cualquier otra ruta, incluso pedida a ese host, sigue
    marcada como privada: la landing es una página, no un sitio con secciones.
    """
    if not public:
        return PRIVATE_ROBOTS_TAG
    if path in ('/', ''):
        return None
    if path in _CRAWLER_CONTROL_PATHS:
        return None
    if path.startswith(_PUBLIC_INDEXABLE_PREFIXES):
        return None
    return PRIVATE_ROBOTS_TAG
