from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return (ROOT / path).read_text(encoding='utf-8')


def test_catalog_uses_primary_action_and_text_overflow_menu(client, login):
    login('editor')
    page = client.get('/catalogo-ot').get_data(as_text=True)

    assert 'work-order-primary-action' in page
    assert '>Ver OT<' in page
    assert 'Abrir producci' in page
    assert 'Abrir almac' in page
    assert 'Seguimiento integral' in page
    assert 'Editar OT' in page
    assert 'ot-actions-grid' not in page
    assert 'Archivar OT' in read('templates/components/work_order_actions.html')


def test_viewer_does_not_receive_lifecycle_mutations(client, login):
    login('viewer')
    page = client.get('/catalogo-ot').get_data(as_text=True)

    assert '>Ver OT<' in page
    assert 'Editar OT' not in page
    assert 'Archivar OT' not in page


def test_semantic_work_order_entry_redirects_to_integral_tracking(
    client, login, ids
):
    login('viewer')
    response = client.get(f"/ordenes/{ids['ot']}")

    assert response.status_code == 302
    assert '/seguimiento/ot/2026-TEST' in response.headers['Location']


def test_reports_have_real_module_entry_and_existing_generator(client, login):
    login('editor')
    response = client.get('/mes/reportes')
    page = response.get_data(as_text=True)

    assert response.status_code == 200
    assert 'Informes por orden de trabajo' in page
    assert 'Reporte fotogr' in page
    assert '/reporte/seleccionar/' in page


def test_production_no_longer_owns_report_menu():
    production = read('templates/produccion.html')

    assert 'production-report-menu' not in production
    assert "module_key='reportes'" not in production
    assert '>Seguimiento<' in production


def test_sidebar_uses_compact_domain_accordions_without_integral_module():
    navigation = read('templates/_mes_navigation.html')
    script = read('static/js/base.js')
    styles = read('static/css/base.css')

    assert 'data-sidebar-group="production"' in navigation
    assert 'data-sidebar-group="warehouse"' in navigation
    assert 'sidebar-group-link' in navigation
    assert 'Seguimiento integral' not in navigation
    assert 'setDesktopSidebarCollapsed(false)' in script
    assert '180ms cubic-bezier(.2,.8,.2,1)' in styles
    assert 'transition: all' not in styles


def test_warehouse_uses_same_shared_action_component():
    warehouse = read('templates/almacen.html')
    component = read('templates/components/work_order_actions.html')

    assert 'warehouse_actions(order)' in warehouse
    assert 'Abrir almac' in component
    assert 'Mensajes de la OT' in component
