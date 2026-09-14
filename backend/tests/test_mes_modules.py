from sqlalchemy import inspect, select
from sqlalchemy.dialects import postgresql

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import ComponenteOT, MovimientoAlmacen, PackingList
from models.usuario import RolSistema, Usuario
from read_models.production_order_read_model import get_production_order_workspace
from utils.production_schema import ensure_production_storage_schema


def test_dashboard_api_exposes_operational_data_without_fake_modules(client, login):
    # Producción Planta dejó de ver el Dashboard en la matriz de acceso; el
    # contenido del endpoint se comprueba con un rol que sí lo tiene.
    login('editor')

    dashboard = client.get('/api/v1/dashboard')
    assert dashboard.status_code == 200
    assert dashboard.get_json()['data']['summary']['active_orders'] == 1
    assert len(dashboard.get_json()['data']['operations']['orders']) == 1

    summary = client.get('/api/mes/dashboard/resumen')
    operations = client.get('/api/mes/dashboard/operacion')
    assert summary.status_code == 200
    assert operations.status_code == 200
    assert summary.get_json()['active_orders'] == 1
    assert len(operations.get_json()['orders']) == 1

    planning = client.get('/mes/modulo/planeamiento')
    assert planning.status_code == 404  # Retired placeholder is not a working domain.


def test_production_progress_endpoint_exposes_canonical_summary(client, login, ids):
    login('editor')

    response = client.get(f"/api/produccion/ot/{ids['ot']}/avance")

    assert response.status_code == 200
    assert response.get_json() == {
        'success': True,
        'summary': {
            'progress': 0.0,
            'total_weight_kg': 0.0,
            'advanced_weight_kg': 0.0,
            'unweighted_components': 1,
        },
    }


def test_production_workspace_locates_progress_issues_across_all_packing_lists(
    app, ids,
):
    with app.app_context():
        secondary = PackingList(
            ot_id=ids['ot'], nombre='PL SECUNDARIA', orden=2,
        )
        db.session.add(secondary)
        db.session.flush()
        db.session.add(ComponenteOT(
            pl_id=secondary.id,
            marca='SIN-PESO-02',
            cantidad=2,
            descripcion='Elemento incompleto fuera del lote seleccionado',
            longitud='1000',
            tipo='fabricacion',
            estado_suministro='No requerido',
        ))
        db.session.commit()

        workspace = get_production_order_workspace(
            ids['ot'], ids['packing_list']
        )

        issue = next(
            item for item in workspace['progress_issues']
            if item['component_code'] == 'SIN-PESO-02'
        )
        assert issue['packing_list_name'] == 'PL SECUNDARIA'
        assert issue['missing_weight'] is True
        assert issue['missing_processes']
        assert workspace['summary']['integrity_issues'] == len(
            workspace['progress_issues']
        )


def test_dashboard_normalizes_finished_state_and_excludes_it(
        app,
        client,
        login,
        ids,
):
    with app.app_context():
        work_order = db.session.get(CatalogoOT, ids['ot'])
        work_order.estado = '  TERMINADO  '
        db.session.commit()

    login('viewer')
    summary = client.get('/api/mes/dashboard/resumen').get_json()
    operations = client.get('/api/mes/dashboard/operacion').get_json()

    assert summary['active_orders'] == 0
    assert operations['orders'] == []


def test_dashboard_excludes_orders_that_have_not_started(
        app,
        client,
        login,
        ids,
):
    with app.app_context():
        work_order = db.session.get(CatalogoOT, ids['ot'])
        work_order.estado = 'No Empezado'
        db.session.commit()

    login('viewer')
    summary = client.get('/api/mes/dashboard/resumen').get_json()
    operations = client.get('/api/mes/dashboard/operacion').get_json()

    assert summary['active_orders'] == 0
    assert operations['orders'] == []
    assert operations['processes'] == []
    assert operations['supplies'] == []


def test_profile_returns_own_identity_without_operational_or_sensitive_data(client, login):
    login('admin')

    response = client.get('/api/v1/profile')

    assert response.status_code == 200
    assert response.get_json()['data']['username'] == 'admin'
    assert set(response.get_json()['data']) == {'id', 'nombre', 'username', 'roles', 'activo'}


def test_runtime_schema_keeps_unregistered_progress_nullable(app):
    with app.app_context():
        ensure_production_storage_schema()
        inspector = inspect(db.engine)
        component_columns = {
            column['name']: column
            for column in inspector.get_columns('componentes_ot')
        }
        for column_name in (
            'hab_real', 'arm_real', 'sol_real', 'lim_real',
            'lib_real', 'gal_real', 'are_real', 'pin_real',
        ):
            assert component_columns[column_name]['nullable'] is True

        process_columns = {
            column['name']: column
            for column in inspector.get_columns('avance_elemento_proceso')
        }
        assert process_columns['cantidad_completada']['nullable'] is True


def test_component_row_lock_never_locks_optional_route_join():
    statement = (
        select(ComponenteOT)
        .where(ComponenteOT.id == 10)
        .with_for_update(of=ComponenteOT)
    )
    sql = str(statement.compile(dialect=postgresql.dialect()))

    assert 'LEFT OUTER JOIN' not in sql.upper()
    assert 'FOR UPDATE OF componentes_ot' in sql


def test_warehouse_uses_only_fasteners_and_updates_state(
        app,
        client,
        login,
        ids,
):
    with app.app_context():
        ensure_production_storage_schema()
        packing_list = db.session.get(PackingList, ids['packing_list'])
        supply = ComponenteOT(
            pl_id=packing_list.id,
            marca='P-TEMP-01',
            cantidad=12,
            descripcion='Pernos de template',
            categoria='PERNERIA',
            subcategoria='TEMPLATE',
            unidad='UND',
            tipo='p_template',
            estado_suministro='Pendiente',
        )
        db.session.add(supply)
        db.session.add(ComponenteOT(
            pl_id=packing_list.id,
            marca='S-CORTE-01',
            cantidad=5,
            descripcion='Disco de corte de producción',
            categoria='SUMINISTRO',
            subcategoria='CONSUMIBLE',
            unidad='UND',
            tipo='suministro',
            estado_suministro='Pendiente',
        ))
        editor = Usuario.query.filter_by(username='editor').one()
        editor.roles.append(RolSistema.query.filter_by(clave='almacen').one())
        db.session.commit()
        supply_id = supply.id

    login('editor')
    catalog = client.get('/api/v1/warehouse/orders')
    assert catalog.status_code == 200
    assert len(catalog.get_json()['data']) == 1

    production_components = client.get(
        f"/api/produccion/componentes/{ids['packing_list']}"
    )
    assert production_components.status_code == 200
    production_codes = {
        component['marca'] for component in production_components.get_json()
    }
    assert 'P-TEMP-01' not in production_codes
    assert 'S-CORTE-01' not in production_codes

    page = client.get(f"/api/v1/warehouse/orders/{ids['ot']}/supplies")
    assert page.status_code == 200
    supplies = page.get_json()['data']['supplies']
    assert [item['code'] for item in supplies] == ['P-TEMP-01']
    assert supplies[0]['description'] == 'Pernos de template'

    message = client.post(
        '/api/mensajes/enviar',
        json={
            'ot_id': ids['ot'],
            'mensaje': 'Pernería disponible para producción',
        },
    )
    assert message.status_code == 200, message.get_json()
    shared_messages = client.get(f"/api/mensajes/{ids['ot']}")
    assert shared_messages.status_code == 200
    assert any(
        row['mensaje'] == 'Pernería disponible para producción'
        for row in shared_messages.get_json()
    )

    response = client.put(
        f'/api/mes/almacen/componentes/{supply_id}/estado',
        json={'estado': 'En almacén', 'expected_version': supplies[0]['pl_version']},
    )
    assert response.status_code == 200, response.get_json()
    assert response.get_json()['estado'] == 'En almacén'
    assert response.get_json()['kpis']['progress'] == 75.0

    with app.app_context():
        assert db.session.get(ComponenteOT, supply_id).estado_suministro == 'En almacén'
        movement = MovimientoAlmacen.query.filter_by(
            componente_id=supply_id,
        ).one()
        assert movement.estado_anterior == 'Pendiente'
        assert movement.estado_nuevo == 'En almacén'


def test_warehouse_role_can_write_shared_ot_messages():
    from utils.rbac_catalog import ROLE_SEED

    warehouse_role = next(role for role in ROLE_SEED if role[0] == 'almacen')
    assert 'messages.view' in warehouse_role[2]
    assert 'messages.write' in warehouse_role[2]


def test_message_keeps_the_author_name_snapshot_after_account_rename(
    app, client, login, ids,
):
    """La firma histórica no se resuelve desde el nombre actual del perfil."""
    from db_config import db
    from models.usuario import Usuario

    editor = login('editor')
    created = editor.post('/api/mensajes/enviar', json={
        'ot_id': ids['ot'], 'mensaje': 'Luis debe arreglar eso',
    })
    assert created.status_code == 200
    message = created.get_json()['mensaje']
    original_name = message['usuario_nombre']

    with app.app_context():
        user = db.session.get(Usuario, ids['users']['editor'])
        user.nombre = 'Luis'
        db.session.commit()

    listed = editor.get(f"/api/mensajes/{ids['ot']}")
    assert listed.status_code == 200
    persisted = next(row for row in listed.get_json() if row['id'] == message['id'])
    assert persisted['usuario_nombre'] == original_name
    assert persisted['usuario_nombre'] != 'Luis'


def test_message_delete_respects_authorship_and_audit(client, login, ids):
    """Retirar un mensaje: sólo manuales, y sólo los propios salvo admin."""
    from db_config import db
    from models.produccion import BitacoraOT

    editor = login('editor')
    created = editor.post('/api/mensajes/enviar', json={
        'ot_id': ids['ot'], 'mensaje': 'Mensaje del editor',
    })
    assert created.status_code == 200
    message_id = created.get_json()['mensaje']['id']

    # Un evento de auditoría nunca se borra desde Mensajes.
    with client.application.app_context():
        audit = BitacoraOT(
            ot_id=ids['ot'], usuario_id=ids['users']['editor'],
            usuario_nombre='Editor', mensaje='Evento de auditoría', tipo='audit',
        )
        db.session.add(audit)
        db.session.commit()
        audit_id = audit.id

    assert editor.delete(f'/api/mensajes/eliminar/{audit_id}').status_code == 403

    # Otro usuario con messages.write no puede borrar lo ajeno.
    viewer = login('viewer')
    assert viewer.delete(f'/api/mensajes/eliminar/{message_id}').status_code in (403,)

    # El autor sí retira lo suyo.
    editor = login('editor')
    removed = editor.delete(f'/api/mensajes/eliminar/{message_id}')
    assert removed.status_code == 200
    assert removed.get_json()['success'] is True

    with client.application.app_context():
        assert db.session.get(BitacoraOT, message_id) is None
        # La auditoría sigue intacta.
        assert db.session.get(BitacoraOT, audit_id) is not None


def test_message_delete_is_author_only(client, login, ids):
    """Nadie retira la conversación de otro, ni siquiera un administrador.

    En TSM Core los mensajes pertenecen a los roles operativos:
    `administrador_sistema` no tiene `messages.write`, así que una vía de
    moderación sería inalcanzable además de indeseable.
    """
    from db_config import db
    from models.produccion import BitacoraOT

    editor = login('editor')
    created = editor.post('/api/mensajes/enviar', json={
        'ot_id': ids['ot'], 'mensaje': 'Mensaje a moderar',
    })
    message_id = created.get_json()['mensaje']['id']

    admin = login('admin')
    assert admin.delete(f'/api/mensajes/eliminar/{message_id}').status_code == 403
    with client.application.app_context():
        assert db.session.get(BitacoraOT, message_id) is not None


# --- Almacén: catálogo paginado ---------------------------------------------

def _seed_warehouse_catalog(app, ids, *, orders):
    """Crea ``orders`` OT extra, cada una con una línea de pernería."""
    from datetime import date

    with app.app_context():
        for index in range(orders):
            work_order = CatalogoOT(
                ot=f'2026-W{index:03d}',
                cliente=f'CLIENTE {index % 3}',
                descripcion='Estructura de prueba',
                fecha_iniciado=date(2026, 1, 1),
                estado='En Proceso',
            )
            db.session.add(work_order)
            db.session.flush()
            packing_list = PackingList(
                ot_id=work_order.item, nombre='PL-01', orden=0,
            )
            db.session.add(packing_list)
            db.session.flush()
            db.session.add(ComponenteOT(
                pl_id=packing_list.id,
                marca=f'PERNO-{index:03d}',
                cantidad=10,
                descripcion='Perno estructural',
                categoria='PERNERIA',
                unidad='UND',
                tipo='suministro',
                estado_suministro='Pendiente',
            ))
        db.session.commit()


def _grant_warehouse(app, ids):
    with app.app_context():
        # El catálogo RBAC lo siembra la reparación de esquema, igual que en
        # el resto de pruebas de este módulo; sin ella el rol no existe aún.
        ensure_production_storage_schema()
        editor = Usuario.query.filter_by(username='editor').one()
        role = RolSistema.query.filter_by(clave='almacen').one()
        if role not in editor.roles:
            editor.roles.append(role)
        db.session.commit()


def test_warehouse_catalog_is_paginated_without_losing_any_order(
    app, client, ids, login,
):
    """Recorrer las páginas devuelve el catálogo entero, sin huecos ni repetidos."""
    _grant_warehouse(app, ids)
    _seed_warehouse_catalog(app, ids, orders=30)
    login('editor')

    first = client.get('/api/v1/warehouse/orders?page=1&page_size=10')
    assert first.status_code == 200, first.get_json()
    body = first.get_json()
    assert len(body['data']) == 10
    assert body['meta']['page_size'] == 10
    assert body['meta']['total_pages'] == body['meta']['total'] // 10 + (
        1 if body['meta']['total'] % 10 else 0
    )

    seen = []
    for page in range(1, body['meta']['total_pages'] + 1):
        chunk = client.get(f'/api/v1/warehouse/orders?page={page}&page_size=10')
        assert chunk.status_code == 200
        seen.extend(row['ot_id'] for row in chunk.get_json()['data'])

    assert len(seen) == body['meta']['total']
    assert len(set(seen)) == len(seen), 'una OT apareció en dos páginas'


def test_warehouse_totals_and_facets_describe_the_whole_catalog(
    app, client, ids, login,
):
    """El resumen y los contadores no pueden encogerse al paginar.

    Son las tarjetas superiores y el contador de cada pestaña: si se calculan
    sobre la página, cambian de valor cada vez que alguien avanza, que es
    precisamente la cifra falsa que la paginación no debe introducir.
    """
    _grant_warehouse(app, ids)
    _seed_warehouse_catalog(app, ids, orders=30)
    login('editor')

    narrow = client.get('/api/v1/warehouse/orders?page=1&page_size=5').get_json()
    wide = client.get('/api/v1/warehouse/orders?page=1&page_size=100').get_json()

    assert len(narrow['data']) == 5
    assert narrow['summary'] == wide['summary']
    assert narrow['facets'] == wide['facets']
    assert narrow['meta']['catalog_total'] == wide['meta']['catalog_total']
    # Y coinciden con lo que se obtiene sumando el catálogo completo.
    assert sum(narrow['facets']['states'].values()) == narrow['meta']['catalog_total']
    assert narrow['summary']['requirements'] == sum(
        row['requirements'] for row in wide['data']
    )


def test_warehouse_search_and_state_filter_run_over_the_whole_catalog(
    app, client, ids, login,
):
    """Buscar en la página 1 debe encontrar una OT que vive en la página 3."""
    _grant_warehouse(app, ids)
    _seed_warehouse_catalog(app, ids, orders=30)
    login('editor')

    found = client.get('/api/v1/warehouse/orders?page=1&page_size=5&search=2026-W027')
    assert found.status_code == 200
    rows = found.get_json()['data']
    assert [row['ot'] for row in rows] == ['2026-W027']
    # Los contadores siguen describiendo el catálogo, no el resultado.
    assert found.get_json()['meta']['catalog_total'] > 1
    assert found.get_json()['meta']['total'] == 1

    filtered = client.get('/api/v1/warehouse/orders?state=Pendiente&page_size=100')
    assert filtered.status_code == 200
    assert all(
        row['warehouse_state'] == 'Pendiente' for row in filtered.get_json()['data']
    )

    absent = client.get('/api/v1/warehouse/orders?search=no-existe-esta-ot')
    assert absent.status_code == 200
    assert absent.get_json()['data'] == []
    assert absent.get_json()['meta']['total'] == 0


def test_warehouse_rejects_an_oversized_page(app, client, ids, login):
    _grant_warehouse(app, ids)
    login('editor')
    response = client.get('/api/v1/warehouse/orders?page_size=5000')
    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'INVALID_PAGINATION'
