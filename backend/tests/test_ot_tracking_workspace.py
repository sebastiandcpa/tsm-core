"""OT Workspace tracking: consultation for everyone who may consult an OT.

Authorization rule under test:

    READ  (lots, personnel, photos, plans, documents) -> ot.view
    WRITE (upload/replace photos, plans, documents)   -> production.edit

The role matrix (utils/rbac_catalog.py, 2026-09-11) decides who holds what:
administrador_sistema is "acceso a todo" and so edits tracking too; the other
consulting roles read it; only Recursos Humanos holds no ot.view at all.
Capabilities only: no controller may branch on a role label.
"""

import io
from datetime import date, datetime, timezone

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.documento_seguimiento import DocumentoSeguimiento
from models.produccion import (
    BitacoraOT, ComponenteOT, FotoSeguimiento, IncidenciaProduccion, PackingList,
)
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


READ_ROLES = (
    'administrador_sistema', 'produccion_oficina', 'comercial', 'gerencia',
    'administracion',
)
WRITE_DENIED_ROLES = (
    'comercial', 'gerencia', 'administracion', 'almacen',
)


def _assign(app, ids, *role_keys):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [
            RolSistema.query.filter_by(clave=key).one() for key in role_keys
        ]
        db.session.commit()


def _photo_upload():
    # A one-pixel PNG: enough to exercise validation without a fixture file.
    png = (
        b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01'
        b'\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00'
        b'\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82'
    )
    return {'file': (io.BytesIO(png), 'evidencia.png')}


# --------------------------------------------------------------------------
# READ - ot.view
# --------------------------------------------------------------------------

@pytest.mark.parametrize('role', READ_ROLES)
def test_every_consulting_role_reads_the_workspace(app, client, ids, login, role):
    _assign(app, ids, role)
    session = login('admin')
    response = session.get(f"/api/v1/orders/{ids['ot']}/workspace")
    assert response.status_code == 200, response.get_data(as_text=True)
    data = response.get_json()['data']
    # Every consultation subsection is present for a reader.
    assert 'lots' in data['tracking']
    assert 'personnel' in data['tracking']
    assert 'photos' in data['tracking']
    assert set(data['documents']) == {'reportes', 'otros'}


@pytest.mark.parametrize('role', READ_ROLES)
def test_every_consulting_role_reads_tracking_and_documents(
    app, client, ids, login, role
):
    _assign(app, ids, role)
    session = login('admin')
    assert session.get(f"/api/seguimiento/{ids['ot']}").status_code == 200
    assert session.get(
        f"/api/seguimiento/{ids['ot']}/documentos"
    ).status_code == 200


def test_warehouse_consults_tracking_under_the_role_matrix(app, client, ids, login):
    """Almacén holds ot.view plus the tracking consultation set; it reads."""
    _assign(app, ids, 'almacen')
    session = login('admin')
    assert session.get(f"/api/v1/orders/{ids['ot']}/workspace").status_code == 200
    assert session.get(f"/api/seguimiento/{ids['ot']}").status_code == 200
    assert session.get(
        f"/api/seguimiento/{ids['ot']}/documentos"
    ).status_code == 200


def test_a_role_without_ot_view_has_no_tracking_access(app, client, ids, login):
    """Recursos Humanos holds no ot.view, so tracking consultation is closed."""
    _assign(app, ids, 'recursos_humanos')
    session = login('admin')
    assert session.get(f"/api/v1/orders/{ids['ot']}/workspace").status_code == 403
    assert session.get(f"/api/seguimiento/{ids['ot']}").status_code == 403
    assert session.get(
        f"/api/seguimiento/{ids['ot']}/documentos"
    ).status_code == 403


def test_unauthenticated_tracking_reads_are_rejected(client, ids):
    assert client.get(
        f"/api/v1/orders/{ids['ot']}/workspace"
    ).status_code == 401
    assert client.get(f"/api/seguimiento/{ids['ot']}").status_code in (401, 302)


def test_order_incidents_are_scoped_newest_first_with_real_context(
    app, client, ids, login
):
    _assign(app, ids, 'administrador_sistema')
    with app.app_context():
        other_order = CatalogoOT(
            ot='2026-OTHER', cliente='Otro cliente', descripcion='Otra OT',
            fecha_iniciado=date(2026, 8, 1),
            fecha_termino=date(2026, 9, 1), estado='En Proceso',
        )
        db.session.add(other_order)
        db.session.flush()
        db.session.add_all([
            IncidenciaProduccion(
                ot_id=ids['ot'], componente_id=ids['component'],
                tipo='CALIDAD', severidad='MEDIA', estado='ABIERTA',
                descripcion='Incidencia anterior',
                reportada_por_nombre='Rosa Quispe',
                fecha_reporte=datetime(2026, 9, 1, 13, tzinfo=timezone.utc),
            ),
            IncidenciaProduccion(
                ot_id=ids['ot'], componente_id=ids['component'],
                tipo='SEGURIDAD', severidad='ALTA', estado='EN_REVISION',
                descripcion='Incidencia reciente',
                reportada_por_nombre='Luis Soto',
                fecha_reporte=datetime(2026, 9, 2, 13, tzinfo=timezone.utc),
            ),
            IncidenciaProduccion(
                ot_id=other_order.item, tipo='OTRA', severidad='BAJA',
                estado='ABIERTA', descripcion='No pertenece a la OT consultada',
                reportada_por_nombre='Otro usuario',
                fecha_reporte=datetime(2026, 9, 3, 13, tzinfo=timezone.utc),
            ),
        ])
        db.session.commit()

    response = login('admin').get(f"/api/v1/orders/{ids['ot']}/incidents")
    assert response.status_code == 200, response.get_data(as_text=True)
    payload = response.get_json()
    assert [item['description'] for item in payload['data']] == [
        'Incidencia reciente', 'Incidencia anterior',
    ]
    assert all(item['order_id'] == ids['ot'] for item in payload['data'])
    recent = payload['data'][0]
    assert recent['lot_id'] == ids['packing_list']
    assert recent['lot_name'] == 'PL DE PRUEBA'
    assert recent['component_id'] == ids['component']
    assert recent['component_code'] == 'TEST-001'
    assert recent['type'] == 'SEGURIDAD'
    assert recent['severity'] == 'ALTA'
    assert recent['state'] == 'EN_REVISION'
    assert recent['reporter'] == 'Luis Soto'
    assert recent['reported_at'].startswith('2026-09-02T13:00:00')
    assert payload['meta'] == {'count': 2, 'limit': 100}


def test_order_incidents_empty_and_follow_ot_view(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema')
    response = login('admin').get(f"/api/v1/orders/{ids['ot']}/incidents")
    assert response.status_code == 200
    assert response.get_json()['data'] == []

    _assign(app, ids, 'recursos_humanos')
    assert login('admin').get(
        f"/api/v1/orders/{ids['ot']}/incidents"
    ).status_code == 403
    with client.session_transaction() as session:
        session.clear()
    assert client.get(f"/api/v1/orders/{ids['ot']}/incidents").status_code == 401


# --------------------------------------------------------------------------
# WRITE - production.edit
# --------------------------------------------------------------------------

@pytest.mark.parametrize('role', WRITE_DENIED_ROLES)
def test_roles_without_production_edit_cannot_mutate_tracking(
    app, client, ids, login, role
):
    _assign(app, ids, role)
    session = login('admin')
    ot = ids['ot']
    assert session.post(
        f'/api/seguimiento/{ot}/fotos/subir',
        data=_photo_upload(), content_type='multipart/form-data',
    ).status_code == 403
    assert session.put(
        f'/api/seguimiento/{ot}/fotos', json={'photos': []},
    ).status_code == 403
    assert session.post(
        f'/api/seguimiento/{ot}/documentos/reportes/subir',
        data={'file': (io.BytesIO(b'%PDF-1.4'), 'plano.pdf')},
        content_type='multipart/form-data',
    ).status_code == 403
    assert session.put(
        f'/api/seguimiento/{ot}/documentos/otros', json={'document': None},
    ).status_code == 403


def test_production_office_is_authorized_to_mutate_tracking(app, client, ids, login):
    """Producción Oficina passes authorization; only Drive availability stops it."""
    _assign(app, ids, 'produccion_oficina')
    session = login('admin')
    ot = ids['ot']
    for response in (
        session.post(
            f'/api/seguimiento/{ot}/fotos/subir',
            data=_photo_upload(), content_type='multipart/form-data',
        ),
        session.put(f'/api/seguimiento/{ot}/fotos', json={'photos': []}),
        session.post(
            f'/api/seguimiento/{ot}/documentos/reportes/subir',
            data={'file': (io.BytesIO(b'%PDF-1.4'), 'plano.pdf')},
            content_type='multipart/form-data',
        ),
    ):
        # Authorization succeeded: anything left is the external file provider.
        assert response.status_code != 403, response.get_data(as_text=True)


def test_union_reads_and_writes_tracking(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    session = login('admin')
    ot = ids['ot']
    workspace = session.get(f'/api/v1/orders/{ot}/workspace')
    assert workspace.status_code == 200
    capabilities = workspace.get_json()['data']['capabilities']
    assert capabilities['manage_tracking'] is True
    assert session.put(
        f'/api/seguimiento/{ot}/fotos', json={'photos': []},
    ).status_code != 403


def test_administrator_manages_tracking_under_the_role_matrix(app, client, ids, login):
    """"Acceso a todo": the matrix grants administrador_sistema production.edit."""
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    workspace = session.get(f"/api/v1/orders/{ids['ot']}/workspace")
    assert workspace.status_code == 200
    assert workspace.get_json()['data']['capabilities']['manage_tracking'] is True


# --------------------------------------------------------------------------
# Photographic report authorization (documented rule: reports.generate)
# --------------------------------------------------------------------------

def test_photo_report_generation_follows_the_documented_reports_rule(app, client, ids, login):
    _assign(app, ids, 'produccion_oficina')
    office = login('admin')
    assert office.post(
        f"/api/v1/production/orders/{ids['ot']}/production-report",
        json={'report': {'summary': 'Avance de producción confirmado'}},
    ).status_code == 200
    assert office.get(
        f"/api/v1/orders/{ids['ot']}/workspace"
    ).get_json()['data']['capabilities']['generate_photo_report'] is True

    _assign(app, ids, 'comercial')
    commercial = login('admin')
    assert commercial.post(
        f"/api/v1/production/orders/{ids['ot']}/photo-report", json={},
    ).status_code == 403
    assert commercial.get(
        f"/api/v1/orders/{ids['ot']}/workspace"
    ).get_json()['data']['capabilities']['generate_photo_report'] is False


def test_photographs_are_consultable_with_ot_view_alone(app, client, ids, login):
    """Consulting photographs is tracking, not report generation."""
    _assign(app, ids, 'gerencia')
    session = login('admin')
    response = session.get(f"/api/v1/orders/{ids['ot']}/workspace")
    assert response.status_code == 200
    assert 'photos' in response.get_json()['data']['tracking']


# --------------------------------------------------------------------------
# Integration - real persistence, no mocked metadata path
# --------------------------------------------------------------------------

def test_workspace_reports_every_tracking_section_from_real_rows(
    app, client, ids, login
):
    """OT -> lot -> components -> photo -> plan -> document -> workspace."""
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    session = login('admin')

    order_id = session.post('/api/v1/orders', json={
        'ot': '2026-TRK-1', 'cliente': 'Cliente seguimiento',
        'descripcion': 'Flujo de seguimiento', 'fecha_iniciado': '2026-07-01',
        'fecha_termino': '2026-09-01', 'estado': 'En Proceso',
    }).get_json()['data']['id']

    packing_list_id = session.post('/api/produccion/packing_lists', json={
        'ot_id': order_id, 'nombre': 'Lote seguimiento',
    }).get_json()['pl']['id']
    identity_response = session.put(
        f'/api/produccion/packing_lists/{packing_list_id}',
        json={'nombre': 'Lote seguimiento', 'site': 'Argo Mango'},
    )
    assert identity_response.status_code == 200

    with app.app_context():
        # Components and tracking evidence, written through the real models.
        db.session.add(ComponenteOT(
            pl_id=packing_list_id, marca='TRK-001', cantidad=4,
            descripcion='Elemento con seguimiento', tipo='fabricacion',
            categoria='FABRICACION', estado_suministro='No requerido',
            operario='Operario Seguimiento',
        ))
        db.session.add(FotoSeguimiento(
            ot_id=order_id, drive_file_id='drive-photo-1',
            nombre='avance-01.jpg', orden=0,
            actualizado_por_id=ids['users']['admin'],
        ))
        for category, name in (('reportes', 'plano-general.pdf'),
                               ('otros', 'memoria-calculo.pdf')):
            db.session.add(DocumentoSeguimiento(
                ot_id=order_id, categoria=category,
                drive_file_id=f'drive-{category}', drive_folder_id='folder-1',
                nombre=name, mime_type='application/pdf', tamano=2048,
                carpeta_nombre=category.upper(),
                actualizado_por_id=ids['users']['admin'],
            ))
        db.session.add(BitacoraOT(
            ot_id=order_id, usuario_id=ids['users']['admin'],
            usuario_nombre='Admin', tipo='audit',
            mensaje='Subió avance-01.jpg a FOTOGRAFIAS en Google Drive.',
        ))
        db.session.commit()

    data = session.get(f'/api/v1/orders/{order_id}/workspace').get_json()['data']
    tracking = data['tracking']

    # Lot progress comes from packing_lists + componentes_ot.
    assert [lot['name'] for lot in tracking['lots']] == ['LOTE SEGUIMIENTO']
    lot = tracking['lots'][0]
    assert lot['component_count'] == 1
    assert lot['id'] == packing_list_id
    assert lot['site'] == 'Argo Mango'
    assert 'progress' in lot and 'processes' in lot
    assert tracking['lot_count'] == 1

    # Personnel is derived, and its position subsection state is explicit.
    assert 'personnel' in tracking
    assert tracking['personnel_positions_state'] in ('available', 'schema_required')

    # Photographs are real fotos_seguimiento rows with real metadata.
    assert len(tracking['photos']) == 1
    photo = tracking['photos'][0]
    assert photo['drive_file_id'] == 'drive-photo-1'
    assert photo['name'] == 'avance-01.jpg'
    assert photo['image_url'].endswith('/imagen')
    assert photo['updated_at'] is not None

    # Plans and other documents are distinguished by the existing category.
    assert [d['nombre'] for d in data['documents']['reportes']] == ['plano-general.pdf']
    assert [d['nombre'] for d in data['documents']['otros']] == ['memoria-calculo.pdf']
    plan = data['documents']['reportes'][0]
    assert plan['category'] == 'reportes'
    assert plan['mime_type'] == 'application/pdf'
    assert plan['previewable'] is True
    assert plan['download_url'].endswith('/descargar')

    # Traceability was recorded in bitacora_ot, not a parallel audit store.
    assert any(
        'avance-01.jpg' in event['mensaje']
        for event in tracking['audit_events']
    )

    with app.app_context():
        assert db.session.get(CatalogoOT, order_id).ot == '2026-TRK-1'
        assert PackingList.query.filter_by(ot_id=order_id).count() == 1
        assert FotoSeguimiento.query.filter_by(ot_id=order_id).count() == 1
        assert DocumentoSeguimiento.query.filter_by(ot_id=order_id).count() == 2


def test_workspace_survives_a_missing_position_catalog(app, client, ids, login):
    """0027 is optional for consultation: its absence must not fail the page.

    ``PersonalProduccion.puesto_principal`` is a joined-eager 0027 relationship,
    so an unguarded load emits a LEFT JOIN on ``puestos_produccion`` and fails
    the entire Workspace on a pre-0027 database.
    """
    from controllers.gestion_ot_controller import _tracking_assignments

    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    with app.app_context():
        # PostgreSQL exige CASCADE: personal y tareo referencian el catálogo.
        cascade = ' CASCADE' if db.engine.dialect.name == 'postgresql' else ''
        db.session.execute(db.text(f'DROP TABLE IF EXISTS puestos_produccion{cascade}'))
        db.session.commit()
        # The query must not reference the absent catalog at all.
        assert _tracking_assignments([ids['component']]) == []

    session = login('admin')
    response = session.get(f"/api/v1/orders/{ids['ot']}/workspace")
    assert response.status_code == 200, response.get_data(as_text=True)
    data = response.get_json()['data']
    assert data['tracking']['personnel_positions_state'] == 'schema_required'
    assert data['section_errors']['personnel_positions']['code'] == 'SCHEMA_REQUIRED'
    # The rest of consultation is untouched.
    assert 'lots' in data['tracking'] and 'photos' in data['tracking']
    assert set(data['documents']) == {'reportes', 'otros'}


def test_open_production_is_offered_only_to_who_can_open_it(app, client, login, ids):
    """El botón «Abrir producción» se ofrece con el permiso de su destino.

    La ruta exige `production.order.view`. Decidirlo con `production.view` —que
    tienen nueve roles— mostraba el botón a Comercial, Almacén o Calidad y les
    devolvía su propio perfil al pulsarlo: una acción ofrecida y negada.
    """
    from models.usuario import PermisoSistema, RolSistema, Usuario
    from utils.rbac_catalog import ROLE_SEED

    def _con_rol(clave):
        with app.app_context():
            _, nombre, permisos = next(r for r in ROLE_SEED if r[0] == clave)
            rol = RolSistema.query.filter_by(clave=clave).one_or_none()
            if rol is None:
                rol = RolSistema(clave=clave, nombre=nombre)
                db.session.add(rol)
            asignados = []
            for key in permisos:
                permiso = PermisoSistema.query.filter_by(clave=key).one_or_none()
                if permiso is None:
                    permiso = PermisoSistema(clave=key, nombre=key)
                    db.session.add(permiso)
                asignados.append(permiso)
            rol.permisos = asignados
            db.session.get(Usuario, ids['users']['viewer']).roles = [rol]
            db.session.commit()
        with client.session_transaction() as session:
            session['_user_id'] = str(ids['users']['viewer'])
            session['_fresh'] = True
        # El botón vive en el espacio de trabajo de la OT, que Comercial sí abre.
        respuesta = client.get(f"/api/v1/orders/{ids['ot']}/workspace")
        assert respuesta.status_code == 200, respuesta.get_data(as_text=True)
        return respuesta.get_json()['data']['capabilities']['open_production']

    # Comercial consulta producción, pero no abre la de una OT.
    assert _con_rol('comercial') is False
    assert _con_rol('almacen') is False
    # Quienes sí tienen la ruta siguen viendo el botón.
    assert _con_rol('produccion_oficina') is True
    assert _con_rol('administrador_sistema') is True
