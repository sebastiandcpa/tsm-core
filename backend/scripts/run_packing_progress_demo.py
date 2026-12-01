"""Exercise the normal Avance and shared pages on a disposable local database."""
import argparse
from datetime import timedelta
from decimal import Decimal
from io import BytesIO
import os
from pathlib import Path
import secrets
import sys
import tempfile


ROOT = Path(__file__).resolve().parents[2]
ORDER_CODE = '2026-0998'


def main(port, check):
    sys.path.insert(0, str(ROOT / 'backend'))
    with tempfile.TemporaryDirectory(prefix='tsm-avance-demo-') as folder:
        url = f"sqlite:///{(Path(folder) / 'demo.sqlite').as_posix()}"
        os.environ.update(DATABASE_URL=url, MIGRATIONS_DATABASE_URL=url, APP_ENV='test',
                          PYTHON_DOTENV_DISABLED='1', SECRET_KEY=secrets.token_hex(32),
                          CHECK_DATABASE_ON_STARTUP='False', AUTO_REPAIR_PRODUCTION_SCHEMA='False',
                          RATELIMIT_STORAGE_URI='memory://')

        from app import app
        from db_config import db
        from flask import redirect, send_file
        from flask_login import login_user
        from models.catalogo_ot import CatalogoOT, PrioridadNivel
        from models.produccion import ComponenteOT, PackingList, PersonalProduccion, ProcesoProduccion
        from models.usuario import PermisoSistema, RolSistema, Usuario
        from openpyxl import Workbook
        from services import auth_sessions
        from services import order_progress_access
        from services.packing_progress_service import execute
        from services.packing_progress_sharing import manage
        from sqlalchemy import text
        from utils.plant_time import plant_day
        from utils.rbac_catalog import ROLE_SEED
        from utils.schema_capabilities import reset_schema_capabilities
        from werkzeug.security import generate_password_hash

        app.config.update(SERVER_NAME=None, SESSION_COOKIE_SECURE=False)
        with app.app_context():
            db.create_all()
            db.session.execute(text('CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL PRIMARY KEY)'))
            db.session.execute(text("INSERT INTO alembic_version VALUES ('20261130_0103')"))
            db.session.commit()
            reset_schema_capabilities()
            seeds = {key: (name, permissions) for key, name, permissions in ROLE_SEED}
            catalog = {}

            def permissions_for(keys):
                return [catalog.setdefault(key, PermisoSistema(clave=key, nombre=key)) for key in keys]

            role_name, permissions = seeds['produccion_oficina']
            role = RolSistema(clave='produccion_oficina', nombre=role_name,
                              permisos=permissions_for((*permissions, 'audit.view')))
            user = Usuario(username='avance-demo', nombre='Oficina · Demo', rol='viewer', activo=True,
                           password_hash=generate_password_hash(secrets.token_hex(24)), roles=[role])
            # Encargado de planta: llena el avance diario desde el celular, sin gestionar producción.
            plant_name, plant_permissions = seeds['produccion_planta']
            plant_role = RolSistema(clave='produccion_planta', nombre=plant_name, permisos=permissions_for(plant_permissions))
            plant_user = Usuario(username='planta-demo', nombre='Planta · Demo', rol='viewer', activo=True,
                                 password_hash=generate_password_hash(secrets.token_hex(24)), roles=[plant_role])
            admin_name, admin_permissions = seeds['administrador_sistema']
            admin_role = RolSistema(clave='administrador_sistema', nombre=admin_name, permisos=permissions_for(admin_permissions))
            admin_user = Usuario(username='admin-demo', nombre='Administrador · Demo', rol='viewer', activo=True,
                                 password_hash=generate_password_hash(secrets.token_hex(24)), roles=[admin_role])
            today = plant_day()
            first = today - timedelta(days=2)
            order = CatalogoOT(ot=ORDER_CODE, cliente='Cliente demo', descripcion='Fabricación de 10 mástiles · Demo',
                              fecha_iniciado=first, fecha_termino=today + timedelta(days=7), estado='En Proceso')
            db.session.add_all([user, plant_user, admin_user, order, PrioridadNivel(nivel=30, etiqueta='Media', tono='medium'),
                ProcesoProduccion(codigo='hab', nombre='Habilitado', orden=0, peso_default=100),
                PersonalProduccion(nombre='Operario de demostración', nombre_clave='operario de demostracion')])
            db.session.flush()
            working = PackingList(ot_id=order.item, nombre='10 mástiles · Avance de prueba', orden=0)
            empty = PackingList(ot_id=order.item, nombre='Packing vacío para importar', orden=1)
            db.session.add_all([working, empty])
            db.session.flush()
            samples = [
                ComponenteOT(pl_id=working.id, marca='MA-01', descripcion='Base de mástil', ubicacion='Mástil', cantidad=20,
                             peso_total_kg=Decimal('326.1000'), peso_unitario_kg=Decimal('16.30')),
                ComponenteOT(pl_id=working.id, marca='SO-02', descripcion='Soporte de montaje', ubicacion='Soportes', cantidad=30,
                             peso_total_kg=Decimal('105.75')),
                ComponenteOT(pl_id=working.id, marca='PL-03', descripcion='Placa de fijación', ubicacion='Soportes', cantidad=10),
                ComponenteOT(pl_id=working.id, marca='PE-04', descripcion='Pernos de almacén', cantidad=40, tipo='perneria',
                             categoria='PERNERIA', peso_total_kg=Decimal('8.5')),
            ]
            db.session.add_all(samples)
            db.session.flush()
            user_id, plant_user_id, order_id, working_id = user.id, plant_user.id, order.item, working.id
            admin_user_id = admin_user.id
            days = [first, first + timedelta(days=1)]
            for version, day in enumerate(days):
                moves = [
                    {'id': str(samples[0].id), 'from': 'pending', 'to': 'enabled', 'quantity': 8},
                    {'id': str(samples[0].id), 'from': 'enabled', 'to': 'ready', 'quantity': 8},
                    {'id': str(samples[0].id), 'from': 'process', 'to': 'ready', 'quantity': 8},
                ] if version else None
                execute(order_id, working.id, dict(action='save' if version else 'initialize', confirmed=True,
                    expected_version=version, packing_version=working.version, date=day.isoformat(),
                    retry_key=secrets.token_hex(16), rows=[dict(id=str(samples[1].id), counts=dict(process=12, enabled=8, pending=10))]
                    if version else [dict(id=str(samples[3].id), included=False),
                                     dict(id=str(samples[0].id), counts=dict(process=8, pending=12))]),
                    user, journal_moves=moves)
            plant_token = manage(order_id, working.id, dict(action='create', mode='plant', label='Encargado de prueba'), user)
            order_progress_access.manage(order_id, {'action': 'save', 'names': ['Juan', 'María', 'Julián']}, user)
            db.session.commit()
            order_token = order_progress_access.settings(order_id)['token']

        @app.get('/demo-avance')
        def entry():
            user = db.session.get(Usuario, user_id)
            auth_sessions.start(user, verified_fingerprint=auth_sessions.credential_fingerprint(user))
            login_user(user)
            return redirect(f'/production/orders/{order_id}')

        @app.get('/demo-avance/operario')
        def plant_user_entry():
            plant = db.session.get(Usuario, plant_user_id)
            auth_sessions.start(plant, verified_fingerprint=auth_sessions.credential_fingerprint(plant))
            login_user(plant)
            return redirect(f'/production/orders/{order_id}')

        @app.get('/demo-avance/admin')
        def admin_entry():
            admin = db.session.get(Usuario, admin_user_id)
            auth_sessions.start(admin, verified_fingerprint=auth_sessions.credential_fingerprint(admin))
            login_user(admin)
            return redirect(f'/production/orders/{order_id}')

        @app.get('/demo-avance/planta')
        def plant_entry():
            return redirect(f'/avance-compartido#{plant_token}')

        @app.get('/demo-avance/cliente')
        def customer_entry():
            return redirect(f'/o#{order_token}')

        @app.get('/demo-avance/packing-list.xlsx')
        def workbook():
            book = Workbook()
            sheet = book.active
            sheet.title = 'Packing List'
            sheet.append([f'OT {ORDER_CODE}'])
            sheet.append(['Marca', 'Descripción', 'Ubicación', 'Perfil', 'Material', 'Cantidad', 'Peso U.', 'Peso T.'])
            sheet.append(['MA-01', 'Base de mástil', 'Mástil', 'PL 12', 'A36', 2, 16.30, 32.61])
            sheet.append(['SO-02', 'Soporte de montaje', 'Soportes', 'L 50', 'A36', 3, 3.53, 10.575])
            sheet.append(['PL-03', 'Placa de fijación', 'Soportes', 'PL 6', 'A36', 1, None, None])
            content = BytesIO()
            book.save(content)
            content.seek(0)
            return send_file(content, as_attachment=True, download_name=f'Packing List OT {ORDER_CODE}.xlsx',
                             mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

        try:
            if check:
                with app.test_client() as client:
                    assert client.get('/demo-avance', follow_redirects=True).status_code == 200
                    base = f'/api/v1/production/orders/{order_id}'
                    assert client.get(base).status_code == 200
                    packing = client.get(f'{base}/packing-lists/{working_id}/avance').json['data']
                    assert packing['summary']['quantity'] == 60
                    assert not packing['reconciliation'], packing['reconciliation']
                    assert client.get('/demo-avance/packing-list.xlsx').data.startswith(b'PK')
                    assert client.get('/demo-avance/planta', follow_redirects=True).status_code == 200
                    assert client.get('/demo-avance/operario', follow_redirects=True).status_code == 200
                    assert client.get('/demo-avance/admin', follow_redirects=True).status_code == 200
                    assert client.get('/demo-avance/cliente', follow_redirects=True).status_code == 200
                with app.test_client() as plant:
                    shared = '/api/v1/shared/packing-progress'
                    access = {'Authorization': f'Bearer {plant_token}'}
                    response = plant.get(shared, headers=access)
                    assert response.status_code == 200 and response.json['data']['can_edit']
                    data = response.json['data']
                    row = next(row for row in data['rows'] if row['code'] == 'MA-01')
                    moved = plant.post(shared, headers=access, json=dict(action='move', expected_version=data['version'],
                        packing_version=data['packing_version'], retry_key=secrets.token_hex(16),
                        move={'id': row['id'], 'from': 'pending', 'to': 'enabled', 'quantity': 2}))
                    assert moved.status_code == 200
                    moved = plant.post(shared, headers=access, json=dict(action='move', expected_version=moved.json['data']['version'],
                        packing_version=data['packing_version'], retry_key=secrets.token_hex(16),
                        move={'id': row['id'], 'from': 'enabled', 'to': 'ready', 'quantity': 2}))
                    assert moved.status_code == 200
                    row = next(row for row in moved.json['data']['rows'] if row['code'] == 'MA-01')
                    assert (row['counts']['ready'], row['counts']['pending']) == (18, 2)
                with app.test_client() as customer:
                    url = '/api/v1/shared/order-progress'
                    invitation = {'X-OT-Invitation': order_token}
                    assert customer.get(url, headers=invitation).status_code == 401
                    assert customer.post(url + '/session', headers=invitation, json={'name': 'Pedro'}).status_code == 403
                    login = customer.post(url + '/session', headers=invitation, json={'name': 'Juan'})
                    assert login.status_code == 201
                    view = customer.get(url, headers=invitation)
                    assert view.json['data']['progress']['summary']['states']['ready']['quantity'] == 18
                print('Demo verificada: OT, packing de muestra, descarga de Excel y página de enlaces.')
            else:
                app.run(host='127.0.0.1', port=port, debug=False)
        finally:
            with app.app_context():
                db.engine.dispose()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=5076)
    parser.add_argument('--check', action='store_true', help='Verifica la demo sin abrir un puerto.')
    args = parser.parse_args()
    main(args.port, args.check)
