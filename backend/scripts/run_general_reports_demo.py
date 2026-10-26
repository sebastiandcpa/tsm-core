"""Run the real app with a NEW disposable example database on loopback only.

No production/local configured database is opened. No credentials or Drive
connection are needed. Stop this process to end the demonstration.
"""
import hashlib
import os
from pathlib import Path
import secrets
import sys
import tempfile
from datetime import date, datetime
from decimal import Decimal

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
demo_folder = Path(tempfile.mkdtemp(prefix='tsm-general-reports-example-'))
os.environ.update(DATABASE_URL='sqlite:///' + str(demo_folder / 'example.sqlite').replace('\\', '/'),
    SECRET_KEY=secrets.token_hex(32), APP_ENV='development', CHECK_DATABASE_ON_STARTUP='False',
    AUTO_REPAIR_PRODUCTION_SCHEMA='False', RATELIMIT_STORAGE_URI='memory://')

from app import app
from db_config import db
from flask import abort, redirect, send_file
from flask_login import login_user
from sqlalchemy import text
from werkzeug.security import generate_password_hash
from models.usuario import Usuario, RolSistema, PermisoSistema
from models.catalogo_ot import CatalogoOT, PrioridadNivel
from models.produccion import (
    PackingList, ComponenteOT, ProcesoProduccion, AvanceElementoProceso, EventoProduccion,
    FotoSeguimientoCaptura,
)
from models.photo_inbox import PhotoInbox
from utils.rbac_catalog import ROLE_SEED
from utils.schema_capabilities import reset_schema_capabilities
from controllers import reporte_fotografico_controller as photo_reports

app.config.update(WTF_CSRF_ENABLED=False, SESSION_COOKIE_SECURE=False, GENERAL_REPORT_DEMO=True,
                  SERVER_NAME=None)
with app.app_context():
    db.create_all()
    db.session.execute(text('CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL PRIMARY KEY)'))
    db.session.execute(text("INSERT INTO alembic_version VALUES ('20261020_0098')"))
    reset_schema_capabilities()
    _, role_name, keys = next(row for row in ROLE_SEED if row[0] == 'produccion_oficina')
    role = RolSistema(clave='produccion_oficina', nombre=role_name,
                      permisos=[PermisoSistema(clave=key, nombre=key) for key in keys])
    user = Usuario(username='demostracion_local', nombre='Producción oficina · EJEMPLO', rol='viewer',
                   activo=True, password_hash=generate_password_hash(secrets.token_hex(24)), roles=[role])
    db.session.add(user)
    db.session.add_all([PrioridadNivel(nivel=n, etiqueta=label, tono=tone) for n, label, tone in
                       [(10, 'Crítica', 'critical'), (20, 'Alta', 'high'), (30, 'Media', 'medium'), (40, 'Normal', 'normal')]])
    processes = [ProcesoProduccion(codigo=code, nombre=name, orden=index, peso_default=0)
                 for index, (code, name) in enumerate([('EJ-HAB', 'Habilitado'), ('EJ-ARM', 'Armado'), ('EJ-SOL', 'Soldadura')])]
    db.session.add_all(processes); db.session.flush()
    for index, project in enumerate(['Soportes de estructura · EJEMPLO', 'Paneles metálicos · EJEMPLO', 'OT sin registros · EJEMPLO']):
        order = CatalogoOT(ot=f'EJEMPLO-{index + 1:03}', cliente='Cliente de demostración', descripcion=project,
            fecha_iniciado=date(2026, 10, 19), fecha_termino=date(2026, 10, 30), estado='En Proceso')
        db.session.add(order); db.session.flush()
        if index == 2:
            continue
        packing = PackingList(ot_id=order.item, nombre='Lote de ejemplo', orden=0)
        db.session.add(packing); db.session.flush()
        component = ComponenteOT(pl_id=packing.id, marca=f'EJ-{index + 1:02}', cantidad=10, descripcion=project)
        db.session.add(component); db.session.flush()
        for stage, process in enumerate(processes):
            progress = AvanceElementoProceso(componente_id=component.id, proceso_id=process.id, orden=stage,
                aplica=True, cantidad_completada=4)
            db.session.add(progress); db.session.flush()
            day = 19 + stage
            db.session.add(EventoProduccion(ot_id=order.item, avance_id=progress.id,
                tipo_evento='PRODUCTION_PROGRESS_RECORDED', cantidad_delta=Decimal('4'),
                motivo='EJEMPLO: registro ilustrativo. Revisar descripción antes de enviar.',
                payload_json={'before': 0, 'after': 4}, usuario_id=user.id, actor_nombre='Operador de EJEMPLO',
                idempotency_key=f'demo-{index}-{stage}', fecha_hora=datetime(2026, 10, day, 15)))
            if stage > 0:
                image_id = f'demo-{order.item}-{stage}'
                photo = FotoSeguimientoCaptura(ot_id=order.item, drive_file_id=image_id,
                    nombre=f'Imagen ilustrativa EJEMPLO {index + 1}-{stage}.webp', orden=stage,
                    fecha_captura=datetime(2026, 10, day, 15))
                db.session.add(photo); db.session.flush()
                db.session.add(PhotoInbox(token=secrets.token_hex(16), sha256=hashlib.sha256(image_id.encode()).hexdigest(),
                    nombre=photo.nombre, mime_type='image/webp', captura=photo.fecha_captura,
                    origen_captura='MANUAL', estado='PUBLICADA', revisar_pendiente=False, almacenada=True,
                    ot_id=order.item, proceso_id=process.id, drive_file_id=image_id, foto_publicada_id=photo.id))
    # Append Habilitado evidence after the existing photos so saved demo
    # selections keep the same published identities across this layout update.
    for index in range(2):
        order = CatalogoOT.query.filter_by(ot=f'EJEMPLO-{index + 1:03}').one()
        image_id = f'demo-{order.item}-0'
        photo = FotoSeguimientoCaptura(ot_id=order.item, drive_file_id=image_id,
            nombre=f'Imagen ilustrativa EJEMPLO {index + 1}-0.webp', orden=0,
            fecha_captura=datetime(2026, 10, 19, 15))
        db.session.add(photo); db.session.flush()
        db.session.add(PhotoInbox(token=secrets.token_hex(16), sha256=hashlib.sha256(image_id.encode()).hexdigest(),
            nombre=photo.nombre, mime_type='image/webp', captura=photo.fecha_captura,
            origen_captura='MANUAL', estado='PUBLICADA', revisar_pendiente=False, almacenada=True,
            ot_id=order.item, proceso_id=processes[0].id, drive_file_id=image_id, foto_publicada_id=photo.id))
    db.session.commit()
    USER_ID = user.id


@app.before_request
def demo_identity():
    login_user(db.session.get(Usuario, USER_ID))


@app.get('/demo-informes')
def demo_entry():
    return redirect('/production/informes-generales?start=2026-10-19&end=2026-10-21')


DEMO_IMAGE = ROOT / 'frontend/public/assets/hero-acero-chispas-ai-1200.webp'


def demo_photo(ot_id, file_id):
    if not file_id.startswith(f'demo-{ot_id}-'):
        abort(404)
    return send_file(DEMO_IMAGE, mimetype='image/webp')


app.view_functions['reporte_bp.api_foto_drive'] = demo_photo
photo_reports.get_drive_service = lambda: object()


def demo_source_image(_service, image_id):
    if not image_id.startswith('demo-'):
        raise ValueError('Esta demostración solo utiliza imágenes de ejemplo.')
    return DEMO_IMAGE.read_bytes(), 'image/webp'


photo_reports.report_source_image = demo_source_image
if __name__ == '__main__':
    print('DEMOSTRACIÓN LOCAL: base nueva y desechable; datos e imágenes de EJEMPLO.', flush=True)
    print('http://127.0.0.1:5086/demo-informes', flush=True)
    app.run(host='127.0.0.1', port=5086, debug=False, use_reloader=False)
