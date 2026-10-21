"""Las rutas del router React tienen que sobrevivir a un F5 o a pegar la URL.

Flask sólo devuelve el index de React para las rutas que reconoce; el resto cae
en su propio 404. Cada ruta nueva del router necesita entrar aquí, que es
exactamente lo que se olvidó con `/requirements` y con `/production-personnel`.
"""

import re
from pathlib import Path

import pytest

from app import _is_spa_route


#: El router de React es la fuente: si declara una ruta, Flask tiene que
#: devolver el index para ella.
ROUTER_TSX = (
    Path(__file__).resolve().parents[2]
    / 'frontend' / 'src' / 'app' / 'router' / 'AppRoutes.tsx'
)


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
    'orders/2026-0010/reporte-fotografico',
    'orders/2026-0010/informes',
    'orders/2026-0010/informes/avance-fotografico',
    'orders/2026-0010/informes/produccion',
    'orders/90/informes',
    'orders/90/informes/avance-fotografico',
    'orders/90/informes/produccion',
    'orders/2026-0010/informes/control/semanal',
    'orders/2026-0010/informes/control/evidencia',
    'orders/2026-0010/informes/control/fabricacion',
    'orders/2026-0010/informes/control/logistica',
    'orders/90/informes/control/semanal',
    'production',
    'production/orders/2026-0010',
    'production/orders/90',
    'production-personnel',
    'planning',
    'attendance',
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
    'orders/2026-0010/informes/desconocido',
    'orders/2026-0010/informes/control/desconocido',
    'inventado',
])
def test_lo_que_no_es_del_router_no_se_intercepta(ruta):
    assert _is_spa_route(ruta) is False, ruta


def _rutas_declaradas_en_el_router():
    """Rutas que AppRoutes.tsx declara, con los parámetros ya sustituidos."""
    texto = ROUTER_TSX.read_text(encoding='utf-8')
    for declarada in re.findall(r'path="([^"]+)"', texto):
        if declarada in {'*', '/'}:
            continue
        yield re.sub(r':[A-Za-z][A-Za-z0-9]*', '2026-0010', declarada.lstrip('/'))


@pytest.mark.skipif(not ROUTER_TSX.is_file(), reason='el frontend no está presente')
def test_ninguna_ruta_del_router_se_queda_fuera_de_la_lista_de_flask():
    """El olvido ya ocurrió con requirements, production-personnel, planning y
    attendance: esta prueba lo detecta sin depender de que alguien recuerde
    añadir la ruta a la lista de arriba."""
    faltantes = sorted({
        ruta for ruta in _rutas_declaradas_en_el_router() if not _is_spa_route(ruta)
    })
    assert not faltantes, (
        'Estas rutas del router caerían en el 404 de Flask al recargar: '
        + ', '.join(faltantes)
    )
