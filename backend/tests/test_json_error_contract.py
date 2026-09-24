"""Un cliente JSON recibe JSON también cuando el fallo lo produce `abort()`.

Los controladores de `/api/v1` ya construyen su propio error. Los que preceden
a `/api/v1` —`/api/produccion`, `/api/seguimiento`, `/reporte/api`— se protegen
con `permission_required`, que llama a `abort(403)`, y eso salía como la página
HTML por omisión de Werkzeug: el SPA recibía un cuerpo que no podía leer y sólo
podía enseñar un error genérico.

Lo que estas pruebas fijan es el reparto: JSON para quien pide JSON, y la
página de siempre para una navegación normal del navegador.
"""


def test_a_legacy_api_route_denies_permission_in_json(client, login, ids):
    """`/reporte/api/fotos/<id>` exige `reports.view` y aborta con 403."""
    login('viewer')
    response = client.get(f'/reporte/api/fotos/{ids["ot"]}')

    assert response.status_code == 403
    assert response.is_json, response.get_data(as_text=True)
    body = response.get_json()
    assert body['success'] is False
    assert body['error']['code'] == 'FORBIDDEN'
    assert body['error']['message']


def test_an_unknown_api_path_is_a_json_404(client):
    response = client.get('/api/v1/no-existe')

    assert response.status_code == 404
    assert response.is_json, response.get_data(as_text=True)
    assert response.get_json()['error']['code'] == 'NOT_FOUND'


def test_a_wrong_method_on_an_api_route_is_a_json_405(client):
    """Se usa DELETE a propósito, no GET.

    El comodín `/<path:path>` de `app.py` sólo acepta GET, así que un GET a una
    ruta que sólo admite POST cae en ese comodín y sale como 404 en vez de 405
    —comportamiento anterior a este cambio, y que no revela qué métodos
    existen—. El 405 real sólo aparece con un método que el comodín no cubre.
    """
    response = client.delete('/api/v1/auth/login')

    assert response.status_code == 405
    assert response.is_json, response.get_data(as_text=True)
    assert response.get_json()['error']['code'] == 'METHOD_NOT_ALLOWED'


def test_an_xhr_outside_api_also_gets_json(client):
    """El reparto no es por prefijo de ruta, es por lo que el cliente pide."""
    response = client.get(
        '/una-ruta-que-no-existe',
        headers={'X-Requested-With': 'XMLHttpRequest'},
    )

    assert response.status_code == 404
    assert response.is_json, response.get_data(as_text=True)


def test_a_browser_navigation_keeps_the_html_page(client):
    """Una navegación normal no debe empezar a recibir JSON.

    Es la mitad del contrato que se rompería sin darse cuenta: el SPA sirve su
    404 desde el navegador, no desde un cuerpo JSON.
    """
    response = client.get(
        '/una-ruta-que-no-existe',
        headers={'Accept': 'text/html,application/xhtml+xml'},
    )

    assert response.status_code == 404
    assert not response.is_json
    assert response.mimetype == 'text/html'


def test_the_json_404_does_not_describe_the_server(client):
    """El cuerpo dice que no existe, no qué hay detrás."""
    body = client.get('/api/v1/no-existe').get_data(as_text=True).lower()
    for leak in ('traceback', 'werkzeug', 'sqlalchemy', 'postgresql://', 'file "'):
        assert leak not in body
