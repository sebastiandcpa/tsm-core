"""Mensajes, fotografías y documentos exigen su propio permiso de lectura.

``ot.view`` abre la OT. Antes bastaba también para leer la conversación, las
fotografías y los documentos publicados desde el workspace y sus recursos
relacionados; con la matriz vigente eso abría a Producción Planta contenido
que su rol no tiene (``messages.view``, ``photos.view``, ``documents.view``).
Ni la matriz ni las escrituras cambian: sólo la lectura exige lo que ya decía.
"""

import pytest

from db_config import db
from models.documento_seguimiento import DocumentoSeguimiento
from models.produccion import BitacoraOT, FotoSeguimiento
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


CONTENT_ROLES = (
    'administrador_sistema', 'produccion_oficina', 'planeamiento', 'almacen',
    'logistica', 'calidad', 'comercial', 'gerencia', 'administracion',
)


def _assign(app, ids, *role_keys):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave=key).one() for key in role_keys]
        db.session.commit()


@pytest.fixture()
def content(app, ids):
    with app.app_context():
        db.session.add(BitacoraOT(
            ot_id=ids['ot'], usuario_id=ids['users']['editor'], usuario_nombre='Editor',
            mensaje='Coordinación interna de la OT', tipo='manual',
        ))
        photo = FotoSeguimiento(
            ot_id=ids['ot'], drive_file_id='drive-photo-1', nombre='avance.jpg', orden=0,
        )
        document = DocumentoSeguimiento(
            ot_id=ids['ot'], categoria='planos', drive_file_id='drive-doc-1',
            drive_folder_id='folder', nombre='plano.pdf', mime_type='application/pdf',
            carpeta_nombre='PLANOS',
        )
        db.session.add_all([photo, document])
        db.session.commit()
        return {'photo': photo.id, 'document': document.id}


def test_plant_production_opens_the_order_without_its_published_content(
    app, client, ids, login, content,
):
    _assign(app, ids, 'produccion_planta')
    session = login('admin')

    workspace = session.get(f"/api/v1/orders/{ids['ot']}/workspace")
    assert workspace.status_code == 200, workspace.get_json()
    data = workspace.get_json()['data']
    # ``None`` es «sin permiso», no «vacío». Desde 2026-11-30 planta lee y escribe
    # la mensajería de la OT para reportar; fotos y documentos siguen cerrados.
    assert [message['mensaje'] for message in data['tracking']['manual_messages']] == [
        'Coordinación interna de la OT',
    ]
    assert data['tracking']['photos'] is None
    assert data['documents'] is None
    assert {key: data['capabilities'][key] for key in (
        'view_messages', 'view_photos', 'view_documents',
    )} == {'view_messages': True, 'view_photos': False, 'view_documents': False}
    # El resumen operativo de la OT sigue disponible.
    assert 'lots' in data['tracking']

    tracking = session.get(f"/api/seguimiento/{ids['ot']}").get_json()
    assert tracking['manual_messages'] is not None and tracking['photos'] is None
    assert tracking['content_access'] == {
        'messages': True, 'photos': False, 'documents': False,
    }

    assert session.get(f"/api/seguimiento/{ids['ot']}/documentos").status_code == 403
    assert session.get(
        f"/api/seguimiento/documentos/{content['document']}/contenido").status_code == 403
    assert session.get(
        f"/api/seguimiento/documentos/{content['document']}/descargar").status_code == 403
    assert session.get(
        f"/seguimiento/fotos/{content['photo']}/miniatura").status_code == 403
    assert session.get(f"/seguimiento/fotos/{content['photo']}/imagen").status_code == 403


@pytest.mark.parametrize('role', CONTENT_ROLES)
def test_roles_with_content_permissions_keep_reading_it(app, client, ids, login, content, role):
    _assign(app, ids, role)
    session = login('admin')
    data = session.get(f"/api/v1/orders/{ids['ot']}/workspace").get_json()['data']
    assert [message['mensaje'] for message in data['tracking']['manual_messages']] == [
        'Coordinación interna de la OT',
    ]
    assert [photo['name'] for photo in data['tracking']['photos']] == ['avance.jpg']
    assert [document['name'] for document in data['documents']['planos']] == ['plano.pdf']
    assert data['capabilities']['view_documents'] is True
    assert session.get(f"/api/seguimiento/{ids['ot']}/documentos").status_code == 200


def test_a_custom_role_with_ot_view_and_only_photos_sees_only_photos(
    app, client, ids, login, content,
):
    from models.usuario import PermisoSistema

    with app.app_context():
        ensure_production_storage_schema()
        role = RolSistema(clave='solo_fotos', nombre='Sólo fotos', activo=True)
        role.permisos = PermisoSistema.query.filter(
            PermisoSistema.clave.in_(('ot.view', 'photos.view')),
        ).all()
        db.session.add(role)
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [role]
        db.session.commit()
    data = login('admin').get(f"/api/v1/orders/{ids['ot']}/workspace").get_json()['data']
    assert data['tracking']['photos'] is not None
    assert data['tracking']['manual_messages'] is None
    assert data['documents'] is None


def test_writing_permissions_are_unchanged(app, client, ids, login, content):
    """Producción Planta escribe en la mensajería para reportar, pero no publica fotos."""
    _assign(app, ids, 'produccion_planta')
    planta = login('admin')
    assert planta.put(
        f"/api/seguimiento/{ids['ot']}/fotos", json={'photos': []},
    ).status_code == 403
    sent = planta.post('/api/mensajes/enviar', json={
        'ot_id': ids['ot'], 'mensaje': 'Falta material en la cizalla.',
    })
    assert sent.status_code in (200, 201), sent.get_json()
