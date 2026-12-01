"""Normalized multi-file tracking references introduced by revision 0030."""

import io
from datetime import date

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.documento_seguimiento import DocumentoSeguimiento

import controllers.documentos_seguimiento_controller as documents


class DocumentsV2Available:
    supports_tracking_documents_v2 = True


def _candidate(file_id, name, folder='category-folder'):
    return {
        'id': file_id,
        'name': name,
        'mime_type': 'application/pdf',
        'size': 1024,
        'modified_time': '2026-09-08T10:00:00Z',
        'previewable': True,
        'folder_id': folder,
        'folder_name': 'REPORTES',
        'location_label': 'REPORTES',
    }


def _enable_v2(monkeypatch, candidates):
    monkeypatch.setattr(
        documents, 'get_schema_capabilities', lambda: DocumentsV2Available(),
    )
    monkeypatch.setattr(documents, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        documents,
        '_list_candidates_for_ot',
        lambda _service, _ot_code, _category: {
            'folder_found': True,
            'files': list(candidates),
        },
    )


def _link(client, ot_id, category, file_ids):
    return client.put(
        f'/api/seguimiento/{ot_id}/documentos/{category}',
        json={'file_ids': file_ids},
    )


def test_two_plans_and_two_documents_can_coexist_and_categories_are_isolated(
    app, client, login, ids, monkeypatch,
):
    candidates = [
        _candidate('plan-a', 'general.pdf'),
        _candidate('plan-b', 'detalle.pdf'),
        _candidate('doc-a', 'protocolo.pdf'),
        _candidate('doc-b', 'certificado.pdf'),
    ]
    _enable_v2(monkeypatch, candidates)
    login('editor')

    plans = _link(client, ids['ot'], 'reportes', ['plan-a', 'plan-b'])
    other = _link(client, ids['ot'], 'otros', ['doc-a', 'doc-b'])

    assert plans.status_code == 200, plans.get_json()
    assert other.status_code == 200, other.get_json()
    assert plans.get_json()['created'] == 2
    assert other.get_json()['created'] == 2
    listed = client.get(f'/api/seguimiento/{ids["ot"]}/documentos')
    assert listed.status_code == 200
    assert listed.get_json()['multi_file'] is True
    assert len(listed.get_json()['documents']['reportes']) == 2
    assert len(listed.get_json()['documents']['otros']) == 2
    with app.app_context():
        assert DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='reportes',
        ).count() == 2
        assert DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='otros',
        ).count() == 2


def test_linking_the_same_drive_file_is_idempotent(
    app, client, login, ids, monkeypatch,
):
    _enable_v2(monkeypatch, [_candidate('same-file', 'mismo.pdf')])
    login('editor')

    first = _link(client, ids['ot'], 'reportes', ['same-file'])
    second = _link(client, ids['ot'], 'reportes', ['same-file', 'same-file'])

    assert first.get_json()['created'] == 1
    assert second.status_code == 200
    assert second.get_json()['created'] == 0
    assert second.get_json()['already_linked'] == 1
    with app.app_context():
        assert DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='reportes', drive_file_id='same-file',
        ).count() == 1


def test_unlinking_one_reference_preserves_the_other_and_never_mutates_drive(
    app, client, login, ids, monkeypatch,
):
    _enable_v2(monkeypatch, [
        _candidate('plan-a', 'general.pdf'),
        _candidate('plan-b', 'detalle.pdf'),
    ])
    login('editor')
    _link(client, ids['ot'], 'reportes', ['plan-a', 'plan-b'])
    with app.app_context():
        removed_id = DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], drive_file_id='plan-a',
        ).one().id

    monkeypatch.setattr(
        documents,
        'get_drive_service',
        lambda: (_ for _ in ()).throw(AssertionError('unlink touched Drive')),
    )
    response = client.delete(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes/{removed_id}'
    )

    assert response.status_code == 200, response.get_json()
    with app.app_context():
        remaining = DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='reportes',
        ).all()
        assert [document.drive_file_id for document in remaining] == ['plan-b']


def test_unlinking_one_generic_document_preserves_its_sibling(
    app, client, login, ids, monkeypatch,
):
    _enable_v2(monkeypatch, [
        _candidate('doc-a', 'protocolo.pdf'),
        _candidate('doc-b', 'certificado.pdf'),
    ])
    login('editor')
    assert _link(client, ids['ot'], 'otros', ['doc-a', 'doc-b']).status_code == 200
    with app.app_context():
        removed_id = DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='otros', drive_file_id='doc-a',
        ).one().id

    response = client.delete(
        f'/api/seguimiento/{ids["ot"]}/documentos/otros/{removed_id}'
    )

    assert response.status_code == 200, response.get_json()
    with app.app_context():
        remaining = DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='otros',
        ).all()
        assert [document.drive_file_id for document in remaining] == ['doc-b']


def test_same_drive_identity_is_scoped_by_ot_and_category(
    app, client, login, ids, monkeypatch,
):
    _enable_v2(monkeypatch, [_candidate('shared-file', 'compartido.pdf')])
    with app.app_context():
        second_ot = CatalogoOT(
            ot='2026-OTHER', cliente='Otro', descripcion='Otra OT',
            estado='En Proceso', fecha_iniciado=date(2026, 9, 1),
            fecha_termino=date(2026, 10, 1),
        )
        db.session.add(second_ot)
        db.session.commit()
        second_ot_id = second_ot.item
    login('editor')

    assert _link(client, ids['ot'], 'reportes', ['shared-file']).status_code == 200
    assert _link(client, ids['ot'], 'otros', ['shared-file']).status_code == 200
    assert _link(client, second_ot_id, 'reportes', ['shared-file']).status_code == 200
    with app.app_context():
        assert DocumentoSeguimiento.query.filter_by(
            drive_file_id='shared-file',
        ).count() == 3


def test_legacy_scalar_contract_remains_available_before_0030(
    app, client, login, ids, monkeypatch,
):
    monkeypatch.setattr(
        documents,
        'get_schema_capabilities',
        lambda: type('Legacy', (), {'supports_tracking_documents_v2': False})(),
    )
    monkeypatch.setattr(documents, 'get_drive_service', lambda: object())
    candidates = [
        _candidate('old-a', 'anterior.pdf'),
        _candidate('old-b', 'nuevo.pdf'),
    ]
    monkeypatch.setattr(
        documents, '_list_candidates_for_ot',
        lambda *_args: {'folder_found': True, 'files': candidates},
    )
    login('editor')

    assert client.put(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes',
        json={'file_id': 'old-a'},
    ).status_code == 200
    assert client.put(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes',
        json={'file_id': 'old-b'},
    ).status_code == 200
    response = client.get(f'/api/seguimiento/{ids["ot"]}/documentos')

    assert response.status_code == 200
    assert response.get_json()['documents']['reportes']['drive_file_id'] == 'old-b'
    with app.app_context():
        assert DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='reportes',
        ).count() == 1


def test_document_mutation_requires_production_edit(
    client, login, ids, monkeypatch,
):
    _enable_v2(monkeypatch, [_candidate('plan-a', 'general.pdf')])
    login('viewer')
    assert _link(client, ids['ot'], 'reportes', ['plan-a']).status_code == 403


def test_uploaded_document_is_appended_after_drive_stores_its_bytes(
    app, client, login, ids, monkeypatch,
):
    candidates = [
        _candidate('existing-plan', 'existente.pdf'),
        _candidate('uploaded-plan', 'revision-02.pdf'),
    ]
    _enable_v2(monkeypatch, candidates)
    monkeypatch.setattr(
        documents,
        'ensure_ot_category_folder',
        lambda *_args: {
            'category_folder_id': 'category-folder',
            'category_folder_name': 'REPORTES',
        },
    )
    monkeypatch.setattr(
        documents,
        'upload_drive_file',
        lambda _service, folder_id, filename, mime_type, content: {
            'id': 'uploaded-plan',
            'name': filename,
            'mimeType': mime_type,
            'size': str(len(content)),
            'parents': [folder_id],
        },
    )
    login('editor')
    assert _link(client, ids['ot'], 'reportes', ['existing-plan']).status_code == 200

    uploaded = client.post(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes/subir',
        data={'file': (io.BytesIO(b'%PDF-1.4'), 'revision-02.pdf')},
        content_type='multipart/form-data',
    )
    assert uploaded.status_code == 201, uploaded.get_json()
    linked = _link(
        client,
        ids['ot'],
        'reportes',
        [uploaded.get_json()['file']['id']],
    )

    assert linked.status_code == 200, linked.get_json()
    with app.app_context():
        assert {
            document.drive_file_id for document in DocumentoSeguimiento.query.filter_by(
                ot_id=ids['ot'], categoria='reportes',
            )
        } == {'existing-plan', 'uploaded-plan'}


def test_workspace_consumer_serializes_all_documents_from_db_only(
    app, client, login, ids, monkeypatch,
):
    _enable_v2(monkeypatch, [
        _candidate('plan-a', 'general.pdf'),
        _candidate('plan-b', 'detalle.pdf'),
    ])
    login('editor')
    assert _link(client, ids['ot'], 'reportes', ['plan-a', 'plan-b']).status_code == 200
    monkeypatch.setattr(
        documents,
        'get_drive_service',
        lambda: (_ for _ in ()).throw(AssertionError('workspace touched Drive')),
    )

    response = client.get(f'/api/v1/orders/{ids["ot"]}/workspace')

    assert response.status_code == 200, response.get_json()
    assert {
        document['drive_file_id']
        for document in response.get_json()['data']['documents']['reportes']
    } == {'plan-a', 'plan-b'}
