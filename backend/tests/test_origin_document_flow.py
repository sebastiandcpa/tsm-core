"""El documento de origen por PDF, de punta a punta.

Subir → analizar → mostrar → revisar/corregir → confirmar → guardar. Lo que
estas pruebas protegen:

* **Nada se guarda sin revisión.** Analizar no toca la OT; lo guardado es lo
  que llega al confirmar, no lo que propuso el analizador.
* **Vacío no es NO ni cero.** Un indicador sin marcar llega como ``None`` y se
  guarda como NULL; un peso sin informar, igual.
* **Un PDF cargado después no sobrescribe en silencio.** El análisis compara
  contra la OT, y el término original, inmutable, no se reescribe.
* **Un solo sistema documental.** El PDF queda en ``documentos_seguimiento``
  (categoría ``origen``) y ``ot_origen.documento_id`` lo apunta.

Además del PDF real de la OT 2026-0133 se generan PDF con la misma geometría
—celdas dibujadas y textos dentro— para cubrir lo que ese ejemplar no trae:
varias Sub-OT, campos en blanco, un PDF sin texto. El analizador no conoce
ninguno de los dos: lee celdas, no un documento concreto.
"""

from io import BytesIO
from pathlib import Path

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from db_config import db

from models.catalogo_ot import (
    CatalogoOT, EventoAuditoria, OTDocumentoAnalisis, OTOrigen, OTSubOT,
)
from models.documento_seguimiento import DocumentoSeguimiento
from models.catalogo_ot import CatalogoOTV5
from models.usuario import RolSistema, Usuario
from services import ot_origin_document_service as service
from utils.production_schema import ensure_production_storage_schema

PDF_REAL = Path(__file__).resolve().parent / 'fixtures' / 'ot_2026-0133.pdf'


# --- PDF con geometría -------------------------------------------------------

def _escapar(texto):
    return texto.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')


def _pdf(celdas, titulo='ORDEN DE TRABAJO'):
    """Un PDF de una página con celdas dibujadas y textos dentro.

    ``celdas`` son ``(x, y, ancho, alto, contenido)``. El contenido es un texto,
    o una lista ``[(x, texto), ...]``: con la misma x son líneas apiladas de una
    etiqueta partida; con x distintas, columnas de una misma fila.
    """
    operaciones = [f'{x} {y} {w} {h} re S' for x, y, w, h, _ in celdas]
    if titulo:
        operaciones.append(f'BT /F1 12 Tf 1 0 0 1 200 800 Tm ({_escapar(titulo)}) Tj ET')
    for x, y, w, h, contenido in celdas:
        if isinstance(contenido, str):
            contenido = [(x + 4, contenido)] if contenido else []
        apiladas = len(contenido) > 1 and len({tx for tx, _ in contenido}) == 1
        for indice, (tx, texto) in enumerate(contenido):
            ty = y + h - 8 - indice * 9 if apiladas else y + 6
            operaciones.append(f'BT /F1 8 Tf 1 0 0 1 {tx} {ty} Tm ({_escapar(texto)}) Tj ET')

    escritor = PdfWriter()
    pagina = escritor.add_blank_page(width=595, height=842)
    fuente = DictionaryObject({
        NameObject('/Type'): NameObject('/Font'),
        NameObject('/Subtype'): NameObject('/Type1'),
        NameObject('/BaseFont'): NameObject('/Helvetica'),
    })
    pagina[NameObject('/Resources')] = DictionaryObject({
        NameObject('/Font'): DictionaryObject({NameObject('/F1'): escritor._add_object(fuente)}),
    })
    flujo = DecodedStreamObject()
    flujo.set_data('\n'.join(operaciones).encode('latin-1'))
    pagina[NameObject('/Contents')] = escritor._add_object(flujo)
    buffer = BytesIO()
    escritor.write(buffer)
    return buffer.getvalue()


def _orden_de_trabajo(campos, sub_ot=()):
    """Etiqueta a la izquierda, valor a la derecha; la tabla Sub-OT debajo.

    Una etiqueta con ``|`` se dibuja partida en varias líneas.
    """
    celdas = []
    y = 760
    for etiqueta, valor in campos:
        partes = etiqueta.split('|')
        contenido = [(44, parte) for parte in partes] if len(partes) > 1 else etiqueta
        celdas.append((40, y, 120, 22, contenido))
        celdas.append((160, y, 200, 22, valor))
        y -= 22
    if sub_ot:
        y -= 20
        celdas.append((40, y, 500, 20, [
            (45, 'Num Sub OT'), (150, 'Descripcion Sub OT'), (450, 'Cantidad'),
        ]))
        for numero, descripcion, cantidad in sub_ot:
            y -= 20
            celdas.append((40, y, 500, 20, [(45, numero), (150, descripcion), (450, cantidad)]))
    return _pdf(celdas)


VARIAS_SUB_OT = _orden_de_trabajo(
    [
        ('Numero de|OT', '2026-0200'),
        ('Fecha Emision', '11/09/2026'),
        ('Cilente', 'ACME ESTRUCTURAS S.A.C.'),
        ('Cantidad', '3'),
        ('Lugar de Entrega', 'PLANTA CLIENTE'),
        ('Area responsable', 'PRODUCCION'),
        ('Fecha Inicio', '11-Set-26'),
        ('Fecha Termino', '13-Set-26'),
        ('Peso Acero (kg)', '1.250,50'),
        ('Accesorios', 'SI'),
        ('Perneria', 'NO'),
        ('Pintura', ''),
    ],
    sub_ot=[
        ('2026-0200-1', 'POSTE A', '2'),
        ('2026-0200-2', 'POSTE B', '1'),
        ('2026-0200-3', 'BASE', '4'),
    ],
)

CAMPOS_VACIOS = _orden_de_trabajo([
    ('Numero de OT', '2026-0201'),
    ('Fecha Emision', ''),
    ('Cliente', ''),
    ('Ruc Cliente', ''),
    ('Peso Acero (kg)', ''),
    ('Peso Perneria (kg)', ''),
    ('Accesorios', ''),
    ('Montaje', 'NO'),
])


def _sin_texto():
    escritor = PdfWriter()
    escritor.add_blank_page(width=595, height=842)
    buffer = BytesIO()
    escritor.write(buffer)
    return buffer.getvalue()


# --- entorno -----------------------------------------------------------------

@pytest.fixture()
def admin(app, ids):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    return ids['users']['admin']


@pytest.fixture()
def drive(monkeypatch):
    """Drive sin red: registra lo que se sube y devuelve metadatos creíbles."""
    subidas = []

    def subir(ot_code, filename, content):
        subidas.append({'ot': ot_code, 'nombre': filename, 'bytes': content})
        return {
            'id': f'drive-{len(subidas)}',
            'name': filename,
            'mime_type': 'application/pdf',
            'size': len(content),
            'folder_id': 'carpeta-documentos',
            'folder_name': 'DOCUMENTOS',
        }

    monkeypatch.setattr(service, 'store_in_drive', subir)
    return subidas


def _analizar(session, contenido, nombre='2026-0133.pdf', order_id=None):
    data = {'file': (BytesIO(contenido), nombre)}
    if order_id is not None:
        data['order_id'] = str(order_id)
    return session.post(
        '/api/v1/orders/origin-document/analyses',
        data=data, content_type='multipart/form-data',
    )


def _alta(**overrides):
    body = {
        'ot': '2026-0133',
        'cliente': 'MORA HOUSE CONSTRUCTOR S.A.C.',
        'descripcion': 'ADECUACION EN POSTES DE LUMINARIA H= 8MTS GALV.',
        'fecha_iniciado': '2026-09-11',
        'fecha_termino': '2026-09-20',
        'estado': 'No Empezado',
    }
    body.update(overrides)
    return body


def _order(app, code):
    with app.app_context():
        return CatalogoOT.query.filter_by(ot=code).one().item


# --- 1. PDF válido -----------------------------------------------------------

def test_a_valid_pdf_is_analyzed_into_a_proposal_without_touching_any_order(
    app, login, ids, admin, migrated_schema,
):
    session = login('admin')

    response = _analizar(session, PDF_REAL.read_bytes())

    assert response.status_code == 201, response.get_json()
    data = response.get_json()['data']
    assert data['estado'] == 'ANALIZADO'
    assert data['archivo'] == {'nombre': '2026-0133.pdf', 'tamano': PDF_REAL.stat().st_size}
    propuesta = data['propuesta']
    assert propuesta['doc_tipo'] == 'ORDEN DE TRABAJO'
    assert propuesta['doc_numero'] == '2026-0133'
    assert propuesta['doc_fecha_emision'] == '2026-09-11'
    assert propuesta['lugar_entrega'] == 'TOP SOLUTION'
    assert propuesta['area_responsable'] == 'PRODUCCION'
    assert propuesta['doc_fecha_termino'] == '2026-09-13'
    assert propuesta['caracteristicas']['tratamiento'] is True
    assert propuesta['sub_ot'][0]['numero'] == '2026-0133-1'
    with app.app_context():
        # Analizar no crea ni cambia ninguna OT: sólo el borrador revisable.
        assert CatalogoOT.query.filter_by(ot='2026-0133').first() is None
        assert db.session.get(OTDocumentoAnalisis, data['id']) is not None


# --- 2. campos vacíos y 6. vacío no es NO --------------------------------------

def test_blank_fields_arrive_as_null_never_as_no_or_zero(
    app, login, ids, admin, migrated_schema,
):
    session = login('admin')

    propuesta = _analizar(session, CAMPOS_VACIOS, 'vacios.pdf').get_json()['data']['propuesta']

    assert propuesta['doc_numero'] == '2026-0201'
    for campo in ('doc_fecha_emision', 'cliente_documental', 'ruc_cliente'):
        assert propuesta[campo] is None
    # Un peso que el documento no declara no es cero kilos.
    assert propuesta['peso_acero_kg'] is None
    assert propuesta['peso_perneria_kg'] is None
    # Accesorios en blanco no significa NO; Montaje dice NO de verdad.
    assert propuesta['caracteristicas']['accesorios'] is None
    assert propuesta['caracteristicas']['montaje'] is False


def test_a_blank_indicator_is_stored_as_null_and_a_no_as_false(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')
    analisis = _analizar(session, CAMPOS_VACIOS, 'vacios.pdf').get_json()['data']

    response = session.post('/api/v1/orders', json=_alta(
        ot='2026-0201',
        documento_origen={'analisis_id': analisis['id'], 'datos': analisis['propuesta']},
    ))

    assert response.status_code == 201, response.get_json()
    with app.app_context():
        origin = db.session.get(OTOrigen, _order(app, '2026-0201'))
        assert origin.alcance_accesorios is None
        assert origin.alcance_montaje is False
        assert origin.peso_acero_kg is None
        assert origin.peso_perneria_kg is None


# --- 3. varias Sub-OT, 4. fecha 11-Set-26, 5. «Cilente» ------------------------

def test_several_sub_ot_rows_are_proposed_and_stored_in_order(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')
    analisis = _analizar(session, VARIAS_SUB_OT, '2026-0200.pdf').get_json()['data']

    assert [fila['numero'] for fila in analisis['propuesta']['sub_ot']] == [
        '2026-0200-1', '2026-0200-2', '2026-0200-3',
    ]
    assert analisis['propuesta']['sub_ot'][2] == {
        'numero': '2026-0200-3', 'descripcion': 'BASE', 'cantidad': 4,
    }

    response = session.post('/api/v1/orders', json=_alta(
        ot='2026-0200',
        documento_origen={'analisis_id': analisis['id'], 'datos': analisis['propuesta']},
    ))
    assert response.status_code == 201, response.get_json()

    detalle = response.get_json()['data']['origin']
    assert [fila['cantidad'] for fila in detalle['sub_ot']] == [2, 1, 4]
    with app.app_context():
        filas = OTSubOT.query.filter_by(ot_id=_order(app, '2026-0200')).order_by(OTSubOT.orden).all()
        assert [fila.orden for fila in filas] == [1, 2, 3]


def test_a_date_written_as_day_abbreviated_spanish_month_and_short_year(
    app, login, ids, admin, migrated_schema,
):
    session = login('admin')

    propuesta = _analizar(session, VARIAS_SUB_OT, '2026-0200.pdf').get_json()['data']['propuesta']

    assert propuesta['doc_fecha_inicio'] == '2026-09-11'   # «11-Set-26»
    assert propuesta['doc_fecha_termino'] == '2026-09-13'  # «13-Set-26»
    assert propuesta['doc_fecha_emision'] == '2026-09-11'  # «11/09/2026»


def test_the_misspelled_client_label_is_read_and_flagged_for_review(
    app, login, ids, admin, migrated_schema,
):
    session = login('admin')

    data = _analizar(session, VARIAS_SUB_OT, '2026-0200.pdf').get_json()['data']

    assert data['propuesta']['cliente_documental'] == 'ACME ESTRUCTURAS S.A.C.'
    assert 'cliente_documental' in data['revisar']
    # La etiqueta partida en dos líneas («Numero de» / «OT») también se lee.
    assert data['propuesta']['doc_numero'] == '2026-0200'
    assert data['propuesta']['peso_acero_kg'] == 1250.5


# --- 7. PDF sin texto ----------------------------------------------------------

def test_a_pdf_without_text_asks_for_manual_entry_and_can_still_be_attached(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')

    response = _analizar(session, _sin_texto(), 'escaneado.pdf')

    assert response.status_code == 201, response.get_json()
    data = response.get_json()['data']
    assert data['estado'] == 'SIN_TEXTO'
    assert data['aviso'] == (
        'No se pudo extraer automáticamente la información. Completa los datos manualmente.'
    )
    assert all(data['propuesta'][campo] is None for campo in service.CAMPOS)

    datos = dict(data['propuesta'], doc_tipo='ORDEN DE TRABAJO', doc_numero='2026-0202')
    created = session.post('/api/v1/orders', json=_alta(
        ot='2026-0202', documento_origen={'analisis_id': data['id'], 'datos': datos},
    ))
    assert created.status_code == 201, created.get_json()
    assert created.get_json()['data']['origin']['doc_numero'] == '2026-0202'


def test_a_file_that_is_not_a_pdf_is_refused(app, login, ids, admin, migrated_schema):
    session = login('admin')

    response = _analizar(session, b'hola', 'nota.pdf')

    assert response.status_code == 422
    assert _analizar(session, PDF_REAL.read_bytes(), 'ot.docx').status_code == 422


# --- 8. corrección manual antes de confirmar --------------------------------

def test_what_is_saved_is_the_reviewed_data_not_the_proposal(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')
    analisis = _analizar(session, PDF_REAL.read_bytes()).get_json()['data']
    datos = dict(analisis['propuesta'])
    datos['lugar_entrega'] = 'ALMACEN TOP SOLUTION - LURIN'
    datos['ruc_cliente'] = '20601234567'
    datos['caracteristicas'] = dict(datos['caracteristicas'], pintura=None)
    datos['peso_acero_kg'] = '850.5'

    response = session.post('/api/v1/orders', json=_alta(
        documento_origen={'analisis_id': analisis['id'], 'datos': datos},
    ))

    assert response.status_code == 201, response.get_json()
    order_id = _order(app, '2026-0133')
    with app.app_context():
        origin = db.session.get(OTOrigen, order_id)
        assert origin.lugar_entrega == 'ALMACEN TOP SOLUTION - LURIN'
        assert origin.ruc_cliente == '20601234567'
        assert origin.alcance_pintura is None
        assert float(origin.peso_acero_kg) == 850.5
        # El cliente documental no pisa el cliente operativo.
        assert origin.cliente_documental == 'MORA HOUSE CONSTRUCTOR S.A.C.'
        assert db.session.get(CatalogoOT, order_id).cliente == 'MORA HOUSE CONSTRUCTOR S.A.C.'
        # El término original nace con el del documento, no con el de la OT.
        assert origin.comp_termino_original.isoformat() == '2026-09-13'
        evento = EventoAuditoria.query.filter_by(
            accion='OT_DOCUMENTO_ORIGEN_CARGADO', ot_id=order_id,
        ).one()
        corregidos = evento.metadata_json['corregidos_antes_de_confirmar']
        assert {'lugar_entrega', 'ruc_cliente', 'caracteristicas.pintura', 'peso_acero_kg'} <= set(corregidos)
        assert 'doc_numero' not in corregidos


def test_an_invalid_correction_is_refused_and_nothing_is_created(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')
    analisis = _analizar(session, PDF_REAL.read_bytes()).get_json()['data']
    datos = dict(analisis['propuesta'], peso_acero_kg='mucho')

    response = session.post('/api/v1/orders', json=_alta(
        documento_origen={'analisis_id': analisis['id'], 'datos': datos},
    ))

    assert response.status_code == 422
    assert drive == []
    with app.app_context():
        assert CatalogoOT.query.filter_by(ot='2026-0133').first() is None


def test_if_drive_fails_the_order_is_not_created(
    app, login, ids, admin, migrated_schema, monkeypatch,
):
    def caida(*_args):
        raise service.OriginDocumentStorageError('No fue posible conectar con Google Drive.', 503)

    monkeypatch.setattr(service, 'store_in_drive', caida)
    session = login('admin')
    analisis = _analizar(session, PDF_REAL.read_bytes()).get_json()['data']

    response = session.post('/api/v1/orders', json=_alta(
        documento_origen={'analisis_id': analisis['id'], 'datos': analisis['propuesta']},
    ))

    assert response.status_code == 503
    with app.app_context():
        assert CatalogoOT.query.filter_by(ot='2026-0133').first() is None
        # El análisis sigue ahí: se puede reintentar sin volver a subir.
        assert db.session.get(OTDocumentoAnalisis, analisis['id']) is not None


def test_missing_drive_credentials_have_an_actionable_document_error(monkeypatch):
    from controllers import reporte_fotografico_controller as drive_controller

    monkeypatch.setattr(drive_controller, 'get_drive_service', lambda: None)
    monkeypatch.setattr(
        drive_controller,
        'drive_unavailable_message',
        lambda: drive_controller.DRIVE_NOT_CONFIGURED,
    )

    with pytest.raises(service.OriginDocumentStorageError) as captured:
        service.store_in_drive('2026-0133', 'origen.pdf', b'%PDF-local')

    assert captured.value.status == 503
    assert str(captured.value) == (
        'Google Drive no está configurado en este servidor: falta la credencial '
        'de la cuenta de servicio.'
    )


def _http_error(status, reason, message):
    from googleapiclient.errors import HttpError
    import httplib2
    import json as _json

    resp = httplib2.Response({'status': status})
    body = _json.dumps({
        'error': {'code': status, 'message': message, 'errors': [{'reason': reason, 'message': message}]},
    }).encode()
    return HttpError(resp, body, uri='https://www.googleapis.com/upload/drive/v3/files')


def test_a_quota_exceeded_error_is_not_reported_as_missing_permission(monkeypatch):
    """Drive devuelve 403 + storageQuotaExceeded con un mensaje en inglés que
    habla de "permissions": si se leyera sólo el texto, se confundiría con
    falta de permiso. La cuenta de servicio puede tener Editor en la carpeta
    y aun así fallar por falta de cuota; el mensaje debe distinguirlo.
    """
    from controllers import reporte_fotografico_controller as drive_controller

    monkeypatch.setattr(drive_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        drive_controller, 'ensure_ot_category_folder',
        lambda *_a, **_k: {
            'ot_folder_id': 'ot-1', 'ot_folder_name': 'OT_2026-0133',
            'category_folder_id': 'cat-1', 'category_folder_name': 'ORIGEN',
        },
    )

    def subir(*_args, **_kwargs):
        raise _http_error(
            403, 'storageQuotaExceeded',
            'The user does not have sufficient permissions for this file.',
        )

    monkeypatch.setattr(drive_controller, 'upload_drive_file', subir)

    with pytest.raises(service.OriginDocumentStorageError) as captured:
        service.store_in_drive('2026-0133', 'origen.pdf', b'%PDF-local')

    assert captured.value.status == 507
    assert 'permiso de Editor' not in str(captured.value)
    assert 'cuota' in str(captured.value).lower()


def test_a_real_permission_error_still_names_the_editor_role(monkeypatch):
    from controllers import reporte_fotografico_controller as drive_controller

    monkeypatch.setattr(drive_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        drive_controller, 'ensure_ot_category_folder',
        lambda *_a, **_k: {
            'ot_folder_id': 'ot-1', 'ot_folder_name': 'OT_2026-0133',
            'category_folder_id': 'cat-1', 'category_folder_name': 'ORIGEN',
        },
    )

    def subir(*_args, **_kwargs):
        raise _http_error(
            403, 'insufficientFilePermissions', 'The user does not have sufficient permissions for this file.',
        )

    monkeypatch.setattr(drive_controller, 'upload_drive_file', subir)

    with pytest.raises(service.OriginDocumentStorageError) as captured:
        service.store_in_drive('2026-0133', 'origen.pdf', b'%PDF-local')

    assert captured.value.status == 403
    assert 'permiso de Editor' in str(captured.value)


def test_a_missing_drive_folder_names_the_step_that_failed(monkeypatch):
    from controllers import reporte_fotografico_controller as drive_controller

    monkeypatch.setattr(drive_controller, 'get_drive_service', lambda: object())

    def crear_carpeta(*_args, **_kwargs):
        raise _http_error(404, 'notFound', 'File not found: cat-1.')

    monkeypatch.setattr(drive_controller, 'ensure_ot_category_folder', crear_carpeta)

    with pytest.raises(service.OriginDocumentStorageError) as captured:
        service.store_in_drive('2026-0133', 'origen.pdf', b'%PDF-local')

    assert captured.value.status == 404
    assert 'crear la carpeta' in str(captured.value)


def test_an_unrecognized_drive_failure_shows_the_real_message_not_a_guess(monkeypatch):
    """Un 403 sin una razón de permiso reconocida no debe convertirse en
    "permiso de Editor": eso sería exactamente el mismo error que este arreglo
    corrige, con una razón distinta. Debe mostrarse lo que Drive dijo.
    """
    from controllers import reporte_fotografico_controller as drive_controller

    monkeypatch.setattr(drive_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        drive_controller, 'ensure_ot_category_folder',
        lambda *_a, **_k: {
            'ot_folder_id': 'ot-1', 'ot_folder_name': 'OT_2026-0133',
            'category_folder_id': 'cat-1', 'category_folder_name': 'ORIGEN',
        },
    )

    def subir(*_args, **_kwargs):
        raise _http_error(403, 'rateLimitExceeded', 'User rate limit exceeded.')

    monkeypatch.setattr(drive_controller, 'upload_drive_file', subir)

    with pytest.raises(service.OriginDocumentStorageError) as captured:
        service.store_in_drive('2026-0133', 'origen.pdf', b'%PDF-local')

    assert captured.value.status == 403
    assert 'permiso de Editor' not in str(captured.value)
    assert 'User rate limit exceeded' in str(captured.value)


def test_an_analysis_belongs_to_whoever_uploaded_it(
    app, client, login, ids, admin, migrated_schema, drive,
):
    analisis = _analizar(login('admin'), PDF_REAL.read_bytes()).get_json()['data']
    with app.app_context():
        editor = db.session.get(Usuario, ids['users']['editor'])
        editor.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()

    response = login('editor').post('/api/v1/orders', json=_alta(
        documento_origen={'analisis_id': analisis['id'], 'datos': analisis['propuesta']},
    ))

    assert response.status_code == 410


def test_a_viewer_cannot_analyze(app, login, ids, admin, migrated_schema):
    assert _analizar(login('viewer'), PDF_REAL.read_bytes()).status_code == 403


# --- 9. PDF cargado en una OT existente ---------------------------------------

def test_a_later_pdf_is_compared_and_nothing_is_overwritten_without_choosing(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')
    created = session.post('/api/v1/orders', json=_alta(
        lugar_entrega='TOP SOLUTION', area_responsable='LOGISTICA',
    ))
    assert created.status_code == 201, created.get_json()
    order = created.get_json()['data']

    data = _analizar(session, PDF_REAL.read_bytes(), order_id=order['id']).get_json()['data']

    comparacion = {fila['campo']: fila for fila in data['comparacion']}
    assert comparacion['lugar_entrega']['estado'] == 'IGUAL'
    assert comparacion['area_responsable'] == {
        'campo': 'area_responsable', 'etiqueta': 'Área responsable',
        'actual': 'LOGISTICA', 'detectado': 'PRODUCCION', 'estado': 'DIFERENTE',
    }
    assert comparacion['doc_numero']['estado'] == 'NUEVO'
    # El alta fijó el término original en el 20; el documento dice 13.
    assert comparacion['doc_fecha_termino']['estado'] == 'DIFERENTE'
    with app.app_context():
        # Analizar no cambió nada todavía.
        assert db.session.get(OTOrigen, order['id']).area_responsable == 'LOGISTICA'

    # La persona se queda con su área y acepta lo demás.
    datos = dict(data['propuesta'], area_responsable='LOGISTICA')
    edit = session.patch(f'/api/v1/orders/{order["id"]}', json={
        **_alta(), 'expected_version': order['version'],
        'documento_origen': {'analisis_id': data['id'], 'datos': datos},
    })

    assert edit.status_code == 200, edit.get_json()
    conservados = edit.get_json()['origin_document']['conservados']
    assert conservados == [{
        'campo': 'doc_fecha_termino', 'vigente': '2026-09-20', 'documento': '2026-09-13',
    }]
    origin = edit.get_json()['data']['origin']
    assert origin['area_responsable'] == 'LOGISTICA'
    assert origin['doc_numero'] == '2026-0133'
    assert origin['comp_termino_original'] == '2026-09-20'


def test_confirming_the_document_never_touches_operational_data(
    app, login, ids, admin, migrated_schema, drive,
):
    """Término documental y término real coexisten; el documento no es estado."""
    session = login('admin')
    order = session.post('/api/v1/orders', json=_alta(estado='En Proceso')).get_json()['data']
    with app.app_context():
        ciclo = db.session.get(CatalogoOTV5, order['id'])
        antes = None if ciclo is None else (
            ciclo.fecha_produccion_terminada, ciclo.fecha_cierre,
        )
    data = _analizar(session, PDF_REAL.read_bytes(), order_id=order['id']).get_json()['data']

    edit = session.patch(f'/api/v1/orders/{order["id"]}', json={
        **_alta(estado='En Proceso'), 'expected_version': order['version'],
        'documento_origen': {'analisis_id': data['id'], 'datos': data['propuesta']},
    })

    assert edit.status_code == 200, edit.get_json()
    result = edit.get_json()['data']
    assert result['status'] == 'En Proceso'
    assert result['dates']['start'] == '2026-09-11'
    assert result['dates']['end'] == '2026-09-20'
    assert result['fechas']['fecha_fin_fabricacion_real'] is None
    assert result['fechas']['fecha_termino_documental'] == '2026-09-20'
    with app.app_context():
        ciclo = db.session.get(CatalogoOTV5, order['id'])
        despues = None if ciclo is None else (
            ciclo.fecha_produccion_terminada, ciclo.fecha_cierre,
        )
        assert despues == antes


# --- 10. documento guardado y relacionado por documento_id --------------------

def test_the_pdf_is_stored_once_and_linked_through_documento_id(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')
    contenido = PDF_REAL.read_bytes()
    analisis = _analizar(session, contenido).get_json()['data']

    response = session.post('/api/v1/orders', json=_alta(
        documento_origen={'analisis_id': analisis['id'], 'datos': analisis['propuesta']},
    ))

    assert response.status_code == 201, response.get_json()
    assert drive == [{'ot': '2026-0133', 'nombre': '2026-0133.pdf', 'bytes': contenido}]
    origin = response.get_json()['data']['origin']
    documento = origin['documento']
    assert documento['name'] == '2026-0133.pdf'
    assert documento['preview_url'] == f'/api/seguimiento/documentos/{documento["id"]}/contenido'
    assert origin['documento_cargado_por']
    assert origin['documento_cargado_en'].endswith('Z')
    order_id = _order(app, '2026-0133')
    with app.app_context():
        registro = db.session.get(DocumentoSeguimiento, documento['id'])
        assert registro.ot_id == order_id
        assert registro.categoria == 'origen'
        assert registro.drive_file_id == 'drive-1'
        assert registro.actualizado_por_id == ids['users']['admin']
        assert db.session.get(OTOrigen, order_id).documento_id == registro.id
        # El borrador ya no hace falta.
        assert db.session.get(OTDocumentoAnalisis, analisis['id']) is None


def test_the_origin_pdf_does_not_appear_among_drawings_or_other_documents(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')
    analisis = _analizar(session, PDF_REAL.read_bytes()).get_json()['data']
    order = session.post('/api/v1/orders', json=_alta(
        documento_origen={'analisis_id': analisis['id'], 'datos': analisis['propuesta']},
    )).get_json()['data']

    workspace = session.get(f'/api/v1/orders/{order["id"]}/workspace').get_json()['data']

    listados = [
        documento for documentos in workspace['documents'].values() for documento in documentos
    ]
    assert listados == []


def test_an_order_can_still_be_created_without_a_document(
    app, login, ids, admin, migrated_schema, drive,
):
    session = login('admin')

    response = session.post('/api/v1/orders', json=_alta(doc_numero='2026-0133'))

    assert response.status_code == 201, response.get_json()
    origin = response.get_json()['data']['origin']
    assert origin['doc_numero'] == '2026-0133'
    assert origin['documento'] is None
    assert origin['sub_ot'] == []
    assert drive == []
