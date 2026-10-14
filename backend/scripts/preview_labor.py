"""Local interactive tareo demo. Every row lives in a new disposable SQLite DB.

Run from backend: ../.venv/Scripts/python.exe scripts/preview_labor.py
Open http://127.0.0.1:5186/local-demo. Only the tareo API is enabled.
"""
import os
from pathlib import Path
import sys
import tempfile
from datetime import timedelta
from decimal import Decimal
import uuid

demo_directory = Path(tempfile.mkdtemp(prefix='tsm-labor-demo-'))
demo_database = demo_directory / 'demo.sqlite'
os.environ.update(
    APP_ENV='test', DATABASE_URL=f'sqlite:///{demo_database.as_posix()}',
    SECRET_KEY=uuid.uuid4().hex, CHECK_DATABASE_ON_STARTUP='False',
    RATELIMIT_STORAGE_URI='memory://', AUTO_REPAIR_PRODUCTION_SCHEMA='True',
    SESSION_COOKIE_SECURE='False',
)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from flask import jsonify, redirect, request
from flask_login import login_user, login_required
from alembic.script import ScriptDirectory
from sqlalchemy import text
from werkzeug.security import generate_password_hash

from app import app
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import PersonalProduccion, ProcesoProduccion, PuestoProduccion, PackingList, ComponenteOT, AvanceElementoProcesoV5
from models.usuario import RolSistema, Usuario
from services.production_labor_service import ProductionLaborService
from services.production_labor_intervals import register_interval
from utils.production_schema import ensure_production_storage_schema
from utils.schema_capabilities import reset_schema_capabilities
from utils.plant_time import plant_day
from demo_photo_storage import DemoPhotoStorage
from services.photo_inbox import prepare_upload, store_upload, reconcile_photo

app.config.update(WTF_CSRF_ENABLED=False, SESSION_COOKIE_SECURE=False)
app.config['PHOTO_INBOX_STORAGE_ADAPTER'] = DemoPhotoStorage()

with app.app_context():
    assert db.engine.url.get_backend_name() == 'sqlite'
    assert Path(db.engine.url.database).resolve() == demo_database.resolve()
    db.create_all()
    ensure_production_storage_schema()
    head = ScriptDirectory(str(Path(__file__).resolve().parents[1] / 'migrations')).get_current_head()
    db.session.execute(text('CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)'))
    db.session.execute(text('INSERT INTO alembic_version VALUES (:head)'), {'head': head})
    db.session.commit()

    reset_schema_capabilities()

    role = RolSistema.query.filter_by(clave='produccion_planta').one()
    user = Usuario(username='demo.tareo', nombre='DEMO LOCAL · Datos inventados',
                   rol='editor', activo=True, password_hash=generate_password_hash(uuid.uuid4().hex))
    user.roles = [role, RolSistema.query.filter_by(clave='produccion_oficina').one()]
    position = PuestoProduccion(codigo='DEMO-ARMADOR', nombre='Armador de demostración')
    db.session.add_all([user, position])
    db.session.flush()
    day = plant_day()
    orders = [CatalogoOT(ot=f'DEMO-000{number}', cliente='Cliente ficticio',
                        fecha_iniciado=day, fecha_termino=day + timedelta(days=7),
                        descripcion=description, estado='En Proceso')
              for number, description in [(1, 'Estructura de demostración'), (2, 'Pasarela de demostración')]]
    people = [PersonalProduccion(nombre=name, nombre_clave=name.lower(),
                                 codigo_trabajador=f'DEMO-{number:03d}', linea=line,
                                 puesto_principal_id=position.id, jornal_actual=Decimal('80'),
                                 horas_base_jornal=Decimal('8'), activo=True)
              for number, name, line in [(1, 'Ana Ejemplo', 'TELECOM'),
                                        (2, 'Bruno Muestra', 'TELECOM'),
                                        (3, 'Carla Demostración', 'GRATING')]]
    db.session.add_all([*orders, *people])
    db.session.commit()
    demo_user_id = user.id
    arm = ProcesoProduccion.query.filter_by(codigo='arm').one()
    weld = ProcesoProduccion.query.filter_by(codigo='sol').first() or arm
    demo_elements = []
    for number, name in [(1, 'Estructura principal'), (2, 'Pasarela')]:
        packing = PackingList(ot_id=orders[0].item, nombre='PL ' + name, orden=number)
        db.session.add(packing); db.session.flush()
        component = ComponenteOT(pl_id=packing.id, marca=f'DEMO-M{number}', cantidad=4,
            categoria='FABRICACION', descripcion=name)
        db.session.add(component); db.session.flush()
        progress = AvanceElementoProcesoV5(componente_id=component.id, proceso_id=arm.id,
            orden=1, aplica=True, cantidad_completada=0, estado='LISTO')
        db.session.add(progress); db.session.flush()
        demo_elements.append({'id': progress.id, 'label': f'{packing.nombre} · {component.marca} · Armado'})
    db.session.commit()

    def values(person, order, process, hours):
        return {'personal_id': person.id, 'ot_id': order.item, 'proceso_id': process.id,
                'fecha_trabajo': day.isoformat(), 'horas_trabajadas': hours,
                'idempotency_key': uuid.uuid4().hex}

    ProductionLaborService.register_day_hours(values(people[0], orders[0], arm, '2'), actor_id=user.id)
    for person, order, process, start, end, hours in [
        (people[0], orders[0], arm, '08:00', '10:00', '2'),
        (people[0], orders[1], arm, '10:00', '12:00', '2'),
        (people[1], orders[0], arm, '08:00', '12:00', '4'),
        (people[1], orders[0], weld, '13:00', '16:00', '3'),
    ]:
        register_interval({**values(person, order, process, hours),
                           'hora_inicio': start, 'hora_fin': end, 'fin_dia_siguiente': False}, actor_id=user.id)
    db.session.commit()
    # Existing illustrative AI assets are reused unchanged, never real evidence.
    media = Path(__file__).resolve().parents[2] / 'frontend/src/features/landing/media'
    for label, clock, tagged, asset in [
        ('Ejemplo 01 - Armado', '08:30', [people[0].id], 'plancha-cuerpo-proceso-ai.webp'),
        ('Ejemplo 02 - Espera Carla', '09:00', [people[2].id], 'componentes-torre-ruta-ai.webp'),
        ('Ejemplo 03 - Destinos distintos', '10:30', [people[0].id, people[1].id], 'torre-ventada-ai.webp'),
    ]:
        content = (media / asset).read_bytes()
        capture = day.isoformat() + 'T' + clock + ':00'
        photo = prepare_upload(label + '.webp', content, {
            'personal_ids': tagged, 'captura': capture, 'dia_carpeta': day.isoformat(), 'idempotency_key': uuid.uuid4().hex,
        }, actor_id=user.id)
        photo_id = photo.id
        db.session.commit()
        store_upload(photo_id, content)
        reconcile_photo(photo_id, actor_id=user.id)



def demo_scope():
    # Keep navigation in this demo and prevent access to integrations.
    path = request.path
    if path.startswith('/api/') and not path.startswith((
        '/api/v1/production/labor', '/api/v1/production/photo-inbox', '/api/v1/auth/me',
        '/api/v1/notifications', '/api/v1/onboarding',
        '/api/v1/production/progress/', '/api/v1/production/personnel', '/api/v1/production/local-demo',
    )):
        return jsonify({'error': {'code': 'LOCAL_DEMO', 'message': 'Esta demostración contiene únicamente el tareo con datos inventados.'}}), 403
    if not path.startswith(('/api/', '/assets/', '/static/')) and path not in {'/labor', '/labor/photos', '/labor/history', '/production/local-demo', '/local-demo', '/favicon.ico'}:
        return redirect('/labor')


app.before_request_funcs.setdefault(None, []).insert(0, demo_scope)


@app.get('/api/v1/production/local-demo')
@login_required
def demo_production_elements():
    return jsonify({'data': demo_elements})


@app.get('/production/local-demo')
def demo_production_page():
    return app.view_functions['index']()


@app.get('/local-demo')
def open_demo():
    login_user(db.session.get(Usuario, demo_user_id), fresh=True)
    return redirect('/labor')


print(f'Invented data only: {demo_database}', flush=True)
print('Open http://127.0.0.1:5186/local-demo', flush=True)
app.run(host='127.0.0.1', port=5186, debug=False, use_reloader=False)
