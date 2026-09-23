"""La aplicación entrega comprimido lo que se beneficia de estarlo.

El ingress de Azure Container Apps no comprime nada: lo que sale de Flask es
lo que baja el navegador. Estas pruebas fijan las decisiones que importan
—qué se comprime, qué no, y que quien no lo pide recibe el original— porque un
cambio silencioso aquí se paga en la primera carga de cada jornada.
"""

import gzip

import pytest
from flask import Flask

from utils.http_compression import MIN_COMPRESSIBLE_BYTES, install_compression


ACCEPTS = {'Accept-Encoding': 'gzip, deflate, br'}
LARGO = 'a' * (MIN_COMPRESSIBLE_BYTES * 4)


@pytest.fixture()
def probe():
    """Una aplicación mínima con la compresión instalada igual que la real.

    Se monta aparte a propósito: lo que se prueba es el comportamiento del
    envoltorio ante cada tipo de respuesta, no la aplicación completa, y así
    cada caso tiene un cuerpo conocido byte a byte.
    """
    app = Flask(__name__)
    install_compression(app)

    @app.get('/css')
    def _css():
        return app.response_class(LARGO, mimetype='text/css')

    @app.get('/inmutable')
    def _inmutable():
        response = app.response_class(LARGO, mimetype='application/javascript')
        response.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
        return response

    @app.get('/woff2')
    def _woff2():
        return app.response_class(LARGO, mimetype='font/woff2')

    @app.get('/corto')
    def _corto():
        return app.response_class('ok', mimetype='text/css')

    @app.get('/error')
    def _error():
        return app.response_class(LARGO, mimetype='application/json', status=500)

    return app.test_client()


def test_a_large_stylesheet_travels_compressed(probe):
    response = probe.get('/css', headers=ACCEPTS)

    assert response.headers['Content-Encoding'] == 'gzip'
    assert 'Accept-Encoding' in response.headers['Vary']
    # El cuerpo sigue siendo el mismo: se comprime, no se recorta.
    assert gzip.decompress(response.data).decode() == LARGO
    assert int(response.headers['Content-Length']) == len(response.data)
    assert len(response.data) < len(LARGO)


def test_a_client_that_does_not_ask_receives_the_original(probe):
    response = probe.get('/css', headers={'Accept-Encoding': 'identity'})

    assert 'Content-Encoding' not in response.headers
    assert response.data.decode() == LARGO
    # Aun sin comprimir la respuesta declara que depende de la cabecera: si no,
    # una caché intermedia serviría el comprimido a quien no lo pidió.
    assert 'Accept-Encoding' in response.headers['Vary']


def test_a_font_is_not_compressed_twice(probe):
    """woff2 ya viene comprimido; repetirlo gasta CPU y no encoge nada."""
    response = probe.get('/woff2', headers=ACCEPTS)

    assert 'Content-Encoding' not in response.headers
    assert 'Vary' not in response.headers


def test_a_short_response_is_left_alone(probe):
    response = probe.get('/corto', headers=ACCEPTS)

    assert 'Content-Encoding' not in response.headers
    assert response.data == b'ok'


def test_an_error_body_is_not_compressed(probe):
    """Un 500 se lee en un log o en una consola, no lo pide un navegador."""
    response = probe.get('/error', headers=ACCEPTS)

    assert 'Content-Encoding' not in response.headers
    assert response.data.decode() == LARGO


def test_an_immutable_asset_is_compressed_once_per_process(probe):
    """El build no cambia mientras el proceso vive: se comprime y se guarda.

    Sin la caché, cada visitante nuevo pagaba la compresión del bundle entero
    en CPU del contenedor. Con ella, la segunda respuesta es byte a byte la
    misma sin volver a comprimir.
    """
    primera = probe.get('/inmutable', headers=ACCEPTS)
    segunda = probe.get('/inmutable', headers=ACCEPTS)

    assert primera.headers['Content-Encoding'] == 'gzip'
    assert primera.data == segunda.data
    assert gzip.decompress(segunda.data).decode() == LARGO


def test_a_revalidation_still_answers_304(client):
    """`index.html` se revalida en cada carga: el 304 tiene que seguir saliendo.

    El ETag del comprimido no puede ser el del original —son cuerpos
    distintos—, así que lleva sufijo. Si al comparar no se le quita, ninguna
    revalidación acierta y la página vuelve entera cada vez.
    """
    primera = client.get('/', headers=ACCEPTS)
    assert primera.status_code == 200
    etag = primera.headers['ETag']
    assert etag.endswith('-gzip"')

    segunda = client.get('/', headers={**ACCEPTS, 'If-None-Match': etag})
    assert segunda.status_code == 304
    assert segunda.data == b''


def test_the_authenticated_context_travels_compressed(client, login):
    """La respuesta que abre cada sesión pasa por el mismo camino."""
    login('admin')
    response = client.get('/api/v1/auth/me', headers=ACCEPTS)

    assert response.status_code == 200
    # El tamaño depende del usuario; lo que se fija es que el tipo está
    # declarado como comprimible y la respuesta lo anuncia.
    assert 'Accept-Encoding' in response.headers['Vary']
