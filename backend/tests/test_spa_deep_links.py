"""Las rutas del router React tienen que sobrevivir a un F5 o a pegar la URL.

Flask sólo devuelve el index de React para las rutas que reconoce; el resto cae
en su propio 404. Cada ruta nueva del router necesita entrar aquí, que es
exactamente lo que se olvidó con `/requirements` y con `/production-personnel`.
"""

import pytest

from app import _is_spa_route


RUTAS_DEL_ROUTER = [
    'login',
    'dashboard',
    'orders',
    'orders/new',
    # La URL canónica de una OT es su número, no la clave interna.
    'orders/2026-0010',
    'orders/2026-0010/edit',
    # Enlaces antiguos por id: siguen resolviendo y redirigen en el cliente.
    'orders/90',
    'orders/90/edit',
    'production',
    'production/orders/2026-0010',
    'production/orders/90',
    'production-personnel',
    'requirements',
    'requirements/new',
    'requirements/256523466',
    'requirements/256523466/edit',
    'warehouse',
    'warehouse/orders/2026-0010',
    'reports',
    'profile',
    'settings',
]


@pytest.mark.parametrize('ruta', RUTAS_DEL_ROUTER)
def test_una_ruta_del_router_no_cae_en_el_404_de_flask(ruta):
    assert _is_spa_route(ruta) is True, ruta


@pytest.mark.parametrize('ruta', [
    'api/v1/orders',
    'static/images/logo.png',
    'assets/index.js',
    'health',
    'logout',
    'orders/2026-0010/edit/extra',
    'inventado',
])
def test_lo_que_no_es_del_router_no_se_intercepta(ruta):
    assert _is_spa_route(ruta) is False, ruta
