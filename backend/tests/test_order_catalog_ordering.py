"""El catálogo de OTs se ordena por número de OT, no por la clave interna.

La clave ``item`` no guarda relación con el número: basta con registrar una OT
fuera de secuencia para que el listado muestre 2026-0117, 2026-0097, 2026-0116.
El identificador visible del catálogo es la OT, así que es el que manda, y el
orden tiene que decidirse en la consulta —antes de paginar— o la página 2
volvería a mezclar todo.
"""

from datetime import date

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT
from read_models.order_read_model import list_orders, resolve_order_ref


# El desorden del caso real: 0097 se registró después de 0117 y 0116.
DESORDENADAS = [
    ('2026-0117', 117),
    ('2026-0097', 118),
    ('2026-0116', 119),
    ('2026-0119', 120),
    ('2026-0118', 121),
    ('2025-0236', 122),
    ('2027-0001', 123),
]


@pytest.fixture()
def catalogo(app):
    with app.app_context():
        for numero, _ in DESORDENADAS:
            db.session.add(CatalogoOT(
                ot=numero,
                cliente='Cliente',
                fecha_iniciado=date(2026, 1, 1),
                estado='Terminado',
            ))
        db.session.commit()
        yield


def _numeros(**kwargs):
    return [item['number'] for item in list_orders(**kwargs).items]


def test_ordena_por_numero_de_ot_y_no_por_el_orden_de_alta(app, catalogo):
    with app.app_context():
        numeros = _numeros(page=1, page_size=50)

    # El caso exacto de la captura: 0097 baja por debajo de 0116.
    posicion = {numero: numeros.index(numero) for numero, _ in DESORDENADAS}
    assert posicion['2026-0117'] < posicion['2026-0116'] < posicion['2026-0097']


def test_ordena_entre_anios_de_mas_reciente_a_mas_antiguo(app, catalogo):
    with app.app_context():
        numeros = _numeros(page=1, page_size=50)

    anios = [numero[:4] for numero in numeros]
    assert anios == sorted(anios, reverse=True)
    assert numeros[0] == '2027-0001'
    assert numeros[-1] == '2025-0236'


def test_el_orden_se_decide_antes_de_paginar(app, catalogo):
    """Cada página es un corte del catálogo ordenado, no un lote reordenado."""
    with app.app_context():
        completo = _numeros(page=1, page_size=50)
        primera = _numeros(page=1, page_size=3)
        segunda = _numeros(page=2, page_size=3)
        tercera = _numeros(page=3, page_size=3)

    paginado = primera + segunda + tercera
    assert paginado == completo[:len(paginado)]
    # Ninguna OT aparece en dos páginas ni desaparece entre ellas.
    assert len(set(paginado)) == len(paginado)
    assert len(primera) == len(segunda) == 3


def test_un_correlativo_mas_largo_no_se_ordena_como_texto(app, catalogo):
    """'2026-10000' es mayor que '2026-0999', aunque el texto diga lo contrario."""
    with app.app_context():
        db.session.add_all([
            CatalogoOT(ot='2026-0999', cliente='C', fecha_iniciado=date(2026, 1, 1)),
            CatalogoOT(ot='2026-10000', cliente='C', fecha_iniciado=date(2026, 1, 1)),
        ])
        db.session.commit()
        numeros = _numeros(page=1, page_size=50)

    assert numeros.index('2026-10000') < numeros.index('2026-0999')


def test_correlativos_con_distinto_relleno_se_intercalan_antes_de_paginar(app):
    with app.app_context():
        db.session.add_all([CatalogoOT(ot=number, cliente='Prueba') for number in
                            ('2030-0120', '2030-119', '2030-00118', '2030-002')])
        db.session.commit()
        numbers = _numeros(page=1, page_size=2, search='2030-') + _numeros(page=2, page_size=2, search='2030-')
    assert numbers == ['2030-0120', '2030-119', '2030-00118', '2030-002']


class TestResolucionDeReferencia:
    """El número de OT es el identificador público; el id interno sigue valiendo."""

    def test_resuelve_por_numero_de_ot(self, app, catalogo):
        with app.app_context():
            esperado = CatalogoOT.query.filter_by(ot='2026-0117').one().item
            assert resolve_order_ref('2026-0117') == {
                'id': esperado, 'number': '2026-0117',
            }

    def test_resuelve_por_clave_interna_para_no_romper_enlaces_viejos(self, app, catalogo):
        with app.app_context():
            interno = CatalogoOT.query.filter_by(ot='2026-0117').one().item
            assert resolve_order_ref(str(interno)) == {
                'id': interno, 'number': '2026-0117',
            }

    def test_una_ot_inexistente_no_resuelve(self, app, catalogo):
        with app.app_context():
            assert resolve_order_ref('2026-9999') is None
            assert resolve_order_ref('') is None
            assert resolve_order_ref('999999') is None
            # Un id fuera del rango de un entero de 32 bits no revienta la consulta.
            assert resolve_order_ref('99999999999999999999') is None

    def test_el_endpoint_devuelve_la_identidad(self, app, catalogo, login):
        with app.app_context():
            interno = CatalogoOT.query.filter_by(ot='2026-0117').one().item
        cliente = login('admin')

        por_numero = cliente.get('/api/v1/orders/2026-0117/identity')
        assert por_numero.status_code == 200
        assert por_numero.get_json()['data'] == {'id': interno, 'number': '2026-0117'}

        por_id = cliente.get('/api/v1/orders/%d/identity' % interno)
        assert por_id.get_json()['data']['number'] == '2026-0117'

        assert cliente.get('/api/v1/orders/2026-9999/identity').status_code == 404

    def test_sin_permiso_no_se_resuelve_una_ot(self, client, catalogo):
        assert client.get('/api/v1/orders/2026-0117/identity').status_code == 401
