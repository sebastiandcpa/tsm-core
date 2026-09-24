"""Content-Security-Policy y reparto de indexación por dominio.

Dos contratos distintos que viven en la misma cabecera de respuesta:

- la política de contenido tiene que autorizar lo que la SPA usa de verdad
  —el script del tema, el reporte que se abre como `blob:`— y nada más;
- la indexación tiene que seguir cerrada por omisión, y abrirse sólo en la raíz
  del host que `PUBLIC_LANDING_HOST` declare.
"""

import hashlib
import base64

import pytest

from utils.security_headers import (
    PRIVATE_ROBOTS_TAG,
    PRIVATE_ROBOTS_TXT,
    content_security_policy,
    inline_script_hashes,
    is_public_host,
    public_hosts,
    robots_tag,
    robots_txt,
)


def _directive(policy, name):
    for chunk in policy.split(';'):
        parts = chunk.strip().split()
        if parts and parts[0] == name:
            return parts[1:]
    return None


# ---------------------------------------------------------------------------
# Content-Security-Policy
# ---------------------------------------------------------------------------

def test_policy_closes_the_directives_that_have_no_legitimate_source():
    policy = content_security_policy()
    assert _directive(policy, 'object-src') == ["'none'"]
    assert _directive(policy, 'base-uri') == ["'self'"]
    assert _directive(policy, 'form-action') == ["'self'"]
    assert _directive(policy, 'frame-ancestors') == ["'self'"]
    assert _directive(policy, 'connect-src') == ["'self'"]


def test_script_src_never_allows_inline_script_wholesale():
    """El valor de la política está aquí: un `<script>` nuevo no se ejecuta.

    Si alguien añadiera `'unsafe-inline'` para desbloquear algo, la política
    dejaría de defender de la inyección de script, que es lo único que un CSP
    aporta sobre las demás cabeceras.
    """
    policy = content_security_policy(["'sha256-abc'"])
    assert "'unsafe-inline'" not in _directive(policy, 'script-src')


def test_the_theme_script_of_the_built_page_is_authorized_by_hash():
    """El script en línea del `index.html` entra por hash, no por excepción."""
    page = (
        '<html><head>'
        '<script>document.documentElement.dataset.theme = "dark";</script>'
        '<script type="module" src="/assets/index-abcdefgh.js"></script>'
        '</head></html>'
    )
    import tempfile
    import pathlib

    path = pathlib.Path(tempfile.mkdtemp()) / 'index.html'
    path.write_text(page, encoding='utf-8')

    hashes = inline_script_hashes(path)
    body = 'document.documentElement.dataset.theme = "dark";'
    expected = "'sha256-{}'".format(
        base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode('ascii')
    )
    # El script con `src` no produce hash: lo cubre `'self'`.
    assert hashes == [expected]
    assert expected in _directive(content_security_policy(hashes), 'script-src')


def test_a_crlf_build_authorizes_the_script_under_both_readings():
    """El build en Windows escribe CRLF y el analizador de HTML lo normaliza.

    El hash se calcula sobre el texto que llega al DOM, no sobre los bytes del
    archivo, así que un CRLF en el archivo produce dos candidatos distintos.
    Se publican los dos: equivocarse aquí no rompe nada visible en el backend,
    sólo deja de aplicarse el tema en el navegador.
    """
    import pathlib
    import tempfile

    body = b'\r\n      var a = 1;\r\n    '
    path = pathlib.Path(tempfile.mkdtemp()) / 'index.html'
    path.write_bytes(b'<html><head><script>' + body + b'</script></head></html>')

    hashes = inline_script_hashes(path)
    for variant in (body, body.replace(b'\r\n', b'\n')):
        expected = "'sha256-{}'".format(
            base64.b64encode(hashlib.sha256(variant).digest()).decode('ascii')
        )
        assert expected in hashes
    assert len(hashes) == 2


def test_an_lf_build_publishes_a_single_hash():
    """Sin CRLF no hay ambigüedad, y no se publica una fuente de más."""
    import pathlib
    import tempfile

    path = pathlib.Path(tempfile.mkdtemp()) / 'index.html'
    path.write_bytes(b'<html><head><script>\n  var a = 1;\n</script></head></html>')
    assert len(inline_script_hashes(path)) == 1


def test_a_missing_build_does_not_break_the_policy():
    """Sin `frontend/dist` no hay página que romper, y no debe haber excepción."""
    assert inline_script_hashes('no/such/index.html') == []


def test_the_generated_report_can_still_style_and_draw_itself():
    """El reporte se abre como documento `blob:`, que hereda esta política.

    Lleva su hoja de estilo en un `<style>` en línea y sus fotografías como
    `data:`. Sin estas fuentes el reporte se abre sin formato y sin imágenes, y
    el fallo sólo aparece en el navegador, nunca en una prueba de backend.
    """
    policy = content_security_policy()
    assert "'unsafe-inline'" in _directive(policy, 'style-src')
    assert 'data:' in _directive(policy, 'img-src')
    assert 'blob:' in _directive(policy, 'img-src')


def test_document_previews_may_frame_a_local_blob():
    policy = content_security_policy()
    assert 'blob:' in _directive(policy, 'frame-src')


def test_upgrade_insecure_requests_is_production_only():
    assert 'upgrade-insecure-requests' not in content_security_policy()
    assert 'upgrade-insecure-requests' in content_security_policy(upgrade_insecure=True)


def test_every_response_carries_the_policy(client):
    for path in ('/login', '/api/v1/auth/me', '/robots.txt'):
        response = client.get(path)
        policy = response.headers.get('Content-Security-Policy')
        assert policy, path
        assert "object-src 'none'" in policy


# ---------------------------------------------------------------------------
# Reparto de indexación
# ---------------------------------------------------------------------------

def test_the_default_public_host_is_the_one_the_build_already_declares():
    """El `index.html` construido declara `canonical` y `og:url` de tsmcore.com.

    Si el backend no reconociera ese host por omisión, todo ese trabajo del
    frontend quedaría inerte hasta que alguien recordara declarar una variable.
    """
    from utils.security_headers import DEFAULT_PUBLIC_LANDING_HOST

    assert DEFAULT_PUBLIC_LANDING_HOST == 'tsmcore.com'
    assert public_hosts() == {'tsmcore.com', 'www.tsmcore.com'}


def test_an_empty_value_closes_indexing_again():
    """`PUBLIC_LANDING_HOST=` es la forma explícita de volver al estado previo."""
    assert public_hosts('') == set()
    assert is_public_host('tsmcore.com', public_hosts('')) is False
    assert robots_tag(public=False, path='/') == PRIVATE_ROBOTS_TAG
    assert robots_txt(public=False) == PRIVATE_ROBOTS_TXT


def test_declaring_the_public_host_also_covers_its_www_variant():
    hosts = public_hosts('tsmcore.com')
    assert hosts == {'tsmcore.com', 'www.tsmcore.com'}
    assert is_public_host('WWW.TSMCore.com', hosts) is True
    assert is_public_host('app.tsmcore.com', hosts) is False


def test_a_host_header_with_a_port_still_matches():
    hosts = public_hosts('tsmcore.com')
    assert is_public_host('tsmcore.com:443', hosts) is True


def test_only_the_root_of_the_public_host_becomes_indexable():
    assert robots_tag(public=True, path='/') is None
    # El resto del host público sigue privado: la landing es una página.
    assert robots_tag(public=True, path='/settings') == PRIVATE_ROBOTS_TAG
    assert robots_tag(public=True, path='/api/v1/auth/me') == PRIVATE_ROBOTS_TAG


def test_the_public_page_can_have_its_social_image_indexed():
    """`og:image` vive en `/assets/`; con `noindex` no llega a la ficha.

    El `index.html` construido declara
    `og:image = https://tsmcore.com/assets/og-tsm-core.jpg`. Si la respuesta de
    esa imagen viaja con `noindex`, el trabajo de la etiqueta se pierde sin que
    nada falle de forma visible.
    """
    assert robots_tag(public=True, path='/assets/og-tsm-core.jpg') is None
    # En el dominio privado los mismos recursos siguen cerrados.
    assert robots_tag(public=False, path='/assets/og-tsm-core.jpg') == PRIVATE_ROBOTS_TAG


def test_the_public_robots_txt_allows_the_root_and_closes_the_application():
    body = robots_txt(public=True)
    assert 'Allow: /' in body
    assert 'Disallow: /api/' in body
    assert 'Disallow: /settings' in body
    # Un `Disallow: /` a secas cerraría el host entero y haría inútil el resto.
    assert 'Disallow: /' not in body.splitlines()


@pytest.mark.parametrize('path', ['/login', '/api/v1/auth/me', '/health/live'])
def test_the_workspace_host_is_never_indexable(client, path):
    """La prueba que ya existía, reafirmada frente al reparto por `Host`."""
    response = client.get(path)
    assert response.headers['X-Robots-Tag'] == PRIVATE_ROBOTS_TAG


def test_the_declared_public_host_opens_only_its_root(client, monkeypatch):
    """El reparto por `Host` funciona de punta a punta, no sólo en la función.

    Los dos dominios son el mismo contenedor, así que la única prueba honesta
    es pedir la misma ruta con dos `Host` distintos.
    """
    import app as app_module

    monkeypatch.setattr(
        app_module, 'PUBLIC_LANDING_HOSTS', {'tsmcore.com', 'www.tsmcore.com'}
    )

    public_root = client.get('/', headers={'Host': 'tsmcore.com'})
    assert 'X-Robots-Tag' not in public_root.headers

    public_settings = client.get('/settings', headers={'Host': 'tsmcore.com'})
    assert public_settings.headers['X-Robots-Tag'] == PRIVATE_ROBOTS_TAG

    workspace_root = client.get('/', headers={'Host': 'app.tsmcore.com'})
    assert workspace_root.headers['X-Robots-Tag'] == PRIVATE_ROBOTS_TAG

    public_robots = client.get('/robots.txt', headers={'Host': 'tsmcore.com'})
    assert 'Allow: /' in public_robots.get_data(as_text=True)

    workspace_robots = client.get('/robots.txt', headers={'Host': 'app.tsmcore.com'})
    assert workspace_robots.get_data(as_text=True) == PRIVATE_ROBOTS_TXT


def test_the_public_robots_txt_announces_the_sitemap(client):
    import app as app_module

    response = client.get('/robots.txt', headers={'Host': 'tsmcore.com'})
    body = response.get_data(as_text=True)
    assert 'Sitemap: http' in body
    assert '/sitemap.xml' in body
    assert app_module.PUBLIC_LANDING_HOSTS  # el reparto está activo por omisión


def test_the_sitemap_lists_the_landing_and_only_on_the_public_host(client):
    public = client.get('/sitemap.xml', headers={'Host': 'tsmcore.com'})
    assert public.status_code == 200
    assert public.mimetype == 'application/xml'
    body = public.get_data(as_text=True)
    assert '<loc>http://tsmcore.com/</loc>' in body
    # Una sola URL: no hay otra página pública, y declarar más sería inventarla.
    assert body.count('<url>') == 1
    # Sin `lastmod`: la fecha real no se puede conocer aquí, y una inventada el
    # buscador se la cree.
    assert 'lastmod' not in body

    # El dominio del espacio de trabajo no tiene sitemap que ofrecer.
    assert client.get('/sitemap.xml', headers={'Host': 'app.tsmcore.com'}).status_code == 404


def test_crawler_control_files_are_not_marked_noindex_on_the_public_host():
    """La cabecera no aporta nada sobre ellos y puede desanimar su descarga."""
    assert robots_tag(public=True, path='/robots.txt') is None
    assert robots_tag(public=True, path='/sitemap.xml') is None
    assert robots_tag(public=False, path='/robots.txt') == PRIVATE_ROBOTS_TAG


def test_every_vary_condition_survives_on_one_header(client, login):
    """Las tres condiciones de `Vary` tienen que convivir, y en una sola línea.

    Cada una la añade una capa distinta y en un momento distinto: `Host` en
    `set_security_headers`, `Accept-Encoding` en la compresión (el último
    `after_request`) y `Cookie` en la sesión de Flask, ya después de todos
    ellos. Una capa que use `headers.add('Vary', ...)` escribe una SEGUNDA
    línea; la siguiente en leerla sólo ve la primera y reescribe la cabecera
    entera, borrando la otra en silencio.

    Ese fue un fallo real: al añadir `Host` desapareció `Accept-Encoding`, y una
    caché compartida habría podido servir un cuerpo comprimido a un cliente que
    no lo pidió. Nada más lo habría señalado.
    """
    login('admin')
    response = client.get(
        '/api/v1/auth/me',
        headers={'Accept-Encoding': 'gzip, br'},
    )

    assert response.status_code == 200
    vary = response.headers.get_all('Vary')
    assert len(vary) == 1, vary
    names = {name.strip().lower() for name in vary[0].split(',')}
    assert {'host', 'accept-encoding', 'cookie'} <= names, vary[0]


def test_robots_txt_varies_by_host(client):
    response = client.get('/robots.txt')
    assert response.status_code == 200
    # `Host` se añade al `Vary` existente (la sesión pone `Cookie`), no lo
    # reemplaza: una caché compartida tiene que respetar las dos condiciones.
    assert 'Host' in response.vary
    assert response.get_data(as_text=True) == PRIVATE_ROBOTS_TXT
