import io
import uuid
import pytest
from db_config import db
from models.photo_inbox import PhotoInbox
from models.produccion import FotoSeguimientoOrigen
from test_photo_inbox import storage, image_bytes, INBOX
from test_production_labor_intervals import plant, payload, create, BASE


def daily_upload(client, *, capture='2026-09-21T09:00:00', color='white', day='2026-09-21'):
    response = client.post(INBOX, data={'file': (io.BytesIO(image_bytes(color)), color+'.png'),
        'personal_ids': '[]', 'captura': capture, 'dia_carpeta': day, 'idempotency_key': uuid.uuid4().hex})
    assert response.status_code == 201, response.get_json()
    return response.get_json()['data']


def identify(client, photos, person, **override):
    values={'fotos':[{'id':p['id'],'version':p['version']} for p in photos],
        'personal_ids':[person], 'idempotency_key':uuid.uuid4().hex, **override}
    return client.post(INBOX+'/identify', json=values), values


def send(client, photos, **override):
    values={'fotos':[{'id':p['id'],'version':p['version'],'tramos':p['tramos']} for p in photos],
        'idempotency_key':uuid.uuid4().hex, 'tipo_envio':'copia', **override}
    return client.post(INBOX+'/send',json=values),values


def test_daily_upload_identify_send_copies_files_and_keeps_original_day(app, client, ids, plant, storage):
    create(client,payload(plant,ids))
    photos=[daily_upload(client,color=color) for color in ['red','blue']]
    assert all(p['estado']=='IDENTIFICAR' and not p['envio_autorizado'] for p in photos)
    file_ids=set(storage.files)
    origin=storage.day_folder(__import__('datetime').date(2026,9,21))
    assert all(f['parent']==origin for f in storage.files.values())
    result, identify_values=identify(client,photos,plant['person'])
    assert result.status_code==200,result.get_json()
    ready=result.get_json()['data']['fotos']
    assert all(p['estado']=='LISTA' and not p['foto_publicada_id'] for p in ready)
    replay=client.post(INBOX+'/identify',json=identify_values)
    assert [p['version'] for p in replay.get_json()['data']['fotos']]==[2,2]
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count()==0
    result,values=send(client,ready)
    assert result.status_code==200,result.get_json()
    assert all(p['estado']=='PUBLICADA' for p in result.get_json()['data']['fotos'])
    assert client.post(INBOX+'/send',json=values).status_code==200
    assert file_ids < set(storage.files)
    assert len(storage.files) == 4
    assert all(storage.files[id]['parent'] == origin for id in file_ids)
    assert all('FOTOGRAFIAS' in storage.files[id]['parent'] for id in set(storage.files) - file_ids)
    day=client.get(INBOX+'?fecha=2026-09-21').get_json()['data']
    assert day['total']==2 and len(day['fotos'])==2
    calendar=client.get(INBOX+'/calendar?mes=2026-09').get_json()['data']['dias']
    assert calendar==[{'fecha':'2026-09-21','total':2,'listas':0,'publicadas':2}]
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count()==2


def test_tareo_arrives_after_identification_only_proposes(app, client, ids, plant, storage):
    photo=daily_upload(client)
    result,_=identify(client,[photo],plant['person'])
    assert result.get_json()['data']['fotos'][0]['estado']=='PENDIENTE'
    create(client,payload(plant,ids))
    current=client.get(INBOX+'?fecha=2026-09-21').get_json()['data']['fotos'][0]
    assert current['estado']=='LISTA' and not current['foto_publicada_id']
    assert all('FOTOGRAFIAS' not in f['parent'] for f in storage.files.values())


def test_folder_day_never_becomes_capture_and_correction_does_not_change_it(app,client,ids,plant,storage):
    create(client,payload(plant,ids))
    photo=daily_upload(client,capture='',day='2026-09-22')
    result,_=identify(client,[photo],plant['person'])
    current=result.get_json()['data']['fotos'][0]
    assert current['captura'] is None and current['estado']=='REVISAR'
    assert current['dia_carpeta']=='2026-09-22'
    response=client.patch(INBOX+f'/{photo["id"]}',json={'personal_ids':[plant['person']],
        'captura':'2026-09-21T09:00:00','version':current['version'],'idempotency_key':uuid.uuid4().hex})
    assert response.get_json()['data']['estado']=='LISTA'
    assert len(client.get(INBOX+'?fecha=2026-09-22').get_json()['data']['fotos'])==1
    assert not client.get(INBOX+'?fecha=2026-09-21').get_json()['data']['fotos']


def test_batch_stale_version_rolls_back_whole_identification(app,client,ids,plant,storage):
    photos=[daily_upload(client,color=c) for c in ['green','pink']]
    result,_=identify(client,[photos[0]],plant['person'])
    assert result.status_code==200
    result,_=identify(client,photos,plant['person'])
    assert result.status_code==409
    with app.app_context():
        untouched=db.session.get(PhotoInbox,photos[1]['id'])
        assert untouched.version==1 and not untouched.participantes


def test_changed_tareo_rejects_stale_destination_before_any_move(app,client,ids,plant,storage):
    interval=create(client,payload(plant,ids))
    photo=daily_upload(client)
    result,_=identify(client,[photo],plant['person'])
    ready=result.get_json()['data']['fotos']
    response=client.patch(BASE+f'/intervals/{interval["id"]}',json=payload(plant,ids,version=1,hora_inicio='10:00',hora_fin='12:00'))
    assert response.status_code==200
    result,_=send(client,ready)
    assert result.status_code==409
    assert all('FOTOGRAFIAS' not in f['parent'] for f in storage.files.values())
    with app.app_context():
        assert not db.session.get(PhotoInbox,photo['id']).envio_autorizado


def test_failed_delivery_retries_once_and_void_returns_daily_folder(app,client,ids,plant,storage):
    interval=create(client,payload(plant,ids))
    photo=daily_upload(client)
    result,_=identify(client,[photo],plant['person'])
    ready=result.get_json()['data']['fotos']
    storage.fail_move=True
    result,values=send(client,ready)
    assert result.status_code==200
    assert result.get_json()['data']['fotos'][0]['estado']=='REINTENTAR'
    storage.fail_move=False
    result=client.post(INBOX+'/send',json=values)
    assert result.get_json()['data']['fotos'][0]['estado']=='PUBLICADA'
    client.post(BASE+f'/intervals/{interval["id"]}/void',json={'version':1,'idempotency_key':uuid.uuid4().hex})
    assert next(iter(storage.files.values()))['parent'].endswith('/21-09-2026')
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count()==0


def test_gallery_pages_eight_photos_with_no_duplicates_and_an_exact_last_page(app, client, ids, plant, storage):
    from datetime import date, datetime, timedelta
    with app.app_context():
        for index in range(18):
            db.session.add(PhotoInbox(token=uuid.uuid4().hex, sha256=uuid.uuid4().hex + uuid.uuid4().hex,
                nombre=f'planta-{index:02}.jpg', mime_type='image/jpeg', origen_captura='unknown',
                dia_carpeta=date(2026, 9, 21), envio_autorizado=False, almacenada=True,
                revisar_pendiente=False, estado='IDENTIFICAR', tramos=[],
                fecha_creacion=datetime(2026, 9, 21, 14) + timedelta(minutes=index)))
        db.session.commit()
    pages = [client.get(INBOX + f'?fecha=2026-09-21&offset={offset}').get_json()['data'] for offset in (0, 8, 16)]
    assert [len(page['fotos']) for page in pages] == [8, 8, 2]
    assert [page['next_offset'] for page in pages] == [8, 16, None]
    assert [page['hay_mas'] for page in pages] == [True, True, False]
    assert all(page['total'] == 18 for page in pages)
    names = [photo['nombre'] for page in pages for photo in page['fotos']]
    assert len(set(names)) == 18
    assert names == [f'planta-{index:02}.jpg' for index in reversed(range(18))]
    again = client.get(INBOX + '?fecha=2026-09-21').get_json()['data']
    assert again['fotos'] == pages[0]['fotos']


def test_calendar_pagination_and_permissions(app,client,ids,plant,storage,login):
    daily_upload(client)
    assert client.get(INBOX+'/calendar?mes=bad').status_code==409
    assert client.get(INBOX+'?fecha=2026-09-21&offset=-1').status_code==409
    assert not client.get(INBOX+'?fecha=2026-09-21&offset=200').get_json()['data']['fotos']
    from models.usuario import Usuario,RolSistema
    with app.app_context():
        user=db.session.get(Usuario,ids['users']['viewer'])
        user.roles=[RolSistema.query.filter_by(clave='comercial').one()]
        db.session.commit()
    login('viewer')
    assert client.get(INBOX+'/calendar?mes=2026-09').status_code==403
    assert client.post(INBOX+'/identify',json={}).status_code==403
    assert client.post(INBOX+'/send',json={}).status_code==403


def test_duplicate_daily_collection_preserves_identification_and_original_day(app,client,ids,plant,storage):
    photo=daily_upload(client)
    result,_=identify(client,[photo],plant['person'])
    duplicate=daily_upload(client,capture='',day='2026-09-22')
    assert duplicate['id']==photo['id']
    assert duplicate['dia_carpeta']=='2026-09-21'
    assert duplicate['personal'][0]['id']==plant['person']
    assert len(storage.files)==1


def test_comercial_release_does_not_enable_unreleased_photo_schema(app):
    from sqlalchemy import text
    from utils.schema_capabilities import get_schema_capabilities, reset_schema_capabilities
    with app.app_context():
        db.session.execute(text('CREATE TABLE IF NOT EXISTS alembic_version (version_num VARCHAR(32) NOT NULL)'))
        db.session.execute(text('DELETE FROM alembic_version'))
        db.session.execute(text("INSERT INTO alembic_version VALUES ('20260930_0078')"))
        db.session.commit()
        reset_schema_capabilities()
        capabilities=get_schema_capabilities()
        assert not capabilities.supports_labor_intervals
        assert not capabilities.supports_photo_inbox
        assert not capabilities.supports_photo_batches
        reset_schema_capabilities()


def test_tareo_change_during_failed_send_requires_fresh_approval(app,client,ids,plant,storage):
    interval=create(client,payload(plant,ids))
    photo=daily_upload(client)
    result,_=identify(client,[photo],plant['person'])
    storage.fail_move=True
    result,values=send(client,result.get_json()['data']['fotos'])
    assert result.get_json()['data']['fotos'][0]['envio_autorizado']
    storage.fail_move=False
    response=client.patch(BASE+f'/intervals/{interval["id"]}',json=payload(plant,ids,version=1,hora_inicio='10:00',hora_fin='12:00'))
    assert response.status_code==200
    current=client.get(INBOX+'?fecha=2026-09-21').get_json()['data']['fotos'][0]
    assert not current['envio_autorizado'] and current['estado']=='PENDIENTE'
    response=client.patch(BASE+f'/intervals/{interval["id"]}',json=payload(plant,ids,version=2))
    assert response.status_code==200
    current=client.get(INBOX+'?fecha=2026-09-21').get_json()['data']['fotos'][0]
    assert current['estado']=='LISTA' and not current['foto_publicada_id']
