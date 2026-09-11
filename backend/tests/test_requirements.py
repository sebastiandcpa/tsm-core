"""Cobertura del módulo Requerimientos: dominio, API, permisos y Excel."""

from datetime import date
from io import BytesIO

import pytest
from openpyxl import load_workbook

from db_config import db
from models.requerimiento import Requerimiento, RequerimientoDetalle
from services import requirement_service
from services.requirement_export_service import (
    PURCHASE_TEMPLATE,
    SERVICE_TEMPLATE,
    RequirementExportService,
)


# ------------------------------------------------------------------ helpers

def purchase_payload(numero='REQ-001', ot=None, detalles=None):
    return {
        'numero': numero,
        'fecha': '2026-09-10',
        'tipo': 'COMPRA',
        'ot_id': ot,
        'observaciones': 'Material para la torre',
        'detalles': detalles if detalles is not None else [
            {'nombre': 'Plancha 3mm', 'descripcion': 'ASTM A36',
             'cantidad': '2.5', 'unidad': 'm2'},
            {'nombre': 'Electrodo 7018', 'cantidad': '10', 'unidad': 'kg'},
        ],
    }


def service_payload(numero='REQ-S01', ot=None, detalles=None):
    return {
        'numero': numero,
        'fecha': '2026-09-10',
        'tipo': 'SERVICIO',
        'ot_id': ot,
        'detalles': detalles if detalles is not None else [
            {'nombre': 'Galvanizado', 'descripcion': 'Inmersión en caliente'},
        ],
    }


def create(client, payload):
    return client.post('/api/v1/requirements', json=payload)


# ------------------------------------------------------------------ creación

def test_creates_purchase_requirement_with_details(login, ids):
    client = login('admin')
    response = create(client, purchase_payload(ot=ids['ot']))

    assert response.status_code == 201
    data = response.get_json()['data']
    assert data['tipo'] == 'COMPRA'
    assert data['numero'] == 'REQ-001'
    assert data['fecha'] == '2026-09-10'
    assert data['ot_numero'] == '2026-TEST'
    # El solicitante por defecto es el usuario autenticado.
    assert data['solicitante_id'] == ids['users']['admin']
    assert len(data['detalles']) == 2
    # Cantidad fraccionaria preservada: no se trunca a entero.
    assert data['detalles'][0]['cantidad'] == 2.5
    assert data['estado'] == 'PENDIENTE'


def test_creates_service_requirement_without_quantity(login, ids):
    client = login('admin')
    response = create(client, service_payload(ot=ids['ot']))

    assert response.status_code == 201
    data = response.get_json()['data']
    assert data['tipo'] == 'SERVICIO'
    # En servicio cantidad y unidad no aplican y quedan nulas.
    assert data['detalles'][0]['cantidad'] is None
    assert data['detalles'][0]['unidad'] is None


def test_rejects_duplicate_number(login, ids):
    client = login('admin')
    assert create(client, purchase_payload(ot=ids['ot'])).status_code == 201

    duplicated = create(client, purchase_payload(ot=ids['ot']))
    assert duplicated.status_code == 409
    assert duplicated.get_json()['error']['code'] == 'REQUIREMENT_NUMBER_TAKEN'


def test_rejects_invalid_date_and_unknown_ot(login, ids):
    client = login('admin')
    bad_date = purchase_payload(ot=ids['ot'])
    bad_date['fecha'] = '10/09/2026'
    assert create(client, bad_date).status_code == 400

    bad_ot = purchase_payload(numero='REQ-002')
    bad_ot['ot_id'] = 999999
    assert create(client, bad_ot).status_code == 400


def test_blank_rows_are_discarded(login, ids):
    client = login('admin')
    payload = purchase_payload(ot=ids['ot'], detalles=[
        {'nombre': 'Perno', 'cantidad': '4', 'unidad': 'und'},
        {'nombre': '', 'descripcion': '', 'cantidad': '', 'unidad': ''},
    ])
    data = create(client, payload).get_json()['data']
    assert len(data['detalles']) == 1


def test_purchase_requires_quantity(login, ids):
    client = login('admin')
    payload = purchase_payload(ot=ids['ot'], detalles=[{'nombre': 'Perno'}])
    response = create(client, payload)
    assert response.status_code == 400


# -------------------------------------------------------------------- edición

def test_update_adds_modifies_and_removes_details(login, ids):
    client = login('admin')
    created = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']
    first_id = created['detalles'][0]['id']

    response = client.put(f"/api/v1/requirements/{created['id']}", json={
        'numero': 'REQ-001-B',
        'observaciones': 'Actualizado',
        'detalles': [
            # Conserva el id: se modifica, no se recrea.
            {'id': first_id, 'nombre': 'Plancha 6mm', 'cantidad': '3', 'unidad': 'm2'},
            # Nuevo.
            {'nombre': 'Disco de corte', 'cantidad': '5', 'unidad': 'und'},
        ],
    })

    assert response.status_code == 200
    data = response.get_json()['data']
    assert data['numero'] == 'REQ-001-B'
    assert len(data['detalles']) == 2
    conservado = next(d for d in data['detalles'] if d['id'] == first_id)
    assert conservado['nombre'] == 'Plancha 6mm'
    # El segundo detalle original desapareció al no venir en la carga.
    assert 'Electrodo 7018' not in [d['nombre'] for d in data['detalles']]


def test_update_rolls_back_completely_when_a_row_fails(app, login, ids):
    """Una fila inválida no debe dejar el requerimiento a medias."""
    client = login('admin')
    created = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']

    response = client.put(f"/api/v1/requirements/{created['id']}", json={
        'numero': 'REQ-ROLLBACK',
        'detalles': [
            {'nombre': 'Válido', 'cantidad': '1', 'unidad': 'und'},
            {'nombre': 'Inválido', 'cantidad': '-5', 'unidad': 'und'},
        ],
    })
    assert response.status_code == 400

    with app.app_context():
        stored = db.session.get(Requerimiento, created['id'])
        # Ni el número ni los detalles se movieron.
        assert stored.numero == 'REQ-001'
        assert len(stored.detalles) == 2
        assert {d.nombre for d in stored.detalles} == {'Plancha 3mm', 'Electrodo 7018'}


# --------------------------------------------------------------------- estado

def test_general_status_transitions_for_purchase(login, ids):
    client = login('admin')
    created = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']
    detalles = created['detalles']

    assert created['estado'] == 'PENDIENTE'

    partial = client.patch(
        f"/api/v1/requirements/{created['id']}/details/{detalles[0]['id']}",
        json={'estatus': 'ENTREGADO'},
    ).get_json()['data']
    assert partial['estado'] == 'EN_PROCESO'

    client.patch(
        f"/api/v1/requirements/{created['id']}/details/{detalles[1]['id']}",
        json={'estatus': 'ENTREGADO'},
    )
    final = client.get(f"/api/v1/requirements/{created['id']}").get_json()['data']
    assert final['estado'] == 'COMPLETADO'


def test_service_completes_with_completado_not_entregado(login, ids):
    client = login('admin')
    created = create(client, service_payload(ot=ids['ot'])).get_json()['data']
    detalle = created['detalles'][0]

    # ENTREGADO no es válido en un requerimiento de servicio.
    rejected = client.patch(
        f"/api/v1/requirements/{created['id']}/details/{detalle['id']}",
        json={'estatus': 'ENTREGADO'},
    )
    assert rejected.status_code == 400

    accepted = client.patch(
        f"/api/v1/requirements/{created['id']}/details/{detalle['id']}",
        json={'estatus': 'COMPLETADO'},
    ).get_json()['data']
    assert accepted['estado'] == 'COMPLETADO'


def test_no_approved_state_exists(login, ids):
    """La versión anterior devolvía «Aprobado»; aquí ese estado no existe."""
    client = login('admin')
    created = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']
    completed = client.post(
        f"/api/v1/requirements/{created['id']}/complete"
    ).get_json()['data']
    assert completed['estado'] == 'COMPLETADO'
    assert completed['estado'] != 'APROBADO'


def test_complete_all_marks_every_detail(login, ids):
    client = login('admin')
    purchase = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']
    data = client.post(
        f"/api/v1/requirements/{purchase['id']}/complete"
    ).get_json()['data']
    assert {d['estatus'] for d in data['detalles']} == {'ENTREGADO'}

    service = create(client, service_payload(ot=ids['ot'])).get_json()['data']
    data = client.post(
        f"/api/v1/requirements/{service['id']}/complete"
    ).get_json()['data']
    assert {d['estatus'] for d in data['detalles']} == {'COMPLETADO'}


# ------------------------------------------------------- búsqueda y filtros

def test_search_filters_and_pagination(login, ids):
    client = login('admin')
    create(client, purchase_payload(numero='REQ-100', ot=ids['ot']))
    create(client, service_payload(numero='REQ-200', ot=ids['ot']))

    todos = client.get('/api/v1/requirements').get_json()
    assert todos['meta']['total'] == 2

    compras = client.get('/api/v1/requirements?tipo=COMPRA').get_json()
    assert [item['tipo'] for item in compras['data']] == ['COMPRA']

    servicios = client.get('/api/v1/requirements?tipo=SERVICIO').get_json()
    assert [item['tipo'] for item in servicios['data']] == ['SERVICIO']

    # Búsqueda por número, por OT y por nombre de detalle.
    assert client.get('/api/v1/requirements?q=REQ-100').get_json()['meta']['total'] == 1
    assert client.get('/api/v1/requirements?q=2026-TEST').get_json()['meta']['total'] == 2
    assert client.get('/api/v1/requirements?q=Galvanizado').get_json()['meta']['total'] == 1

    paged = client.get('/api/v1/requirements?page=1&page_size=1').get_json()
    assert len(paged['data']) == 1
    assert paged['meta']['total_pages'] == 2

    pendientes = client.get('/api/v1/requirements?estado=PENDIENTE').get_json()
    assert pendientes['meta']['total'] == 2


# ------------------------------------------------------------------ permisos

@pytest.mark.parametrize('method,path,payload', [
    ('get', '/api/v1/requirements', None),
    ('post', '/api/v1/requirements', {'numero': 'X', 'fecha': '2026-01-01', 'tipo': 'COMPRA'}),
])
def test_requires_authentication(client, method, path, payload):
    response = getattr(client, method)(path, json=payload)
    assert response.status_code == 401


def test_viewer_without_grant_is_denied(login):
    client = login('viewer')
    assert client.get('/api/v1/requirements').status_code == 403
    assert client.post('/api/v1/requirements', json={}).status_code == 403


# --------------------------------------------------------------------- Excel

def test_templates_exist_in_repository():
    assert PURCHASE_TEMPLATE.exists(), 'Falta plantilla_compra.xlsx en el repo'
    assert SERVICE_TEMPLATE.exists(), 'Falta plantilla_servicio.xlsx en el repo'


def _export(app, requirement_id):
    with app.app_context():
        requerimiento = db.session.get(Requerimiento, requirement_id)
        stream, filename = RequirementExportService.export(requerimiento)
    return load_workbook(BytesIO(stream.getvalue())), filename


def test_purchase_export_writes_header_and_rows(app, login, ids):
    client = login('admin')
    created = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']

    workbook, filename = _export(app, created['id'])
    assert filename == 'REQ_REQ-001.xlsx'
    sheet = workbook.active
    assert sheet.title == 'Req. Compras'
    # Nº superior, en la celda verificada sobre la plantilla real.
    assert sheet['E4'].value == 'REQ-001'
    # Primera fila de datos.
    assert sheet['B9'].value == 1
    assert sheet['C9'].value == 'REQ-001'
    # openpyxl relee una fecha escrita como datetime; lo que importa es el día.
    assert sheet['D9'].value.date() == date(2026, 9, 10)
    assert sheet['E9'].value == '2026-TEST'
    assert sheet['F9'].value == 'Admin'
    assert sheet['H9'].value == 'Plancha 3mm'
    assert sheet['I9'].value == 2.5
    assert sheet['J9'].value == 'm2'
    assert sheet['O9'].value == 'PENDIENTE'
    # Segundo ítem en la fila siguiente.
    assert sheet['B10'].value == 2
    assert sheet['H10'].value == 'Electrodo 7018'
    # Columnas logísticas fuera de alcance: no se inventa contenido.
    assert sheet['G9'].value is None
    assert sheet['K9'].value is None


def test_service_export_writes_scope_column(app, login, ids):
    client = login('admin')
    created = create(client, service_payload(ot=ids['ot'])).get_json()['data']

    workbook, _ = _export(app, created['id'])
    sheet = workbook.active
    assert sheet.title == 'Req. Servicios'
    assert sheet['E4'].value == 'REQ-S01'
    assert sheet['C9'].value == 'REQ-S01'
    assert sheet['H9'].value == 'Galvanizado'
    assert sheet['I9'].value == 'Inmersión en caliente'
    assert sheet['L9'].value == 'PENDIENTE'


def test_export_selects_template_by_type(app, login, ids):
    client = login('admin')
    purchase = create(client, purchase_payload(numero='P-1', ot=ids['ot'])).get_json()['data']
    service = create(client, service_payload(numero='S-1', ot=ids['ot'])).get_json()['data']

    assert _export(app, purchase['id'])[0].active.title == 'Req. Compras'
    assert _export(app, service['id'])[0].active.title == 'Req. Servicios'


def test_export_supports_more_than_ten_details(app, login, ids):
    """15 ítems no deben romper el archivo ni perder el formato."""
    client = login('admin')
    detalles = [
        {'nombre': f'Item {index}', 'cantidad': '1', 'unidad': 'und'}
        for index in range(1, 16)
    ]
    created = create(
        client, purchase_payload(numero='REQ-BIG', ot=ids['ot'], detalles=detalles),
    ).get_json()['data']
    assert len(created['detalles']) == 15

    workbook, _ = _export(app, created['id'])
    sheet = workbook.active
    # Las 15 filas se escribieron de forma contigua desde la 9.
    assert sheet['B9'].value == 1
    assert sheet['B23'].value == 15
    assert sheet['H23'].value == 'Item 15'
    # Las filas añadidas conservan el borde de la fila plantilla.
    assert sheet['H23'].border.left.style == sheet['H18'].border.left.style
    assert sheet['H23'].border.bottom.style is not None


def test_export_does_not_modify_the_repository_template(app, login, ids):
    before = PURCHASE_TEMPLATE.read_bytes()
    client = login('admin')
    created = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']
    _export(app, created['id'])
    assert PURCHASE_TEMPLATE.read_bytes() == before


def test_export_endpoint_returns_xlsx_attachment(login, ids):
    client = login('admin')
    created = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']

    response = client.get(f"/api/v1/requirements/{created['id']}/export")
    assert response.status_code == 200
    assert response.mimetype == (
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
    assert 'REQ_REQ-001.xlsx' in response.headers['Content-Disposition']
    # El adjunto abre correctamente con openpyxl.
    assert load_workbook(BytesIO(response.data)).active['E4'].value == 'REQ-001'


# --------------------------------------------------------------------- borrado

def test_deletes_requirement_and_cascades_details(app, login, ids):
    client = login('admin')
    created = create(client, purchase_payload(ot=ids['ot'])).get_json()['data']

    response = client.delete(f"/api/v1/requirements/{created['id']}")
    assert response.status_code == 200

    assert client.get(f"/api/v1/requirements/{created['id']}").status_code == 404
    with app.app_context():
        # El detalle cae por ON DELETE CASCADE, sin filas huérfanas.
        assert db.session.get(Requerimiento, created['id']) is None
        assert RequerimientoDetalle.query.filter_by(
            requerimiento_id=created['id']
        ).count() == 0


def test_delete_requires_its_own_grant(login, ids):
    """Borrar no se hereda de editar: tiene concesión propia."""
    admin = login('admin')
    created = create(admin, purchase_payload(ot=ids['ot'])).get_json()['data']

    viewer = login('viewer')
    assert viewer.delete(f"/api/v1/requirements/{created['id']}").status_code == 403


def test_delete_of_unknown_requirement_is_404(login):
    client = login('admin')
    assert client.delete('/api/v1/requirements/999999').status_code == 404


# ------------------------------------------------- rango de fechas en órdenes

def test_orders_accept_a_start_date_range(login, ids):
    """El catálogo de OT filtra por rango de fecha de inicio."""
    client = login('admin')
    # La OT de pruebas arranca el 2026-07-30.
    dentro = client.get('/api/v1/orders?start_from=2026-07-01&start_to=2026-08-31')
    assert dentro.status_code == 200
    assert dentro.get_json()['meta']['total'] == 1

    fuera = client.get('/api/v1/orders?start_from=2026-09-01&start_to=2026-09-30')
    assert fuera.get_json()['meta']['total'] == 0

    # Una fecha ilegible se ignora en vez de romper el listado.
    tolerante = client.get('/api/v1/orders?start_from=31/12/2026')
    assert tolerante.status_code == 200
    assert tolerante.get_json()['meta']['total'] == 1
