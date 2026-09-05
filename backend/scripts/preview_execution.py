"""Disposable local UI verification: never loads the configured application DB.

Run from backend: ../.venv/Scripts/python.exe scripts/preview_execution.py
Only synthetic data; local login qa.execution / qa-execution-only.
"""
import os
from pathlib import Path
import sys
import tempfile
from datetime import date

preview_directory = Path(tempfile.mkdtemp(prefix='tsm-execution-preview-'))
preview_database = preview_directory / 'preview.sqlite'
os.environ.update(APP_ENV='test', DATABASE_URL=f'sqlite:///{preview_database.as_posix()}',
                  SECRET_KEY='disposable-execution-preview', CHECK_DATABASE_ON_STARTUP='False',
                  RATELIMIT_STORAGE_URI='memory://')
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import app
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import PackingList, ComponenteOT, PersonalProduccion, AvanceElementoProcesoV5, ProcesoProduccionV5
from models.usuario import Usuario
from utils.production_schema import ensure_production_storage_schema
from utils.schema_capabilities import reset_schema_capabilities
from sqlalchemy import text
from werkzeug.security import generate_password_hash

with app.app_context():
    assert db.engine.url.get_backend_name() == 'sqlite'
    assert Path(db.engine.url.database).resolve() == preview_database.resolve()
    db.create_all()
    ensure_production_storage_schema()
    db.session.execute(text('CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)'))
    db.session.execute(text("INSERT INTO alembic_version VALUES ('20260830_0025')"))
    db.session.add(Usuario(username='qa.execution', nombre='Oficina · PRUEBA LOCAL', rol='editor',
                           activo=True, password_hash=generate_password_hash('qa-execution-only')))
    order = CatalogoOT(ot='QA-LOCAL', cliente='Datos sintéticos', fecha_iniciado=date.today(), fecha_termino=date.today(), descripcion='Verificación de ejecución, no es una OT real', estado='En Proceso')
    db.session.add(order)
    db.session.flush()
    packing = PackingList(ot_id=order.item, nombre='Lote de prueba', orden=0)
    db.session.add(packing)
    db.session.flush()
    component = ComponenteOT(pl_id=packing.id, marca='QA-001', cantidad=10, descripcion='Elemento de prueba', categoria='FABRICACION', peso_unitario_kg=2)
    db.session.add(component)
    db.session.flush()
    process = ProcesoProduccionV5.query.filter_by(codigo='hab').one()
    db.session.add(AvanceElementoProcesoV5(componente_id=component.id, proceso_id=process.id,
                                          orden=0, aplica=True, cantidad_completada=0, estado='LISTO'))
    db.session.add(PersonalProduccion(nombre='Operario de prueba', nombre_clave='operario de prueba', activo=True))
    db.session.commit()
    reset_schema_capabilities()

print(f'Disposable SQLite preview: {preview_database}', flush=True)
app.run(host='127.0.0.1', port=5182, debug=False, use_reloader=False)
