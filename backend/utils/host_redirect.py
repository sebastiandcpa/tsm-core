"""Redirección del dominio anterior del MES al actual.

El espacio de trabajo del MES vivía en ``app.tsmcore.com`` y ahora vive en
``mes.tsmcore.com`` (``erp.tsmcore.com`` queda para TSM Core ERP). Los
marcadores y enlaces viejos siguen funcionando unos meses: una navegación
(``GET``/``HEAD``) al dominio anterior se manda al nuevo con la misma ruta.

Las mutaciones no se redirigen: un ``POST`` redirigido pierde el cuerpo o lo
repite según el navegador, y la cookie de sesión del dominio viejo no viaja al
nuevo. Se atienden donde llegan hasta que la pestaña vieja se recargue.
"""

import os

DEFAULT_APP_HOST = 'mes.tsmcore.com'
DEFAULT_LEGACY_APP_HOSTS = 'app.tsmcore.com'
REDIRECT_METHODS = frozenset({'GET', 'HEAD'})


def _hosts(raw):
    return frozenset(
        item.strip().lower() for item in (raw or '').split(',') if item.strip()
    )


def app_host():
    return (os.environ.get('APP_HOST', DEFAULT_APP_HOST) or '').strip().lower()


def legacy_app_hosts():
    return _hosts(os.environ.get('LEGACY_APP_HOSTS', DEFAULT_LEGACY_APP_HOSTS))


def legacy_redirect_url(host, method, full_path, legacy=None, target=None):
    """URL del dominio nuevo para esta petición, o ``None`` si no se redirige."""
    legacy = legacy_app_hosts() if legacy is None else legacy
    target = app_host() if target is None else target
    name = str(host or '').strip().lower().split(':', 1)[0]
    if not target or name not in legacy or method not in REDIRECT_METHODS:
        return None
    path = full_path or '/'
    if path.endswith('?'):
        path = path[:-1]
    if not path.startswith('/'):
        path = '/' + path
    return 'https://{}{}'.format(target, path)
